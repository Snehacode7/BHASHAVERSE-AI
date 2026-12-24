import { TOPICS } from '../data/curriculum';
import type { LearningState, MascotState, SubjectId, TopicItem } from '../types';

export interface LevelInfo {
  level: number;
  title: string;
  currentXp: number;
  minXp: number;
  nextXp: number;
  progressPct: number;
  xpToNext: number;
}

const LEVEL_TIERS = [
  { level: 1, title: 'Curious Explorer', min: 0, max: 150 },
  { level: 2, title: 'Idea Seeker', min: 150, max: 350 },
  { level: 3, title: 'Concept Builder', min: 350, max: 650 },
  { level: 4, title: 'Skill Navigator', min: 650, max: 1000 },
  { level: 5, title: 'Multilingual Scholar', min: 1000, max: 1500 },
  { level: 6, title: 'Universe Guide', min: 1500, max: 2500 },
];

export function getLevelInfo(xp: number): LevelInfo {
  const safeXp = Math.max(0, xp);
  const tier =
    LEVEL_TIERS.find((t) => safeXp >= t.min && safeXp < t.max) ??
    LEVEL_TIERS[LEVEL_TIERS.length - 1];
  const span = Math.max(1, tier.max - tier.min);
  const progressPct =
    tier.level === LEVEL_TIERS[LEVEL_TIERS.length - 1].level && safeXp >= tier.max
      ? 100
      : Math.min(100, Math.round(((safeXp - tier.min) / span) * 100));
  return {
    level: tier.level,
    title: tier.title,
    currentXp: safeXp,
    minXp: tier.min,
    nextXp: tier.max,
    progressPct,
    xpToNext: Math.max(0, tier.max - safeXp),
  };
}

export function getLocalDateKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export interface DailyQuestItem {
  id: 'quest_lesson' | 'quest_lab' | 'quest_practice';
  title: string;
  description: string;
  xpNote: string;
  completed: boolean;
  actionLabel: string;
  targetPage: 'lesson' | 'visualizations' | 'assessment' | 'revision';
}

export function getDailyQuestStatus(state: LearningState): {
  items: DailyQuestItem[];
  completedCount: number;
  totalCount: number;
  xpEarnedToday: number;
} {
  const today = getLocalDateKey();
  const todayEvents = state.activity.filter((ev) => {
    const dt = new Date(ev.timestamp);
    return !Number.isNaN(dt.getTime()) && getLocalDateKey(dt) === today;
  });

  const didLesson = todayEvents.some((ev) => ev.kind === 'lesson');
  const didLab = todayEvents.some((ev) => ev.kind === 'visualization');
  const didPractice = todayEvents.some(
    (ev) => ev.kind === 'assessment' || ev.kind === 'mentor' || ev.kind === 'textbook',
  );
  const xpEarnedToday = todayEvents.reduce((sum, ev) => sum + (ev.xpEarned || 0), 0);

  const items: DailyQuestItem[] = [
    {
      id: 'quest_lesson',
      title: 'Finish 1 short lesson',
      description: 'Complete any lesson and earn its real XP reward.',
      xpNote: '+50 to +75 XP',
      completed: didLesson,
      actionLabel: didLesson ? 'Done today' : 'Open lesson',
      targetPage: 'lesson',
    },
    {
      id: 'quest_lab',
      title: 'Explore 1 interactive lab',
      description: 'Try a live science, math, or coding simulation.',
      xpNote: '+25 XP (first time)',
      completed: didLab,
      actionLabel: didLab ? 'Done today' : 'Try a lab',
      targetPage: 'visualizations',
    },
    {
      id: 'quest_practice',
      title: 'Ask a doubt or take a quiz',
      description: 'Practice in Quiz Arena, ask Bhasha Bot, or query a textbook.',
      xpNote: '+15 to +120 XP',
      completed: didPractice,
      actionLabel: didPractice ? 'Done today' : 'Practice now',
      targetPage: 'assessment',
    },
  ];

  return {
    items,
    completedCount: items.filter((i) => i.completed).length,
    totalCount: items.length,
    xpEarnedToday,
  };
}

export interface WeeklyDayPoint {
  dateKey: string;
  label: string;
  xp: number;
  count: number;
  isToday: boolean;
}

export function getWeeklyActivity(state: LearningState): WeeklyDayPoint[] {
  const days: WeeklyDayPoint[] = [];
  const now = new Date();
  for (let i = 6; i >= 0; i--) {
    const dt = new Date(now);
    dt.setDate(now.getDate() - i);
    const key = getLocalDateKey(dt);
    const label = dt.toLocaleDateString(undefined, { weekday: 'short' });
    days.push({
      dateKey: key,
      label,
      xp: 0,
      count: 0,
      isToday: i === 0,
    });
  }

  const byKey = new Map(days.map((d) => [d.dateKey, d]));
  for (const ev of state.activity) {
    const dt = new Date(ev.timestamp);
    if (Number.isNaN(dt.getTime())) continue;
    const slot = byKey.get(getLocalDateKey(dt));
    if (slot) {
      slot.xp += ev.xpEarned || 0;
      slot.count += 1;
    }
  }
  return days;
}

export function getDynamicBotGreeting(
  state: LearningState,
  name: string,
  langName: string,
): { message: string; mood: MascotState; tip: string } {
  const done = state.completedLessonIds.length;
  const total = TOPICS.length;
  const quests = getDailyQuestStatus(state);

  if (done === 0 && state.mentorQuestionsCount === 0 && state.assessments.length === 0) {
    return {
      message: `Hi ${name}! I am Bhasha Bot. Ready to explore your first concept together in ${langName}?`,
      mood: 'encouraging',
      tip: 'Start with a bite-sized 12-minute lesson or ask me any curious question.',
    };
  }
  if (quests.completedCount === quests.totalCount) {
    return {
      message: `Amazing curiosity today, ${name}! You completed all 3 daily quests at your own pace.`,
      mood: 'celebrating',
      tip: 'Feel free to revise a tricky topic or take a gentle break whenever you like.',
    };
  }
  if (done >= Math.ceil(total * 0.6)) {
    return {
      message: `You have finished ${done} of ${total} lessons, ${name}! Your learning momentum looks wonderful.`,
      mood: 'celebrating',
      tip: 'Check the Smart Revision Center to keep earlier concepts fresh.',
    };
  }
  if (state.streakDays >= 3) {
    return {
      message: `Nice consistency, ${name} — ${state.streakDays} days of learning! Let us keep it fun and easy.`,
      mood: 'speaking',
      tip: 'No rush at all. Pick one small goal for today.',
    };
  }
  return {
    message: `Welcome back, ${name}! Pick up wherever feels good today — I can explain anything in ${langName}.`,
    mood: 'idle',
    tip: quests.completedCount > 0
      ? `You already earned ${quests.xpEarnedToday} XP today. Want one more quick step?`
      : 'Even 10 minutes of curious learning makes a big difference.',
  };
}

export type PathNodeStatus = 'completed' | 'ready' | 'upcoming';

export interface LearningPathNode {
  topic: TopicItem;
  status: PathNodeStatus;
  missingPrerequisites: TopicItem[];
  isAssessed: boolean;
  bestScore: number | null;
}

export function buildLearningPath(
  completedLessonIds: string[],
  assessments: LearningState['assessments'],
  subjectFilter?: SubjectId | 'all',
): { nodes: LearningPathNode[]; recommendedNext: TopicItem | null } {
  const completedSet = new Set(completedLessonIds);
  const topicMap = new Map(TOPICS.map((t) => [t.id, t]));
  const bestScoreMap = new Map<string, number>();

  for (const a of assessments) {
    const prev = bestScoreMap.get(a.topicId);
    if (prev === undefined || a.scorePercent > prev) {
      bestScoreMap.set(a.topicId, a.scorePercent);
    }
  }

  const allNodes: LearningPathNode[] = TOPICS.map((topic) => {
    const missingPrerequisites = topic.prerequisites
      .filter((preId) => !completedSet.has(preId))
      .map((preId) => topicMap.get(preId))
      .filter((t): t is TopicItem => Boolean(t));

    const status: PathNodeStatus = completedSet.has(topic.id)
      ? 'completed'
      : missingPrerequisites.length === 0
        ? 'ready'
        : 'upcoming';

    const bestScore = bestScoreMap.get(topic.id) ?? null;

    return {
      topic,
      status,
      missingPrerequisites,
      isAssessed: bestScore !== null,
      bestScore,
    };
  });

  const recommendedNext =
    allNodes.find((n) => n.status === 'ready')?.topic ??
    allNodes.find((n) => n.status !== 'completed')?.topic ??
    TOPICS[0] ??
    null;

  const nodes =
    subjectFilter && subjectFilter !== 'all'
      ? allNodes.filter((n) => n.topic.subjectId === subjectFilter)
      : allNodes;

  return { nodes, recommendedNext };
}

export interface RevisionQuestion {
  id: string;
  topicId: string;
  topicTitle: string;
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  sourceLabel: string;
}

export function buildLessonRevisionQuestions(topics: TopicItem[]): RevisionQuestion[] {
  const poolTerms = topics.flatMap((t) =>
    t.keyTerms.map((kt) => ({ topicId: t.id, topicTitle: t.title, ...kt })),
  );
  // Fallback distractor bank from full curriculum when revising a single topic
  const globalTerms = TOPICS.flatMap((t) =>
    t.keyTerms.map((kt) => ({ topicId: t.id, topicTitle: t.title, ...kt })),
  );

  const questions: RevisionQuestion[] = [];

  for (const topic of topics) {
    for (let i = 0; i < topic.keyTerms.length; i++) {
      const kt = topic.keyTerms[i];
      const candidates = [
        ...poolTerms.filter((p) => p.term !== kt.term),
        ...globalTerms.filter((g) => g.term !== kt.term && !poolTerms.some((p) => p.term === g.term)),
      ];
      // Deterministic, clean distractor selection (no Math.random flicker across renders)
      const uniqueDefs: string[] = [];
      for (const c of candidates) {
        if (c.definition !== kt.definition && !uniqueDefs.includes(c.definition)) {
          uniqueDefs.push(c.definition);
        }
        if (uniqueDefs.length >= 3) break;
      }
      if (uniqueDefs.length < 3) continue;

      const options = [...uniqueDefs, kt.definition];
      // Deterministic rotation based on term length & index
      const shift = (kt.term.length + i) % options.length;
      const rotated = options.map((_, idx) => options[(idx + shift) % options.length]);
      const correctIndex = rotated.indexOf(kt.definition);

      questions.push({
        id: `rev_${topic.id}_${i}`,
        topicId: topic.id,
        topicTitle: topic.title,
        prompt: `In "${topic.title}", which statement best describes ${kt.term}?`,
        options: rotated,
        correctIndex,
        explanation: `${kt.term}: ${kt.definition}`,
        sourceLabel: `From lesson: ${topic.lessonTitle}`,
      });
    }
  }

  return questions.slice(0, 8);
}

export function getAchievementCategory(id: string): string {
  switch (id) {
    case 'first_lesson':
    case 'first_assessment':
      return 'Learning Milestones';
    case 'visual_explorer':
      return 'Hands-On Exploration';
    case 'mentor_curious':
    case 'textbook_pioneer':
      return 'Curiosity & Study';
    case 'polyglot_bridge':
      return 'Multilingual Journey';
    default:
      return 'Learning Milestones';
  }
}

export function getDifficultyBadge(difficulty: TopicItem['difficulty']): string {
  if (difficulty === 'foundational') return 'Beginner';
  if (difficulty === 'intermediate') return 'Intermediate';
  return 'Advanced';
}

export function getSubjectColorClasses(subjectId: SubjectId): {
  bg: string;
  soft: string;
  text: string;
  border: string;
  gradient: string;
} {
  switch (subjectId) {
    case 'science':
      return {
        bg: 'bg-blue-600',
        soft: 'bg-blue-50 dark:bg-blue-500/15',
        text: 'text-blue-700 dark:text-blue-300',
        border: 'border-blue-200 dark:border-blue-500/35',
        gradient: 'from-blue-500 to-cyan-500',
      };
    case 'math':
      return {
        bg: 'bg-emerald-600',
        soft: 'bg-emerald-50 dark:bg-emerald-500/15',
        text: 'text-emerald-700 dark:text-emerald-300',
        border: 'border-emerald-200 dark:border-emerald-500/35',
        gradient: 'from-emerald-500 to-teal-500',
      };
    case 'coding':
      return {
        bg: 'bg-violet-600',
        soft: 'bg-violet-50 dark:bg-violet-500/15',
        text: 'text-violet-700 dark:text-violet-300',
        border: 'border-violet-200 dark:border-violet-500/35',
        gradient: 'from-violet-600 to-indigo-500',
      };
    case 'language':
      return {
        bg: 'bg-rose-500',
        soft: 'bg-rose-50 dark:bg-rose-500/15',
        text: 'text-rose-700 dark:text-rose-300',
        border: 'border-rose-200 dark:border-rose-500/35',
        gradient: 'from-rose-500 to-orange-400',
      };
    case 'gk':
    default:
      return {
        bg: 'bg-amber-500',
        soft: 'bg-amber-50 dark:bg-amber-500/15',
        text: 'text-amber-700 dark:text-amber-300',
        border: 'border-amber-200 dark:border-amber-500/35',
        gradient: 'from-amber-500 to-yellow-500',
      };
  }
}
