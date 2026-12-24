import { EMBEDDING_DIMENSION, cosineSimilarity, embedText } from './gemini.ts';

export const MAX_TEXTBOOK_BYTES = 10 * 1024 * 1024; // 10,485,760 bytes — matches DB CHECK and Storage bucket
export const MAX_TEXTBOOK_CHUNKS = 120;
export const MAX_RAW_TEXT_CHARS = 150_000;
export const ALLOWED_TEXTBOOK_MIME_TYPES = new Set(['application/pdf', 'text/plain']);

export interface TextbookChunk {
  chunkIndex: number;
  pageNumber: number | null;
  content: string;
  tokenEstimate: number;
  embedding?: number[] | null;
}

export interface RetrievedTextbookChunk extends TextbookChunk {
  score: number;
  semanticScore: number;
  lexicalScore: number;
  matchMethod: 'hybrid_pgvector' | 'semantic' | 'lexical';
}

export interface ExtractedDocument {
  pageCount: number | null;
  chunks: TextbookChunk[];
  rawCharCount: number;
}

export interface TextbookCitation {
  pageNumber: number | null;
  excerpt: string;
}

function estimateTokens(text: string): number {
  return Math.ceil(text.trim().split(/\s+/).filter(Boolean).length * 1.3);
}

export function sanitizeFileName(rawName: unknown, fallbackExt: '.pdf' | '.txt' = '.txt'): string {
  const base = typeof rawName === 'string' ? rawName : '';
  // Strip directories and control chars
  const leaf = base.split(/[/\\]/).pop() ?? '';
  const cleaned = leaf
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .replace(/[^A-Za-z0-9._ -]/g, '_')
    .replace(/\.{2,}/g, '.')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) return `chapter${fallbackExt}`;
  const lower = cleaned.toLowerCase();
  const hasAllowedExt = lower.endsWith('.pdf') || lower.endsWith('.txt');
  const withExt = hasAllowedExt ? cleaned : `${cleaned}${fallbackExt}`;
  if (withExt.length <= 120) return withExt;
  const ext = withExt.slice(-4);
  return `${withExt.slice(0, 116).trim()}${ext}`;
}

export function isValidPdfBuffer(buffer: Buffer): boolean {
  return buffer.length >= 5 && buffer.subarray(0, 5).toString('ascii') === '%PDF-';
}

export function validateTextbookUpload(params: {
  fileName: unknown;
  mimeType: unknown;
  buffer: Buffer;
}): { ok: true; fileName: string; mimeType: 'application/pdf' | 'text/plain'; ext: '.pdf' | '.txt' } | { ok: false; status: number; error: string } {
  if (params.buffer.length === 0) {
    return { ok: false, status: 400, error: 'Uploaded file is empty.' };
  }
  if (params.buffer.length > MAX_TEXTBOOK_BYTES) {
    return { ok: false, status: 400, error: 'File exceeds the 10 MB upload limit.' };
  }

  const rawName = typeof params.fileName === 'string' ? params.fileName.toLowerCase().trim() : '';
  const rawMime = typeof params.mimeType === 'string' ? params.mimeType.toLowerCase().trim() : '';

  const extMatch = rawName.match(/\.([a-z0-9]+)$/);
  const explicitExt = extMatch ? `.${extMatch[1]}` : '';
  const hasUnsupportedExt = Boolean(explicitExt && explicitExt !== '.pdf' && explicitExt !== '.txt');

  if (hasUnsupportedExt && !ALLOWED_TEXTBOOK_MIME_TYPES.has(rawMime)) {
    return { ok: false, status: 415, error: 'Only PDF and plain-text (.txt) textbook files are supported.' };
  }

  const isPdf = rawMime === 'application/pdf' || explicitExt === '.pdf';
  const isTxt = rawMime === 'text/plain' || explicitExt === '.txt' || (!isPdf && rawMime === '' && !hasUnsupportedExt);

  if (rawMime && !ALLOWED_TEXTBOOK_MIME_TYPES.has(rawMime)) {
    return { ok: false, status: 415, error: 'Only PDF and plain-text (.txt) textbook files are supported.' };
  }

  if (isPdf) {
    if (!isValidPdfBuffer(params.buffer)) {
      return { ok: false, status: 400, error: 'Invalid PDF file header. Please upload a valid PDF document.' };
    }
    return {
      ok: true,
      fileName: sanitizeFileName(params.fileName, '.pdf').replace(/\.txt$/i, '.pdf'),
      mimeType: 'application/pdf',
      ext: '.pdf',
    };
  }

  if (!isTxt) {
    return { ok: false, status: 415, error: 'Only PDF and plain-text (.txt) textbook files are supported.' };
  }

  return {
    ok: true,
    fileName: sanitizeFileName(params.fileName, '.txt').replace(/\.pdf$/i, '.txt'),
    mimeType: 'text/plain',
    ext: '.txt',
  };
}

export function chunkPages(
  pages: Array<{ pageNumber: number | null; text: string }>,
  maxChars = 900,
  overlapChars = 120,
): TextbookChunk[] {
  const chunks: TextbookChunk[] = [];
  let idx = 0;

  for (const page of pages) {
    if (chunks.length >= MAX_TEXTBOOK_CHUNKS) break;
    const cleaned = page.text.replace(/\r\n/g, '\n').replace(/[ \t]+/g, ' ').trim();
    if (!cleaned) continue;

    if (cleaned.length <= maxChars) {
      chunks.push({
        chunkIndex: idx++,
        pageNumber: typeof page.pageNumber === 'number' && page.pageNumber > 0 ? Math.floor(page.pageNumber) : null,
        content: cleaned,
        tokenEstimate: estimateTokens(cleaned),
      });
      continue;
    }

    let start = 0;
    while (start < cleaned.length && chunks.length < MAX_TEXTBOOK_CHUNKS) {
      let end = Math.min(start + maxChars, cleaned.length);
      if (end < cleaned.length) {
        const paraBreak = cleaned.lastIndexOf('\n\n', end);
        const sentenceBreak = cleaned.lastIndexOf('. ', end);
        if (paraBreak > start + maxChars * 0.5) {
          end = paraBreak;
        } else if (sentenceBreak > start + maxChars * 0.5) {
          end = sentenceBreak + 1;
        }
      }
      const slice = cleaned.slice(start, end).trim();
      if (slice.length > 20) {
        chunks.push({
          chunkIndex: idx++,
          pageNumber: typeof page.pageNumber === 'number' && page.pageNumber > 0 ? Math.floor(page.pageNumber) : null,
          content: slice,
          tokenEstimate: estimateTokens(slice),
        });
      }
      if (end >= cleaned.length) break;
      start = Math.max(end - overlapChars, start + 1);
    }
  }

  return chunks;
}

/**
 * Extracts page-wise text using pdf-parse v2's PDFParse class API.
 * Always cleans up parser resources via destroy().
 */
export async function extractPdfBuffer(buffer: Buffer): Promise<ExtractedDocument> {
  if (!isValidPdfBuffer(buffer)) {
    throw new Error('Invalid PDF header.');
  }

  const { PDFParse } = await import('pdf-parse');
  const parser = new PDFParse({ data: buffer });
  try {
    const result = await parser.getText();
    const rawPages: Array<{ pageNumber: number | null; text: string }> =
      Array.isArray(result.pages) && result.pages.length > 0
        ? result.pages.map((p) => ({
            pageNumber: typeof p.num === 'number' && p.num > 0 ? p.num : null,
            text: String(p.text ?? ''),
          }))
        : [
            {
              pageNumber: result.total === 1 ? 1 : null,
              text: String(result.text ?? ''),
            },
          ];

    const pageCount =
      typeof result.total === 'number' && result.total > 0
        ? result.total
        : rawPages.length > 0
          ? rawPages.length
          : null;

    const rawCharCount = rawPages.reduce((sum, p) => sum + p.text.replace(/\s+/g, '').length, 0);
    const chunks = chunkPages(rawPages);

    return {
      pageCount,
      chunks,
      rawCharCount,
    };
  } finally {
    await parser.destroy().catch(() => {});
  }
}

export function parseOcrExtractedText(ocrText: string): ExtractedDocument {
  const trimmed = ocrText.trim();
  if (!trimmed) {
    return { pageCount: null, chunks: [], rawCharCount: 0 };
  }

  const segments = trimmed.split(/\[PAGE\s+(\d+)\]/i);
  if (segments.length > 2) {
    const pages: Array<{ pageNumber: number | null; text: string }> = [];
    for (let i = 1; i < segments.length; i += 2) {
      const pageNum = Number(segments[i]);
      const text = (segments[i + 1] ?? '').trim();
      if (text) {
        pages.push({
          pageNumber: Number.isInteger(pageNum) && pageNum > 0 ? pageNum : null,
          text,
        });
      }
    }
    const chunks = chunkPages(pages);
    return {
      pageCount: pages.length > 0 ? pages.length : null,
      chunks,
      rawCharCount: pages.reduce((sum, p) => sum + p.text.length, 0),
    };
  }

  const chunks = chunkPages([{ pageNumber: null, text: trimmed }]);
  return {
    pageCount: null,
    chunks,
    rawCharCount: trimmed.length,
  };
}

export function toPgVectorLiteral(values: number[]): string {
  if (values.length !== EMBEDDING_DIMENSION) {
    throw new Error(`Expected ${EMBEDDING_DIMENSION}-dim vector, got ${values.length}.`);
  }
  for (const n of values) {
    if (typeof n !== 'number' || !Number.isFinite(n)) {
      throw new Error('Vector contains non-finite value.');
    }
  }
  return `[${values.join(',')}]`;
}

/**
 * Post-validates model citations strictly against the actually retrieved chunks.
 * Drops any citation claiming a page number that was never retrieved.
 */
export function validateCitations(
  rawCitations: unknown,
  retrievedChunks: Array<{ pageNumber: number | null; content: string }>,
): TextbookCitation[] {
  if (!Array.isArray(rawCitations) || retrievedChunks.length === 0) return [];

  const validPages = new Set<number>();
  let hasUnnumberedChunk = false;
  for (const ch of retrievedChunks) {
    if (typeof ch.pageNumber === 'number' && ch.pageNumber > 0) {
      validPages.add(ch.pageNumber);
    } else {
      hasUnnumberedChunk = true;
    }
  }

  const verified: TextbookCitation[] = [];
  for (const item of rawCitations) {
    if (verified.length >= 6) break;
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const excerpt = typeof rec.excerpt === 'string' ? rec.excerpt.trim().slice(0, 360) : '';
    if (!excerpt) continue;

    if (rec.pageNumber === null || rec.pageNumber === undefined) {
      if (!hasUnnumberedChunk && validPages.size > 0) continue;
      verified.push({ pageNumber: null, excerpt });
      continue;
    }

    if (typeof rec.pageNumber === 'number' && Number.isInteger(rec.pageNumber) && validPages.has(rec.pageNumber)) {
      verified.push({ pageNumber: rec.pageNumber, excerpt });
    }
  }

  return verified;
}

export function hasSufficientEvidence(
  retrieved: RetrievedTextbookChunk[],
  mode: string,
): boolean {
  if (retrieved.length === 0) return false;
  if (mode === 'summary') return true;
  const top = retrieved[0];
  if (top.matchMethod === 'hybrid_pgvector' || top.matchMethod === 'semantic') {
    return top.semanticScore >= 0.30 || top.lexicalScore >= 0.12 || top.score >= 0.28;
  }
  return top.lexicalScore >= 0.12 || top.score >= 0.12;
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2);
}

/**
 * In-memory hybrid semantic + lexical retrieval for ephemeral guest textbooks.
 */
export async function retrieveRelevantChunks(
  chunks: TextbookChunk[],
  query: string,
  topK = 4,
): Promise<RetrievedTextbookChunk[]> {
  if (chunks.length === 0) return [];

  const queryTerms = tokenize(query);
  const queryVec = await embedText(query, {
    taskType: 'RETRIEVAL_QUERY',
    outputDimensionality: EMBEDDING_DIMENSION,
    retries: 1,
  });

  const scored: RetrievedTextbookChunk[] = chunks.map((chunk) => {
    const chunkTerms = tokenize(chunk.content);
    const termFreq = new Map<string, number>();
    for (const t of chunkTerms) {
      termFreq.set(t, (termFreq.get(t) ?? 0) + 1);
    }

    let lexicalHits = 0;
    for (const qt of queryTerms) {
      const count = termFreq.get(qt) ?? 0;
      if (count > 0) lexicalHits += 1 + Math.log(count);
    }
    const lexicalScore = queryTerms.length > 0 ? Math.min(1, lexicalHits / (queryTerms.length + 1)) : 0;

    if (queryVec && chunk.embedding && chunk.embedding.length === queryVec.length) {
      const semScore = Math.max(0, cosineSimilarity(queryVec, chunk.embedding));
      return {
        ...chunk,
        semanticScore: Number(semScore.toFixed(4)),
        lexicalScore: Number(lexicalScore.toFixed(4)),
        score: Number((semScore * 0.75 + lexicalScore * 0.25).toFixed(4)),
        matchMethod: 'semantic' as const,
      };
    }

    return {
      ...chunk,
      semanticScore: 0,
      lexicalScore: Number(lexicalScore.toFixed(4)),
      score: Number(lexicalScore.toFixed(4)),
      matchMethod: 'lexical' as const,
    };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored
    .filter((c) => (c.matchMethod === 'semantic' ? c.semanticScore >= 0.25 || c.lexicalScore > 0 : c.lexicalScore > 0.08))
    .slice(0, topK);
}
