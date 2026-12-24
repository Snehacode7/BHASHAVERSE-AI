import type { ActivityEvent, AssessmentRecord, LearningState, StudentProfile } from '../types';
import { ACHIEVEMENTS } from '../data/curriculum';

const STORAGE_KEY = 'bhashaverse_state_v1';

export function getInitialState(): LearningState {
  return {
    profile: null,
    xp: 0,
    streakDays: 0,
    lastActiveDate: null,
    completedLessonIds: [],
    exploredVisualizations: [],
    languagesUsed: ['en'],
    mentorQuestionsCount: 0,
    textbookQueriesCount: 0,
    unlockedAchievementIds: [],
    assessments: [],
    activity: [],
  };
}

export function loadLearningState(): LearningState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return getInitialState();
    const parsed = JSON.parse(raw) as Partial<LearningState>;
    return {
      ...getInitialState(),
      ...parsed,
      completedLessonIds: Array.isArray(parsed.completedLessonIds) ? parsed.completedLessonIds : [],
      exploredVisualizations: Array.isArray(parsed.exploredVisualizations) ? parsed.exploredVisualizations : [],
      languagesUsed: Array.isArray(parsed.languagesUsed) && parsed.languagesUsed.length > 0 ? parsed.languagesUsed : ['en'],
      unlockedAchievementIds: Array.isArray(parsed.unlockedAchievementIds) ? parsed.unlockedAchievementIds : [],
      assessments: Array.isArray(parsed.assessments) ? parsed.assessments : [],
      activity: Array.isArray(parsed.activity) ? parsed.activity : [],
    };
  } catch {
    return getInitialState();
  }
}

export function saveLearningState(state: LearningState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function clearLearningState(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore
  }
}

function updateStreak(prev: LearningState): { streakDays: number; lastActiveDate: string } {
  const today = new Date().toISOString().slice(0, 10);
  if (prev.lastActiveDate === today) {
    return { streakDays: Math.max(prev.streakDays, 1), lastActiveDate: today };
  }
  if (prev.lastActiveDate) {
    const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
    if (prev.lastActiveDate === yesterday) {
      return { streakDays: prev.streakDays + 1, lastActiveDate: today };
    }
  }
  return { streakDays: 1, lastActiveDate: today };
}

function getMetricValue(state: LearningState, metric: (typeof ACHIEVEMENTS)[number]['metric']): number {
  switch (metric) {
    case 'lessonsCompleted':
      return state.completedLessonIds.length;
    case 'mentorQuestions':
      return state.mentorQuestionsCount;
    case 'visualizationsUsed':
      return state.exploredVisualizations.length;
    case 'assessmentsCompleted':
      return state.assessments.length;
    case 'textbookQueries':
      return state.textbookQueriesCount;
    case 'languagesUsedCount':
      return state.languagesUsed.length;
  }
}

export function evaluateAchievements(state: LearningState): LearningState {
  const newlyUnlocked: string[] = [];
  let bonusXp = 0;
  for (const ach of ACHIEVEMENTS) {
    if (state.unlockedAchievementIds.includes(ach.id)) continue;
    if (getMetricValue(state, ach.metric) >= ach.target) {
      newlyUnlocked.push(ach.id);
      bonusXp += ach.xpBonus;
    }
  }
  if (newlyUnlocked.length === 0) return state;
  return {
    ...state,
    unlockedAchievementIds: [...state.unlockedAchievementIds, ...newlyUnlocked],
    xp: state.xp + bonusXp,
  };
}

function prependActivity(prev: ActivityEvent[], event: Omit<ActivityEvent, 'id' | 'timestamp'>): ActivityEvent[] {
  const entry: ActivityEvent = {
    ...event,
    id: `act_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
  };
  return [entry, ...prev].slice(0, 30);
}

export function applyProfileUpdate(state: LearningState, profile: StudentProfile): LearningState {
  const langs = state.languagesUsed.includes(profile.primaryLanguage)
    ? state.languagesUsed
    : [...state.languagesUsed, profile.primaryLanguage];
  return evaluateAchievements({
    ...state,
    profile,
    languagesUsed: langs,
  });
}

export function applyLessonCompleted(
  state: LearningState,
  lessonId: string,
  title: string,
  xpReward: number,
): LearningState {
  if (state.completedLessonIds.includes(lessonId)) return state;
  const streak = updateStreak(state);
  return evaluateAchievements({
    ...state,
    ...streak,
    xp: state.xp + xpReward,
    completedLessonIds: [...state.completedLessonIds, lessonId],
    activity: prependActivity(state.activity, {
      kind: 'lesson',
      title: `Completed lesson: ${title}`,
      detail: 'Interactive lesson finished',
      xpEarned: xpReward,
    }),
  });
}

export function applyVisualizationExplored(
  state: LearningState,
  vizKey: string,
  label: string,
): LearningState {
  if (state.exploredVisualizations.includes(vizKey)) return state;
  const streak = updateStreak(state);
  return evaluateAchievements({
    ...state,
    ...streak,
    xp: state.xp + 25,
    exploredVisualizations: [...state.exploredVisualizations, vizKey],
    activity: prependActivity(state.activity, {
      kind: 'visualization',
      title: `Explored ${label}`,
      detail: 'Interactive concept lab',
      xpEarned: 25,
    }),
  });
}

export function applyMentorQuestion(state: LearningState, subject: string, langCode: string): LearningState {
  const streak = updateStreak(state);
  const langs = state.languagesUsed.includes(langCode) ? state.languagesUsed : [...state.languagesUsed, langCode];
  return evaluateAchievements({
    ...state,
    ...streak,
    languagesUsed: langs,
    xp: state.xp + 15,
    mentorQuestionsCount: state.mentorQuestionsCount + 1,
    activity: prependActivity(state.activity, {
      kind: 'mentor',
      title: `Asked Bhasha Bot (${subject})`,
      detail: `Language: ${langCode.toUpperCase()}`,
      xpEarned: 15,
    }),
  });
}

export const GUEST_QUIZ_XP_BASE = 60;
export const GUEST_QUIZ_XP_PER_CORRECT = 15;

export function calculateGuestQuizXp(correctAnswers: number): number {
  const safeCorrect = Number.isFinite(correctAnswers) ? Math.max(0, Math.floor(correctAnswers)) : 0;
  return GUEST_QUIZ_XP_BASE + safeCorrect * GUEST_QUIZ_XP_PER_CORRECT;
}

export function applyAssessmentRecorded(state: LearningState, record: AssessmentRecord): LearningState {
  const streak = updateStreak(state);
  const xpEarned = calculateGuestQuizXp(record.correctAnswers);
  return evaluateAchievements({
    ...state,
    ...streak,
    xp: state.xp + xpEarned,
    assessments: [record, ...state.assessments].slice(0, 40),
    activity: prependActivity(state.activity, {
      kind: 'assessment',
      title: `Assessed: ${record.topicTitle}`,
      detail: `${record.correctAnswers}/${record.totalQuestions} correct (${Math.round(record.scorePercent)}%)`,
      xpEarned,
    }),
  });
}

export function applyTextbookQuery(state: LearningState, bookTitle: string): LearningState {
  const streak = updateStreak(state);
  return evaluateAchievements({
    ...state,
    ...streak,
    xp: state.xp + 20,
    textbookQueriesCount: state.textbookQueriesCount + 1,
    activity: prependActivity(state.activity, {
      kind: 'textbook',
      title: `Textbook query: ${bookTitle}`,
      detail: 'Grounded passage search',
      xpEarned: 20,
    }),
  });
}

export function getOrCreateSessionKey(): string {
  const keyName = 'bhashaverse_session_key';
  let key = localStorage.getItem(keyName);
  if (!key) {
    key = `sess_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(keyName, key);
  }
  return key;
}

export function applyCloudProgressSnapshot(
  prev: LearningState,
  snapshot: {
    xp: number;
    streakDays: number;
    lastActiveDate: string | null;
    completedLessonIds: string[];
    exploredVisualizations: string[];
    languagesUsed: string[];
    mentorQuestionsCount: number;
    textbookQueriesCount: number;
    unlockedAchievementIds: string[];
    assessments: AssessmentRecord[];
    activity: ActivityEvent[];
  },
): LearningState {
  return {
    ...prev,
    xp: snapshot.xp,
    streakDays: snapshot.streakDays,
    lastActiveDate: snapshot.lastActiveDate,
    completedLessonIds: Array.isArray(snapshot.completedLessonIds) ? snapshot.completedLessonIds : [],
    exploredVisualizations: Array.isArray(snapshot.exploredVisualizations) ? snapshot.exploredVisualizations : [],
    languagesUsed:
      Array.isArray(snapshot.languagesUsed) && snapshot.languagesUsed.length > 0
        ? snapshot.languagesUsed
        : ['en'],
    mentorQuestionsCount: snapshot.mentorQuestionsCount ?? 0,
    textbookQueriesCount: snapshot.textbookQueriesCount ?? 0,
    unlockedAchievementIds: Array.isArray(snapshot.unlockedAchievementIds)
      ? snapshot.unlockedAchievementIds
      : [],
    assessments: Array.isArray(snapshot.assessments) ? snapshot.assessments : [],
    activity: Array.isArray(snapshot.activity) ? snapshot.activity : [],
  };
}
