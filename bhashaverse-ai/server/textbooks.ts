import type { SupabaseClient } from '@supabase/supabase-js';
import {
  DEFAULT_EMBED_BATCH_DELAY_MS,
  DEFAULT_EMBED_BATCH_SIZE,
  EMBEDDING_DIMENSION,
  embedTextDetailed,
  embedTextsInBatches,
  type BatchEmbedOptions,
} from './gemini.ts';
import { isValidUuid } from './mentor.ts';
import {
  toPgVectorLiteral,
  type RetrievedTextbookChunk,
  type TextbookChunk,
} from './rag.ts';

export type TextbookStatus = 'processing' | 'ready' | 'failed';
export type TextbookEmbeddingStatus = 'pending' | 'complete' | 'partial' | 'lexical_only' | 'failed';
export type TextbookExtractionMethod = 'pdf_parse' | 'gemini_ocr' | 'plain_text' | 'pasted_text';

export interface PublicTextbookSummary {
  id: string;
  title: string;
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  pageCount: number | null;
  chunkCount: number;
  embeddedChunkCount: number;
  status: TextbookStatus;
  embeddingStatus: TextbookEmbeddingStatus;
  extractionMethod: TextbookExtractionMethod | null;
  errorMessage: string | null;
  subjectId: string | null;
  languageCode: string | null;
  createdAt: string;
  updatedAt: string;
  source: 'supabase';
}

interface DbTextbookRow {
  id: string;
  user_id: string;
  title: string;
  file_name: string;
  storage_path: string;
  mime_type: string;
  file_size_bytes: number;
  page_count: number | null;
  chunk_count: number;
  embedded_chunk_count: number;
  status: TextbookStatus;
  embedding_status: TextbookEmbeddingStatus;
  extraction_method: TextbookExtractionMethod | null;
  error_message: string | null;
  subject_id: string | null;
  language_code: string | null;
  created_at: string;
  updated_at: string;
}

const PUBLIC_TEXTBOOK_COLS =
  'id, user_id, title, file_name, storage_path, mime_type, file_size_bytes, page_count, chunk_count, embedded_chunk_count, status, embedding_status, extraction_method, error_message, subject_id, language_code, created_at, updated_at';

function toPublicSummary(row: DbTextbookRow): PublicTextbookSummary {
  return {
    id: row.id,
    title: row.title,
    fileName: row.file_name,
    mimeType: row.mime_type,
    fileSizeBytes: Number(row.file_size_bytes),
    pageCount: row.page_count,
    chunkCount: Number(row.chunk_count ?? 0),
    embeddedChunkCount: Number(row.embedded_chunk_count ?? 0),
    status: row.status,
    embeddingStatus: row.embedding_status,
    extractionMethod: row.extraction_method,
    errorMessage: row.error_message,
    subjectId: row.subject_id,
    languageCode: row.language_code,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    source: 'supabase',
  };
}

export async function getOwnedTextbookOrError(
  supabase: SupabaseClient,
  bookId: unknown,
  uid: string,
): Promise<
  | { ok: true; row: DbTextbookRow }
  | { ok: false; status: 400 | 403 | 404 | 500; error: string }
> {
  if (!isValidUuid(bookId)) {
    return { ok: false, status: 400, error: 'Invalid textbook ID.' };
  }

  const { data, error } = await supabase
    .from('textbooks')
    .select(PUBLIC_TEXTBOOK_COLS)
    .eq('id', bookId.trim())
    .maybeSingle();

  if (error) {
    return { ok: false, status: 500, error: 'Could not verify textbook ownership.' };
  }
  if (!data) {
    return { ok: false, status: 404, error: 'Textbook not found.' };
  }
  if (String(data.user_id) !== uid) {
    return { ok: false, status: 403, error: 'You do not have permission to access this textbook.' };
  }

  return { ok: true, row: data as DbTextbookRow };
}

export async function listUserTextbooks(
  supabase: SupabaseClient,
  uid: string,
): Promise<PublicTextbookSummary[]> {
  const { data, error } = await supabase
    .from('textbooks')
    .select(PUBLIC_TEXTBOOK_COLS)
    .eq('user_id', uid)
    .order('updated_at', { ascending: false })
    .limit(100);

  if (error) throw error;
  return ((data ?? []) as DbTextbookRow[]).map(toPublicSummary);
}

export async function getTextbookWithPreview(
  supabase: SupabaseClient,
  uid: string,
  bookId: string,
): Promise<
  | {
      ok: true;
      textbook: PublicTextbookSummary;
      previewChunks: Array<{ chunkIndex: number; pageNumber: number | null; content: string }>;
    }
  | { ok: false; status: 400 | 403 | 404 | 500; error: string }
> {
  const owned = await getOwnedTextbookOrError(supabase, bookId, uid);
  if (!owned.ok) return owned;

  const { data: chunks, error } = await supabase
    .from('textbook_chunks')
    .select('chunk_index, page_number, content')
    .eq('textbook_id', owned.row.id)
    .eq('user_id', uid)
    .order('chunk_index', { ascending: true })
    .limit(6);

  if (error) {
    return { ok: false, status: 500, error: 'Could not load textbook preview.' };
  }

  return {
    ok: true,
    textbook: toPublicSummary(owned.row),
    previewChunks: (chunks ?? []).map((c) => ({
      chunkIndex: Number(c.chunk_index),
      pageNumber: typeof c.page_number === 'number' ? c.page_number : null,
      content: String(c.content ?? '').slice(0, 400),
    })),
  };
}

export async function createTextbookSignedUrl(
  supabase: SupabaseClient,
  uid: string,
  bookId: string,
): Promise<
  | { ok: true; url: string; expiresIn: number; fileName: string }
  | { ok: false; status: 400 | 403 | 404 | 500; error: string }
> {
  const owned = await getOwnedTextbookOrError(supabase, bookId, uid);
  if (!owned.ok) return owned;

  const expiresIn = 60;
  const { data, error } = await supabase.storage
    .from('textbooks')
    .createSignedUrl(owned.row.storage_path, expiresIn);

  if (error || !data?.signedUrl) {
    return { ok: false, status: 500, error: 'Could not generate a secure download link.' };
  }

  return {
    ok: true,
    url: data.signedUrl,
    expiresIn,
    fileName: owned.row.file_name,
  };
}

export async function deleteUserTextbook(
  supabase: SupabaseClient,
  uid: string,
  bookId: string,
): Promise<
  | { ok: true; storageWarning: string | null }
  | { ok: false; status: 400 | 403 | 404 | 500; error: string }
> {
  const owned = await getOwnedTextbookOrError(supabase, bookId, uid);
  if (!owned.ok) return owned;

  // Attempt private Storage cleanup first
  let storageWarning: string | null = null;
  const { error: storageErr } = await supabase.storage
    .from('textbooks')
    .remove([owned.row.storage_path]);
  if (storageErr && !/not found|no such/i.test(storageErr.message || '')) {
    storageWarning = 'Textbook record deleted, but the stored file could not be removed automatically.';
  }

  const { error: deleteErr } = await supabase
    .from('textbooks')
    .delete()
    .eq('id', owned.row.id)
    .eq('user_id', uid);

  if (deleteErr) {
    return { ok: false, status: 500, error: 'Could not delete textbook record.' };
  }

  return { ok: true, storageWarning };
}

export async function persistTextbookWithChunks(
  supabase: SupabaseClient,
  uid: string,
  params: {
    title: string;
    fileName: string;
    ext: '.pdf' | '.txt';
    mimeType: 'application/pdf' | 'text/plain';
    fileBuffer: Buffer;
    pageCount: number | null;
    subjectId: string | null;
    languageCode: string | null;
    extractionMethod: TextbookExtractionMethod;
    chunks: TextbookChunk[];
    embeddedChunkCount: number;
    embeddingStatus: TextbookEmbeddingStatus;
    embeddingError: string | null;
  },
): Promise<{
  textbook: PublicTextbookSummary;
  previewChunks: Array<{ chunkIndex: number; pageNumber: number | null; content: string }>;
}> {
  // 1. Insert DB row first to obtain canonical UUID (never use temporary IDs for authenticated books)
  const placeholderPath = `${uid}/pending_${Date.now()}${params.ext}`;
  const { data: created, error: createErr } = await supabase
    .from('textbooks')
    .insert({
      user_id: uid,
      title: params.title,
      file_name: params.fileName,
      storage_path: placeholderPath,
      mime_type: params.mimeType,
      file_size_bytes: params.fileBuffer.length,
      page_count: params.pageCount,
      subject_id: params.subjectId,
      language_code: params.languageCode,
      status: 'processing',
      embedding_status: 'pending',
      chunk_count: 0,
      embedded_chunk_count: 0,
      extraction_method: params.extractionMethod,
    })
    .select(PUBLIC_TEXTBOOK_COLS)
    .single();

  if (createErr || !created) {
    throw new Error('Could not create textbook record in database.');
  }

  const bookId = String(created.id);
  const storagePath = `${uid}/${bookId}${params.ext}`;
  let uploaded = false;

  try {
    // 2. Upload binary/text file strictly to private bucket path {user_id}/{textbook_uuid}.{ext}
    const { error: uploadErr } = await supabase.storage
      .from('textbooks')
      .upload(storagePath, params.fileBuffer, {
        contentType: params.mimeType,
        upsert: false,
      });

    if (uploadErr) {
      throw new Error('Could not upload file to private textbook storage.');
    }
    uploaded = true;

    // 3. Persist ALL extracted chunks (including pgvector 768-dim embeddings) in bounded batches
    const batchSize = 35;
    for (let i = 0; i < params.chunks.length; i += batchSize) {
      const slice = params.chunks.slice(i, i + batchSize).map((c) => ({
        textbook_id: bookId,
        user_id: uid,
        chunk_index: c.chunkIndex,
        page_number: c.pageNumber,
        content: c.content,
        token_estimate: c.tokenEstimate,
        embedding:
          Array.isArray(c.embedding) && c.embedding.length === EMBEDDING_DIMENSION
            ? toPgVectorLiteral(c.embedding)
            : null,
      }));
      const { error: chunkErr } = await supabase.from('textbook_chunks').insert(slice);
      if (chunkErr) {
        throw new Error('Could not persist extracted textbook passages.');
      }
    }

    // 4. Finalize metadata & storage_path atomically
    const { data: finalized, error: finalizeErr } = await supabase
      .from('textbooks')
      .update({
        storage_path: storagePath,
        status: 'ready',
        chunk_count: params.chunks.length,
        embedded_chunk_count: params.embeddedChunkCount,
        embedding_status: params.embeddingStatus,
        extraction_method: params.extractionMethod,
        error_message: params.embeddingError ? params.embeddingError.slice(0, 300) : null,
      })
      .eq('id', bookId)
      .eq('user_id', uid)
      .select(PUBLIC_TEXTBOOK_COLS)
      .single();

    if (finalizeErr || !finalized) {
      throw new Error('Could not finalize textbook indexing metadata.');
    }

    return {
      textbook: toPublicSummary(finalized as DbTextbookRow),
      previewChunks: params.chunks.slice(0, 6).map((c) => ({
        chunkIndex: c.chunkIndex,
        pageNumber: c.pageNumber,
        content: c.content.slice(0, 400),
      })),
    };
  } catch (err) {
    // Cleanup orphaned Storage object & incomplete DB record on failure
    if (uploaded) {
      await supabase.storage.from('textbooks').remove([storagePath]).catch(() => {});
    }
    await supabase.from('textbooks').delete().eq('id', bookId).eq('user_id', uid);
    throw err;
  }
}

export async function reindexTextbookEmbeddings(
  supabase: SupabaseClient,
  uid: string,
  bookId: string,
  embedOptions?: Pick<BatchEmbedOptions, 'embedFn' | 'sleepFn' | 'jitterFn' | 'batchSize' | 'batchDelayMs'>,
): Promise<
  | {
      ok: true;
      textbook: PublicTextbookSummary;
      newlyEmbeddedCount: number;
      failedCount: number;
    }
  | { ok: false; status: 400 | 403 | 404 | 500; error: string }
> {
  const owned = await getOwnedTextbookOrError(supabase, bookId, uid);
  if (!owned.ok) return owned;

  const { data: missingRows, error: fetchErr } = await supabase
    .from('textbook_chunks')
    .select('id, chunk_index, content')
    .eq('textbook_id', owned.row.id)
    .eq('user_id', uid)
    .is('embedding', null)
    .order('chunk_index', { ascending: true });

  if (fetchErr) {
    return { ok: false, status: 500, error: 'Could not read chunks pending embedding.' };
  }

  const rows = missingRows ?? [];
  let newlyEmbeddedCount = 0;
  let failedCount = 0;
  let firstError: string | null = null;

  if (rows.length > 0) {
    const batch = await embedTextsInBatches(
      rows.map((r) => String(r.content ?? '')),
      {
        taskType: 'RETRIEVAL_DOCUMENT',
        title: owned.row.title,
        outputDimensionality: EMBEDDING_DIMENSION,
        batchSize: embedOptions?.batchSize ?? DEFAULT_EMBED_BATCH_SIZE,
        batchDelayMs: embedOptions?.batchDelayMs ?? DEFAULT_EMBED_BATCH_DELAY_MS,
        embedFn: embedOptions?.embedFn,
        sleepFn: embedOptions?.sleepFn,
        jitterFn: embedOptions?.jitterFn,
      },
    );
    firstError = batch.firstError;

    for (let i = 0; i < rows.length; i++) {
      const vec = batch.results[i]?.values;
      if (!vec) {
        failedCount += 1;
        continue;
      }
      const { error: updErr } = await supabase
        .from('textbook_chunks')
        .update({ embedding: toPgVectorLiteral(vec) })
        .eq('id', rows[i].id)
        .eq('textbook_id', owned.row.id)
        .eq('user_id', uid);
      if (updErr) {
        failedCount += 1;
        if (!firstError) firstError = 'Could not save generated chunk embedding.';
      } else {
        newlyEmbeddedCount += 1;
      }
    }
  }

  const [{ count: totalChunks }, { count: embeddedChunks }] = await Promise.all([
    supabase
      .from('textbook_chunks')
      .select('id', { count: 'exact', head: true })
      .eq('textbook_id', owned.row.id)
      .eq('user_id', uid),
    supabase
      .from('textbook_chunks')
      .select('id', { count: 'exact', head: true })
      .eq('textbook_id', owned.row.id)
      .eq('user_id', uid)
      .not('embedding', 'is', null),
  ]);

  const total = totalChunks ?? owned.row.chunk_count;
  const embedded = embeddedChunks ?? 0;
  const embeddingStatus: TextbookEmbeddingStatus =
    total === 0
      ? 'pending'
      : embedded >= total
        ? 'complete'
        : embedded > 0
          ? 'partial'
          : 'lexical_only';

  const { data: updated, error: updBookErr } = await supabase
    .from('textbooks')
    .update({
      chunk_count: total,
      embedded_chunk_count: embedded,
      embedding_status: embeddingStatus,
      error_message: failedCount > 0 && firstError ? firstError.slice(0, 300) : null,
    })
    .eq('id', owned.row.id)
    .eq('user_id', uid)
    .select(PUBLIC_TEXTBOOK_COLS)
    .single();

  if (updBookErr || !updated) {
    return { ok: false, status: 500, error: 'Could not update textbook indexing status.' };
  }

  return {
    ok: true,
    textbook: toPublicSummary(updated as DbTextbookRow),
    newlyEmbeddedCount,
    failedCount,
  };
}

export async function retrieveTextbookChunksFromDb(
  supabase: SupabaseClient,
  uid: string,
  bookId: string,
  queryText: string,
  mode: string,
  matchCount = 6,
): Promise<
  | {
      ok: true;
      textbook: PublicTextbookSummary;
      chunks: RetrievedTextbookChunk[];
      matchMethod: 'hybrid_pgvector' | 'lexical';
      embeddingWarning: string | null;
    }
  | { ok: false; status: 400 | 403 | 404 | 500; error: string }
> {
  const owned = await getOwnedTextbookOrError(supabase, bookId, uid);
  if (!owned.ok) return owned;

  // For summaries, retrieve ordered chunks across the chapter directly
  if (mode === 'summary') {
    const { data, error } = await supabase
      .from('textbook_chunks')
      .select('chunk_index, page_number, content, token_estimate')
      .eq('textbook_id', owned.row.id)
      .eq('user_id', uid)
      .order('chunk_index', { ascending: true })
      .limit(8);

    if (error) {
      return { ok: false, status: 500, error: 'Could not read textbook passages for summary.' };
    }

    return {
      ok: true,
      textbook: toPublicSummary(owned.row),
      chunks: (data ?? []).map((r) => ({
        chunkIndex: Number(r.chunk_index),
        pageNumber: typeof r.page_number === 'number' && r.page_number > 0 ? r.page_number : null,
        content: String(r.content ?? ''),
        tokenEstimate: Number(r.token_estimate ?? 0),
        semanticScore: 0,
        lexicalScore: 1,
        score: 1,
        matchMethod: 'lexical' as const,
      })),
      matchMethod: 'lexical',
      embeddingWarning: null,
    };
  }

  // Generate query embedding with explicit RETRIEVAL_QUERY taskType & 768 dimensions
  const queryEmbed = await embedTextDetailed(queryText, {
    taskType: 'RETRIEVAL_QUERY',
    outputDimensionality: EMBEDDING_DIMENSION,
    retries: 1,
  });

  const vectorParam = queryEmbed.values ? toPgVectorLiteral(queryEmbed.values) : null;
  const { data: rpcRows, error: rpcErr } = await supabase.rpc('match_textbook_chunks', {
    p_textbook_id: owned.row.id,
    p_user_id: uid,
    p_query_embedding: vectorParam,
    p_query_text: queryText,
    p_match_count: Math.max(1, Math.min(10, matchCount)),
    p_min_similarity: 0.25,
  });

  if (rpcErr) {
    return { ok: false, status: 500, error: 'Could not search indexed textbook passages.' };
  }

  const rows = Array.isArray(rpcRows) ? rpcRows : [];
  const matchMethod: 'hybrid_pgvector' | 'lexical' = vectorParam ? 'hybrid_pgvector' : 'lexical';

  return {
    ok: true,
    textbook: toPublicSummary(owned.row),
    chunks: rows.map((r) => ({
      chunkIndex: Number(r.chunk_index),
      pageNumber: typeof r.page_number === 'number' && r.page_number > 0 ? r.page_number : null,
      content: String(r.content ?? ''),
      tokenEstimate: Number(r.token_estimate ?? 0),
      semanticScore: Number.isFinite(Number(r.semantic_score)) ? Number(r.semantic_score) : 0,
      lexicalScore: Number.isFinite(Number(r.lexical_score)) ? Number(r.lexical_score) : 0,
      score: Number.isFinite(Number(r.combined_score)) ? Number(r.combined_score) : 0,
      matchMethod,
    })),
    matchMethod,
    embeddingWarning: queryEmbed.error,
  };
}
