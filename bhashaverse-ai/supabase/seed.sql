-- =============================================================================
-- BHASHAVERSE AI — Reference Seed Data (Languages, Subjects, Achievements)
-- =============================================================================

INSERT INTO public.languages (code, name, native_name, script, bcp47_tag, region_note, support_tier) VALUES
  ('en', 'English', 'English', 'Latin', 'en-IN', 'Clear Indian & global academic English', 'core'),
  ('hi', 'Hindi', 'हिन्दी', 'Devanagari', 'hi-IN', 'Supports standard Hindi and Hinglish queries', 'core'),
  ('bho', 'Bhojpuri', 'भोजपुरी', 'Devanagari', 'hi-IN', 'Conversational support; regional phrasing may vary', 'experimental'),
  ('bn', 'Bengali', 'বাংলা', 'Bengali', 'bn-IN', 'Academic and conversational Bengali', 'core'),
  ('ta', 'Tamil', 'தமிழ்', 'Tamil', 'ta-IN', 'Preserves scientific terms with Tamil clarity', 'core'),
  ('te', 'Telugu', 'తెలుగు', 'Telugu', 'te-IN', 'Structured Telugu explanations', 'core'),
  ('mr', 'Marathi', 'मराठी', 'Devanagari', 'mr-IN', 'School-friendly Marathi explanations', 'core'),
  ('gu', 'Gujarati', 'ગુજરાતી', 'Gujarati', 'gu-IN', 'Clear Gujarati conceptual guidance', 'standard'),
  ('pa', 'Punjabi', 'ਪੰਜਾਬੀ', 'Gurmukhi', 'pa-IN', 'Conversational Punjabi explanations', 'standard'),
  ('kn', 'Kannada', 'ಕನ್ನಡ', 'Kannada', 'kn-IN', 'Academic Kannada support', 'standard'),
  ('ml', 'Malayalam', 'മലയാളം', 'Malayalam', 'ml-IN', 'Clear Malayalam explanations', 'standard'),
  ('or', 'Odia', 'ଓଡ଼ିଆ', 'Odia', 'or-IN', 'School-level Odia support', 'standard'),
  ('as', 'Assamese', 'অসমীয়া', 'Bengali-Assamese', 'as-IN', 'Assamese conceptual guidance', 'standard'),
  ('ur', 'Urdu', 'اردو', 'Nastaliq / Perso-Arabic', 'ur-IN', 'Clear Urdu academic support (RTL)', 'standard'),
  ('sa', 'Sanskrit', 'संस्कृतम्', 'Devanagari', 'sa-IN', 'Simplified Sanskrit with term glosses', 'experimental')
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.subjects (id, slug, name, world_title, description, accent_hex, sort_order) VALUES
  ('science', 'science', 'Science', 'Science World', 'Explore physics, chemistry, biology, and astronomy through interactive models and step-by-step reasoning.', '#3B82F6', 1),
  ('math', 'math', 'Mathematics', 'Mathematics World', 'Build deep intuition in arithmetic, algebra, geometry, and trigonometry with live visual proofs.', '#14B8A6', 2),
  ('coding', 'coding', 'Coding', 'Coding World', 'Learn programming logic, Python, Java, and web fundamentals by tracing real execution step by step.', '#8B5CF6', 3),
  ('language', 'language', 'Language', 'Language World', 'Strengthen vocabulary, grammar, comprehension, and multilingual fluency across Indian and global languages.', '#0EA5E9', 4),
  ('gk', 'gk', 'General Knowledge', 'Knowledge World', 'Understand geography, history, environment, and civic awareness through connected concepts.', '#6366F1', 5)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.achievements (id, title, description, criteria_type, criteria_value, xp_bonus) VALUES
  ('first_lesson', 'First Concept Explored', 'Complete your first interactive lesson.', 'lessons_completed', 1, 50),
  ('mentor_curious', 'Curious Mind', 'Ask 3 meaningful questions to Bhasha Bot.', 'mentor_questions', 3, 60),
  ('visual_explorer', 'Visual Thinker', 'Interact with 2 concept visualizations.', 'visualizations_used', 2, 50),
  ('first_assessment', 'Self-Aware Learner', 'Finish your first MindTrace knowledge assessment.', 'assessments_completed', 1, 75),
  ('textbook_pioneer', 'Grounded Scholar', 'Upload or import a textbook chapter and ask a grounded question.', 'textbook_queries', 1, 75),
  ('polyglot_bridge', 'Language Bridge', 'Switch learning languages and study in 2 or more languages.', 'languages_used', 2, 80)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.learning_missions (id, title, description, subject_id, target_count, xp_reward, mission_type) VALUES
  ('mission_lesson', 'Complete 1 Interactive Lesson', 'Finish any lesson inside the five subject worlds.', NULL, 1, 100, 'lesson'),
  ('mission_mentor', 'Learn with Bhasha Bot', 'Ask 3 follow-up questions in your preferred language.', NULL, 3, 120, 'mentor'),
  ('mission_assess', 'Run a MindTrace Check', 'Complete a topic assessment to uncover blind spots.', NULL, 1, 150, 'assessment'),
  ('mission_lab', 'Experiment in a 3D Lab', 'Explore 2 interactive science, math, or coding labs.', NULL, 2, 100, 'visualization')
ON CONFLICT (id) DO NOTHING;
