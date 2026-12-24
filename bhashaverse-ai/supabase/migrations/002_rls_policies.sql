-- =============================================================================
-- BHASHAVERSE AI — Row Level Security (RLS) & Storage Policies (Supabase)
-- Migration 002: Enforce per-user data isolation and safe public catalogs
-- =============================================================================

-- Enable RLS on all tables
ALTER TABLE public.languages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subjects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.topics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.topic_prerequisites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lessons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lesson_progress ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assessments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assessment_responses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mindtrace_diagnostics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.blind_spots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.textbooks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.textbook_chunks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.achievements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_achievements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.learning_missions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_missions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.xp_events ENABLE ROW LEVEL SECURITY;

-- Public read-only catalog tables
CREATE POLICY "languages_public_read" ON public.languages FOR SELECT USING (true);
CREATE POLICY "subjects_public_read" ON public.subjects FOR SELECT USING (is_published = true);
CREATE POLICY "topics_public_read" ON public.topics FOR SELECT USING (true);
CREATE POLICY "topic_prereqs_public_read" ON public.topic_prerequisites FOR SELECT USING (true);
CREATE POLICY "lessons_public_read" ON public.lessons FOR SELECT USING (true);
CREATE POLICY "achievements_public_read" ON public.achievements FOR SELECT USING (true);
CREATE POLICY "missions_public_read" ON public.learning_missions FOR SELECT USING (true);

-- Profiles: Users can read/update only their own profile
CREATE POLICY "profiles_select_own" ON public.profiles
  FOR SELECT USING (auth.uid() = id);
CREATE POLICY "profiles_insert_own" ON public.profiles
  FOR INSERT WITH CHECK (auth.uid() = id);
CREATE POLICY "profiles_update_own" ON public.profiles
  FOR UPDATE USING (auth.uid() = id) WITH CHECK (auth.uid() = id);

-- Lesson Progress
CREATE POLICY "lesson_progress_all_own" ON public.lesson_progress
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- AI Mentor Sessions & Messages
CREATE POLICY "ai_sessions_all_own" ON public.ai_sessions
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "ai_messages_all_own" ON public.ai_messages
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- Assessments & Diagnostics
CREATE POLICY "assessments_all_own" ON public.assessments
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "assessment_responses_all_own" ON public.assessment_responses
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "mindtrace_all_own" ON public.mindtrace_diagnostics
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "blind_spots_all_own" ON public.blind_spots
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- Textbooks & Chunks
CREATE POLICY "textbooks_all_own" ON public.textbooks
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "textbook_chunks_all_own" ON public.textbook_chunks
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- Gamification (user-specific records)
CREATE POLICY "user_achievements_select_own" ON public.user_achievements
  FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "user_missions_select_own" ON public.user_missions
  FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "xp_events_select_own" ON public.xp_events
  FOR SELECT USING (auth.uid() = user_id);

-- -----------------------------------------------------------------------------
-- Supabase Storage Bucket for Student Textbook PDFs
-- Path convention: textbooks/{user_id}/{textbook_id}.pdf
-- -----------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'textbooks',
  'textbooks',
  false,
  20971520,
  ARRAY['application/pdf', 'text/plain']
)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "textbooks_storage_select_own" ON storage.objects
  FOR SELECT USING (
    bucket_id = 'textbooks' AND auth.uid()::text = (storage.foldername(name))[1]
  );

CREATE POLICY "textbooks_storage_insert_own" ON storage.objects
  FOR INSERT WITH CHECK (
    bucket_id = 'textbooks' AND auth.uid()::text = (storage.foldername(name))[1]
  );

CREATE POLICY "textbooks_storage_delete_own" ON storage.objects
  FOR DELETE USING (
    bucket_id = 'textbooks' AND auth.uid()::text = (storage.foldername(name))[1]
  );
