import test from 'node:test';
import assert from 'node:assert/strict';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  DEFAULT_EMBED_BATCH_SIZE,
  EMBEDDING_DIMENSION,
  computeBackoffMs,
  embedTextsInBatches,
  extractGeminiErrorMessage,
  extractRetryAfterMs,
  isHardQuotaExhausted,
  validateEmbeddingVector,
} from './gemini.ts';
import { persistTextbookWithChunks, reindexTextbookEmbeddings } from './textbooks.ts';

function makeVector(seed: number, dim = EMBEDDING_DIMENSION): number[] {
  return Array.from({ length: dim }, (_, i) => (i === 0 ? seed : 0.001));
}

test('validateEmbeddingVector enforces 768 finite dimensions', () => {
  assert.equal(validateEmbeddingVector(makeVector(0.5)).error, null);
  assert.match(validateEmbeddingVector([]).error ?? '', /empty/i);
  assert.match(validateEmbeddingVector(makeVector(0.5, 512)).error ?? '', /expected 768, got 512/i);
  assert.match(validateEmbeddingVector(makeVector(0.5, 769)).error ?? '', /expected 768, got 769/i);
  const withNaN = makeVector(0.5);
  withNaN[12] = Number.NaN;
  assert.match(validateEmbeddingVector(withNaN).error ?? '', /non-finite/i);
  const withInf = makeVector(0.5);
  withInf[5] = Number.POSITIVE_INFINITY;
  assert.match(validateEmbeddingVector(withInf).error ?? '', /non-finite/i);
});

test('embedTextsInBatches sends sequential 16-text batches, keeps ordering with empty slots, and paces between batches', async () => {
  const inputs: string[] = [];
  for (let i = 0; i < 35; i++) {
    inputs.push(i === 5 || i === 20 ? '   ' : `chunk-${i}`);
  }

  const batchSizes: number[] = [];
  const sleepCalls: number[] = [];
  const capturedConfigs: Array<Record<string, unknown>> = [];
  let inFlight = 0;
  let maxInFlight = 0;

  const result = await embedTextsInBatches(inputs, {
    taskType: 'RETRIEVAL_DOCUMENT',
    title: 'Class 9 Science',
    outputDimensionality: EMBEDDING_DIMENSION,
    batchSize: DEFAULT_EMBED_BATCH_SIZE,
    batchDelayMs: 250,
    embedFn: async ({ contents, config }) => {
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      batchSizes.push(contents.length);
      capturedConfigs.push(config);
      await Promise.resolve();
      inFlight -= 1;
      return {
        embeddings: contents.map((text) => {
          const id = Number(text.replace('chunk-', ''));
          return { values: makeVector(id + 1) };
        }),
      };
    },
    sleepFn: async (ms) => {
      sleepCalls.push(ms);
    },
  });

  // 33 non-empty chunks -> 3 requests [16, 16, 1] instead of 33+ individual HTTP requests
  assert.deepEqual(batchSizes, [16, 16, 1]);
  assert.equal(result.requestCount, 3);
  assert.equal(result.batchCount, 3);
  assert.equal(maxInFlight, 1); // Strictly sequential
  assert.deepEqual(sleepCalls, [250, 250]); // Only between batches, not after last
  assert.equal(result.embeddedCount, 33);
  assert.equal(result.failedCount, 2);
  assert.equal(result.quotaExhausted, false);

  // Check config forwarded properly
  assert.equal(capturedConfigs[0].taskType, 'RETRIEVAL_DOCUMENT');
  assert.equal(capturedConfigs[0].outputDimensionality, 768);
  assert.equal(capturedConfigs[0].title, 'Class 9 Science');

  // Verify exact input-to-output ordering across empty gaps
  assert.equal(result.results[5].values, null);
  assert.equal(result.results[20].values, null);
  for (let i = 0; i < inputs.length; i++) {
    if (i === 5 || i === 20) continue;
    assert.equal(result.results[i].values?.[0], i + 1);
  }
});

test('embedTextsInBatches preserves valid vectors when some items in a batch fail dimension/finite checks', async () => {
  const result = await embedTextsInBatches(['a', 'b', 'c', 'd'], {
    taskType: 'RETRIEVAL_QUERY',
    batchSize: 16,
    embedFn: async () => {
      const badFinite = makeVector(3);
      badFinite[0] = Number.NaN;
      return {
        embeddings: [
          { values: makeVector(1) },
          { values: makeVector(2, 512) }, // wrong dimension
          { values: badFinite }, // non-finite
          { values: makeVector(4) },
        ],
      };
    },
    sleepFn: async () => {},
  });

  assert.equal(result.requestCount, 1);
  assert.equal(result.embeddedCount, 2);
  assert.equal(result.failedCount, 2);
  assert.equal(result.results[0].values?.[0], 1);
  assert.equal(result.results[1].values, null);
  assert.equal(result.results[2].values, null);
  assert.equal(result.results[3].values?.[0], 4);
  assert.match(result.firstError ?? '', /512/);
});

test('embedTextsInBatches retries temporary 429 honoring Retry-After and succeeds', async () => {
  const sleeps: number[] = [];
  let calls = 0;

  const result = await embedTextsInBatches(['p1', 'p2'], {
    batchSize: 16,
    retries: 2,
    jitterFn: () => 0.5,
    sleepFn: async (ms) => {
      sleeps.push(ms);
    },
    embedFn: async ({ contents }) => {
      calls += 1;
      if (calls === 1) {
        const err = new Error('429 RESOURCE_EXHAUSTED: RequestsPerMinute limit exceeded') as Error & {
          response: { headers: { get: (k: string) => string | null } };
        };
        err.response = { headers: { get: (k) => (k.toLowerCase() === 'retry-after' ? '4' : null) } };
        throw err;
      }
      return { embeddings: contents.map((_, i) => ({ values: makeVector(i + 10) })) };
    },
  });

  assert.equal(calls, 2);
  assert.equal(result.requestCount, 2);
  assert.equal(result.embeddedCount, 2);
  assert.equal(result.failedCount, 0);
  assert.equal(result.quotaExhausted, false);
  // 4s Retry-After + 125ms jitter (0.5 * 250)
  assert.equal(sleeps.length, 1);
  assert.equal(sleeps[0], 4125);
});

test('embedTextsInBatches stops immediately on hard daily quota exhaustion and preserves prior batch results', async () => {
  const texts = Array.from({ length: 48 }, (_, i) => `chunk-${i}`); // 3 batches of 16
  let calls = 0;
  const sleeps: number[] = [];

  const result = await embedTextsInBatches(texts, {
    batchSize: 16,
    batchDelayMs: 250,
    retries: 2,
    sleepFn: async (ms) => {
      sleeps.push(ms);
    },
    embedFn: async ({ contents }) => {
      calls += 1;
      if (calls === 1) {
        return { embeddings: contents.map((_, i) => ({ values: makeVector(i + 1) })) };
      }
      throw new Error('429 RESOURCE_EXHAUSTED: GenerateRequestsPerDayPerProjectPerModel-FreeTier quota exceeded. Check your plan and billing.');
    },
  });

  // Batch 1 succeeded (1 call), batch 2 hit hard quota (1 call, 0 retries), batch 3 skipped (0 calls)!
  assert.equal(calls, 2);
  assert.equal(result.requestCount, 2);
  assert.equal(result.batchCount, 2);
  assert.equal(result.quotaExhausted, true);
  assert.equal(result.embeddedCount, 16);
  assert.equal(result.failedCount, 32);
  assert.deepEqual(sleeps, [250]); // Only between batch 1 & 2, never retried or delayed after quota stop
  assert.equal(result.results[0].values?.[0], 1);
  assert.equal(result.results[15].values?.[0], 16);
  assert.equal(result.results[16].values, null);
  assert.equal(result.results[47].values, null);
  assert.match(result.firstError ?? '', /quota exhausted/i);
});

test('extractRetryAfterMs, isHardQuotaExhausted, computeBackoffMs, and extractGeminiErrorMessage classify cleanly', () => {
  assert.equal(
    extractRetryAfterMs({ headers: { 'Retry-After': '7' } }),
    7000,
  );
  assert.equal(
    extractRetryAfterMs(new Error('RESOURCE_EXHAUSTED {"retryDelay":"3.2s"}')),
    3200,
  );
  assert.equal(
    extractRetryAfterMs(new Error('Too many requests. Please retry in 5.5s.')),
    5500,
  );

  assert.equal(isHardQuotaExhausted('RequestsPerMinute exceeded'), false);
  assert.equal(isHardQuotaExhausted('RequestsPerDay quota exceeded'), true);
  assert.equal(isHardQuotaExhausted('quota limit: 0 for billing account'), true);

  assert.equal(computeBackoffMs(0, 1500, 30_000, null, () => 0), 1500);
  assert.equal(computeBackoffMs(2, 1500, 30_000, null, () => 0), 6000);
  assert.equal(computeBackoffMs(0, 1500, 30_000, 60_000, () => 0), 30_000); // Bounded

  const tempRate = extractGeminiErrorMessage(
    Object.assign(new Error('429 RESOURCE_EXHAUSTED per minute'), { headers: { 'Retry-After': '9' } }),
    'textbook_query',
  );
  assert.equal(tempRate.status, 429);
  assert.equal(tempRate.code, 'ai_rate_limited');
  assert.equal(tempRate.retryAfterSeconds, 9);

  const hardQuota = extractGeminiErrorMessage(
    new Error('429 RESOURCE_EXHAUSTED exceeded your current quota per day'),
    'ocr',
  );
  assert.equal(hardQuota.status, 429);
  assert.equal(hardQuota.code, 'ai_quota_exhausted');
  assert.match(hardQuota.message, /quota has been exhausted/i);

  const notConfigured = extractGeminiErrorMessage(new Error('GEMINI_API_KEY is not configured'), 'test');
  assert.equal(notConfigured.status, 503);
  assert.equal(notConfigured.code, 'ai_not_configured');
});

test('reindexTextbookEmbeddings enforces ownership and batches only missing chunks cleanly', async () => {
  const bookId = '11111111-1111-4111-8111-111111111111';
  const ownerId = '22222222-2222-4222-8222-222222222222';
  const otherId = '33333333-3333-4333-8333-333333333333';

  const dbRow = {
    id: bookId,
    user_id: ownerId,
    title: 'Motion Chapter',
    file_name: 'motion.pdf',
    storage_path: `${ownerId}/${bookId}.pdf`,
    mime_type: 'application/pdf',
    file_size_bytes: 1024,
    page_count: 2,
    chunk_count: 3,
    embedded_chunk_count: 1,
    status: 'ready',
    embedding_status: 'partial',
    extraction_method: 'pdf_parse',
    error_message: null,
    subject_id: null,
    language_code: 'en',
    created_at: '2026-12-23T00:00:00Z',
    updated_at: '2026-12-23T00:00:00Z',
  };

  let chunkUpdated = 0;
  let finalUpdatePayload: Record<string, unknown> | null = null;
  let requestCount = 0;

  const mockSupabase = {
    from(table: string) {
      if (table === 'textbooks') {
        return {
          select() {
            return {
              eq() {
                return {
                  maybeSingle: async () => ({ data: dbRow, error: null }),
                };
              },
            };
          },
          update(payload: Record<string, unknown>) {
            finalUpdatePayload = payload;
            return {
              eq() {
                return {
                  eq() {
                    return {
                      select() {
                        return {
                          single: async () => ({
                            data: { ...dbRow, ...payload },
                            error: null,
                          }),
                        };
                      },
                    };
                  },
                };
              },
            };
          },
        };
      }
      if (table === 'textbook_chunks') {
        return {
          select(_cols: string, opts?: { count?: string; head?: boolean }) {
            if (opts?.head) {
              const chain = {
                eq() {
                  return chain;
                },
                not: async () => ({ count: 2, error: null }),
                then(resolve: (v: { count: number; error: null }) => void) {
                  resolve({ count: 3, error: null });
                },
              };
              return chain;
            }
            return {
              eq() {
                return {
                  eq() {
                    return {
                      is() {
                        return {
                          order: async () => ({
                            data: [
                              { id: 'c2', chunk_index: 1, content: 'Missing chunk one' },
                              { id: 'c3', chunk_index: 2, content: 'Missing chunk two' },
                            ],
                            error: null,
                          }),
                        };
                      },
                    };
                  },
                };
              },
            };
          },
          update() {
            chunkUpdated += 1;
            return {
              eq() {
                return {
                  eq() {
                    return {
                      eq: async () => ({ error: null }),
                    };
                  },
                };
              },
            };
          },
        };
      }
      throw new Error(`Unexpected table ${table}`);
    },
  } as unknown as SupabaseClient;

  // Cross-user access must return 403
  const denied = await reindexTextbookEmbeddings(mockSupabase, otherId, bookId);
  assert.equal(denied.ok, false);
  if (!denied.ok) assert.equal(denied.status, 403);

  // Authorized partial reindex uses 1 multi-text batch for the 2 missing chunks
  const okRes = await reindexTextbookEmbeddings(mockSupabase, ownerId, bookId, {
    embedFn: async ({ contents }) => {
      requestCount += 1;
      assert.deepEqual(contents, ['Missing chunk one', 'Missing chunk two']);
      return {
        embeddings: [
          { values: makeVector(1) },
          { values: makeVector(2, 128) }, // simulate 1 invalid vector -> partial preserved
        ],
      };
    },
    sleepFn: async () => {},
  });

  assert.equal(requestCount, 1);
  assert.equal(okRes.ok, true);
  assert.equal(chunkUpdated, 1);
  assert.equal(finalUpdatePayload?.['embedding_status'], 'partial');
  if (okRes.ok) {
    assert.equal(okRes.newlyEmbeddedCount, 1);
    assert.equal(okRes.failedCount, 1);
    assert.equal(okRes.textbook.embeddingStatus, 'partial');
  }
});

test('persistTextbookWithChunks cleans up Storage and DB row when chunk insertion fails', async () => {
  const uid = '22222222-2222-4222-8222-222222222222';
  const bookId = '44444444-4444-4444-8444-444444444444';
  let removedPaths: string[] = [];
  let deletedBook = false;

  const mockSupabase = {
    storage: {
      from() {
        return {
          upload: async () => ({ error: null }),
          remove: async (paths: string[]) => {
            removedPaths = paths;
            return { error: null };
          },
        };
      },
    },
    from(table: string) {
      if (table === 'textbooks') {
        return {
          insert() {
            return {
              select() {
                return {
                  single: async () => ({
                    data: {
                      id: bookId,
                      user_id: uid,
                      title: 'Test',
                      file_name: 'test.pdf',
                      storage_path: `${uid}/pending.pdf`,
                      mime_type: 'application/pdf',
                      file_size_bytes: 12,
                      page_count: 1,
                      chunk_count: 0,
                      embedded_chunk_count: 0,
                      status: 'processing',
                      embedding_status: 'pending',
                      extraction_method: 'pdf_parse',
                      error_message: null,
                      subject_id: null,
                      language_code: 'en',
                      created_at: '2026-12-23T00:00:00Z',
                      updated_at: '2026-12-23T00:00:00Z',
                    },
                    error: null,
                  }),
                };
              },
            };
          },
          delete() {
            return {
              eq() {
                return {
                  eq: async () => {
                    deletedBook = true;
                    return { error: null };
                  },
                };
              },
            };
          },
        };
      }
      if (table === 'textbook_chunks') {
        return {
          insert: async () => ({ error: { message: 'database insert quota 429 test error' } }),
        };
      }
      throw new Error(`Unexpected table ${table}`);
    },
  } as unknown as SupabaseClient;

  await assert.rejects(
    () =>
      persistTextbookWithChunks(mockSupabase, uid, {
        title: 'Test',
        fileName: 'test.pdf',
        ext: '.pdf',
        mimeType: 'application/pdf',
        fileBuffer: Buffer.from('%PDF-1.4 test'),
        pageCount: 1,
        subjectId: null,
        languageCode: 'en',
        extractionMethod: 'pdf_parse',
        chunks: [{ chunkIndex: 0, pageNumber: 1, content: 'Hello', tokenEstimate: 2, embedding: makeVector(1) }],
        embeddedChunkCount: 1,
        embeddingStatus: 'complete',
        embeddingError: null,
      }),
    /Could not persist extracted textbook passages/,
  );

  assert.deepEqual(removedPaths, [`${uid}/${bookId}.pdf`]);
  assert.equal(deletedBook, true);
});
