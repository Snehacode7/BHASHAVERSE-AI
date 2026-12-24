import { getAccessToken } from './supabase';
import { buildApiUrl, normalizeApiBaseUrl } from './apiBase';
import type {
  AssessmentQuestion,
  GradeLevel,
  MascotState,
  StudentProfile,
  TextbookAnswer,
  TextbookDocument,
  TextbookSummary,
} from '../types';

const API_BASE_URL = normalizeApiBaseUrl(import.meta.env.VITE_API_BASE_URL as string | undefined);

async function apiFetch<T>(
  url: string,
  body?: unknown,
  method = 'POST',
  accessToken?: string,
): Promise<T> {
  const token = accessToken ?? (await getAccessToken());
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const response = await fetch(buildApiUrl(url, API_BASE_URL), {
    method,
    headers,
    body: method === 'GET' || method === 'DELETE' ? undefined : JSON.stringify(body ?? {}),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const err = new Error(data?.error || `Request failed (${response.status})`) as Error & {
      status?: number;
      code?: string;
    };
    err.status = response.status;
    if (typeof data?.code === 'string') err.code = data.code;
    throw err;
  }
  return data as T;
}

export function checkApiHealth(): Promise<{
  ok: boolean;
  supabaseStatus: string;
  supabaseConfigured: boolean;
  geminiConfigured: boolean;
}> {
  return apiFetch('/api/health', undefined, 'GET');
}

export interface AiSessionSummary {
  id: string;
  subject_id: string | null;
  topic_id: string | null;
  title: string;
  language_code: string;
  created_at: string;
  updated_at: string;
}

export interface AiMessageRecord {
  id: string;
  session_id: string;
  role: 'user' | 'assistant';
  content: string;
  detected_language: string | null;
  mascot_state: MascotState | null;
  key_terms: Array<{ term: string; meaning: string }>;
  created_at: string;
}

export interface MentorResponse {
  reply: string;
  detectedLanguage: string;
  mascotState: MascotState;
  hintNote?: string;
  languageAccuracyNote?: string;
  keyTerms: Array<{ term: string; meaning: string }>;
  followUpQuestion: string;
  responseLanguageCode?: string;
  responseLanguageName?: string;
  languageSource?: 'explicit_request' | 'selected_preference';
  sessionId?: string | null;
  sessionTitle?: string | null;
  userMessageId?: string | null;
  assistantMessageId?: string | null;
  saved?: boolean;
  saveWarning?: string | null;
  xpAwarded?: number;
  deduplicated?: boolean;
}

export function listMentorSessions(): Promise<{ sessions: AiSessionSummary[] }> {
  return apiFetch<{ sessions: AiSessionSummary[] }>('/api/mentor/sessions', undefined, 'GET');
}

export function createMentorSession(params: {
  title?: string;
  subject?: string;
  topicId?: string | null;
  languageCode?: string;
}): Promise<{ session: AiSessionSummary }> {
  return apiFetch<{ session: AiSessionSummary }>('/api/mentor/sessions', params, 'POST');
}

export function fetchMentorSessionMessages(
  sessionId: string,
): Promise<{ session: AiSessionSummary; messages: AiMessageRecord[] }> {
  return apiFetch<{ session: AiSessionSummary; messages: AiMessageRecord[] }>(
    `/api/mentor/sessions/${encodeURIComponent(sessionId)}/messages`,
    undefined,
    'GET',
  );
}

export function deleteMentorSession(
  sessionId: string,
): Promise<{ deleted: boolean; sessionId: string }> {
  return apiFetch<{ deleted: boolean; sessionId: string }>(
    `/api/mentor/sessions/${encodeURIComponent(sessionId)}`,
    undefined,
    'DELETE',
  );
}

export function askBhashaBot(params: {
  message: string;
  targetLanguage: string;
  bridgeLanguage: string;
  gradeLevel: string;
  subject: string;
  topicId?: string | null;
  lessonTitle?: string;
  lessonOverview?: string;
  hintMode: boolean;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  sessionId?: string | null;
  clientRequestId?: string;
}): Promise<MentorResponse> {
  return apiFetch<MentorResponse>('/api/mentor/chat', params);
}

export function explainLessonInLanguage(params: {
  title: string;
  content: string;
  targetLanguage: string;
  gradeLevel: string;
}): Promise<{
  explanation: string;
  example: string;
  takeaway: string;
  terms: Array<{ term: string; localExplanation: string }>;
}> {
  return apiFetch('/api/lesson/explain', params);
}

export function generateAssessmentQuestions(params: {
  subject: string;
  topic: string;
  targetLanguage: string;
  gradeLevel: string;
  blindSpots?: string[];
  count?: number;
}): Promise<{ questions: AssessmentQuestion[] }> {
  return apiFetch('/api/assessment/generate', params);
}

export function analyzeDiagnostics(params: {
  subject: string;
  topic: string;
  targetLanguage: string;
  responses: Array<{
    conceptLabel: string;
    question: string;
    studentAnswer: string;
    correctAnswer: string;
    isCorrect: boolean;
  }>;
}): Promise<{
  understandingSummary: string;
  demonstratedStrengths: string[];
  blindSpots: Array<{
    conceptName: string;
    severity: 'low' | 'moderate' | 'high';
    evidenceNote: string;
    reviewTip: string;
  }>;
  prerequisiteSuggestions: Array<{ concept: string; reason: string }>;
  nextSteps: string;
}> {
  return apiFetch('/api/diagnostics/analyze', params);
}

export function listTextbooks(): Promise<{ textbooks: TextbookSummary[] }> {
  return apiFetch<{ textbooks: TextbookSummary[] }>('/api/textbooks', undefined, 'GET');
}

export function getTextbookDetails(bookId: string): Promise<TextbookDocument> {
  return apiFetch<TextbookDocument>(`/api/textbooks/${encodeURIComponent(bookId)}`, undefined, 'GET');
}

export function getTextbookDownloadUrl(
  bookId: string,
): Promise<{ url: string; expiresIn: number; fileName: string }> {
  return apiFetch<{ url: string; expiresIn: number; fileName: string }>(
    `/api/textbooks/${encodeURIComponent(bookId)}/download-url`,
    undefined,
    'GET',
  );
}

export function deleteTextbook(
  bookId: string,
): Promise<{ deleted: boolean; bookId: string; storageWarning: string | null }> {
  return apiFetch<{ deleted: boolean; bookId: string; storageWarning: string | null }>(
    `/api/textbooks/${encodeURIComponent(bookId)}`,
    undefined,
    'DELETE',
  );
}

export function reindexTextbook(bookId: string): Promise<{
  textbook: TextbookSummary;
  newlyEmbeddedCount: number;
  failedCount: number;
}> {
  return apiFetch<{
    textbook: TextbookSummary;
    newlyEmbeddedCount: number;
    failedCount: number;
  }>(`/api/textbooks/${encodeURIComponent(bookId)}/reindex`, {}, 'POST');
}

export function extractTextbook(params: {
  title: string;
  fileName: string;
  mimeType?: string;
  base64Data?: string;
  rawText?: string;
  subject?: string;
  languageCode?: string;
  sessionKey: string;
}): Promise<TextbookDocument> {
  return apiFetch('/api/textbook/extract', params);
}

export function queryTextbook(params: {
  bookId: string;
  sessionKey: string;
  chunks?: Array<{ chunkIndex: number; pageNumber: number | null; content: string }>;
  question: string;
  mode: 'answer' | 'simplify' | 'summary' | 'exercise' | 'questions';
  targetLanguage: string;
  bridgeLanguage?: string;
}): Promise<TextbookAnswer> {
  return apiFetch('/api/textbook/query', params);
}

export interface SupabaseProfileRow {
  id: string;
  display_name: string;
  grade_level: GradeLevel;
  learning_goal: string | null;
  primary_language: string;
  bridge_language: string | null;
  voice_enabled: boolean;
  reduced_motion: boolean;
  onboarding_done: boolean;
  total_xp?: number;
  current_streak?: number;
  longest_streak?: number;
  last_active_date?: string | null;
  created_at: string;
  updated_at?: string;
}

export function mapSupabaseProfileRow(
  row: SupabaseProfileRow,
  email: string,
  autoReadAloudFallback = false,
): StudentProfile {
  return {
    id: row.id,
    displayName: row.display_name,
    email,
    gradeLevel: row.grade_level,
    learningGoal: row.learning_goal ?? '',
    primaryLanguage: row.primary_language,
    bridgeLanguage: row.bridge_language ?? 'en',
    voiceEnabled: Boolean(row.voice_enabled),
    autoReadAloud: autoReadAloudFallback,
    reducedMotion: Boolean(row.reduced_motion),
    onboardingDone: Boolean(row.onboarding_done),
    authMode: 'supabase',
    createdAt: row.created_at,
  };
}

export function createStarterSupabaseProfile(user: {
  id: string;
  email?: string;
  user_metadata?: Record<string, unknown>;
  created_at?: string;
}): StudentProfile {
  const email = user.email ?? '';
  const metaName =
    typeof user.user_metadata?.display_name === 'string'
      ? user.user_metadata.display_name.trim()
      : '';
  return {
    id: user.id,
    displayName: metaName || (email ? email.split('@')[0] : 'Learner'),
    email,
    gradeLevel: 'Class 9',
    learningGoal: '',
    primaryLanguage: 'en',
    bridgeLanguage: 'en',
    voiceEnabled: true,
    autoReadAloud: false,
    reducedMotion: false,
    onboardingDone: false,
    authMode: 'supabase',
    createdAt: user.created_at ?? new Date().toISOString(),
  };
}

export async function fetchProfileFromSupabase(
  accessToken?: string,
): Promise<SupabaseProfileRow | null> {
  try {
    const res = await apiFetch<{ profile: SupabaseProfileRow }>(
      '/api/profile',
      undefined,
      'GET',
      accessToken,
    );
    return res.profile ?? null;
  } catch (err) {
    const status = (err as { status?: number })?.status;
    if (status === 404) {
      return null;
    }
    throw err;
  }
}

export function syncProfileToSupabase(
  profile: Record<string, unknown>,
  accessToken?: string,
): Promise<{ profile: SupabaseProfileRow }> {
  return apiFetch<{ profile: SupabaseProfileRow }>('/api/profile', profile, 'PUT', accessToken);
}

export interface CloudProgressSnapshot {
  xp: number;
  streakDays: number;
  longestStreak: number;
  lastActiveDate: string | null;
  completedLessonIds: string[];
  exploredVisualizations: string[];
  languagesUsed: string[];
  mentorQuestionsCount: number;
  textbookQueriesCount: number;
  unlockedAchievementIds: string[];
  assessments: Array<{
    id: string;
    subjectId: 'science' | 'math' | 'coding' | 'language' | 'gk';
    topicId: string;
    topicTitle: string;
    languageCode: string;
    totalQuestions: number;
    correctAnswers: number;
    scorePercent: number;
    completedAt: string;
    blindSpots: Array<{
      conceptName: string;
      severity: 'low' | 'moderate' | 'high';
      evidenceNote: string;
      reviewTip: string;
    }>;
    demonstratedStrengths: string[];
    prerequisiteSuggestions: Array<{ concept: string; reason: string }>;
    understandingSummary: string;
    nextSteps: string;
  }>;
  activity: Array<{
    id: string;
    kind: 'lesson' | 'mentor' | 'assessment' | 'visualization' | 'textbook' | 'language';
    title: string;
    detail: string;
    xpEarned: number;
    timestamp: string;
  }>;
}

export function fetchProgressFromSupabase(accessToken?: string): Promise<CloudProgressSnapshot> {
  return apiFetch<CloudProgressSnapshot>('/api/progress', undefined, 'GET', accessToken);
}

export function completeLessonInSupabase(
  lessonId: string,
  timeSpentSeconds = 0,
): Promise<{
  alreadyCompleted: boolean;
  xpAwarded: number;
  newlyUnlockedAchievements: string[];
  progress: CloudProgressSnapshot;
}> {
  return apiFetch('/api/progress/lessons/complete', { lessonId, timeSpentSeconds }, 'POST');
}

export function recordVisualizationInSupabase(
  vizKey: string,
): Promise<{
  alreadyExplored: boolean;
  xpAwarded: number;
  newlyUnlockedAchievements: string[];
  progress: CloudProgressSnapshot;
}> {
  return apiFetch('/api/progress/visualizations', { vizKey }, 'POST');
}

export function recordAssessmentInSupabase(params: {
  topicId: string;
  languageCode: string;
  totalQuestions: number;
  correctAnswers: number;
  blindSpots: Array<{
    conceptName: string;
    severity: 'low' | 'moderate' | 'high';
    evidenceNote: string;
  }>;
}): Promise<{
  assessmentId: string;
  xpAwarded: number;
  newlyUnlockedAchievements: string[];
  progress: CloudProgressSnapshot;
}> {
  return apiFetch('/api/progress/assessments', params, 'POST');
}
