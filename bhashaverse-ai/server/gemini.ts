import { GoogleGenAI } from '@google/genai';

export const GEMINI_TEXT_MODEL = 'gemini-helium';
export const GEMINI_EMBED_MODEL = 'gemini-embedding-2';
export const EMBEDDING_DIMENSION = 768;
export const DEFAULT_EMBED_BATCH_SIZE = 16;
export const DEFAULT_EMBED_BATCH_DELAY_MS = 250;
const MAX_BACKOFF_MS = 30_000;

let cachedClient: GoogleGenAI | null = null;

export function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  if (!cachedClient) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedClient;
}

export type GeminiErrorCode =
  | 'ai_not_configured'
  | 'ai_quota_exhausted'
  | 'ai_rate_limited'
  | 'ai_permission_denied'
  | 'ai_unavailable';

export interface GeminiErrorInfo {
  status: number;
  message: string;
  code: GeminiErrorCode;
  retryAfterSeconds?: number;
}

function getHeaderValue(headers: unknown, name: string): string | null {
  if (!headers || typeof headers !== 'object') return null;
  const h = headers as { get?: (k: string) => string | null } & Record<string, unknown>;
  if (typeof h.get === 'function') {
    return h.get(name) ?? h.get(name.toLowerCase()) ?? null;
  }
  const target = name.toLowerCase();
  for (const [k, v] of Object.entries(h)) {
    if (k.toLowerCase() === target && typeof v === 'string') return v;
  }
  return null;
}

export function extractRetryAfterMs(err: unknown): number | null {
  if (err && typeof err === 'object') {
    const rec = err as {
      retryAfter?: unknown;
      headers?: unknown;
      response?: { headers?: unknown };
      sdkHttpResponse?: { headers?: unknown };
    };
    const candidates = [
      typeof rec.retryAfter === 'string' || typeof rec.retryAfter === 'number'
        ? String(rec.retryAfter)
        : null,
      getHeaderValue(rec.response?.headers, 'retry-after'),
      getHeaderValue(rec.sdkHttpResponse?.headers, 'retry-after'),
      getHeaderValue(rec.headers, 'retry-after'),
    ];
    for (const rawHeader of candidates) {
      if (!rawHeader) continue;
      const trimmed = rawHeader.trim();
      const secs = Number(trimmed);
      if (Number.isFinite(secs) && secs >= 0) {
        return Math.min(MAX_BACKOFF_MS, Math.max(250, Math.ceil(secs * 1000)));
      }
      const dateMs = Date.parse(trimmed);
      if (Number.isFinite(dateMs)) {
        const delta = dateMs - Date.now();
        if (delta > 0) return Math.min(MAX_BACKOFF_MS, Math.max(250, delta));
      }
    }
  }

  const raw = err instanceof Error ? err.message : String(err ?? '');
  const retryDelayMatch = raw.match(/"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/i);
  if (retryDelayMatch) {
    const secs = Number(retryDelayMatch[1]);
    if (Number.isFinite(secs) && secs >= 0) {
      return Math.min(MAX_BACKOFF_MS, Math.max(250, Math.ceil(secs * 1000)));
    }
  }
  const retryInMatch = raw.match(/retry\s+(?:in|after)\s+(\d+(?:\.\d+)?)\s*s/i);
  if (retryInMatch) {
    const secs = Number(retryInMatch[1]);
    if (Number.isFinite(secs) && secs >= 0) {
      return Math.min(MAX_BACKOFF_MS, Math.max(250, Math.ceil(secs * 1000)));
    }
  }
  return null;
}

export function isHardQuotaExhausted(raw: string): boolean {
  if (/per\s*minute|PerMinute|RequestsPerMinute|TokensPerMinute/i.test(raw)) {
    return false;
  }
  return /per\s*day|PerDay|RequestsPerDay|TokensPerDay|daily\s+quota|quota\s+limit\s*[:=]?\s*0\b|limit:\s*0\b|exceeded\s+your\s+current\s+quota|billing|plan\s+and\s+billing|free_tier_.*per_day/i.test(
    raw,
  );
}

function isRateLimitError(raw: string): boolean {
  return /RESOURCE_EXHAUSTED|\b429\b|rate[_\s-]*limit|quota/i.test(raw);
}

function isTransientError(raw: string): boolean {
  return /\b429\b|\b500\b|\b502\b|\b503\b|\b504\b|RESOURCE_EXHAUSTED|UNAVAILABLE|deadline|timeout|ECONNRESET|fetch failed/i.test(
    raw,
  );
}

export function computeBackoffMs(
  attempt: number,
  baseMs = 1500,
  maxMs = MAX_BACKOFF_MS,
  retryAfterMs: number | null = null,
  jitterFn: () => number = Math.random,
): number {
  if (retryAfterMs !== null && Number.isFinite(retryAfterMs) && retryAfterMs > 0) {
    const jitter = Math.floor(Math.max(0, Math.min(1, jitterFn())) * 250);
    return Math.min(maxMs, retryAfterMs + jitter);
  }
  const exp = Math.min(maxMs, baseMs * 2 ** Math.max(0, attempt));
  const jitter = Math.floor(Math.max(0, Math.min(1, jitterFn())) * Math.min(500, exp * 0.25));
  return Math.min(maxMs, exp + jitter);
}

export function extractGeminiErrorMessage(err: unknown, context = 'request'): GeminiErrorInfo {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  if (/API_KEY_INVALID|API key not valid|not configured/i.test(raw)) {
    return {
      status: 503,
      code: 'ai_not_configured',
      message: 'The AI service key is not configured yet. Please check Settings > Secrets for GEMINI_API_KEY.',
    };
  }
  if (isHardQuotaExhausted(raw)) {
    console.warn(`[gemini:${context}] hard quota exhausted`);
    return {
      status: 429,
      code: 'ai_quota_exhausted',
      message: 'AI quota has been exhausted. Please try again after your quota resets or check your Gemini API plan.',
    };
  }
  if (isRateLimitError(raw)) {
    const retryAfterMs = extractRetryAfterMs(err);
    const retryAfterSeconds = retryAfterMs !== null ? Math.ceil(retryAfterMs / 1000) : undefined;
    console.warn(
      `[gemini:${context}] temporary rate limit${retryAfterSeconds ? ` (retry-after ${retryAfterSeconds}s)` : ''}`,
    );
    return {
      status: 429,
      code: 'ai_rate_limited',
      message: 'AI temporary rate limit reached. Please wait a moment and try again.',
      ...(retryAfterSeconds !== undefined ? { retryAfterSeconds } : {}),
    };
  }
  if (/PERMISSION_DENIED|\b403\b/i.test(raw)) {
    return {
      status: 403,
      code: 'ai_permission_denied',
      message: 'AI service access was denied. Please check your GEMINI_API_KEY in Settings > Secrets.',
    };
  }
  console.warn(`[gemini:${context}] upstream request failed`);
  return {
    status: 502,
    code: 'ai_unavailable',
    message: 'Could not reach the AI service right now. Please try again in a moment.',
  };
}

export function safeJsonParse<T>(text: string | undefined, fallback: T): T {
  if (!text) return fallback;
  const trimmed = text.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  try {
    return JSON.parse(candidate) as T;
  } catch {
    return fallback;
  }
}

export type EmbeddingTaskType = 'RETRIEVAL_DOCUMENT' | 'RETRIEVAL_QUERY';

export interface EmbedTextOptions {
  taskType?: EmbeddingTaskType;
  title?: string;
  outputDimensionality?: number;
  retries?: number;
}

export interface EmbedResult {
  values: number[] | null;
  error: string | null;
}

export type EmbedContentCall = (params: {
  model: string;
  contents: string[];
  config: Record<string, unknown>;
}) => Promise<{ embeddings?: Array<{ values?: number[] }> }>;

export interface BatchEmbedOptions extends EmbedTextOptions {
  batchSize?: number;
  batchDelayMs?: number;
  /** Kept for compatibility; batch processing always runs sequentially (concurrency 1). */
  concurrency?: number;
  embedFn?: EmbedContentCall;
  sleepFn?: (ms: number) => Promise<void>;
  jitterFn?: () => number;
}

export interface BatchEmbedResult {
  results: EmbedResult[];
  embeddedCount: number;
  failedCount: number;
  firstError: string | null;
  quotaExhausted: boolean;
  requestCount: number;
  batchCount: number;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function sanitizeEmbeddingError(raw: string): string {
  if (/API_KEY_INVALID|not configured/i.test(raw)) return 'Embedding service is not configured.';
  if (isHardQuotaExhausted(raw)) return 'Embedding quota exhausted. Using keyword fallback until quota resets.';
  if (isRateLimitError(raw)) return 'Embedding temporary rate limit reached.';
  if (/PERMISSION_DENIED|\b403\b/i.test(raw)) return 'Embedding service access denied.';
  if (/dimension/i.test(raw)) return raw.slice(0, 160);
  return 'Embedding generation failed temporarily.';
}

export function validateEmbeddingVector(values: unknown, expectedDim = EMBEDDING_DIMENSION): EmbedResult {
  if (!Array.isArray(values) || values.length === 0) {
    return { values: null, error: 'Embedding model returned empty vector.' };
  }
  if (values.length !== expectedDim) {
    return {
      values: null,
      error: `Embedding dimension mismatch: expected ${expectedDim}, got ${values.length}.`,
    };
  }
  if (values.some((n) => typeof n !== 'number' || !Number.isFinite(n))) {
    return { values: null, error: 'Embedding model returned non-finite values.' };
  }
  return { values: values as number[], error: null };
}

function buildEmbedConfig(options: EmbedTextOptions): Record<string, unknown> {
  const expectedDim = options.outputDimensionality ?? EMBEDDING_DIMENSION;
  const config: Record<string, unknown> = {
    outputDimensionality: expectedDim,
  };
  if (options.taskType) {
    config.taskType = options.taskType;
  }
  if (options.taskType === 'RETRIEVAL_DOCUMENT' && options.title) {
    config.title = options.title.trim().slice(0, 120);
  }
  return config;
}

/**
 * Generates embeddings using @google/genai 2.x multi-text batchEmbedContents support
 * (verified for gemini-embedding-2 on Gemini Developer API).
 * Processes batches strictly sequentially (concurrency = 1) with configurable pacing,
 * Retry-After aware backoff with jitter, and immediate circuit-breaking on hard quota exhaustion.
 */
export async function embedTextsInBatches(
  texts: string[],
  options: BatchEmbedOptions = {},
): Promise<BatchEmbedResult> {
  const expectedDim = options.outputDimensionality ?? EMBEDDING_DIMENSION;
  const batchSize = Math.max(1, Math.min(32, Math.floor(options.batchSize ?? DEFAULT_EMBED_BATCH_SIZE)));
  const batchDelayMs = Math.max(0, Math.min(5000, Math.floor(options.batchDelayMs ?? DEFAULT_EMBED_BATCH_DELAY_MS)));
  const maxRetries = Math.max(0, Math.min(3, Math.floor(options.retries ?? 2)));
  const sleepFn = options.sleepFn ?? sleep;
  const jitterFn = options.jitterFn ?? Math.random;
  const config = buildEmbedConfig(options);

  const callEmbed: EmbedContentCall =
    options.embedFn ??
    (async (params) => {
      const ai = getGeminiClient();
      return ai.models.embedContent(params);
    });

  const results: EmbedResult[] = texts.map(() => ({ values: null, error: 'Embedding not processed.' }));
  const validEntries: Array<{ originalIndex: number; text: string }> = [];

  for (let i = 0; i < texts.length; i++) {
    const clean = String(texts[i] ?? '').trim().slice(0, 6000);
    if (!clean) {
      results[i] = { values: null, error: 'Cannot embed empty text.' };
    } else {
      validEntries.push({ originalIndex: i, text: clean });
    }
  }

  let requestCount = 0;
  let batchCount = 0;
  let quotaExhausted = false;
  let quotaErrorMessage = 'Embedding quota exhausted. Using keyword fallback until quota resets.';

  for (let offset = 0; offset < validEntries.length; offset += batchSize) {
    const batch = validEntries.slice(offset, offset + batchSize);

    if (quotaExhausted) {
      for (const entry of batch) {
        results[entry.originalIndex] = { values: null, error: quotaErrorMessage };
      }
      continue;
    }

    batchCount += 1;
    let batchSucceeded = false;
    let lastError = 'Embedding generation failed temporarily.';

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      requestCount += 1;
      try {
        const res = await callEmbed({
          model: GEMINI_EMBED_MODEL,
          contents: batch.map((e) => e.text),
          config,
        });

        const returned = res.embeddings;
        if (!Array.isArray(returned) || returned.length === 0) {
          lastError = 'Embedding model returned empty batch response.';
          break;
        }
        if (returned.length !== batch.length) {
          lastError = `Embedding batch count mismatch: expected ${batch.length}, got ${returned.length}.`;
          // Preserve any aligned leading vectors that are valid; mark missing slots failed.
          for (let j = 0; j < batch.length; j++) {
            const targetIdx = batch[j].originalIndex;
            if (j < returned.length) {
              results[targetIdx] = validateEmbeddingVector(returned[j]?.values, expectedDim);
            } else {
              results[targetIdx] = { values: null, error: lastError };
            }
          }
          batchSucceeded = true;
          break;
        }

        for (let j = 0; j < batch.length; j++) {
          results[batch[j].originalIndex] = validateEmbeddingVector(returned[j]?.values, expectedDim);
        }
        batchSucceeded = true;
        break;
      } catch (err) {
        const raw = err instanceof Error ? err.message : String(err ?? '');
        lastError = sanitizeEmbeddingError(raw);

        if (isHardQuotaExhausted(raw)) {
          quotaExhausted = true;
          quotaErrorMessage = lastError;
          console.warn(`[gemini:embed_batch] hard quota exhausted on batch ${batchCount}; stopping remaining batches`);
          break;
        }

        if (attempt < maxRetries && isTransientError(raw)) {
          const retryAfterMs = extractRetryAfterMs(err);
          const waitMs = computeBackoffMs(attempt, 1500, MAX_BACKOFF_MS, retryAfterMs, jitterFn);
          console.warn(
            `[gemini:embed_batch] transient error on batch ${batchCount} attempt ${attempt + 1}/${maxRetries + 1}; waiting ${waitMs}ms`,
          );
          await sleepFn(waitMs);
          continue;
        }

        console.warn(`[gemini:embed_batch] batch ${batchCount} failed (${lastError})`);
        break;
      }
    }

    if (!batchSucceeded) {
      for (const entry of batch) {
        results[entry.originalIndex] = { values: null, error: lastError };
      }
    }

    // Small pacing delay only between consecutive batches (and never after hard quota stop)
    const hasMoreBatches = offset + batchSize < validEntries.length;
    if (batchSucceeded && hasMoreBatches && batchDelayMs > 0) {
      await sleepFn(batchDelayMs);
    }
  }

  let embeddedCount = 0;
  let failedCount = 0;
  let firstError: string | null = null;
  for (const r of results) {
    if (r?.values) {
      embeddedCount += 1;
    } else {
      failedCount += 1;
      if (!firstError && r?.error) firstError = r.error;
    }
  }

  return {
    results,
    embeddedCount,
    failedCount,
    firstError,
    quotaExhausted,
    requestCount,
    batchCount,
  };
}

export async function embedTextDetailed(
  text: string,
  options: EmbedTextOptions = {},
): Promise<EmbedResult> {
  const batch = await embedTextsInBatches([text], {
    ...options,
    batchSize: 1,
    batchDelayMs: 0,
  });
  return batch.results[0] ?? { values: null, error: 'Embedding generation failed.' };
}

export async function embedText(
  text: string,
  options: EmbedTextOptions = {},
): Promise<number[] | null> {
  const result = await embedTextDetailed(text, options);
  return result.values;
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let magA = 0;
  let magB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    magA += a[i] * a[i];
    magB += b[i] * b[i];
  }
  if (magA === 0 || magB === 0) return 0;
  return dot / (Math.sqrt(magA) * Math.sqrt(magB));
}
