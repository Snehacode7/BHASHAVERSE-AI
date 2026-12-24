-- =============================================================================
-- BHASHAVERSE AI — Phase 4: Textbook Intelligence & RAG
-- Migration 005: Additive metadata columns, single validated 10 MB cap,
--                HNSW pgvector index, hybrid retrieval RPC, and hardened
--                parent-ownership RLS on public.textbook_chunks.
--
-- Verified against Part A live pre-check:
--   - pgcrypto 1.3 (schema: extensions)
--   - vector 0.8.2 (schema: public) — HNSW supported
--   - public.textbook_chunks.embedding = vector(768), nullable
--   - public.textbooks rows = 0 (rows_over_10mb = 0)
--   - public.set_updated_at() exists
--   - Existing constraint textbooks_file_size_bytes_check allows <= 20 MB
--   - Storage bucket 'textbooks': public = false, file_size_limit = 20 MB
-- =============================================================================

BEGIN;

SET LOCAL search_path = public, extensions;

-- -----------------------------------------------------------------------------
-- 1. Ensure pgvector extension is available (no-op if already installed)
-- -----------------------------------------------------------------------------
CREATE EXTENSION IF NOT EXISTS vector;

-- -----------------------------------------------------------------------------
-- 2. Additive lifecycle & indexing metadata columns on public.textbooks
-- -----------------------------------------------------------------------------
ALTER TABLE public.textbooks
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'ready'
    CONSTRAINT chk_textbooks_status
    CHECK (status IN ('processing', 'ready', 'failed'));

ALTER TABLE public.textbooks
  ADD COLUMN IF NOT EXISTS embedding_status TEXT NOT NULL DEFAULT 'pending'
    CONSTRAINT chk_textbooks_embedding_status
    CHECK (embedding_status IN ('pending', 'complete', 'partial', 'lexical_only', 'failed'));

ALTER TABLE public.textbooks
  ADD COLUMN IF NOT EXISTS chunk_count INTEGER NOT NULL DEFAULT 0
    CONSTRAINT chk_textbooks_chunk_count
    CHECK (chunk_count >= 0);

ALTER TABLE public.textbooks
  ADD COLUMN IF NOT EXISTS embedded_chunk_count INTEGER NOT NULL DEFAULT 0
    CONSTRAINT chk_textbooks_embedded_chunk_count
    CHECK (embedded_chunk_count >= 0);

ALTER TABLE public.textbooks
  ADD COLUMN IF NOT EXISTS extraction_method TEXT
    CONSTRAINT chk_textbooks_extraction_method
    CHECK (
      extraction_method IS NULL
      OR extraction_method IN ('pdf_parse', 'gemini_ocr', 'plain_text', 'pasted_text')
    );

ALTER TABLE public.textbooks
  ADD COLUMN IF NOT EXISTS error_message TEXT
    CONSTRAINT chk_textbooks_error_message
    CHECK (error_message IS NULL OR char_length(error_message) <= 300);

ALTER TABLE public.textbooks
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

-- Backfill chunk counts only for any existing rows that still have chunk_count = 0
UPDATE public.textbooks t
SET
  chunk_count = stats.total_chunks,
  embedded_chunk_count = stats.embedded_chunks,
  embedding_status = CASE
    WHEN stats.total_chunks = 0 THEN 'pending'
    WHEN stats.embedded_chunks = stats.total_chunks THEN 'complete'
    WHEN stats.embedded_chunks > 0 THEN 'partial'
    ELSE 'pending'
  END
FROM (
  SELECT
    textbook_id,
    COUNT(*)::INTEGER AS total_chunks,
    COUNT(embedding)::INTEGER AS embedded_chunks
  FROM public.textbook_chunks
  GROUP BY textbook_id
) stats
WHERE t.id = stats.textbook_id
  AND t.chunk_count = 0;

-- Keep updated_at maintained automatically via existing public.set_updated_at()
DROP TRIGGER IF EXISTS trg_textbooks_updated_at ON public.textbooks;
CREATE TRIGGER trg_textbooks_updated_at
  BEFORE UPDATE ON public.textbooks
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 3. Replace legacy 20 MB constraint with a single validated 10 MB constraint
--    (10,485,760 bytes) — no redundant or contradictory CHECK constraints.
-- -----------------------------------------------------------------------------
DO $$
DECLARE
  v_over_limit BIGINT;
BEGIN
  SELECT COUNT(*) INTO v_over_limit
  FROM public.textbooks
  WHERE file_size_bytes > 10485760;

  IF v_over_limit > 0 THEN
    RAISE EXCEPTION 'Cannot enforce 10 MB limit: % existing textbook row(s) exceed 10485760 bytes.', v_over_limit;
  END IF;

  -- Remove any prior draft constraint name and the legacy 20 MB constraint
  ALTER TABLE public.textbooks DROP CONSTRAINT IF EXISTS chk_textbooks_max_10mb;
  ALTER TABLE public.textbooks DROP CONSTRAINT IF EXISTS textbooks_file_size_bytes_check;

  ALTER TABLE public.textbooks
    ADD CONSTRAINT textbooks_file_size_bytes_check
    CHECK (file_size_bytes > 0 AND file_size_bytes <= 10485760);
END;
$$;

-- Align private Supabase Storage bucket limit to 10 MB
UPDATE storage.buckets
SET
  public = false,
  file_size_limit = 10485760,
  allowed_mime_types = ARRAY['application/pdf', 'text/plain']
WHERE id = 'textbooks';

-- -----------------------------------------------------------------------------
-- 4. Indexes for pgvector semantic retrieval and pending-embedding backfill
--    (vector 0.8.2 supports HNSW cleanly even on empty tables.)
-- -----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_textbook_chunks_embedding_hnsw
  ON public.textbook_chunks
  USING hnsw (embedding vector_cosine_ops)
  WITH (m = 16, ef_construction = 64)
  WHERE embedding IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_textbook_chunks_missing_embedding
  ON public.textbook_chunks (textbook_id, chunk_index)
  WHERE embedding IS NULL;

-- -----------------------------------------------------------------------------
-- 5. Hybrid semantic + lexical retrieval RPC (backend service_role only)
--    Enforces BOTH chunk.user_id = p_user_id AND parent textbook ownership.
--    Falls back to lexical ranking when p_query_embedding is NULL.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.match_textbook_chunks(
  p_textbook_id UUID,
  p_user_id UUID,
  p_query_embedding vector(768),
  p_query_text TEXT,
  p_match_count INTEGER DEFAULT 6,
  p_min_similarity DOUBLE PRECISION DEFAULT 0.25
)
RETURNS TABLE (
  id UUID,
  chunk_index INTEGER,
  page_number INTEGER,
  content TEXT,
  token_estimate INTEGER,
  semantic_score DOUBLE PRECISION,
  lexical_score DOUBLE PRECISION,
  combined_score DOUBLE PRECISION
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public, extensions
AS $$
  WITH query_info AS (
    SELECT
      NULLIF(btrim(COALESCE(p_query_text, '')), '') AS clean_query,
      plainto_tsquery('simple', NULLIF(btrim(COALESCE(p_query_text, '')), '')) AS tsq,
      LEAST(GREATEST(COALESCE(p_match_count, 6), 1), 20) AS max_rows,
      GREATEST(COALESCE(p_min_similarity, 0.25), 0.0) AS min_sim
  ),
  scored AS (
    SELECT
      c.id,
      c.chunk_index,
      c.page_number,
      c.content,
      c.token_estimate,
      CASE
        WHEN p_query_embedding IS NOT NULL AND c.embedding IS NOT NULL
          THEN GREATEST(0.0, 1.0 - (c.embedding <=> p_query_embedding))::DOUBLE PRECISION
        ELSE 0.0::DOUBLE PRECISION
      END AS semantic_score,
      CASE
        WHEN qi.tsq IS NOT NULL
          THEN COALESCE(ts_rank_cd(to_tsvector('simple', c.content), qi.tsq), 0.0)::DOUBLE PRECISION
        ELSE 0.0::DOUBLE PRECISION
      END AS raw_lexical,
      qi.max_rows,
      qi.min_sim
    FROM public.textbook_chunks c
    CROSS JOIN query_info qi
    WHERE c.textbook_id = p_textbook_id
      AND c.user_id = p_user_id
      AND EXISTS (
        SELECT 1
        FROM public.textbooks t
        WHERE t.id = c.textbook_id
          AND t.user_id = p_user_id
      )
  ),
  normalized AS (
    SELECT
      s.id,
      s.chunk_index,
      s.page_number,
      s.content,
      s.token_estimate,
      s.semantic_score,
      (s.raw_lexical / (s.raw_lexical + 1.0))::DOUBLE PRECISION AS lexical_score,
      CASE
        WHEN p_query_embedding IS NOT NULL
          THEN (s.semantic_score * 0.75 + (s.raw_lexical / (s.raw_lexical + 1.0)) * 0.25)::DOUBLE PRECISION
        ELSE (s.raw_lexical / (s.raw_lexical + 1.0))::DOUBLE PRECISION
      END AS combined_score,
      s.raw_lexical,
      s.max_rows,
      s.min_sim
    FROM scored s
  )
  SELECT
    n.id,
    n.chunk_index,
    n.page_number,
    n.content,
    n.token_estimate,
    n.semantic_score,
    n.lexical_score,
    n.combined_score
  FROM normalized n
  WHERE (
    (p_query_embedding IS NOT NULL AND (n.semantic_score >= n.min_sim OR n.raw_lexical > 0))
    OR (p_query_embedding IS NULL AND n.raw_lexical > 0)
  )
  ORDER BY n.combined_score DESC, n.chunk_index ASC
  LIMIT (SELECT max_rows FROM query_info);
$$;

-- Restrict RPC execution strictly to backend service_role
REVOKE ALL ON FUNCTION public.match_textbook_chunks(UUID, UUID, vector, TEXT, INTEGER, DOUBLE PRECISION)
  FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.match_textbook_chunks(UUID, UUID, vector, TEXT, INTEGER, DOUBLE PRECISION)
  TO service_role;

-- -----------------------------------------------------------------------------
-- 6. Harden RLS on public.textbook_chunks (parent-ownership check)
--    Non-recursive: public.textbooks policy checks auth.uid() = user_id only.
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS "textbook_chunks_all_own" ON public.textbook_chunks;
CREATE POLICY "textbook_chunks_all_own" ON public.textbook_chunks
  FOR ALL
  USING (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1
      FROM public.textbooks t
      WHERE t.id = textbook_chunks.textbook_id
        AND t.user_id = auth.uid()
    )
  )
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1
      FROM public.textbooks t
      WHERE t.id = textbook_chunks.textbook_id
        AND t.user_id = auth.uid()
    )
  );

COMMIT;
