-- =============================================================================
-- BHASHAVERSE AI — Idempotent Curriculum Seed Data
-- Migration 004: Populates existing public.topics, public.topic_prerequisites,
-- and public.lessons tables to satisfy foreign keys on public.lesson_progress
-- and public.assessments.
--
-- Does NOT modify table schemas, disable RLS, or alter existing user records.
-- =============================================================================

BEGIN;

INSERT INTO public.subjects (id, slug, name, world_title, description, accent_hex, sort_order) VALUES
  ('science', 'science', 'Science', 'Science World', 'Explore physics, chemistry, biology, and astronomy through interactive models and step-by-step reasoning.', '#3B82F6', 1),
  ('math', 'math', 'Mathematics', 'Mathematics World', 'Build deep intuition in arithmetic, algebra, geometry, and trigonometry with live visual proofs.', '#14B8A6', 2),
  ('coding', 'coding', 'Coding', 'Coding World', 'Learn programming logic, Python, Java, and web fundamentals by tracing real execution step by step.', '#8B5CF6', 3),
  ('language', 'language', 'Language', 'Language World', 'Strengthen vocabulary, grammar, comprehension, and multilingual fluency across Indian and global languages.', '#0EA5E9', 4),
  ('gk', 'gk', 'General Knowledge', 'Knowledge World', 'Understand geography, history, environment, and civic awareness through connected concepts.', '#6366F1', 5)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.topics (id, subject_id, slug, title, summary, difficulty, recommended_grade, estimated_minutes, visualization_key, sort_order) VALUES
  ('sci-solar-system', 'science', 'solar-system', 'Solar System & Orbital Motion', 'How gravity balances planetary speed to keep planets in stable orbits around the Sun.', 'foundational', 'Class 8', 15, 'solar-system', 1),
  ('sci-states-matter', 'science', 'states-matter', 'States of Matter & Energy', 'See how heat changes particle motion between solid, liquid, and gas phases.', 'foundational', 'Class 9', 14, 'states-of-matter', 2),
  ('sci-water-cycle', 'science', 'water-cycle', 'Water Cycle & Phase Change', 'Trace evaporation, condensation, precipitation, and groundwater collection on Earth.', 'foundational', 'Class 7', 12, 'water-cycle', 3),
  ('sci-electric-circuits', 'science', 'electric-circuits', 'Electric Circuits & Ohm''s Law', 'Connect voltage, current, and resistance inside an interactive live circuit.', 'intermediate', 'Class 10', 18, 'electric-circuit', 4),
  ('math-3d-geometry', 'math', '3d-geometry', '3D Geometric Solids', 'Rotate Platonic solids, inspect vertices/edges/faces, and verify Euler''s formula.', 'foundational', 'Class 8', 15, 'geometry-3d', 5),
  ('math-trig-circle', 'math', 'trig-circle', 'Angles & Unit Circle Trigonometry', 'Connect right triangles to smooth sine and cosine waves interactively.', 'intermediate', 'Class 10', 20, 'trigonometry', 6),
  ('math-coordinate-lines', 'math', 'coordinate-lines', 'Algebra & Linear Graphs', 'Visualize slope (m) and y-intercept (b) in y = mx + b immediately.', 'intermediate', 'Class 9', 16, 'coordinate-geometry', 7),
  ('code-loops', 'coding', 'loops', 'Loops, Conditions & Tracing', 'Step through how computers repeat instructions and make decisions line by line.', 'foundational', 'Class 9', 16, 'loop-tracer', 8),
  ('code-logic-gates', 'coding', 'logic-gates', 'Boolean Logic & Gates', 'Flip binary inputs to understand AND, OR, NOT, and XOR circuits.', 'intermediate', 'Class 11', 15, 'logic-gates', 9),
  ('lang-structure', 'language', 'structure', 'Sentence Formation & Bridges', 'Compare Subject-Verb-Object (English) and Subject-Object-Verb (Indian languages).', 'foundational', 'Class 8', 14, NULL, 10),
  ('lang-comprehension', 'language', 'comprehension', 'Active Reading Comprehension', 'Identify main ideas, evidence sentences, and unfamiliar vocabulary in context.', 'intermediate', 'Class 10', 16, NULL, 11),
  ('gk-climate-earth', 'gk', 'climate-earth', 'Earth Zones & Monsoon Systems', 'Connect latitude, seasonal heating, and Indian monsoon rainfall patterns.', 'foundational', 'Class 9', 15, NULL, 12)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.topic_prerequisites (topic_id, prerequisite_id) VALUES
  ('sci-water-cycle', 'sci-states-matter'),
  ('math-trig-circle', 'math-3d-geometry'),
  ('code-logic-gates', 'code-loops'),
  ('lang-comprehension', 'lang-structure')
ON CONFLICT (topic_id, prerequisite_id) DO NOTHING;

INSERT INTO public.lessons (id, topic_id, title, overview, xp_reward, sort_order) VALUES
  ('sci-solar-system', 'sci-solar-system', 'Why Planets Orbit Instead of Falling', 'Understand gravitational pull and orbital velocity using our interactive 3D Solar System.', 60, 1),
  ('sci-states-matter', 'sci-states-matter', 'Particles in Motion: Solid, Liquid, and Gas', 'Explore how temperature affects particle spacing, attraction, and kinetic energy.', 60, 2),
  ('sci-water-cycle', 'sci-water-cycle', 'How Earth Recycles Water Forever', 'Follow a water molecule through heat-driven evaporation and gravity-driven rainfall.', 50, 3),
  ('sci-electric-circuits', 'sci-electric-circuits', 'Understanding Voltage, Current, and Resistance', 'See how electrical push (voltage) drives charge flow (current) against opposition (resistance).', 70, 4),
  ('math-3d-geometry', 'math-3d-geometry', 'Faces, Edges, Vertices & Euler''s Relation', 'Explore cubes, tetrahedra, octahedra, and dodecahedra interactively in 3D space.', 60, 5),
  ('math-trig-circle', 'math-trig-circle', 'Sine and Cosine as Coordinates on a Circle', 'Drag the angle slider to watch opposite and adjacent sides map directly to sine and cosine.', 75, 6),
  ('math-coordinate-lines', 'math-coordinate-lines', 'Seeing Equations as Straight Lines', 'Turn algebraic symbols into visual tilt and vertical shift on a Cartesian plane.', 65, 7),
  ('code-loops', 'code-loops', 'Thinking Like a Computer: Loops & If/Else', 'Watch variables update on every iteration of a loop inside an interactive execution tracer.', 65, 8),
  ('code-logic-gates', 'code-logic-gates', 'How Binary Decisions Power Every Program', 'Combine true (1) and false (0) signals with interactive gates used inside CPUs and code.', 65, 9),
  ('lang-structure', 'lang-structure', 'Why Word Order Differs Across Languages', 'Learn how mapping word order helps regional-language learners write stronger English sentences.', 55, 10),
  ('lang-comprehension', 'lang-comprehension', 'Reading Complex Paragraphs Without Getting Stuck', 'Use structural clues to extract the core claim before memorizing details.', 60, 11),
  ('gk-climate-earth', 'gk-climate-earth', 'How Geography Shapes Climate and Monsoons', 'Understand why land heats faster than oceans and drives seasonal winds across South Asia.', 55, 12)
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

COMMIT;
