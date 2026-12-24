-- =============================================================================
-- BHASHAVERSE AI — Normalized PostgreSQL Schema (Supabase)
-- Migration 001: Core tables, keys, constraints, indexes, and triggers
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS vector;

-- -----------------------------------------------------------------------------
-- 1. Supported Languages
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.languages (
  code            TEXT PRIMARY KEY,
  name            TEXT NOT NULL UNIQUE,
  native_name     TEXT NOT NULL,
  script          TEXT NOT NULL,
  bcp47_tag       TEXT NOT NULL,
  region_note     TEXT,
  support_tier    TEXT NOT NULL DEFAULT 'standard'
                  CHECK (support_tier IN ('core', 'standard', 'experimental')),
  is_active       BOOLEAN NOT NULL DEFAULT TRUE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- -----------------------------------------------------------------------------
-- 2. Student Profiles (1:1 with Supabase auth.users)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
  id                  UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name        TEXT NOT NULL CHECK (char_length(display_name) BETWEEN 1 AND 80),
  grade_level         TEXT NOT NULL DEFAULT 'Class 9'
                      CHECK (grade_level IN (
                        'Class 6', 'Class 7', 'Class 8', 'Class 9',
                        'Class 10', 'Class 11', 'Class 12', 'Independent'
                      )),
  learning_goal       TEXT CHECK (char_length(learning_goal) <= 240),
  primary_language    TEXT NOT NULL DEFAULT 'en' REFERENCES public.languages(code),
  bridge_language     TEXT DEFAULT 'en' REFERENCES public.languages(code),
  voice_enabled       BOOLEAN NOT NULL DEFAULT TRUE,
  reduced_motion      BOOLEAN NOT NULL DEFAULT FALSE,
  onboarding_done     BOOLEAN NOT NULL DEFAULT FALSE,
  total_xp            INTEGER NOT NULL DEFAULT 0 CHECK (total_xp >= 0),
  current_streak      INTEGER NOT NULL DEFAULT 0 CHECK (current_streak >= 0),
  longest_streak      INTEGER NOT NULL DEFAULT 0 CHECK (longest_streak >= 0),
  last_active_date    DATE,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_profiles_primary_language ON public.profiles(primary_language);

-- -----------------------------------------------------------------------------
-- 3. Subjects, Topics & Prerequisite Graph
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.subjects (
  id              TEXT PRIMARY KEY,
  slug            TEXT NOT NULL UNIQUE,
  name            TEXT NOT NULL,
  world_title     TEXT NOT NULL,
  description     TEXT NOT NULL,
  accent_hex      TEXT NOT NULL CHECK (accent_hex ~ '^#[0-9A-Fa-f]{6}$'),
  sort_order      SMALLINT NOT NULL DEFAULT 0,
  is_published    BOOLEAN NOT NULL DEFAULT TRUE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.topics (
  id                  TEXT PRIMARY KEY,
  subject_id          TEXT NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
  slug                TEXT NOT NULL,
  title               TEXT NOT NULL,
  summary             TEXT NOT NULL,
  difficulty          TEXT NOT NULL DEFAULT 'foundational'
                      CHECK (difficulty IN ('foundational', 'intermediate', 'advanced')),
  recommended_grade   TEXT NOT NULL DEFAULT 'Class 9',
  estimated_minutes   SMALLINT NOT NULL DEFAULT 15 CHECK (estimated_minutes BETWEEN 1 AND 240),
  visualization_key   TEXT,
  sort_order          SMALLINT NOT NULL DEFAULT 0,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (subject_id, slug)
);

CREATE INDEX IF NOT EXISTS idx_topics_subject ON public.topics(subject_id, sort_order);

CREATE TABLE IF NOT EXISTS public.topic_prerequisites (
  topic_id            TEXT NOT NULL REFERENCES public.topics(id) ON DELETE CASCADE,
  prerequisite_id     TEXT NOT NULL REFERENCES public.topics(id) ON DELETE CASCADE,
  PRIMARY KEY (topic_id, prerequisite_id),
  CHECK (topic_id <> prerequisite_id)
);

-- -----------------------------------------------------------------------------
-- 4. Lessons & Per-Student Progress
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.lessons (
  id              TEXT PRIMARY KEY,
  topic_id        TEXT NOT NULL REFERENCES public.topics(id) ON DELETE CASCADE,
  title           TEXT NOT NULL,
  overview        TEXT NOT NULL,
  content_blocks  JSONB NOT NULL DEFAULT '[]'::jsonb,
  key_terms       JSONB NOT NULL DEFAULT '[]'::jsonb,
  xp_reward       SMALLINT NOT NULL DEFAULT 50 CHECK (xp_reward >= 0),
  sort_order      SMALLINT NOT NULL DEFAULT 0,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_lessons_topic ON public.lessons(topic_id, sort_order);

CREATE TABLE IF NOT EXISTS public.lesson_progress (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id             UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  lesson_id           TEXT NOT NULL REFERENCES public.lessons(id) ON DELETE CASCADE,
  topic_id            TEXT NOT NULL REFERENCES public.topics(id) ON DELETE CASCADE,
  status              TEXT NOT NULL DEFAULT 'in_progress'
                      CHECK (status IN ('unassessed', 'in_progress', 'completed')),
  completion_percent  SMALLINT NOT NULL DEFAULT 0 CHECK (completion_percent BETWEEN 0 AND 100),
  time_spent_seconds  INTEGER NOT NULL DEFAULT 0 CHECK (time_spent_seconds >= 0),
  completed_at        TIMESTAMPTZ,
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, lesson_id)
);

CREATE INDEX IF NOT EXISTS idx_lesson_progress_user ON public.lesson_progress(user_id, updated_at DESC);

-- -----------------------------------------------------------------------------
-- 5. AI Mentor Conversations (Bhasha Bot)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ai_sessions (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  subject_id      TEXT REFERENCES public.subjects(id) ON DELETE SET NULL,
  topic_id        TEXT REFERENCES public.topics(id) ON DELETE SET NULL,
  title           TEXT NOT NULL DEFAULT 'Learning Conversation' CHECK (char_length(title) <= 120),
  language_code   TEXT NOT NULL DEFAULT 'en' REFERENCES public.languages(code),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ai_sessions_user ON public.ai_sessions(user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS public.ai_messages (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id          UUID NOT NULL REFERENCES public.ai_sessions(id) ON DELETE CASCADE,
  user_id             UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role                TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
  content             TEXT NOT NULL CHECK (char_length(content) <= 12000),
  detected_language   TEXT REFERENCES public.languages(code),
  mascot_state        TEXT CHECK (mascot_state IN (
                        'idle', 'speaking', 'thinking', 'listening', 'celebrating', 'encouraging'
                      )),
  key_terms           JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ai_messages_session ON public.ai_messages(session_id, created_at ASC);

-- -----------------------------------------------------------------------------
-- 6. Knowledge Assessments, MindTrace & BlindSpot Diagnostics
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.assessments (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id             UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  subject_id          TEXT NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
  topic_id            TEXT NOT NULL REFERENCES public.topics(id) ON DELETE CASCADE,
  language_code       TEXT NOT NULL DEFAULT 'en' REFERENCES public.languages(code),
  total_questions     SMALLINT NOT NULL CHECK (total_questions BETWEEN 1 AND 30),
  correct_answers     SMALLINT NOT NULL CHECK (correct_answers >= 0 AND correct_answers <= total_questions),
  score_percent       NUMERIC(5,2) NOT NULL CHECK (score_percent BETWEEN 0 AND 100),
  knowledge_state     TEXT NOT NULL DEFAULT 'assessed'
                      CHECK (knowledge_state IN ('assessed', 'inferred_need', 'unassessed')),
  completed_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_assessments_user_topic ON public.assessments(user_id, topic_id, completed_at DESC);

CREATE TABLE IF NOT EXISTS public.assessment_responses (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  assessment_id       UUID NOT NULL REFERENCES public.assessments(id) ON DELETE CASCADE,
  user_id             UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  concept_label       TEXT NOT NULL,
  question_text       TEXT NOT NULL,
  student_answer      TEXT NOT NULL,
  correct_answer      TEXT NOT NULL,
  is_correct          BOOLEAN NOT NULL,
  reasoning_note      TEXT,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_assessment_responses_assessment ON public.assessment_responses(assessment_id);

CREATE TABLE IF NOT EXISTS public.mindtrace_diagnostics (
  id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id                 UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  assessment_id           UUID REFERENCES public.assessments(id) ON DELETE SET NULL,
  topic_id                TEXT NOT NULL REFERENCES public.topics(id) ON DELETE CASCADE,
  understanding_summary   TEXT NOT NULL,
  demonstrated_strengths  JSONB NOT NULL DEFAULT '[]'::jsonb,
  inferred_needs          JSONB NOT NULL DEFAULT '[]'::jsonb,
  next_recommended_topic  TEXT REFERENCES public.topics(id) ON DELETE SET NULL,
  evidence_type           TEXT NOT NULL DEFAULT 'assessed'
                          CHECK (evidence_type IN ('assessed', 'inferred_need')),
  created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.blind_spots (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id             UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  topic_id            TEXT NOT NULL REFERENCES public.topics(id) ON DELETE CASCADE,
  concept_name        TEXT NOT NULL,
  severity            TEXT NOT NULL CHECK (severity IN ('low', 'moderate', 'high')),
  evidence_note       TEXT NOT NULL,
  is_resolved         BOOLEAN NOT NULL DEFAULT FALSE,
  detected_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at         TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_blind_spots_user_active ON public.blind_spots(user_id, is_resolved, detected_at DESC);

-- -----------------------------------------------------------------------------
-- 7. Textbook Intelligence (Supabase Storage + RAG Chunks)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.textbooks (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id             UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title               TEXT NOT NULL CHECK (char_length(title) BETWEEN 1 AND 180),
  file_name           TEXT NOT NULL,
  storage_path        TEXT NOT NULL,
  mime_type           TEXT NOT NULL DEFAULT 'application/pdf',
  file_size_bytes     BIGINT NOT NULL CHECK (file_size_bytes > 0 AND file_size_bytes <= 20971520),
  page_count          INTEGER CHECK (page_count IS NULL OR page_count > 0),
  subject_id          TEXT REFERENCES public.subjects(id) ON DELETE SET NULL,
  language_code       TEXT REFERENCES public.languages(code),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_textbooks_user ON public.textbooks(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.textbook_chunks (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  textbook_id     UUID NOT NULL REFERENCES public.textbooks(id) ON DELETE CASCADE,
  user_id         UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  chunk_index     INTEGER NOT NULL CHECK (chunk_index >= 0),
  page_number     INTEGER CHECK (page_number IS NULL OR page_number > 0),
  content         TEXT NOT NULL,
  token_estimate  INTEGER NOT NULL DEFAULT 0,
  embedding       vector(768),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (textbook_id, chunk_index)
);

CREATE INDEX IF NOT EXISTS idx_textbook_chunks_book ON public.textbook_chunks(textbook_id, chunk_index);
CREATE INDEX IF NOT EXISTS idx_textbook_chunks_search
  ON public.textbook_chunks USING GIN (to_tsvector('simple', content));

-- -----------------------------------------------------------------------------
-- 8. Gamification: Achievements, Learning Missions & XP Ledger
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.achievements (
  id              TEXT PRIMARY KEY,
  title           TEXT NOT NULL,
  description     TEXT NOT NULL,
  criteria_type   TEXT NOT NULL,
  criteria_value  INTEGER NOT NULL CHECK (criteria_value > 0),
  xp_bonus        INTEGER NOT NULL DEFAULT 50 CHECK (xp_bonus >= 0),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.user_achievements (
  user_id         UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  achievement_id  TEXT NOT NULL REFERENCES public.achievements(id) ON DELETE CASCADE,
  unlocked_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, achievement_id)
);

CREATE TABLE IF NOT EXISTS public.learning_missions (
  id              TEXT PRIMARY KEY,
  title           TEXT NOT NULL,
  description     TEXT NOT NULL,
  subject_id      TEXT REFERENCES public.subjects(id) ON DELETE SET NULL,
  target_count    INTEGER NOT NULL DEFAULT 1 CHECK (target_count > 0),
  xp_reward       INTEGER NOT NULL DEFAULT 100 CHECK (xp_reward >= 0),
  mission_type    TEXT NOT NULL CHECK (mission_type IN ('lesson', 'assessment', 'mentor', 'visualization', 'textbook')),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.user_missions (
  user_id         UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  mission_id      TEXT NOT NULL REFERENCES public.learning_missions(id) ON DELETE CASCADE,
  progress_count  INTEGER NOT NULL DEFAULT 0 CHECK (progress_count >= 0),
  is_completed    BOOLEAN NOT NULL DEFAULT FALSE,
  completed_at    TIMESTAMPTZ,
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, mission_id)
);

CREATE TABLE IF NOT EXISTS public.xp_events (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  event_type      TEXT NOT NULL,
  reference_id    TEXT,
  xp_amount       INTEGER NOT NULL CHECK (xp_amount > 0 AND xp_amount <= 1000),
  description     TEXT NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_xp_events_user ON public.xp_events(user_id, created_at DESC);

-- -----------------------------------------------------------------------------
-- 9. Triggers: updated_at & Automatic Profile Creation
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_lesson_progress_updated_at ON public.lesson_progress;
CREATE TRIGGER trg_lesson_progress_updated_at
  BEFORE UPDATE ON public.lesson_progress
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_ai_sessions_updated_at ON public.ai_sessions;
CREATE TRIGGER trg_ai_sessions_updated_at
  BEFORE UPDATE ON public.ai_sessions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, display_name, primary_language)
  VALUES (
    NEW.id,
    COALESCE(NULLIF(NEW.raw_user_meta_data ->> 'display_name', ''), split_part(NEW.email, '@', 1), 'Learner'),
    'en'
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();
