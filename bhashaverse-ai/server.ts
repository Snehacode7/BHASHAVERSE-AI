import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import {
  DEFAULT_EMBED_BATCH_DELAY_MS,
  DEFAULT_EMBED_BATCH_SIZE,
  EMBEDDING_DIMENSION,
  GEMINI_TEXT_MODEL,
  embedTextsInBatches,
  extractGeminiErrorMessage,
  getGeminiClient,
  safeJsonParse,
} from './server/gemini.ts';
import {
  attachOptionalUser,
  checkSupabaseConnection,
  getSupabaseAdmin,
  getSupabaseEnvFlags,
  isSupabaseConfigured,
  requireSupabaseUser,
  type AuthedRequest,
} from './server/supabase.ts';
import {
  MAX_RAW_TEXT_CHARS,
  chunkPages,
  extractPdfBuffer,
  hasSufficientEvidence,
  parseOcrExtractedText,
  retrieveRelevantChunks,
  sanitizeFileName,
  validateCitations,
  validateTextbookUpload,
  type TextbookChunk,
} from './server/rag.ts';
import {
  createTextbookSignedUrl,
  deleteUserTextbook,
  getTextbookWithPreview,
  listUserTextbooks,
  persistTextbookWithChunks,
  reindexTextbookEmbeddings,
  retrieveTextbookChunksFromDb,
  type TextbookEmbeddingStatus,
  type TextbookExtractionMethod,
} from './server/textbooks.ts';
import {
  CANONICAL_LESSONS,
  CANONICAL_VISUALIZATIONS,
  SERVER_XP,
  evaluateAndSyncAchievementsAndMissions,
  loadUserProgressSnapshot,
  recomputeProfileTotals,
  recordDeterministicXpEvent,
  recordXpEvent,
} from './server/progress.ts';
import {
  LANGUAGE_MAP,
  buildDedupKey,
  buildMentorLanguageInstructions,
  buildMentorTurnPrompt,
  cacheMentorResponse,
  createUserSession,
  deleteUserSession,
  deriveSessionTitle,
  getCachedMentorResponse,
  getOwnedSessionOrError,
  isValidUuid,
  listSessionMessages,
  listUserSessions,
  resolveResponseLanguage,
  resolveSubjectId,
  resolveTopicId,
  sanitizeKeyTerms,
  sanitizeMascotState,
  type AiSessionRow,
} from './server/mentor.ts';
import { createCorsMiddleware, parseAllowedOrigins } from './server/cors.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const allowedOrigins = parseAllowedOrigins({
  ALLOWED_ORIGINS: process.env.ALLOWED_ORIGINS,
  ALLOWED_ORIGIN: process.env.ALLOWED_ORIGIN,
  APP_URL: process.env.APP_URL,
});

app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use('/api', createCorsMiddleware(allowedOrigins));
app.use(express.json({ limit: '16mb' }));

// Simple in-memory per-IP rate limiter for AI endpoints
const rateBuckets = new Map<string, { count: number; resetAt: number }>();
function rateLimit(maxPerMinute: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const key = `${req.path}:${ip}`;
    const now = Date.now();
    const bucket = rateBuckets.get(key);
    if (!bucket || now > bucket.resetAt) {
      rateBuckets.set(key, { count: 1, resetAt: now + 60_000 });
      next();
      return;
    }
    if (bucket.count >= maxPerMinute) {
      res.status(429).json({ error: 'Too many requests. Please wait a minute before trying again.' });
      return;
    }
    bucket.count += 1;
    next();
  };
}

app.use(attachOptionalUser);

// LANGUAGE_MAP is imported from ./server/mentor.ts as the single source of truth.

// Ephemeral in-memory guest textbook cache (never used for authenticated accounts)
const MAX_GUEST_TEXTBOOKS = 40;
const sessionTextbooks = new Map<
  string,
  {
    id: string;
    title: string;
    fileName: string;
    mimeType: 'application/pdf' | 'text/plain';
    fileSizeBytes: number;
    pageCount: number | null;
    chunkCount: number;
    embeddedChunkCount: number;
    embeddingStatus: TextbookEmbeddingStatus;
    extractionMethod: TextbookExtractionMethod;
    errorMessage: string | null;
    chunks: TextbookChunk[];
    createdAt: string;
  }
>();

function storeGuestTextbook(
  key: string,
  entry: {
    id: string;
    title: string;
    fileName: string;
    mimeType: 'application/pdf' | 'text/plain';
    fileSizeBytes: number;
    pageCount: number | null;
    chunkCount: number;
    embeddedChunkCount: number;
    embeddingStatus: TextbookEmbeddingStatus;
    extractionMethod: TextbookExtractionMethod;
    errorMessage: string | null;
    chunks: TextbookChunk[];
    createdAt: string;
  },
): void {
  if (sessionTextbooks.size >= MAX_GUEST_TEXTBOOKS) {
    const oldestKey = sessionTextbooks.keys().next().value;
    if (oldestKey) sessionTextbooks.delete(oldestKey);
  }
  sessionTextbooks.set(key, entry);
}

// -----------------------------------------------------------------------------
// Health & Configuration Status
// -----------------------------------------------------------------------------
app.get('/api/health', async (_req, res) => {
  const envFlags = getSupabaseEnvFlags();
  const geminiConfigured = Boolean(
    process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY',
  );
  const supabaseCheck = await checkSupabaseConnection();

  res.json({
    ok: true,
    supabaseStatus: supabaseCheck.status,
    supabaseConfigured: isSupabaseConfigured(),
    supabaseCheck: {
      tableChecked: supabaseCheck.tableChecked,
      rowCount: supabaseCheck.rowCount,
      note: supabaseCheck.note,
      diagnostics: supabaseCheck.diagnostics,
      errorCode: supabaseCheck.errorDetails?.code ?? null,
      httpStatus: supabaseCheck.errorDetails?.httpStatus ?? null,
      errorHint: supabaseCheck.errorDetails?.hint ?? null,
    },
    backendEnvConfigured: {
      SUPABASE_URL: envFlags.serverUrlSet,
      SUPABASE_SERVICE_ROLE_KEY: envFlags.serviceRoleKeySet,
      GEMINI_API_KEY: geminiConfigured,
    },
    frontendEnvConfigured: {
      VITE_SUPABASE_URL: envFlags.clientUrlSet,
      VITE_SUPABASE_ANON_KEY: envFlags.clientAnonKeySet,
    },
    envConfigured: {
      SUPABASE_URL: envFlags.serverUrlSet,
      SUPABASE_SERVICE_ROLE_KEY: envFlags.serviceRoleKeySet,
      VITE_SUPABASE_URL: envFlags.clientUrlSet,
      VITE_SUPABASE_ANON_KEY: envFlags.clientAnonKeySet,
      GEMINI_API_KEY: geminiConfigured,
    },
    geminiConfigured,
  });
});

// -----------------------------------------------------------------------------
// Authenticated Supabase Profile Sync & Progress Endpoints
// -----------------------------------------------------------------------------
const ALLOWED_GRADE_LEVELS = new Set([
  'Class 6',
  'Class 7',
  'Class 8',
  'Class 9',
  'Class 10',
  'Class 11',
  'Class 12',
  'Independent',
]);

app.get('/api/profile', requireSupabaseUser, async (req: AuthedRequest, res: Response) => {
  const supabase = getSupabaseAdmin();
  if (!supabase || !req.supabaseUser) return;
  try {
    const { data, error } = await supabase
      .from('profiles')
      .select('id, display_name, grade_level, learning_goal, primary_language, bridge_language, voice_enabled, reduced_motion, onboarding_done, total_xp, current_streak, longest_streak, last_active_date, created_at, updated_at')
      .eq('id', req.supabaseUser.id)
      .maybeSingle();
    if (error) {
      res.status(500).json({ error: 'Could not load profile from database.' });
      return;
    }
    if (!data) {
      res.status(404).json({ error: 'Profile not found for this account.', code: 'PROFILE_NOT_FOUND' });
      return;
    }
    res.json({ profile: data });
  } catch {
    res.status(500).json({ error: 'Unexpected database error.' });
  }
});

app.put('/api/profile', requireSupabaseUser, async (req: AuthedRequest, res: Response) => {
  const supabase = getSupabaseAdmin();
  if (!supabase || !req.supabaseUser) return;
  const uid = req.supabaseUser.id;
  const body = (req.body ?? {}) as Record<string, unknown>;
  const {
    display_name,
    grade_level,
    learning_goal,
    primary_language,
    bridge_language,
    voice_enabled,
    reduced_motion,
    onboarding_done,
  } = body;

  const updates: Record<string, unknown> = {};
  if (display_name !== undefined) {
    if (typeof display_name !== 'string' || display_name.trim().length === 0) {
      res.status(400).json({ error: 'Display name must be a non-empty string.' });
      return;
    }
    updates.display_name = display_name.trim().slice(0, 80);
  }
  if (grade_level !== undefined) {
    if (typeof grade_level !== 'string' || !ALLOWED_GRADE_LEVELS.has(grade_level)) {
      res.status(400).json({ error: 'Invalid grade level selected.' });
      return;
    }
    updates.grade_level = grade_level;
  }
  if (learning_goal !== undefined) {
    if (typeof learning_goal !== 'string') {
      res.status(400).json({ error: 'Learning goal must be text.' });
      return;
    }
    updates.learning_goal = learning_goal.trim().slice(0, 240);
  }
  if (primary_language !== undefined) {
    if (typeof primary_language !== 'string' || !LANGUAGE_MAP[primary_language]) {
      res.status(400).json({ error: 'Unsupported primary language.' });
      return;
    }
    updates.primary_language = primary_language;
  }
  if (bridge_language !== undefined) {
    if (typeof bridge_language !== 'string' || !LANGUAGE_MAP[bridge_language]) {
      res.status(400).json({ error: 'Unsupported bridge language.' });
      return;
    }
    updates.bridge_language = bridge_language;
  }
  if (voice_enabled !== undefined) {
    if (typeof voice_enabled !== 'boolean') {
      res.status(400).json({ error: 'Voice setting must be true or false.' });
      return;
    }
    updates.voice_enabled = voice_enabled;
  }
  if (reduced_motion !== undefined) {
    if (typeof reduced_motion !== 'boolean') {
      res.status(400).json({ error: 'Reduced motion setting must be true or false.' });
      return;
    }
    updates.reduced_motion = reduced_motion;
  }
  if (onboarding_done !== undefined) {
    if (typeof onboarding_done !== 'boolean') {
      res.status(400).json({ error: 'Onboarding flag must be true or false.' });
      return;
    }
    updates.onboarding_done = onboarding_done;
  }

  const profileCols =
    'id, display_name, grade_level, learning_goal, primary_language, bridge_language, voice_enabled, reduced_motion, onboarding_done, total_xp, current_streak, longest_streak, last_active_date, created_at, updated_at';

  try {
    const { data: existing, error: lookupError } = await supabase
      .from('profiles')
      .select(profileCols)
      .eq('id', uid)
      .maybeSingle();

    if (lookupError) {
      res.status(500).json({ error: 'Could not verify existing profile.' });
      return;
    }

    if (existing) {
      if (Object.keys(updates).length === 0) {
        res.json({ profile: existing });
        return;
      }
      const { data: updated, error: updateError } = await supabase
        .from('profiles')
        .update(updates)
        .eq('id', uid)
        .select(profileCols)
        .single();
      if (updateError) {
        res.status(400).json({ error: 'Could not update profile changes.' });
        return;
      }
      res.json({ profile: updated });
      if (typeof updates.primary_language === 'string') {
        await recordDeterministicXpEvent(
          supabase,
          uid,
          'language_used',
          updates.primary_language,
          SERVER_XP.languageSwitch,
          `Explored learning in ${LANGUAGE_MAP[updates.primary_language] ?? updates.primary_language}`,
        );
        await evaluateAndSyncAchievementsAndMissions(supabase, uid);
        await recomputeProfileTotals(supabase, uid, false);
      }
      return;
    }

    // Row does not exist yet (e.g., created before trigger was active): insert safely with a valid display_name
    const metaName =
      typeof req.supabaseUser.user_metadata?.display_name === 'string'
        ? req.supabaseUser.user_metadata.display_name.trim()
        : '';
    const emailPrefix =
      typeof req.supabaseUser.email === 'string' ? req.supabaseUser.email.split('@')[0].trim() : '';
    const fallbackName = ((updates.display_name as string | undefined) || metaName || emailPrefix || 'Learner').slice(
      0,
      80,
    );

    const insertPayload: Record<string, unknown> = {
      id: uid,
      ...updates,
      display_name: fallbackName,
    };

    const { data: inserted, error: insertError } = await supabase
      .from('profiles')
      .insert(insertPayload)
      .select(profileCols)
      .single();

    if (insertError) {
      // Handle concurrent insert race cleanly by updating only the supplied columns
      if (insertError.code === '23505') {
        const { data: retried, error: retryError } = await supabase
          .from('profiles')
          .update(updates)
          .eq('id', uid)
          .select(profileCols)
          .single();
        if (!retryError && retried) {
          res.json({ profile: retried });
          return;
        }
      }
      res.status(400).json({ error: 'Could not create learner profile.' });
      return;
    }

    res.json({ profile: inserted });
  } catch {
    res.status(500).json({ error: 'Unexpected database error.' });
  }
});

app.get('/api/progress', requireSupabaseUser, async (req: AuthedRequest, res: Response) => {
  const supabase = getSupabaseAdmin();
  if (!supabase || !req.supabaseUser) return;
  try {
    const snapshot = await loadUserProgressSnapshot(supabase, req.supabaseUser.id);
    res.json(snapshot);
  } catch {
    res.status(500).json({ error: 'Could not load learning progress.' });
  }
});

app.post('/api/progress/lessons/complete', requireSupabaseUser, rateLimit(40), async (req: AuthedRequest, res: Response) => {
  const supabase = getSupabaseAdmin();
  if (!supabase || !req.supabaseUser) return;
  const uid = req.supabaseUser.id;
  const { lessonId, timeSpentSeconds } = (req.body ?? {}) as Record<string, unknown>;

  if (typeof lessonId !== 'string' || !CANONICAL_LESSONS[lessonId]) {
    res.status(400).json({ error: 'Unknown lesson identifier.' });
    return;
  }

  const lesson = CANONICAL_LESSONS[lessonId];
  const safeSeconds =
    typeof timeSpentSeconds === 'number' && Number.isFinite(timeSpentSeconds)
      ? Math.max(0, Math.min(86_400, Math.round(timeSpentSeconds)))
      : 0;

  try {
    const { data: existingRow, error: lookupError } = await supabase
      .from('lesson_progress')
      .select('id, status')
      .eq('user_id', uid)
      .eq('lesson_id', lesson.id)
      .maybeSingle();

    if (lookupError) {
      res.status(500).json({ error: 'Could not check existing lesson progress.' });
      return;
    }

    if (existingRow?.status === 'completed') {
      const snapshot = await loadUserProgressSnapshot(supabase, uid);
      res.json({
        alreadyCompleted: true,
        xpAwarded: 0,
        newlyUnlockedAchievements: [],
        progress: snapshot,
      });
      return;
    }

    const nowIso = new Date().toISOString();
    const { error: upsertError } = await supabase.from('lesson_progress').upsert(
      {
        user_id: uid,
        lesson_id: lesson.id,
        topic_id: lesson.topicId,
        status: 'completed',
        completion_percent: 100,
        time_spent_seconds: safeSeconds,
        completed_at: nowIso,
        updated_at: nowIso,
      },
      { onConflict: 'user_id,lesson_id' },
    );

    if (upsertError) {
      if (upsertError.code === '23503') {
        res.status(503).json({
          error:
            'Curriculum seed data is missing in Supabase. Run supabase/migrations/004_seed_curriculum.sql in your SQL Editor and try again.',
          code: 'CURRICULUM_NOT_SEEDED',
        });
        return;
      }
      res.status(500).json({ error: 'Could not save lesson completion.' });
      return;
    }

    const xpRes = await recordDeterministicXpEvent(
      supabase,
      uid,
      'lesson_completed',
      lesson.id,
      lesson.xpReward,
      `Completed lesson: ${lesson.title}`,
    );

    const newlyUnlocked = await evaluateAndSyncAchievementsAndMissions(supabase, uid);
    await recomputeProfileTotals(supabase, uid, true);
    const snapshot = await loadUserProgressSnapshot(supabase, uid);

    res.json({
      alreadyCompleted: false,
      xpAwarded: xpRes.xpAwarded,
      newlyUnlockedAchievements: newlyUnlocked,
      progress: snapshot,
    });
  } catch {
    res.status(500).json({ error: 'Could not persist lesson completion.' });
  }
});

app.post('/api/progress/visualizations', requireSupabaseUser, rateLimit(40), async (req: AuthedRequest, res: Response) => {
  const supabase = getSupabaseAdmin();
  if (!supabase || !req.supabaseUser) return;
  const uid = req.supabaseUser.id;
  const { vizKey } = (req.body ?? {}) as Record<string, unknown>;

  if (typeof vizKey !== 'string' || !CANONICAL_VISUALIZATIONS[vizKey]) {
    res.status(400).json({ error: 'Unknown concept lab identifier.' });
    return;
  }

  const viz = CANONICAL_VISUALIZATIONS[vizKey];

  try {
    const xpRes = await recordDeterministicXpEvent(
      supabase,
      uid,
      'visualization_explored',
      vizKey,
      viz.xpReward,
      `Explored ${viz.label}`,
    );

    const newlyUnlocked = await evaluateAndSyncAchievementsAndMissions(supabase, uid);
    await recomputeProfileTotals(supabase, uid, xpRes.inserted);
    const snapshot = await loadUserProgressSnapshot(supabase, uid);

    res.json({
      alreadyExplored: !xpRes.inserted,
      xpAwarded: xpRes.xpAwarded,
      newlyUnlockedAchievements: newlyUnlocked,
      progress: snapshot,
    });
  } catch {
    res.status(500).json({ error: 'Could not persist concept lab progress.' });
  }
});

app.post('/api/progress/assessments', requireSupabaseUser, rateLimit(20), async (req: AuthedRequest, res: Response) => {
  const supabase = getSupabaseAdmin();
  if (!supabase || !req.supabaseUser) return;
  const uid = req.supabaseUser.id;
  const {
    topicId,
    languageCode,
    totalQuestions,
    correctAnswers,
    blindSpots,
  } = (req.body ?? {}) as Record<string, unknown>;

  if (typeof topicId !== 'string' || !CANONICAL_LESSONS[topicId]) {
    res.status(400).json({ error: 'Unknown assessment topic.' });
    return;
  }
  const safeLang = typeof languageCode === 'string' && LANGUAGE_MAP[languageCode] ? languageCode : 'en';
  const safeTotal =
    typeof totalQuestions === 'number' && Number.isInteger(totalQuestions)
      ? Math.max(1, Math.min(30, totalQuestions))
      : 0;
  const safeCorrect =
    typeof correctAnswers === 'number' && Number.isInteger(correctAnswers)
      ? Math.max(0, Math.min(safeTotal, correctAnswers))
      : -1;

  if (safeTotal === 0 || safeCorrect < 0) {
    res.status(400).json({ error: 'Invalid assessment question or score counts.' });
    return;
  }

  const lesson = CANONICAL_LESSONS[topicId];
  // Compute score and XP strictly on the server — never trust client totals
  const scorePercent = Number(((safeCorrect / safeTotal) * 100).toFixed(2));
  const serverXp = Math.min(1000, SERVER_XP.assessmentBase + safeCorrect * SERVER_XP.assessmentPerCorrect);

  try {
    const { data: insertedAssess, error: assessErr } = await supabase
      .from('assessments')
      .insert({
        user_id: uid,
        subject_id: lesson.subjectId,
        topic_id: lesson.topicId,
        language_code: safeLang,
        total_questions: safeTotal,
        correct_answers: safeCorrect,
        score_percent: scorePercent,
        knowledge_state: 'assessed',
      })
      .select('id')
      .single();

    if (assessErr || !insertedAssess) {
      if (assessErr?.code === '23503') {
        res.status(503).json({
          error:
            'Curriculum seed data is missing in Supabase. Run supabase/migrations/004_seed_curriculum.sql in your SQL Editor and try again.',
          code: 'CURRICULUM_NOT_SEEDED',
        });
        return;
      }
      res.status(500).json({ error: 'Could not save assessment result.' });
      return;
    }

    if (Array.isArray(blindSpots) && blindSpots.length > 0) {
      const allowedSeverities = new Set(['low', 'moderate', 'high']);
      const rows = blindSpots.slice(0, 12).map((item) => {
        const b = (item ?? {}) as Record<string, unknown>;
        const severity = typeof b.severity === 'string' && allowedSeverities.has(b.severity) ? b.severity : 'moderate';
        return {
          user_id: uid,
          topic_id: lesson.topicId,
          concept_name: String(b.conceptName ?? 'Concept review').trim().slice(0, 120) || 'Concept review',
          severity,
          evidence_note: String(b.evidenceNote ?? 'Flagged during MindTrace assessment.').trim().slice(0, 500),
        };
      });
      await supabase.from('blind_spots').insert(rows);
    }

    await recordXpEvent(
      supabase,
      uid,
      'assessment_completed',
      String(insertedAssess.id),
      serverXp,
      `Assessed: ${lesson.title} (${safeCorrect}/${safeTotal})`,
    );

    const newlyUnlocked = await evaluateAndSyncAchievementsAndMissions(supabase, uid);
    await recomputeProfileTotals(supabase, uid, true);
    const snapshot = await loadUserProgressSnapshot(supabase, uid);

    res.json({
      assessmentId: String(insertedAssess.id),
      xpAwarded: serverXp,
      newlyUnlockedAchievements: newlyUnlocked,
      progress: snapshot,
    });
  } catch {
    res.status(500).json({ error: 'Could not persist assessment.' });
  }
});

// -----------------------------------------------------------------------------
// 1. Multilingual AI Mentor — Bhasha Bot (Sessions & Secure Chat)
// -----------------------------------------------------------------------------
app.get('/api/mentor/sessions', requireSupabaseUser, rateLimit(60), async (req: AuthedRequest, res: Response) => {
  const supabase = getSupabaseAdmin();
  if (!supabase || !req.supabaseUser) return;
  try {
    const sessions = await listUserSessions(supabase, req.supabaseUser.id);
    res.json({ sessions });
  } catch {
    res.status(500).json({ error: 'Could not load saved conversations.' });
  }
});

app.post('/api/mentor/sessions', requireSupabaseUser, rateLimit(30), async (req: AuthedRequest, res: Response) => {
  const supabase = getSupabaseAdmin();
  if (!supabase || !req.supabaseUser) return;
  const body = (req.body ?? {}) as Record<string, unknown>;
  try {
    const session = await createUserSession(supabase, req.supabaseUser.id, {
      title: body.title,
      subject: body.subject,
      topicId: body.topicId,
      languageCode: body.languageCode,
      allowedLanguages: LANGUAGE_MAP,
    });
    res.status(201).json({ session });
  } catch (err) {
    const pgCode = (err as { code?: string } | null)?.code;
    if (pgCode === '23503') {
      res.status(400).json({ error: 'Selected subject, topic, or language is not available in the database.' });
      return;
    }
    res.status(500).json({ error: 'Could not create conversation.' });
  }
});

app.get(
  '/api/mentor/sessions/:sessionId/messages',
  requireSupabaseUser,
  rateLimit(60),
  async (req: AuthedRequest, res: Response) => {
    const supabase = getSupabaseAdmin();
    if (!supabase || !req.supabaseUser) return;
    try {
      const result = await listSessionMessages(supabase, req.supabaseUser.id, String(req.params.sessionId ?? ''));
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json({ session: result.session, messages: result.messages });
    } catch {
      res.status(500).json({ error: 'Could not load conversation messages.' });
    }
  },
);

app.delete(
  '/api/mentor/sessions/:sessionId',
  requireSupabaseUser,
  rateLimit(30),
  async (req: AuthedRequest, res: Response) => {
    const supabase = getSupabaseAdmin();
    if (!supabase || !req.supabaseUser) return;
    try {
      const result = await deleteUserSession(supabase, req.supabaseUser.id, String(req.params.sessionId ?? ''));
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json({ deleted: true, sessionId: String(req.params.sessionId).trim() });
    } catch {
      res.status(500).json({ error: 'Could not delete conversation.' });
    }
  },
);

app.post('/api/mentor/chat', rateLimit(25), async (req: AuthedRequest, res: Response) => {
  try {
    // Reject invalid/expired Authorization headers instead of silently falling back to guest mode
    if (req.headers.authorization && !req.supabaseUser) {
      res.status(401).json({ error: 'Invalid or expired authentication token. Please sign in again.' });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const {
      message,
      targetLanguage = 'en',
      bridgeLanguage = 'en',
      gradeLevel = 'Class 9',
      subject = 'General',
      topicId,
      lessonTitle,
      lessonOverview,
      hintMode = true,
      history = [],
      sessionId,
      clientRequestId,
    } = body;

    if (typeof message !== 'string' || message.trim().length === 0) {
      res.status(400).json({ error: 'Please enter a question for Bhasha Bot.' });
      return;
    }
    const cleanMessage = message.trim();
    if (cleanMessage.length > 2000) {
      res.status(400).json({ error: 'Question is too long. Please keep it under 2000 characters.' });
      return;
    }

    // Never trust client-supplied user_id; session access strictly requires verified auth + ownership BEFORE calling Gemini
    const hasSessionId = sessionId !== undefined && sessionId !== null && String(sessionId).trim() !== '';
    const supabase = getSupabaseAdmin();
    let ownedSession: AiSessionRow | null = null;

    if (hasSessionId) {
      if (!isSupabaseConfigured() || !supabase) {
        res.status(503).json({ error: 'Conversation storage is not available right now.' });
        return;
      }
      if (!req.supabaseUser) {
        res.status(401).json({ error: 'Authentication required to access saved conversations.' });
        return;
      }
      const ownership = await getOwnedSessionOrError(supabase, sessionId, req.supabaseUser.id);
      if (!ownership.ok) {
        res.status(ownership.status).json({ error: ownership.error });
        return;
      }
      ownedSession = ownership.session;
    }

    // Return cached payload on retry with the same clientRequestId to avoid duplicate messages/XP
    const dedupKey =
      req.supabaseUser && ownedSession
        ? buildDedupKey(req.supabaseUser.id, ownedSession.id, clientRequestId)
        : null;
    if (dedupKey) {
      const cached = getCachedMentorResponse(dedupKey);
      if (cached) {
        res.json({ ...cached, deduplicated: true });
        return;
      }
    }

    const resolvedLanguage = resolveResponseLanguage({
      message: cleanMessage,
      selectedLanguage: targetLanguage,
      bridgeLanguage,
    });
    const safeSelectedLang = resolvedLanguage.selectedPreferenceCode;
    const safeGrade = typeof gradeLevel === 'string' ? gradeLevel.trim().slice(0, 30) : 'Class 9';
    const safeSubject = typeof subject === 'string' ? subject.trim().slice(0, 60) || 'General' : 'General';
    const resolvedTopicId = resolveTopicId(topicId);
    const canonicalLesson = resolvedTopicId ? CANONICAL_LESSONS[resolvedTopicId] : null;
    const safeLessonTitle =
      canonicalLesson?.title ??
      (typeof lessonTitle === 'string' ? lessonTitle.trim().slice(0, 140) : '');
    const safeLessonOverview =
      typeof lessonOverview === 'string' ? lessonOverview.trim().slice(0, 500) : '';

    // Bounded history sanitization to protect prompt budget
    let historyChars = 0;
    const safeHistoryLines: string[] = [];
    if (Array.isArray(history)) {
      for (const h of history.slice(-12)) {
        if (!h || typeof h !== 'object') continue;
        const entry = h as Record<string, unknown>;
        if ((entry.role !== 'user' && entry.role !== 'assistant') || typeof entry.content !== 'string') continue;
        const contentSlice = entry.content.trim().slice(0, 800);
        if (!contentSlice) continue;
        if (historyChars + contentSlice.length > 6000) break;
        historyChars += contentSlice.length;
        safeHistoryLines.push(`${entry.role === 'user' ? 'Student' : 'Bhasha Bot'}: ${contentSlice}`);
      }
    }
    const safeHistory = safeHistoryLines.join('\n');

    const contextBlock = safeLessonTitle
      ? `\nSelected curriculum context:\n- Subject: ${safeSubject}\n- Lesson: ${safeLessonTitle}${safeLessonOverview ? `\n- Lesson overview: ${safeLessonOverview}` : ''}\nAnchor examples to this lesson when relevant to the student's question.`
      : '';

    const languageRules = buildMentorLanguageInstructions(resolvedLanguage);

    const systemInstruction = `You are Bhasha Bot, the warm, clear, encouraging multilingual AI tutor inside BHASHAVERSE AI.
Your core principle: "Language should never be a barrier to understanding."
${languageRules}
Additional rules:
1. Detect honestly what language the student wrote their message in (detectedLanguage).
2. Adapt depth and everyday examples for a ${safeGrade} student studying ${safeSubject}.${contextBlock}
3. Use step-by-step clarity with concrete examples. When the student asks a problem or homework question and hintMode is ${Boolean(hintMode)}, give a guiding hint and conceptual clue before revealing the final answer.
4. Grounding honesty: You do NOT have access to the student's uploaded textbook PDFs inside this chat unless textbook passages are explicitly pasted in the message. Never fabricate textbook citations, page numbers, chapter quotes, grades, or claim to have read unavailable documents. If asked about a specific uploaded textbook page not provided here, gently point the student to the Textbook Assistant tab.
5. Return valid JSON matching the requested schema. All prose fields (reply, hintNote, keyTerms meanings, followUpQuestion) must be written in ${resolvedLanguage.label}.`;

    const prompt = buildMentorTurnPrompt({
      history: safeHistory,
      message: cleanMessage,
      resolved: resolvedLanguage,
    });

    const ai = getGeminiClient();
    const interaction = await ai.interactions.create({
      model: GEMINI_TEXT_MODEL,
      input: prompt,
      system_instruction: systemInstruction,
      store: false,
      generation_config: { thinking_level: 'low' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            reply: {
              type: 'string',
              description: 'Helpful step-by-step explanation in the target language using plain readable formatting.',
            },
            detectedLanguage: {
              type: 'string',
              description: 'Short label of the language detected in the student message, e.g. Hindi, Hinglish, English, Bengali.',
            },
            mascotState: {
              type: 'string',
              enum: ['speaking', 'encouraging', 'celebrating', 'thinking'],
            },
            hintNote: {
              type: 'string',
              description: 'Optional brief hint or guiding prompt if the student is solving a problem.',
            },
            languageAccuracyNote: {
              type: 'string',
              description: 'Optional honest note if any regional or experimental term is approximated using standard academic vocabulary.',
            },
            keyTerms: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  term: { type: 'string' },
                  meaning: { type: 'string' },
                },
                required: ['term', 'meaning'],
              },
            },
            followUpQuestion: {
              type: 'string',
              description: 'One short question to check understanding.',
            },
          },
          required: ['reply', 'detectedLanguage', 'mascotState', 'keyTerms', 'followUpQuestion'],
        },
      },
    });

    const rawParsed = safeJsonParse(interaction.output_text, {
      reply: typeof interaction.output_text === 'string' ? interaction.output_text : '',
      detectedLanguage: 'Unknown',
      mascotState: 'speaking',
      hintNote: '',
      languageAccuracyNote: '',
      keyTerms: [] as Array<{ term: string; meaning: string }>,
      followUpQuestion: '',
    });

    const sanitizedReply = typeof rawParsed.reply === 'string' ? rawParsed.reply.trim().slice(0, 12000) : '';
    if (!sanitizedReply) {
      res.status(502).json({ error: 'Bhasha Bot returned an empty response. Please try asking again.' });
      return;
    }

    const sanitizedPayload = {
      reply: sanitizedReply,
      detectedLanguage:
        typeof rawParsed.detectedLanguage === 'string'
          ? rawParsed.detectedLanguage.trim().slice(0, 40) || 'Unknown'
          : 'Unknown',
      mascotState: sanitizeMascotState(rawParsed.mascotState),
      hintNote: typeof rawParsed.hintNote === 'string' ? rawParsed.hintNote.trim().slice(0, 600) : '',
      languageAccuracyNote:
        typeof rawParsed.languageAccuracyNote === 'string'
          ? rawParsed.languageAccuracyNote.trim().slice(0, 400)
          : '',
      keyTerms: sanitizeKeyTerms(rawParsed.keyTerms),
      followUpQuestion:
        typeof rawParsed.followUpQuestion === 'string' ? rawParsed.followUpQuestion.trim().slice(0, 400) : '',
    };

    let saved = false;
    let saveWarning: string | null = null;
    let userMessageId: string | null = null;
    let assistantMessageId: string | null = null;
    let sessionTitle: string | null = ownedSession?.title ?? null;
    let xpAwarded = 0;

    // Persist messages only after Gemini succeeds and ownership was verified
    if (supabase && req.supabaseUser) {
      const uid = req.supabaseUser.id;
      let duplicateRecent = false;

      if (ownedSession) {
        try {
          const { data: lastUserMsg } = await supabase
            .from('ai_messages')
            .select('id, content, created_at')
            .eq('session_id', ownedSession.id)
            .eq('user_id', uid)
            .eq('role', 'user')
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle();

          if (
            lastUserMsg &&
            lastUserMsg.content === cleanMessage &&
            Date.now() - new Date(String(lastUserMsg.created_at)).getTime() < 15_000
          ) {
            duplicateRecent = true;
            userMessageId = String(lastUserMsg.id);
            saved = true;
          } else {
            const effectiveLangCode = resolvedLanguage.code in LANGUAGE_MAP ? resolvedLanguage.code : null;
            const { data: insertedRows, error: insertError } = await supabase
              .from('ai_messages')
              .insert([
                {
                  session_id: ownedSession.id,
                  user_id: uid,
                  role: 'user',
                  content: cleanMessage,
                  detected_language: safeSelectedLang in LANGUAGE_MAP ? safeSelectedLang : null,
                },
                {
                  session_id: ownedSession.id,
                  user_id: uid,
                  role: 'assistant',
                  content: sanitizedPayload.reply,
                  detected_language: effectiveLangCode,
                  mascot_state: sanitizedPayload.mascotState,
                  key_terms: sanitizedPayload.keyTerms,
                },
              ])
              .select('id, role');

            if (insertError) {
              saveWarning = 'Reply generated, but this message could not be saved to your cloud history.';
            } else {
              saved = true;
              const uRow = insertedRows?.find((r) => r.role === 'user');
              const aRow = insertedRows?.find((r) => r.role === 'assistant');
              userMessageId = uRow ? String(uRow.id) : null;
              assistantMessageId = aRow ? String(aRow.id) : null;

              const sessionPatch: Record<string, unknown> = {
                updated_at: new Date().toISOString(),
                language_code: safeSelectedLang,
              };
              if (ownedSession.title === 'Learning Conversation') {
                const nextTitle = deriveSessionTitle(cleanMessage);
                sessionPatch.title = nextTitle;
                sessionTitle = nextTitle;
              }
              await supabase
                .from('ai_sessions')
                .update(sessionPatch)
                .eq('id', ownedSession.id)
                .eq('user_id', uid);
            }
          }
        } catch {
          saveWarning = 'Reply generated, but this message could not be saved to your cloud history.';
        }
      }

      // Record server-verified mentor XP and re-evaluate achievements/missions (skip on rapid duplicate retry)
      if (!duplicateRecent) {
        try {
          const xpEvent = await recordXpEvent(
            supabase,
            uid,
            'mentor_question',
            assistantMessageId,
            SERVER_XP.mentorQuestion,
            `Asked Bhasha Bot (${safeSubject.slice(0, 40)})`,
          );
          if (xpEvent.inserted) xpAwarded = xpEvent.xpAwarded;
          await evaluateAndSyncAchievementsAndMissions(supabase, uid);
          await recomputeProfileTotals(supabase, uid, true);
        } catch {
          // Never fail the Gemini tutoring reply if background XP sync hits a transient DB issue
        }
      }
    }

    const responsePayload: Record<string, unknown> = {
      ...sanitizedPayload,
      responseLanguageCode: resolvedLanguage.code,
      responseLanguageName: resolvedLanguage.name,
      languageSource: resolvedLanguage.source,
      sessionId: ownedSession?.id ?? null,
      sessionTitle,
      userMessageId,
      assistantMessageId,
      saved,
      saveWarning,
      xpAwarded,
    };

    if (dedupKey) {
      cacheMentorResponse(dedupKey, responsePayload);
    }

    res.json(responsePayload);
  } catch (err) {
    const info = extractGeminiErrorMessage(err);
    res.status(info.status).json({ error: info.message });
  }
});

// -----------------------------------------------------------------------------
// 2. Multilingual Lesson Explanation Bridge
// -----------------------------------------------------------------------------
app.post('/api/lesson/explain', rateLimit(20), async (req: Request, res: Response) => {
  try {
    const { title, content, targetLanguage = 'en', gradeLevel = 'Class 9' } = req.body ?? {};
    if (typeof title !== 'string' || typeof content !== 'string') {
      res.status(400).json({ error: 'Lesson title and content are required.' });
      return;
    }
    const langName = LANGUAGE_MAP[String(targetLanguage)] ?? 'English';
    const ai = getGeminiClient();
    const interaction = await ai.interactions.create({
      model: GEMINI_TEXT_MODEL,
      input: `Lesson: ${title.slice(0, 140)}\nConcept content:\n${content.slice(0, 2400)}`,
      system_instruction: `Explain this school lesson clearly in ${langName} for a ${String(gradeLevel).slice(0, 30)} student. Preserve accurate scientific/mathematical terms with brief parenthetical glosses where useful. Give one everyday example and a 2-sentence takeaway.`,
      store: false,
      generation_config: { thinking_level: 'low' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            explanation: { type: 'string' },
            example: { type: 'string' },
            takeaway: { type: 'string' },
            terms: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  term: { type: 'string' },
                  localExplanation: { type: 'string' },
                },
                required: ['term', 'localExplanation'],
              },
            },
          },
          required: ['explanation', 'example', 'takeaway', 'terms'],
        },
      },
    });
    res.json(safeJsonParse(interaction.output_text, { explanation: interaction.output_text || '', example: '', takeaway: '', terms: [] }));
  } catch (err) {
    const info = extractGeminiErrorMessage(err);
    res.status(info.status).json({ error: info.message });
  }
});

// -----------------------------------------------------------------------------
// 3. Adaptive Practice Question Generator
// -----------------------------------------------------------------------------
app.post('/api/assessment/generate', rateLimit(15), async (req: Request, res: Response) => {
  try {
    const {
      subject = 'Science',
      topic = 'States of Matter',
      targetLanguage = 'en',
      gradeLevel = 'Class 9',
      blindSpots = [],
      count = 4,
    } = req.body ?? {};
    const qCount = Math.min(Math.max(Number(count) || 4, 2), 6);
    const langName = LANGUAGE_MAP[String(targetLanguage)] ?? 'English';
    const focusNote =
      Array.isArray(blindSpots) && blindSpots.length > 0
        ? `Prioritize assessing these previously missed concepts: ${blindSpots.slice(0, 4).join(', ')}.`
        : '';

    const ai = getGeminiClient();
    const interaction = await ai.interactions.create({
      model: GEMINI_TEXT_MODEL,
      input: `Generate ${qCount} conceptual multiple-choice questions on "${String(topic).slice(0, 100)}" (${String(subject).slice(0, 50)}) for grade ${String(gradeLevel).slice(0, 30)} in ${langName}. ${focusNote}`,
      system_instruction: `Create accurate, curriculum-aligned multiple-choice questions testing real conceptual understanding (not trivia). Each question has 4 distinct options, one unambiguous correctIndex (0-3), a short hint before answering, a concise explanation, and the specific conceptLabel being tested. Preserve accurate technical terms.`,
      store: false,
      generation_config: { thinking_level: 'low' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            questions: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  id: { type: 'string' },
                  conceptLabel: { type: 'string' },
                  question: { type: 'string' },
                  options: { type: 'array', items: { type: 'string' } },
                  correctIndex: { type: 'integer' },
                  hint: { type: 'string' },
                  explanation: { type: 'string' },
                },
                required: ['id', 'conceptLabel', 'question', 'options', 'correctIndex', 'hint', 'explanation'],
              },
            },
          },
          required: ['questions'],
        },
      },
    });
    const parsed = safeJsonParse<{ questions: unknown[] }>(interaction.output_text, { questions: [] });
    if (!Array.isArray(parsed.questions) || parsed.questions.length === 0) {
      res.status(502).json({ error: 'Could not generate assessment questions. Please try again.' });
      return;
    }
    res.json(parsed);
  } catch (err) {
    const info = extractGeminiErrorMessage(err);
    res.status(info.status).json({ error: info.message });
  }
});

// -----------------------------------------------------------------------------
// 4. MindTrace & BlindSpot Diagnostic Engine
// -----------------------------------------------------------------------------
app.post('/api/diagnostics/analyze', rateLimit(15), async (req: AuthedRequest, res: Response) => {
  try {
    const { subject = 'Science', topic = '', targetLanguage = 'en', responses = [] } = req.body ?? {};
    if (!Array.isArray(responses) || responses.length === 0) {
      res.status(400).json({ error: 'Submitted assessment responses are required for analysis.' });
      return;
    }
    const langName = LANGUAGE_MAP[String(targetLanguage)] ?? 'English';
    const safeResponses = responses.slice(0, 10).map((r) => ({
      conceptLabel: String(r.conceptLabel ?? '').slice(0, 80),
      question: String(r.question ?? '').slice(0, 300),
      studentAnswer: String(r.studentAnswer ?? '').slice(0, 200),
      correctAnswer: String(r.correctAnswer ?? '').slice(0, 200),
      isCorrect: Boolean(r.isCorrect),
    }));

    const ai = getGeminiClient();
    const interaction = await ai.interactions.create({
      model: GEMINI_TEXT_MODEL,
      input: `Subject: ${String(subject).slice(0, 60)}\nTopic: ${String(topic).slice(0, 100)}\nActual Student Responses:\n${JSON.stringify(safeResponses, null, 2)}`,
      system_instruction: `You are MindTrace and BlindSpot, BHASHAVERSE AI's honest diagnostic engine. Respond in ${langName}.
Analyze ONLY the student's actual submitted answers above.
Never invent scores, historical trends, or unassessed mastery claims.
Clearly separate:
1. demonstratedStrengths (concepts answered correctly right now)
2. blindSpots (specific conceptual gaps shown by wrong answers — leave empty array if all correct!)
3. prerequisiteSuggestions (foundational concepts worth reviewing before advancing, labeled as inferred learning needs)
4. nextSteps (practical next study action).`,
      store: false,
      generation_config: { thinking_level: 'low' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            understandingSummary: { type: 'string' },
            demonstratedStrengths: { type: 'array', items: { type: 'string' } },
            blindSpots: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  conceptName: { type: 'string' },
                  severity: { type: 'string', enum: ['low', 'moderate', 'high'] },
                  evidenceNote: { type: 'string' },
                  reviewTip: { type: 'string' },
                },
                required: ['conceptName', 'severity', 'evidenceNote', 'reviewTip'],
              },
            },
            prerequisiteSuggestions: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  concept: { type: 'string' },
                  reason: { type: 'string' },
                },
                required: ['concept', 'reason'],
              },
            },
            nextSteps: { type: 'string' },
          },
          required: ['understandingSummary', 'demonstratedStrengths', 'blindSpots', 'prerequisiteSuggestions', 'nextSteps'],
        },
      },
    });

    const parsed = safeJsonParse(interaction.output_text, {
      understandingSummary: 'Assessment completed.',
      demonstratedStrengths: [],
      blindSpots: [],
      prerequisiteSuggestions: [],
      nextSteps: 'Review any missed questions and ask Bhasha Bot for a step-by-step walkthrough.',
    });
    res.json(parsed);
  } catch (err) {
    const info = extractGeminiErrorMessage(err);
    res.status(info.status).json({ error: info.message });
  }
});

// -----------------------------------------------------------------------------
// 5. Textbook Intelligence (Authenticated Library, Extraction, Embeddings & RAG)
// -----------------------------------------------------------------------------
const ALLOWED_TEXTBOOK_MODES = new Set(['answer', 'simplify', 'summary', 'exercise', 'questions']);

function computeEmbeddingStatus(total: number, embedded: number): TextbookEmbeddingStatus {
  if (total <= 0) return 'pending';
  if (embedded >= total) return 'complete';
  if (embedded > 0) return 'partial';
  return 'lexical_only';
}

app.get('/api/textbooks', requireSupabaseUser, rateLimit(60), async (req: AuthedRequest, res: Response) => {
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    res.status(503).json({ error: 'Database storage is not configured on the server.' });
    return;
  }
  try {
    const textbooks = await listUserTextbooks(supabase, req.supabaseUser!.id);
    res.json({ textbooks });
  } catch {
    res.status(500).json({ error: 'Could not load your textbook library.' });
  }
});

app.get('/api/textbooks/:bookId', requireSupabaseUser, rateLimit(60), async (req: AuthedRequest, res: Response) => {
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    res.status(503).json({ error: 'Database storage is not configured on the server.' });
    return;
  }
  try {
    const result = await getTextbookWithPreview(supabase, req.supabaseUser!.id, req.params.bookId);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({
      ...result.textbook,
      previewChunks: result.previewChunks,
    });
  } catch {
    res.status(500).json({ error: 'Could not load textbook details.' });
  }
});

app.get(
  '/api/textbooks/:bookId/download-url',
  requireSupabaseUser,
  rateLimit(30),
  async (req: AuthedRequest, res: Response) => {
    const supabase = getSupabaseAdmin();
    if (!supabase) {
      res.status(503).json({ error: 'Database storage is not configured on the server.' });
      return;
    }
    try {
      const result = await createTextbookSignedUrl(supabase, req.supabaseUser!.id, req.params.bookId);
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json({ url: result.url, expiresIn: result.expiresIn, fileName: result.fileName });
    } catch {
      res.status(500).json({ error: 'Could not generate a secure file link.' });
    }
  },
);

app.delete(
  '/api/textbooks/:bookId',
  requireSupabaseUser,
  rateLimit(20),
  async (req: AuthedRequest, res: Response) => {
    const supabase = getSupabaseAdmin();
    if (!supabase) {
      res.status(503).json({ error: 'Database storage is not configured on the server.' });
      return;
    }
    try {
      const result = await deleteUserTextbook(supabase, req.supabaseUser!.id, req.params.bookId);
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json({ deleted: true, bookId: req.params.bookId, storageWarning: result.storageWarning });
    } catch {
      res.status(500).json({ error: 'Could not delete textbook.' });
    }
  },
);

app.post(
  '/api/textbooks/:bookId/reindex',
  requireSupabaseUser,
  rateLimit(6),
  async (req: AuthedRequest, res: Response) => {
    const supabase = getSupabaseAdmin();
    if (!supabase) {
      res.status(503).json({ error: 'Database storage is not configured on the server.' });
      return;
    }
    try {
      const result = await reindexTextbookEmbeddings(supabase, req.supabaseUser!.id, req.params.bookId);
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json({
        textbook: result.textbook,
        newlyEmbeddedCount: result.newlyEmbeddedCount,
        failedCount: result.failedCount,
      });
    } catch {
      res.status(500).json({ error: 'Could not reindex textbook embeddings.' });
    }
  },
);

app.post('/api/textbook/extract', rateLimit(10), async (req: AuthedRequest, res: Response) => {
  try {
    // Reject invalid or expired Bearer tokens rather than silently falling back to guest mode
    if (req.headers.authorization && !req.supabaseUser) {
      res.status(401).json({ error: 'Invalid or expired authentication token. Please sign in again.' });
      return;
    }

    const { title, fileName, mimeType, base64Data, rawText, subject, languageCode, sessionKey = 'default' } =
      req.body ?? {};
    const safeTitle = typeof title === 'string' && title.trim() ? title.trim().slice(0, 180) : 'Uploaded Textbook';
    const subjectId = resolveSubjectId(subject);
    const safeLanguageCode =
      typeof languageCode === 'string' && LANGUAGE_MAP[languageCode.trim().toLowerCase()]
        ? languageCode.trim().toLowerCase()
        : null;

    let fileBuffer: Buffer;
    let validatedFileName: string;
    let validatedMimeType: 'application/pdf' | 'text/plain';
    let validatedExt: '.pdf' | '.txt';
    let pageCount: number | null = null;
    let chunks: TextbookChunk[] = [];
    let extractionMethod: TextbookExtractionMethod = 'pasted_text';

    if (typeof rawText === 'string' && rawText.trim().length > 0) {
      if (rawText.length > MAX_RAW_TEXT_CHARS) {
        res.status(400).json({ error: `Pasted text exceeds the ${MAX_RAW_TEXT_CHARS.toLocaleString()} character limit.` });
        return;
      }
      const normalized = rawText.trim();
      fileBuffer = Buffer.from(normalized, 'utf8');
      validatedFileName = sanitizeFileName(fileName || `${safeTitle}.txt`, '.txt').replace(/\.pdf$/i, '.txt');
      validatedMimeType = 'text/plain';
      validatedExt = '.txt';
      extractionMethod = 'pasted_text';
      chunks = chunkPages([{ pageNumber: null, text: normalized }]);
    } else if (typeof base64Data === 'string' && base64Data.length > 0) {
      const cleanedBase64 = base64Data.replace(/\s+/g, '');
      if (!/^[A-Za-z0-9+/=]+$/.test(cleanedBase64)) {
        res.status(400).json({ error: 'Invalid file encoding.' });
        return;
      }
      fileBuffer = Buffer.from(cleanedBase64, 'base64');
      const validation = validateTextbookUpload({
        fileName,
        mimeType,
        buffer: fileBuffer,
      });
      if (!validation.ok) {
        res.status(validation.status).json({ error: validation.error });
        return;
      }
      validatedFileName = validation.fileName;
      validatedMimeType = validation.mimeType;
      validatedExt = validation.ext;

      if (validatedMimeType === 'application/pdf') {
        let parseFailed = false;
        let rawCharCount = 0;
        try {
          const extracted = await extractPdfBuffer(fileBuffer);
          pageCount = extracted.pageCount;
          chunks = extracted.chunks;
          rawCharCount = extracted.rawCharCount;
          extractionMethod = 'pdf_parse';
        } catch {
          parseFailed = true;
          chunks = [];
          rawCharCount = 0;
        }

        // Fall back to Gemini OCR only when text-layer extraction yielded no usable text
        if (chunks.length === 0 || rawCharCount < 30) {
          try {
            const ai = getGeminiClient();
            const ocr = await ai.interactions.create({
              model: GEMINI_TEXT_MODEL,
              input: [
                { type: 'document', mime_type: 'application/pdf', data: cleanedBase64 },
                {
                  type: 'text',
                  text: 'Extract the legible educational text from this PDF faithfully. Prefix each page section with [PAGE N] when page numbers are visible. Do not invent missing text.',
                },
              ],
              store: false,
              generation_config: { thinking_level: 'minimal' },
            });
            const ocrDoc = parseOcrExtractedText(ocr.output_text || '');
            if (ocrDoc.chunks.length > 0) {
              chunks = ocrDoc.chunks;
              pageCount = ocrDoc.pageCount ?? pageCount;
              extractionMethod = 'gemini_ocr';
            } else if (parseFailed) {
              res.status(422).json({
                error: 'Could not extract readable text from this PDF. The file may be corrupted, encrypted, or blank.',
              });
              return;
            }
          } catch (ocrErr) {
            if (chunks.length === 0) {
              const info = extractGeminiErrorMessage(ocrErr, 'ocr');
              if (info.retryAfterSeconds !== undefined) {
                res.setHeader('Retry-After', String(info.retryAfterSeconds));
              }
              res.status(parseFailed ? 422 : info.status).json({
                error: parseFailed
                  ? 'PDF parsing failed and OCR fallback could not read this document.'
                  : info.message,
                code: parseFailed ? 'pdf_extraction_failed' : info.code,
                ...(info.retryAfterSeconds !== undefined && !parseFailed
                  ? { retryAfterSeconds: info.retryAfterSeconds }
                  : {}),
              });
              return;
            }
          }
        }
      } else {
        const textContent = fileBuffer.toString('utf8').slice(0, MAX_RAW_TEXT_CHARS).trim();
        extractionMethod = 'plain_text';
        chunks = chunkPages([{ pageNumber: null, text: textContent }]);
      }
    } else {
      res.status(400).json({ error: 'Please upload a PDF/TXT file or paste textbook text.' });
      return;
    }

    if (chunks.length === 0) {
      res.status(422).json({ error: 'No readable text could be extracted from this document.' });
      return;
    }

    // Generate 768-dim RETRIEVAL_DOCUMENT embeddings sequentially in multi-text batches
    const batch = await embedTextsInBatches(
      chunks.map((c) => c.content),
      {
        taskType: 'RETRIEVAL_DOCUMENT',
        title: safeTitle,
        outputDimensionality: EMBEDDING_DIMENSION,
        batchSize: DEFAULT_EMBED_BATCH_SIZE,
        batchDelayMs: DEFAULT_EMBED_BATCH_DELAY_MS,
      },
    );

    const chunksWithEmbeddings: TextbookChunk[] = chunks.map((chunk, idx) => ({
      ...chunk,
      embedding: batch.results[idx]?.values ?? null,
    }));

    const embeddingStatus = computeEmbeddingStatus(chunksWithEmbeddings.length, batch.embeddedCount);
    const embeddingWarning =
      batch.failedCount > 0 && batch.firstError
        ? `${batch.embeddedCount}/${chunksWithEmbeddings.length} passages embedded (${batch.firstError})`
        : null;

    // Authenticated path: persist strictly to Supabase Storage + PostgreSQL with real UUID & orphan cleanup
    if (req.supabaseUser) {
      const supabase = getSupabaseAdmin();
      if (!supabase) {
        res.status(503).json({
          error: 'Database storage is not configured on the server.',
          code: 'storage_not_configured',
        });
        return;
      }

      try {
        const saved = await persistTextbookWithChunks(supabase, req.supabaseUser.id, {
          title: safeTitle,
          fileName: validatedFileName,
          ext: validatedExt,
          mimeType: validatedMimeType,
          fileBuffer,
          pageCount,
          subjectId,
          languageCode: safeLanguageCode,
          extractionMethod,
          chunks: chunksWithEmbeddings,
          embeddedChunkCount: batch.embeddedCount,
          embeddingStatus,
          embeddingError: embeddingWarning,
        });

        res.status(201).json({
          ...saved.textbook,
          previewChunks: saved.previewChunks,
        });
      } catch {
        // Never classify Supabase Storage/PostgreSQL failures as Gemini AI rate limits
        console.warn('[textbooks:extract] persistence failed');
        res.status(500).json({
          error: 'Could not save the textbook to private storage or database.',
          code: 'storage_persistence_failed',
        });
      }
      return;
    }

    // Guest path: ephemeral session-scoped memory only (no database or Storage write)
    const guestBookId = `book_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const safeSession = String(sessionKey).slice(0, 64);
    const createdAt = new Date().toISOString();

    storeGuestTextbook(`${safeSession}:${guestBookId}`, {
      id: guestBookId,
      title: safeTitle,
      fileName: validatedFileName,
      mimeType: validatedMimeType,
      fileSizeBytes: fileBuffer.length,
      pageCount,
      chunkCount: chunksWithEmbeddings.length,
      embeddedChunkCount: batch.embeddedCount,
      embeddingStatus,
      extractionMethod,
      errorMessage: embeddingWarning,
      chunks: chunksWithEmbeddings,
      createdAt,
    });

    res.json({
      id: guestBookId,
      title: safeTitle,
      fileName: validatedFileName,
      mimeType: validatedMimeType,
      fileSizeBytes: fileBuffer.length,
      pageCount,
      chunkCount: chunksWithEmbeddings.length,
      embeddedChunkCount: batch.embeddedCount,
      status: 'ready',
      embeddingStatus,
      extractionMethod,
      errorMessage: embeddingWarning,
      subjectId,
      languageCode: safeLanguageCode,
      createdAt,
      updatedAt: createdAt,
      source: 'guest',
      previewChunks: chunksWithEmbeddings.slice(0, 6).map(({ chunkIndex, pageNumber, content }) => ({
        chunkIndex,
        pageNumber,
        content: content.slice(0, 400),
      })),
    });
  } catch {
    console.warn('[textbooks:extract] unexpected processing failure');
    res.status(500).json({
      error: 'Could not process the textbook upload right now.',
      code: 'textbook_processing_failed',
    });
  }
});

app.post('/api/textbook/query', rateLimit(20), async (req: AuthedRequest, res: Response) => {
  try {
    if (req.headers.authorization && !req.supabaseUser) {
      res.status(401).json({ error: 'Invalid or expired authentication token. Please sign in again.' });
      return;
    }

    const {
      bookId,
      sessionKey = 'default',
      chunks: clientChunks,
      question,
      mode = 'answer',
      targetLanguage = 'en',
      bridgeLanguage = 'en',
    } = req.body ?? {};

    if (typeof bookId !== 'string' || !bookId.trim()) {
      res.status(400).json({ error: 'A valid textbook ID is required.' });
      return;
    }

    if (typeof question !== 'string' || question.trim().length === 0) {
      res.status(400).json({ error: 'Please enter a question or study request.' });
      return;
    }

    const trimmedQuestion = question.trim().slice(0, 1500);
    const normalizedMode = ALLOWED_TEXTBOOK_MODES.has(String(mode)) ? String(mode) : 'answer';
    const trimmedBookId = bookId.trim();

    const queryText =
      normalizedMode === 'summary'
        ? `${trimmedQuestion} main concepts definitions summary key points`
        : trimmedQuestion;

    let bookTitle = 'Uploaded chapter';
    let retrieved: Array<{
      chunkIndex: number;
      pageNumber: number | null;
      content: string;
      tokenEstimate: number;
      semanticScore: number;
      lexicalScore: number;
      score: number;
      matchMethod: 'hybrid_pgvector' | 'semantic' | 'lexical';
    }> = [];
    let matchMethod: 'hybrid_pgvector' | 'semantic' | 'lexical' = 'lexical';
    let embeddingWarning: string | null = null;
    let isPersistedBook = false;

    if (isValidUuid(trimmedBookId)) {
      if (!req.supabaseUser) {
        res.status(401).json({ error: 'Please sign in to query your saved textbook library.' });
        return;
      }
      const supabase = getSupabaseAdmin();
      if (!supabase) {
        res.status(503).json({ error: 'Database storage is not configured on the server.' });
        return;
      }

      const dbResult = await retrieveTextbookChunksFromDb(
        supabase,
        req.supabaseUser.id,
        trimmedBookId,
        queryText,
        normalizedMode,
        6,
      );
      if (!dbResult.ok) {
        res.status(dbResult.status).json({ error: dbResult.error });
        return;
      }

      isPersistedBook = true;
      bookTitle = dbResult.textbook.title;
      retrieved = dbResult.chunks;
      matchMethod = dbResult.matchMethod;
      embeddingWarning = dbResult.embeddingWarning;
    } else {
      // Strictly separate authenticated and guest textbook spaces
      if (req.supabaseUser) {
        res.status(400).json({ error: 'Invalid textbook ID for authenticated account.' });
        return;
      }

      const cached = sessionTextbooks.get(`${String(sessionKey).slice(0, 64)}:${trimmedBookId}`);
      const availableChunks: TextbookChunk[] =
        cached?.chunks ??
        (Array.isArray(clientChunks)
          ? clientChunks.slice(0, 60).map((c, i) => ({
              chunkIndex: Number(c?.chunkIndex ?? i),
              pageNumber: typeof c?.pageNumber === 'number' && c.pageNumber > 0 ? Math.floor(c.pageNumber) : null,
              content: String(c?.content ?? '').slice(0, 1200),
              tokenEstimate: 0,
            }))
          : []);

      if (availableChunks.length === 0) {
        res.status(404).json({ error: 'Textbook content not found. Please upload or paste a chapter first.' });
        return;
      }

      bookTitle = cached?.title || 'Uploaded chapter';
      if (normalizedMode === 'summary') {
        retrieved = availableChunks.slice(0, 6).map((c) => ({
          ...c,
          semanticScore: 0,
          lexicalScore: 1,
          score: 1,
          matchMethod: 'lexical' as const,
        }));
        matchMethod = 'lexical';
      } else {
        retrieved = await retrieveRelevantChunks(availableChunks, queryText, 5);
        matchMethod = retrieved.some((r) => r.matchMethod === 'semantic') ? 'semantic' : 'lexical';
      }
    }

    const sufficient = hasSufficientEvidence(retrieved, normalizedMode);
    const resolvedLang = resolveResponseLanguage({
      message: trimmedQuestion,
      selectedLanguage: typeof targetLanguage === 'string' ? targetLanguage : 'en',
      bridgeLanguage: typeof bridgeLanguage === 'string' ? bridgeLanguage : 'en',
    });

    const contextBlock =
      retrieved.length > 0
        ? retrieved
            .map(
              (c, idx) =>
                `[Passage ${idx + 1}${c.pageNumber ? `, Page ${c.pageNumber}` : ', Page number unavailable'}]\n${c.content}`,
            )
            .join('\n\n')
        : 'NO MATCHING PASSAGES FOUND.';

    const modeInstructions: Record<string, string> = {
      answer: 'Answer the student question using ONLY the retrieved textbook passages first. Clearly distinguish any general background explanation.',
      simplify: 'Explain the relevant textbook passage in simpler, student-friendly language with everyday analogies.',
      summary: 'Create a structured chapter summary strictly reflecting the retrieved passages.',
      exercise: 'Walk through the textbook exercise step by step with hints before the final conclusion.',
      questions: 'Generate 3 grounded practice questions based strictly on the retrieved textbook passages.',
    };

    const evidenceDirective = sufficient
      ? '- Base textbookAnswer strictly on the retrieved passages and cite only verified passage page numbers.'
      : '- The retrieved passages do NOT contain sufficient evidence to answer this question. You MUST set foundInTextbook to false, leave citations as an empty array [], and clearly state in textbookAnswer that the uploaded textbook does not contain enough information to answer this directly. You may offer brief helpful context separately inside generalKnowledgeNote.';

    const ai = getGeminiClient();
    const interaction = await ai.interactions.create({
      model: GEMINI_TEXT_MODEL,
      input: `Retrieved Textbook Passages:\n${contextBlock}\n\nStudent Request (${normalizedMode}): ${trimmedQuestion}`,
      system_instruction: `You are BHASHAVERSE AI Textbook Assistant.
${buildMentorLanguageInstructions(resolvedLang)}
${modeInstructions[normalizedMode] ?? modeInstructions.answer}
Strict grounding rules:
- NEVER fabricate quotations, formulas, or page numbers.
- Cite only exact page numbers explicitly shown in the passage headers above (or null if header says "Page number unavailable").
${evidenceDirective}
- Put any optional extra helpful context that is NOT directly in the uploaded text inside generalKnowledgeNote.
- Preserve scientific terminology and include bilingual technical terms where helpful.`,
      store: false,
      generation_config: { thinking_level: 'low' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            foundInTextbook: { type: 'boolean' },
            textbookAnswer: { type: 'string' },
            generalKnowledgeNote: { type: 'string' },
            citations: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  pageNumber: { type: ['integer', 'null'] },
                  excerpt: { type: 'string' },
                },
                required: ['pageNumber', 'excerpt'],
              },
            },
          },
          required: ['foundInTextbook', 'textbookAnswer', 'generalKnowledgeNote', 'citations'],
        },
      },
    });

    const parsed = safeJsonParse(interaction.output_text, {
      foundInTextbook: sufficient,
      textbookAnswer: interaction.output_text || 'Could not generate a grounded response.',
      generalKnowledgeNote: '',
      citations: [] as Array<{ pageNumber: number | null; excerpt: string }>,
    });

    // Server-side citation & evidence verification: never trust model-claimed page numbers blindly
    const verifiedFound = Boolean(sufficient && parsed.foundInTextbook);
    const verifiedCitations = verifiedFound ? validateCitations(parsed.citations, retrieved) : [];

    const supabase = getSupabaseAdmin();
    if (supabase && req.supabaseUser && isPersistedBook) {
      try {
        await recordXpEvent(
          supabase,
          req.supabaseUser.id,
          'textbook_query',
          trimmedBookId,
          SERVER_XP.textbookQuery,
          `Textbook query: ${bookTitle.slice(0, 120)}`,
        );
        await evaluateAndSyncAchievementsAndMissions(supabase, req.supabaseUser.id);
        await recomputeProfileTotals(supabase, req.supabaseUser.id, true);
      } catch {
        // Do not block the grounded textbook answer on XP ledger errors
      }
    }

    res.json({
      foundInTextbook: verifiedFound,
      textbookAnswer: String(parsed.textbookAnswer ?? '').trim(),
      generalKnowledgeNote: String(parsed.generalKnowledgeNote ?? '').trim(),
      citations: verifiedCitations,
      retrievedCount: retrieved.length,
      matchMethod,
      embeddingWarning,
      responseLanguageCode: resolvedLang.code,
      responseLanguageName: resolvedLang.name,
      languageSource: resolvedLang.source,
    });
  } catch (err) {
    const info = extractGeminiErrorMessage(err, 'textbook_query');
    if (info.retryAfterSeconds !== undefined) {
      res.setHeader('Retry-After', String(info.retryAfterSeconds));
    }
    res.status(info.status).json({
      error: info.message,
      code: info.code,
      ...(info.retryAfterSeconds !== undefined ? { retryAfterSeconds: info.retryAfterSeconds } : {}),
    });
  }
});

// -----------------------------------------------------------------------------
// Vite Dev Middleware / Production Static Hosting
// -----------------------------------------------------------------------------
async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    } else {
      app.get('/', (_req, res) => {
        res.json({ ok: true, service: 'bhashaverse-ai-api' });
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`BHASHAVERSE AI server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
