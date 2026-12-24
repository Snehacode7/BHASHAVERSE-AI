import type { SupabaseClient } from '@supabase/supabase-js';

export interface CanonicalLesson {
  id: string;
  topicId: string;
  subjectId: string;
  title: string;
  xpReward: number;
}

export const CANONICAL_LESSONS: Record<string, CanonicalLesson> = {
  'sci-solar-system': {
    id: 'sci-solar-system',
    topicId: 'sci-solar-system',
    subjectId: 'science',
    title: 'Solar System & Orbital Motion',
    xpReward: 60,
  },
  'sci-states-matter': {
    id: 'sci-states-matter',
    topicId: 'sci-states-matter',
    subjectId: 'science',
    title: 'States of Matter & Energy',
    xpReward: 60,
  },
  'sci-water-cycle': {
    id: 'sci-water-cycle',
    topicId: 'sci-water-cycle',
    subjectId: 'science',
    title: 'Water Cycle & Phase Change',
    xpReward: 50,
  },
  'sci-electric-circuits': {
    id: 'sci-electric-circuits',
    topicId: 'sci-electric-circuits',
    subjectId: 'science',
    title: "Electric Circuits & Ohm's Law",
    xpReward: 70,
  },
  'math-3d-geometry': {
    id: 'math-3d-geometry',
    topicId: 'math-3d-geometry',
    subjectId: 'math',
    title: '3D Geometric Solids',
    xpReward: 60,
  },
  'math-trig-circle': {
    id: 'math-trig-circle',
    topicId: 'math-trig-circle',
    subjectId: 'math',
    title: 'Angles & Unit Circle Trigonometry',
    xpReward: 75,
  },
  'math-coordinate-lines': {
    id: 'math-coordinate-lines',
    topicId: 'math-coordinate-lines',
    subjectId: 'math',
    title: 'Algebra & Linear Graphs',
    xpReward: 65,
  },
  'code-loops': {
    id: 'code-loops',
    topicId: 'code-loops',
    subjectId: 'coding',
    title: 'Loops, Conditions & Tracing',
    xpReward: 65,
  },
  'code-logic-gates': {
    id: 'code-logic-gates',
    topicId: 'code-logic-gates',
    subjectId: 'coding',
    title: 'Boolean Logic & Gates',
    xpReward: 65,
  },
  'lang-structure': {
    id: 'lang-structure',
    topicId: 'lang-structure',
    subjectId: 'language',
    title: 'Sentence Formation & Bridges',
    xpReward: 55,
  },
  'lang-comprehension': {
    id: 'lang-comprehension',
    topicId: 'lang-comprehension',
    subjectId: 'language',
    title: 'Active Reading Comprehension',
    xpReward: 60,
  },
  'gk-climate-earth': {
    id: 'gk-climate-earth',
    topicId: 'gk-climate-earth',
    subjectId: 'gk',
    title: 'Earth Zones & Monsoon Systems',
    xpReward: 55,
  },
};

export const CANONICAL_VISUALIZATIONS: Record<string, { label: string; xpReward: number }> = {
  'solar-system': { label: 'Solar System', xpReward: 25 },
  'states-of-matter': { label: 'States of Matter', xpReward: 25 },
  'water-cycle': { label: 'Water Cycle', xpReward: 25 },
  'electric-circuit': { label: 'Electric Circuit', xpReward: 25 },
  'geometry-3d': { label: '3D Geometric Solids', xpReward: 25 },
  trigonometry: { label: 'Unit Circle Trigonometry', xpReward: 25 },
  'coordinate-geometry': { label: 'Coordinate Geometry', xpReward: 25 },
  'loop-tracer': { label: 'Loop & Condition Tracer', xpReward: 25 },
  'logic-gates': { label: 'Logic Gate Puzzle', xpReward: 25 },
};

export type MetricKey =
  | 'lessonsCompleted'
  | 'mentorQuestions'
  | 'visualizationsUsed'
  | 'assessmentsCompleted'
  | 'textbookQueries'
  | 'languagesUsedCount';

export interface CanonicalAchievement {
  id: string;
  title: string;
  metric: MetricKey;
  target: number;
  xpBonus: number;
}

export const CANONICAL_ACHIEVEMENTS: CanonicalAchievement[] = [
  { id: 'first_lesson', title: 'First Concept Explored', metric: 'lessonsCompleted', target: 1, xpBonus: 50 },
  { id: 'mentor_curious', title: 'Curious Mind', metric: 'mentorQuestions', target: 3, xpBonus: 60 },
  { id: 'visual_explorer', title: 'Visual Thinker', metric: 'visualizationsUsed', target: 2, xpBonus: 50 },
  { id: 'first_assessment', title: 'Self-Aware Learner', metric: 'assessmentsCompleted', target: 1, xpBonus: 75 },
  { id: 'textbook_pioneer', title: 'Grounded Scholar', metric: 'textbookQueries', target: 1, xpBonus: 75 },
  { id: 'polyglot_bridge', title: 'Language Bridge', metric: 'languagesUsedCount', target: 2, xpBonus: 80 },
];

export const CANONICAL_MISSIONS: Array<{
  id: string;
  metric: Exclude<MetricKey, 'languagesUsedCount'>;
  target: number;
}> = [
  { id: 'mission_lesson', metric: 'lessonsCompleted', target: 1 },
  { id: 'mission_mentor', metric: 'mentorQuestions', target: 3 },
  { id: 'mission_assess', metric: 'assessmentsCompleted', target: 1 },
  { id: 'mission_lab', metric: 'visualizationsUsed', target: 2 },
];

export const SERVER_XP = {
  mentorQuestion: 15,
  textbookQuery: 20,
  assessmentBase: 60,
  assessmentPerCorrect: 15,
  languageSwitch: 10,
} as const;

export function getUtcDateString(date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

export function computeNextStreak(
  currentStreak: number,
  longestStreak: number,
  lastActiveDate: string | null,
  today = getUtcDateString(),
): { current_streak: number; longest_streak: number; last_active_date: string } {
  const safeCurrent = Math.max(0, Number.isFinite(currentStreak) ? Math.floor(currentStreak) : 0);
  const safeLongest = Math.max(safeCurrent, Number.isFinite(longestStreak) ? Math.floor(longestStreak) : 0);

  if (lastActiveDate === today) {
    const next = Math.max(safeCurrent, 1);
    return {
      current_streak: next,
      longest_streak: Math.max(safeLongest, next),
      last_active_date: today,
    };
  }

  const yesterdayDate = new Date(`${today}T00:00:00.000Z`);
  yesterdayDate.setUTCDate(yesterdayDate.getUTCDate() - 1);
  const yesterday = getUtcDateString(yesterdayDate);

  const next = lastActiveDate === yesterday ? safeCurrent + 1 : 1;
  return {
    current_streak: next,
    longest_streak: Math.max(safeLongest, next),
    last_active_date: today,
  };
}

export async function recordDeterministicXpEvent(
  supabase: SupabaseClient,
  uid: string,
  eventType: string,
  referenceId: string,
  xpAmount: number,
  description: string,
): Promise<{ inserted: boolean; xpAwarded: number; errorCode?: string }> {
  const safeXp = Math.max(1, Math.min(1000, Math.round(xpAmount)));
  const { data: existing, error: lookupError } = await supabase
    .from('xp_events')
    .select('id')
    .eq('user_id', uid)
    .eq('event_type', eventType)
    .eq('reference_id', referenceId)
    .limit(1);

  if (lookupError) {
    return { inserted: false, xpAwarded: 0, errorCode: lookupError.code };
  }
  if (existing && existing.length > 0) {
    return { inserted: false, xpAwarded: 0 };
  }

  const { error: insertError } = await supabase.from('xp_events').insert({
    user_id: uid,
    event_type: eventType,
    reference_id: referenceId,
    xp_amount: safeXp,
    description: description.slice(0, 200),
  });
  if (insertError) {
    return { inserted: false, xpAwarded: 0, errorCode: insertError.code };
  }
  return { inserted: true, xpAwarded: safeXp };
}

export async function recordXpEvent(
  supabase: SupabaseClient,
  uid: string,
  eventType: string,
  referenceId: string | null,
  xpAmount: number,
  description: string,
): Promise<{ inserted: boolean; xpAwarded: number; errorCode?: string }> {
  const safeXp = Math.max(1, Math.min(1000, Math.round(xpAmount)));
  const { error } = await supabase.from('xp_events').insert({
    user_id: uid,
    event_type: eventType,
    reference_id: referenceId,
    xp_amount: safeXp,
    description: description.slice(0, 200),
  });
  if (error) {
    return { inserted: false, xpAwarded: 0, errorCode: error.code };
  }
  return { inserted: true, xpAwarded: safeXp };
}

function mapXpEventKind(eventType: string): 'lesson' | 'mentor' | 'assessment' | 'visualization' | 'textbook' | 'language' {
  switch (eventType) {
    case 'lesson_completed':
      return 'lesson';
    case 'mentor_question':
      return 'mentor';
    case 'assessment_completed':
      return 'assessment';
    case 'visualization_explored':
      return 'visualization';
    case 'textbook_query':
      return 'textbook';
    default:
      return 'language';
  }
}

function formatActivityTitle(eventType: string, description: string): string {
  if (eventType === 'achievement_unlocked') return `Badge unlocked: ${description}`;
  return description;
}

export async function recomputeProfileTotals(
  supabase: SupabaseClient,
  uid: string,
  bumpStreak: boolean,
): Promise<{ totalXp: number; currentStreak: number; longestStreak: number; lastActiveDate: string | null }> {
  const [{ data: profile }, { data: events }] = await Promise.all([
    supabase
      .from('profiles')
      .select('total_xp, current_streak, longest_streak, last_active_date')
      .eq('id', uid)
      .maybeSingle(),
    supabase.from('xp_events').select('xp_amount').eq('user_id', uid),
  ]);

  const totalXp = (events ?? []).reduce((sum, row) => {
    const val = Number((row as { xp_amount?: number }).xp_amount ?? 0);
    return sum + (Number.isFinite(val) && val > 0 ? val : 0);
  }, 0);

  const existingStreak = Number(profile?.current_streak ?? 0);
  const existingLongest = Number(profile?.longest_streak ?? 0);
  const existingDate = (profile?.last_active_date as string | null) ?? null;

  const streakUpdate = bumpStreak
    ? computeNextStreak(existingStreak, existingLongest, existingDate)
    : {
        current_streak: existingStreak,
        longest_streak: Math.max(existingLongest, existingStreak),
        last_active_date: existingDate,
      };

  if (profile) {
    await supabase
      .from('profiles')
      .update({
        total_xp: totalXp,
        current_streak: streakUpdate.current_streak,
        longest_streak: streakUpdate.longest_streak,
        last_active_date: streakUpdate.last_active_date,
      })
      .eq('id', uid);
  }

  return {
    totalXp,
    currentStreak: streakUpdate.current_streak,
    longestStreak: streakUpdate.longest_streak,
    lastActiveDate: streakUpdate.last_active_date,
  };
}

export async function evaluateAndSyncAchievementsAndMissions(
  supabase: SupabaseClient,
  uid: string,
): Promise<string[]> {
  const [profileRes, lessonsRes, eventsRes, assessRes, userAchRes, userMissionsRes] = await Promise.all([
    supabase.from('profiles').select('primary_language, bridge_language').eq('id', uid).maybeSingle(),
    supabase.from('lesson_progress').select('lesson_id').eq('user_id', uid).eq('status', 'completed'),
    supabase.from('xp_events').select('event_type, reference_id').eq('user_id', uid),
    supabase.from('assessments').select('id, language_code').eq('user_id', uid),
    supabase.from('user_achievements').select('achievement_id').eq('user_id', uid),
    supabase.from('user_missions').select('mission_id, is_completed, completed_at').eq('user_id', uid),
  ]);

  const events = eventsRes.data ?? [];
  const completedLessons = new Set((lessonsRes.data ?? []).map((r) => String(r.lesson_id)));
  const vizSet = new Set<string>();
  const langSet = new Set<string>();
  let mentorQuestions = 0;
  let textbookQueries = 0;

  if (profileRes.data?.primary_language) langSet.add(String(profileRes.data.primary_language));
  for (const row of assessRes.data ?? []) {
    if (row.language_code) langSet.add(String(row.language_code));
  }
  for (const ev of events) {
    if (ev.event_type === 'visualization_explored' && ev.reference_id) vizSet.add(String(ev.reference_id));
    if (ev.event_type === 'mentor_question') mentorQuestions += 1;
    if (ev.event_type === 'textbook_query') textbookQueries += 1;
    if (ev.event_type === 'language_used' && ev.reference_id) langSet.add(String(ev.reference_id));
  }
  if (langSet.size === 0) langSet.add('en');

  const metrics: Record<MetricKey, number> = {
    lessonsCompleted: completedLessons.size,
    mentorQuestions,
    visualizationsUsed: vizSet.size,
    assessmentsCompleted: (assessRes.data ?? []).length,
    textbookQueries,
    languagesUsedCount: langSet.size,
  };

  const existingUnlocked = new Set((userAchRes.data ?? []).map((r) => String(r.achievement_id)));
  const newlyUnlocked: string[] = [];

  for (const ach of CANONICAL_ACHIEVEMENTS) {
    if (existingUnlocked.has(ach.id)) continue;
    if (metrics[ach.metric] >= ach.target) {
      const { error: achErr } = await supabase
        .from('user_achievements')
        .upsert(
          { user_id: uid, achievement_id: ach.id },
          { onConflict: 'user_id,achievement_id', ignoreDuplicates: true },
        );
      if (!achErr) {
        await recordDeterministicXpEvent(
          supabase,
          uid,
          'achievement_unlocked',
          ach.id,
          ach.xpBonus,
          ach.title,
        );
        newlyUnlocked.push(ach.id);
      }
    }
  }

  const missionMap = new Map<string, { is_completed: boolean; completed_at: string | null }>();
  for (const m of userMissionsRes.data ?? []) {
    missionMap.set(String(m.mission_id), {
      is_completed: Boolean(m.is_completed),
      completed_at: (m.completed_at as string | null) ?? null,
    });
  }

  for (const mission of CANONICAL_MISSIONS) {
    const progress = Math.min(metrics[mission.metric], mission.target);
    const completed = progress >= mission.target;
    const prev = missionMap.get(mission.id);
    // Keep existing completion timestamp once achieved
    const completedAt = completed ? prev?.completed_at || new Date().toISOString() : null;
    await supabase.from('user_missions').upsert(
      {
        user_id: uid,
        mission_id: mission.id,
        progress_count: progress,
        is_completed: completed,
        completed_at: completedAt,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id,mission_id' },
    );
  }

  return newlyUnlocked;
}

export async function loadUserProgressSnapshot(supabase: SupabaseClient, uid: string) {
  const [profileRes, lessonsRes, assessRes, blindSpotsRes, achRes, missionsRes, eventsRes] =
    await Promise.all([
      supabase
        .from('profiles')
        .select('total_xp, current_streak, longest_streak, last_active_date, primary_language')
        .eq('id', uid)
        .maybeSingle(),
      supabase
        .from('lesson_progress')
        .select('id, lesson_id, topic_id, status, completion_percent, time_spent_seconds, completed_at, updated_at')
        .eq('user_id', uid)
        .order('updated_at', { ascending: false }),
      supabase
        .from('assessments')
        .select('id, subject_id, topic_id, language_code, total_questions, correct_answers, score_percent, knowledge_state, completed_at')
        .eq('user_id', uid)
        .order('completed_at', { ascending: false })
        .limit(40),
      supabase
        .from('blind_spots')
        .select('id, topic_id, concept_name, severity, evidence_note, is_resolved, detected_at, resolved_at')
        .eq('user_id', uid)
        .eq('is_resolved', false)
        .order('detected_at', { ascending: false })
        .limit(50),
      supabase
        .from('user_achievements')
        .select('achievement_id, unlocked_at')
        .eq('user_id', uid)
        .order('unlocked_at', { ascending: false }),
      supabase
        .from('user_missions')
        .select('mission_id, progress_count, is_completed, completed_at, updated_at')
        .eq('user_id', uid),
      supabase
        .from('xp_events')
        .select('id, event_type, reference_id, xp_amount, description, created_at')
        .eq('user_id', uid)
        .order('created_at', { ascending: false }),
    ]);

  const queryError =
    profileRes.error ||
    lessonsRes.error ||
    assessRes.error ||
    blindSpotsRes.error ||
    achRes.error ||
    missionsRes.error ||
    eventsRes.error;
  if (queryError) {
    throw queryError;
  }

  const lessonRows = lessonsRes.data ?? [];
  const assessRows = assessRes.data ?? [];
  const blindSpotRows = blindSpotsRes.data ?? [];
  const achRows = achRes.data ?? [];
  const missionRows = missionsRes.data ?? [];
  const eventRows = eventsRes.data ?? [];

  const completedLessonIds = lessonRows
    .filter((r) => r.status === 'completed')
    .map((r) => String(r.lesson_id));

  const exploredSet = new Set<string>();
  const languagesSet = new Set<string>();
  let mentorQuestionsCount = 0;
  let textbookQueriesCount = 0;
  let totalXpFromEvents = 0;

  if (profileRes.data?.primary_language) {
    languagesSet.add(String(profileRes.data.primary_language));
  }
  for (const row of assessRows) {
    if (row.language_code) languagesSet.add(String(row.language_code));
  }
  for (const ev of eventRows) {
    const amt = Number(ev.xp_amount ?? 0);
    if (Number.isFinite(amt) && amt > 0) totalXpFromEvents += amt;
    if (ev.event_type === 'visualization_explored' && ev.reference_id) {
      exploredSet.add(String(ev.reference_id));
    }
    if (ev.event_type === 'mentor_question') mentorQuestionsCount += 1;
    if (ev.event_type === 'textbook_query') textbookQueriesCount += 1;
    if (ev.event_type === 'language_used' && ev.reference_id) {
      languagesSet.add(String(ev.reference_id));
    }
  }
  if (languagesSet.size === 0) languagesSet.add('en');

  const xp = totalXpFromEvents;

  // Attach active blind spots per topic for UI display
  const blindSpotsByTopic = new Map<
    string,
    Array<{ conceptName: string; severity: 'low' | 'moderate' | 'high'; evidenceNote: string; reviewTip: string }>
  >();
  for (const bs of blindSpotRows) {
    const topicId = String(bs.topic_id);
    const list = blindSpotsByTopic.get(topicId) ?? [];
    list.push({
      conceptName: String(bs.concept_name),
      severity: (bs.severity as 'low' | 'moderate' | 'high') || 'moderate',
      evidenceNote: String(bs.evidence_note),
      reviewTip: 'Revisit the lesson and test your understanding with Bhasha Bot.',
    });
    blindSpotsByTopic.set(topicId, list);
  }

  const mappedAssessments = assessRows.map((a) => {
    const topicId = String(a.topic_id);
    const topicMeta = CANONICAL_LESSONS[topicId];
    return {
      id: String(a.id),
      subjectId: String(a.subject_id),
      topicId,
      topicTitle: topicMeta?.title ?? topicId,
      languageCode: String(a.language_code),
      totalQuestions: Number(a.total_questions),
      correctAnswers: Number(a.correct_answers),
      scorePercent: Number(a.score_percent),
      completedAt: String(a.completed_at),
      blindSpots: blindSpotsByTopic.get(topicId) ?? [],
      demonstratedStrengths: [],
      prerequisiteSuggestions: [],
      understandingSummary: 'Synced from your Supabase assessment history.',
      nextSteps: '',
    };
  });

  const activity = eventRows.slice(0, 30).map((ev) => ({
    id: String(ev.id),
    kind: mapXpEventKind(String(ev.event_type)),
    title: formatActivityTitle(String(ev.event_type), String(ev.description)),
    detail: ev.event_type === 'achievement_unlocked' ? 'Achievement unlocked' : 'Saved to Supabase',
    xpEarned: Number(ev.xp_amount),
    timestamp: String(ev.created_at),
  }));

  return {
    xp,
    streakDays: Number(profileRes.data?.current_streak ?? 0),
    longestStreak: Number(profileRes.data?.longest_streak ?? 0),
    lastActiveDate: (profileRes.data?.last_active_date as string | null) ?? null,
    completedLessonIds,
    exploredVisualizations: Array.from(exploredSet),
    languagesUsed: Array.from(languagesSet),
    mentorQuestionsCount,
    textbookQueriesCount,
    unlockedAchievementIds: achRows.map((a) => String(a.achievement_id)),
    assessments: mappedAssessments,
    activity,
    lessonProgress: lessonRows,
    blindSpots: blindSpotRows,
    achievements: achRows,
    missions: missionRows,
    xpEvents: eventRows.slice(0, 40),
  };
}
