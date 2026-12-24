-- =============================================================================
-- BHASHAVERSE AI — Least-Privilege PostgreSQL Schema & Table Grants
-- Migration 003: Idempotent table and column grants for existing schema
-- Fixes HTTP 403 / SQLSTATE 42501 (permission denied for table) without
-- disabling Row Level Security (RLS) or granting blanket privileges.
--
-- Schema audit notes (against 001_initial_schema.sql & 002_rls_policies.sql):
--   - 20 tables exist in public (7 catalog, 13 user-scoped).
--   - 0 sequences exist in public (all PKs are TEXT, composite, or UUID via
--     gen_random_uuid()), so no sequence grants are issued.
--   - No blanket ALL TABLES or ALTER DEFAULT PRIVILEGES grants are issued.
-- =============================================================================

BEGIN;

-- 1. Allow API roles to resolve objects in the public schema
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

-- 2. Reset grants on all 20 known tables so re-running this migration is
--    idempotent and strips any prior overly broad privileges (e.g. TRUNCATE,
--    REFERENCES, TRIGGER, or full-column UPDATE on public.profiles).
REVOKE ALL ON TABLE
  public.languages,
  public.subjects,
  public.topics,
  public.topic_prerequisites,
  public.lessons,
  public.achievements,
  public.learning_missions,
  public.profiles,
  public.lesson_progress,
  public.ai_sessions,
  public.ai_messages,
  public.assessments,
  public.assessment_responses,
  public.mindtrace_diagnostics,
  public.blind_spots,
  public.textbooks,
  public.textbook_chunks,
  public.user_achievements,
  public.user_missions,
  public.xp_events
FROM PUBLIC, anon, authenticated, service_role;

-- 3. Public read-only catalog tables (7)
--    RLS policies remain enforced (e.g. subjects exposes is_published = true only).
--    Also covers backend /api/health read-only check on public.languages.
GRANT SELECT ON TABLE
  public.languages,
  public.subjects,
  public.topics,
  public.topic_prerequisites,
  public.lessons,
  public.achievements,
  public.learning_missions
TO anon, authenticated, service_role;

-- 4. Student profile table (1)
--    Signed-in users may read their own row and insert/update only editable
--    profile preference columns (RLS enforces auth.uid() = id).
--    Gamification and audit columns (total_xp, current_streak, longest_streak,
--    last_active_date, created_at, updated_at) are reserved for triggers and
--    server-side updates.
GRANT SELECT ON TABLE public.profiles TO authenticated;

GRANT INSERT (
  id,
  display_name,
  grade_level,
  learning_goal,
  primary_language,
  bridge_language,
  voice_enabled,
  reduced_motion,
  onboarding_done
) ON TABLE public.profiles TO authenticated;

GRANT UPDATE (
  display_name,
  grade_level,
  learning_goal,
  primary_language,
  bridge_language,
  voice_enabled,
  reduced_motion,
  onboarding_done
) ON TABLE public.profiles TO authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.profiles TO service_role;

-- 5. User-scoped read/write tables (9)
--    RLS policies enforce auth.uid() = user_id on all operations.
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.lesson_progress,
  public.ai_sessions,
  public.ai_messages,
  public.assessments,
  public.assessment_responses,
  public.mindtrace_diagnostics,
  public.blind_spots,
  public.textbooks,
  public.textbook_chunks
TO authenticated, service_role;

-- 6. Server-managed user gamification tables (3)
--    Signed-in users have read-only access to their own rows (RLS enforces
--    auth.uid() = user_id); writes are restricted to the backend service_role.
GRANT SELECT ON TABLE
  public.user_achievements,
  public.user_missions,
  public.xp_events
TO authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.user_achievements,
  public.user_missions,
  public.xp_events
TO service_role;

COMMIT;
