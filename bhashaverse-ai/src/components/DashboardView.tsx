import {
  ArrowRight,
  Award,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  Compass,
  Flame,
  FlaskConical,
  GitBranch,
  MessageSquare,
  RefreshCw,
  Sparkles,
  Target,
  Upload,
} from 'lucide-react';
import {
  ACHIEVEMENTS,
  SUBJECT_WORLDS,
  TOPICS,
  getLanguageByCode,
  getSubjectById,
} from '../data/curriculum';
import {
  buildLearningPath,
  getDailyQuestStatus,
  getDifficultyBadge,
  getDynamicBotGreeting,
  getLevelInfo,
  getSubjectColorClasses,
  getWeeklyActivity,
} from '../lib/learning';
import type { LearningState, PageId, SubjectId, TopicItem } from '../types';

interface DashboardViewProps {
  state: LearningState;
  progressLoading?: boolean;
  progressError?: string;
  onRetryProgress?: () => void;
  onNavigate: (page: PageId) => void;
  onOpenTopic: (topicId: string) => void;
  onOpenSubject: (subjectId: SubjectId) => void;
}

export function DashboardView({
  state,
  progressLoading = false,
  progressError = '',
  onRetryProgress,
  onNavigate,
  onOpenTopic,
  onOpenSubject,
}: DashboardViewProps) {
  const name = state.profile?.displayName || 'Student';
  const lang = getLanguageByCode(state.profile?.primaryLanguage || 'en');
  const grade = state.profile?.gradeLevel || 'Class 9';

  const completedSet = new Set(state.completedLessonIds);
  const completedCount = state.completedLessonIds.length;
  const totalLessons = TOPICS.length;
  const overallPct = totalLessons > 0 ? Math.round((completedCount / totalLessons) * 100) : 0;

  const levelInfo = getLevelInfo(state.xp);
  const dailyQuest = getDailyQuestStatus(state);
  const weeklyPoints = getWeeklyActivity(state);
  const maxWeeklyXp = Math.max(40, ...weeklyPoints.map((d) => d.xp));
  const botGreeting = getDynamicBotGreeting(state, name, lang.name);
  const { recommendedNext } = buildLearningPath(state.completedLessonIds, state.assessments, 'all');
  const nextTopic = recommendedNext ?? TOPICS[0];

  const recentlyStudiedLessons = state.completedLessonIds
    .slice(-3)
    .reverse()
    .map((id) => TOPICS.find((t) => t.id === id))
    .filter((t): t is TopicItem => Boolean(t));

  const activeBlindSpots = state.assessments.flatMap((a) =>
    a.blindSpots.map((b) => ({ ...b, topicId: a.topicId, topicTitle: a.topicTitle })),
  );

  const metricLookup = {
    lessonsCompleted: completedCount,
    mentorQuestions: state.mentorQuestionsCount,
    assessmentsCompleted: state.assessments.length,
    visualizationsUsed: state.exploredVisualizations.length,
    textbookQueries: state.textbookQueriesCount,
    languagesUsedCount: state.languagesUsed.length,
  };

  const badgeStatuses = ACHIEVEMENTS.map((ach) => {
    const val = metricLookup[ach.metric];
    const unlocked = state.unlockedAchievementIds.includes(ach.id) || val >= ach.target;
    return { ach, val, unlocked };
  });
  const unlockedBadgesCount = badgeStatuses.filter((b) => b.unlocked).length;

  const pendingActivities: Array<{
    title: string;
    detail: string;
    actionLabel: string;
    onClick: () => void;
  }> = [];
  if (dailyQuest.items[0] && !dailyQuest.items[0].completed) {
    pendingActivities.push({
      title: `Continue: ${nextTopic.title}`,
      detail: `${getSubjectById(nextTopic.subjectId).name} · ${nextTopic.estimatedMinutes} min`,
      actionLabel: 'Open',
      onClick: () => onOpenTopic(nextTopic.id),
    });
  }
  if (activeBlindSpots.length > 0) {
    pendingActivities.push({
      title: `Revise: ${activeBlindSpots[0].conceptName}`,
      detail: `Needs a quick review in ${activeBlindSpots[0].topicTitle}`,
      actionLabel: 'Revise',
      onClick: () => onNavigate('revision'),
    });
  }
  if (state.assessments.length === 0) {
    pendingActivities.push({
      title: 'Try your first Quiz Arena challenge',
      detail: 'Find out what you already know and earn XP',
      actionLabel: 'Start',
      onClick: () => onNavigate('assessment'),
    });
  } else if (state.exploredVisualizations.length < 2) {
    pendingActivities.push({
      title: 'Explore an Interactive Lab',
      detail: 'Learn visually with sliders and 3D models',
      actionLabel: 'Explore',
      onClick: () => onNavigate('visualizations'),
    });
  }

  return (
    <div className="space-y-7">
      {/* Vibrant Welcome Hero with Dynamic Bhasha Bot Greeting */}
      <section className="relative overflow-hidden rounded-3xl border border-blue-200/80 bg-gradient-to-br from-sky-50 via-white to-violet-50 shadow-sm dark:border-slate-700/80 dark:from-[#12203F] dark:via-[#11192E] dark:to-[#1E183A]">
        <div className="grid items-stretch lg:grid-cols-[1.25fr_1fr]">
          <div className="relative z-10 flex flex-col justify-center space-y-4 p-6 sm:p-8">
            <p className="text-xs font-semibold text-blue-700 dark:text-cyan-300">
              {grade}
              <span aria-hidden="true"> · </span>
              Learning in {lang.name} ({lang.nativeName})
              <span aria-hidden="true"> · </span>
              Level {levelInfo.level} {levelInfo.title}
            </p>

            <h1 className="font-display text-3xl font-bold leading-tight text-slate-900 dark:text-white sm:text-4xl">
              {botGreeting.message}
            </h1>

            <p className="max-w-xl text-sm text-slate-600 dark:text-slate-300 sm:text-[15px]">
              {botGreeting.tip}
            </p>

            <div className="flex flex-wrap gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => onOpenTopic(nextTopic.id)}
                className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-blue-600 to-violet-600 px-5 py-3 text-sm font-semibold text-white shadow-md shadow-blue-600/20 transition-transform hover:-translate-y-0.5 hover:from-blue-500 hover:to-violet-500"
              >
                <span>{completedCount > 0 ? 'Continue Learning' : 'Start First Lesson'}</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('mentor')}
                className="inline-flex items-center gap-2 rounded-2xl border border-blue-200 bg-white px-4 py-3 text-sm font-semibold text-blue-700 shadow-sm transition-colors hover:bg-blue-50 dark:border-slate-700 dark:bg-slate-800/90 dark:text-blue-200 dark:hover:bg-slate-700"
              >
                <MessageSquare className="h-4 w-4 text-violet-600 dark:text-violet-400" aria-hidden="true" />
                <span>Ask Bhasha Bot</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('textbook')}
                className="inline-flex items-center gap-2 rounded-2xl border border-emerald-200 bg-white px-4 py-3 text-sm font-semibold text-emerald-700 shadow-sm transition-colors hover:bg-emerald-50 dark:border-slate-700 dark:bg-slate-800/90 dark:text-emerald-300 dark:hover:bg-slate-700"
              >
                <Upload className="h-4 w-4" aria-hidden="true" />
                <span>Upload Textbook</span>
              </button>
            </div>
          </div>

          <div className="relative min-h-[210px] overflow-hidden bg-sky-100/70 dark:bg-slate-900">
            <img
              src="/src/assets/images/hero_student_universe_1798058543150.jpg"
              alt="Joyful students exploring science, math, books, and languages together"
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover object-center lg:absolute lg:inset-0"
            />
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-sky-50/40 via-transparent to-transparent dark:from-[#12203F]/70 lg:bg-gradient-to-r lg:from-white/50 lg:via-transparent dark:lg:from-[#11192E]/65" />
          </div>
        </div>

        {/* XP Level & Overall Course Bar */}
        <div className="grid gap-4 border-t border-blue-100 bg-white/75 px-6 py-4 dark:border-slate-800 dark:bg-[#0E162A]/85 sm:grid-cols-2 sm:px-8">
          <div>
            <div className="flex items-center justify-between text-xs font-medium text-slate-700 dark:text-slate-300">
              <span>
                Level {levelInfo.level}: <strong className="text-slate-900 dark:text-white">{levelInfo.title}</strong>
              </span>
              <span className="font-mono tabular-nums text-violet-700 dark:text-violet-300">
                {levelInfo.currentXp} / {levelInfo.nextXp} XP
              </span>
            </div>
            <div
              className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800"
              role="progressbar"
              aria-valuenow={levelInfo.progressPct}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Level XP progress"
            >
              <div
                className="h-full rounded-full bg-gradient-to-r from-violet-500 via-blue-500 to-cyan-400 transition-all duration-500"
                style={{ width: `${levelInfo.progressPct}%` }}
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between text-xs font-medium text-slate-700 dark:text-slate-300">
              <span>Overall Course Progress</span>
              <span className="font-mono tabular-nums text-emerald-700 dark:text-emerald-300">
                {completedCount} of {totalLessons} lessons ({overallPct}%)
              </span>
            </div>
            <div
              className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800"
              role="progressbar"
              aria-valuenow={overallPct}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Overall course progress"
            >
              <div
                className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-400 transition-all duration-500"
                style={{ width: `${overallPct}%` }}
              />
            </div>
          </div>
        </div>
      </section>

      {progressLoading && (
        <div className="rounded-2xl border border-blue-200 bg-blue-50 px-4 py-3 text-xs font-medium text-blue-800 dark:border-blue-500/30 dark:bg-blue-950/30 dark:text-blue-200">
          Syncing your latest learning progress...
        </div>
      )}

      {progressError && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 dark:border-rose-500/40 dark:bg-rose-950/30 dark:text-rose-200">
          <span>{progressError}</span>
          {onRetryProgress && (
            <button
              type="button"
              onClick={onRetryProgress}
              className="rounded-lg border border-rose-300 bg-white px-3 py-1.5 font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-500/50 dark:bg-transparent dark:text-rose-100"
            >
              Try Again
            </button>
          )}
        </div>
      )}

      {/* 4 Colorful Student KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="card-lift rounded-2xl border border-blue-100 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-[#11192E]">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">Study Points (XP)</p>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-100 text-blue-600 dark:bg-blue-500/20 dark:text-blue-300">
              <Sparkles className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>
          <p className="mt-2 font-mono text-3xl font-bold tabular-nums text-slate-900 dark:text-white">
            {state.xp}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {levelInfo.xpToNext > 0
              ? `${levelInfo.xpToNext} XP to Level ${levelInfo.level + 1}`
              : 'Top Explorer tier reached!'}
          </p>
        </div>

        <div className="card-lift rounded-2xl border border-amber-100 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-[#11192E]">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">Learning Streak</p>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-100 text-amber-600 dark:bg-amber-500/20 dark:text-amber-300">
              <Flame className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>
          <p className="mt-2 font-mono text-3xl font-bold tabular-nums text-slate-900 dark:text-white">
            {state.streakDays} <span className="text-base font-medium text-slate-500">{state.streakDays === 1 ? 'day' : 'days'}</span>
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {state.streakDays > 0 ? 'Consistency builds confidence!' : 'Learn one small thing today'}
          </p>
        </div>

        <div className="card-lift rounded-2xl border border-emerald-100 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-[#11192E]">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">Today’s Goal</p>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-100 text-emerald-600 dark:bg-emerald-500/20 dark:text-emerald-300">
              <Target className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>
          <p className="mt-2 font-mono text-3xl font-bold tabular-nums text-slate-900 dark:text-white">
            {dailyQuest.completedCount} <span className="text-base font-medium text-slate-500">/ {dailyQuest.totalCount}</span>
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {dailyQuest.xpEarnedToday > 0 ? `+${dailyQuest.xpEarnedToday} XP earned today` : 'Zero pressure — start anytime'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('achievements')}
          className="card-lift rounded-2xl border border-violet-100 bg-white p-5 text-left shadow-sm dark:border-slate-800 dark:bg-[#11192E]"
        >
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">Badges Earned</p>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-100 text-violet-600 dark:bg-violet-500/20 dark:text-violet-300">
              <Award className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>
          <p className="mt-2 font-mono text-3xl font-bold tabular-nums text-slate-900 dark:text-white">
            {unlockedBadgesCount} <span className="text-base font-medium text-slate-500">/ {ACHIEVEMENTS.length}</span>
          </p>
          <p className="mt-1 text-xs font-semibold text-violet-700 dark:text-violet-300">
            Open achievement gallery →
          </p>
        </button>
      </div>

      {/* Main Command Center Grid */}
      <div className="grid gap-6 lg:grid-cols-[1.35fr_1fr]">
        <div className="space-y-6">
          {/* Daily Learning Quest */}
          <section className="rounded-3xl border border-cyan-200/70 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-[#11192E]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                  Daily Learning Quest
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Small, achievable wins — XP is rewarded only after you finish the real activity.
                </p>
              </div>
              <span className="font-mono text-xs font-semibold tabular-nums text-cyan-700 dark:text-cyan-300">
                {dailyQuest.completedCount} / {dailyQuest.totalCount} done today
              </span>
            </div>

            <div className="mt-4 space-y-3">
              {dailyQuest.items.map((quest) => (
                <div
                  key={quest.id}
                  className={`flex flex-col justify-between gap-3 rounded-2xl border p-4 sm:flex-row sm:items-center ${
                    quest.completed
                      ? 'border-emerald-200 bg-emerald-50/70 dark:border-emerald-500/35 dark:bg-emerald-950/20'
                      : 'border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-900/50'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <span
                      className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-xl ${
                        quest.completed
                          ? 'bg-emerald-500 text-white'
                          : 'border border-slate-300 bg-white text-slate-400 dark:border-slate-600 dark:bg-slate-800'
                      }`}
                    >
                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div>
                      <p className="text-sm font-semibold text-slate-900 dark:text-white">{quest.title}</p>
                      <p className="text-xs text-slate-600 dark:text-slate-400">
                        {quest.description} · <span className="font-mono">{quest.xpNote}</span>
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      quest.targetPage === 'lesson'
                        ? onOpenTopic(nextTopic.id)
                        : onNavigate(quest.targetPage)
                    }
                    className={`shrink-0 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors ${
                      quest.completed
                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200'
                        : 'bg-blue-600 text-white hover:bg-blue-500'
                    }`}
                  >
                    {quest.actionLabel}
                  </button>
                </div>
              ))}
            </div>
          </section>

          {/* Recommended Next Lesson */}
          <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-[#11192E]">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                Recommended Next Lesson
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('learning-path')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline dark:text-cyan-300"
              >
                <GitBranch className="h-3.5 w-3.5" aria-hidden="true" />
                View My Learning Path
              </button>
            </div>
            {(() => {
              const subj = getSubjectById(nextTopic.subjectId);
              const colors = getSubjectColorClasses(nextTopic.subjectId);
              return (
                <div className={`flex flex-col justify-between gap-4 rounded-2xl border p-5 sm:flex-row sm:items-center ${colors.border} ${colors.soft}`}>
                  <div className="space-y-1">
                    <p className="text-xs text-slate-600 dark:text-slate-300">
                      <span className={`font-semibold ${colors.text}`}>{subj.name}</span>
                      <span aria-hidden="true"> · </span>
                      <span>{getDifficultyBadge(nextTopic.difficulty)}</span>
                      <span aria-hidden="true"> · </span>
                      <span>{nextTopic.estimatedMinutes} min</span>
                      <span aria-hidden="true"> · </span>
                      <span className="font-mono tabular-nums">+{nextTopic.xpReward} XP</span>
                    </p>
                    <h3 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                      {nextTopic.title}
                    </h3>
                    <p className="text-sm text-slate-700 dark:text-slate-200">{nextTopic.summary}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenTopic(nextTopic.id)}
                    className={`inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl px-5 py-2.5 text-sm font-semibold text-white shadow-sm ${colors.bg} hover:opacity-95`}
                  >
                    <span>Start Lesson</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              );
            })()}
          </section>

          {/* Subject-wise Progress Visualization */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                Subject Progress
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('universe')}
                className="text-xs font-semibold text-violet-700 hover:underline dark:text-violet-300"
              >
                Explore 3D Universe →
              </button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {SUBJECT_WORLDS.map((w) => {
                const total = TOPICS.filter((t) => t.subjectId === w.id).length;
                const done = TOPICS.filter(
                  (t) => t.subjectId === w.id && completedSet.has(t.id),
                ).length;
                const pct = total > 0 ? Math.round((done / total) * 100) : 0;
                const colors = getSubjectColorClasses(w.id);
                return (
                  <button
                    key={w.id}
                    type="button"
                    onClick={() => onOpenSubject(w.id)}
                    className="card-lift flex flex-col rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-sm dark:border-slate-800 dark:bg-[#11192E]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-display text-base font-bold text-slate-900 dark:text-white">
                        {w.name}
                      </p>
                      <span className={`font-mono text-xs font-semibold tabular-nums ${colors.text}`}>
                        {done}/{total} ({pct}%)
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">{w.tagline}</p>
                    <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                      <div
                        className={`h-full rounded-full bg-gradient-to-r ${colors.gradient} transition-all duration-500`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => onNavigate('visualizations')}
                className="card-lift flex flex-col justify-between rounded-2xl border border-dashed border-cyan-300 bg-cyan-50/60 p-4 text-left dark:border-cyan-500/40 dark:bg-cyan-950/20"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <FlaskConical className="h-4 w-4 text-cyan-700 dark:text-cyan-300" aria-hidden="true" />
                    <p className="font-display text-base font-bold text-slate-900 dark:text-white">
                      Interactive Labs
                    </p>
                  </div>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                    Play with 9 hands-on simulations for science, math, and coding.
                  </p>
                </div>
                <p className="mt-3 text-xs font-semibold text-cyan-700 dark:text-cyan-300">
                  Open labs →
                </p>
              </button>
            </div>
          </section>
        </div>

        {/* Right Column */}
        <div className="space-y-6">
          {/* Weekly Learning Progress (Real 7-day Activity) */}
          <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-[#11192E]">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CalendarDays className="h-4 w-4 text-blue-600 dark:text-cyan-400" aria-hidden="true" />
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Weekly Learning Activity
                </h2>
              </div>
              <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                {weeklyPoints.reduce((s, d) => s + d.xp, 0)} XP
              </span>
            </div>
            <div className="mt-5 grid grid-cols-7 items-end gap-2">
              {weeklyPoints.map((day) => {
                const heightPct = day.xp > 0 ? Math.max(16, Math.round((day.xp / maxWeeklyXp) * 100)) : 6;
                return (
                  <div key={day.dateKey} className="flex flex-col items-center gap-1.5">
                    <div className="flex h-24 w-full items-end justify-center rounded-xl bg-slate-100 p-1 dark:bg-slate-800/70">
                      <div
                        title={`${day.label}: ${day.xp} XP (${day.count} activities)`}
                        className={`w-full rounded-lg transition-all duration-300 ${
                          day.xp > 0
                            ? day.isToday
                              ? 'bg-gradient-to-t from-blue-600 to-cyan-400'
                              : 'bg-gradient-to-t from-violet-500 to-blue-400'
                            : 'bg-slate-200 dark:bg-slate-700'
                        }`}
                        style={{ height: `${heightPct}%` }}
                      />
                    </div>
                    <span
                      className={`text-[11px] font-medium ${
                        day.isToday
                          ? 'text-blue-700 dark:text-cyan-300'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {day.label}
                    </span>
                  </div>
                );
              })}
            </div>
            <p className="mt-3 text-[11px] text-slate-500 dark:text-slate-400">
              Shows real XP earned over the last 7 days. Every small session counts!
            </p>
          </section>

          {/* Pending Learning Activities */}
          <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-[#11192E]">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <RefreshCw className="h-4 w-4 text-rose-500" aria-hidden="true" />
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Up Next For You
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('revision')}
                className="text-xs font-semibold text-blue-700 hover:underline dark:text-cyan-300"
              >
                Revision
              </button>
            </div>
            {pendingActivities.length === 0 ? (
              <p className="text-xs leading-relaxed text-emerald-700 dark:text-emerald-300">
                All caught up! Pick any subject or upload a textbook chapter whenever you feel curious.
              </p>
            ) : (
              <div className="space-y-2.5">
                {pendingActivities.map((item) => (
                  <div
                    key={item.title}
                    className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-900/50"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-slate-900 dark:text-white">
                        {item.title}
                      </p>
                      <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                        {item.detail}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={item.onClick}
                      className="shrink-0 rounded-lg bg-white px-2.5 py-1.5 text-[11px] font-semibold text-blue-700 shadow-sm ring-1 ring-slate-200 hover:bg-blue-50 dark:bg-slate-800 dark:text-cyan-300 dark:ring-slate-700"
                    >
                      {item.actionLabel}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Recently Studied Topics */}
          <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-[#11192E]">
            <div className="mb-3 flex items-center gap-2">
              <BookOpen className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Recently Studied
              </h2>
            </div>
            {recentlyStudiedLessons.length > 0 ? (
              <div className="space-y-2">
                {recentlyStudiedLessons.map((topic) => (
                  <button
                    key={topic.id}
                    type="button"
                    onClick={() => onOpenTopic(topic.id)}
                    className="flex w-full items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-left transition-colors hover:border-blue-300 dark:border-slate-800 dark:bg-slate-900/50 dark:hover:border-blue-500/50"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-slate-900 dark:text-white">
                        {topic.title}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {getSubjectById(topic.subjectId).name} · Completed
                      </p>
                    </div>
                    <span className="shrink-0 text-[11px] font-semibold text-blue-700 dark:text-cyan-300">
                      Review
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              <div className="space-y-2.5">
                <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  Finished lessons show up here so you can jump back in anytime for quick revision.
                </p>
                <button
                  type="button"
                  onClick={() => onOpenTopic(nextTopic.id)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <Compass className="h-3.5 w-3.5 text-blue-600 dark:text-cyan-400" aria-hidden="true" />
                  Start {nextTopic.title}
                </button>
              </div>
            )}
          </section>

          {/* Achievement Showcase */}
          <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-[#11192E]">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Award className="h-4 w-4 text-violet-600 dark:text-violet-400" aria-hidden="true" />
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Achievement Showcase
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('achievements')}
                className="text-xs font-semibold text-violet-700 hover:underline dark:text-violet-300"
              >
                All ({unlockedBadgesCount}/{ACHIEVEMENTS.length})
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              {badgeStatuses.slice(0, 4).map(({ ach, val, unlocked }) => (
                <div
                  key={ach.id}
                  className={`rounded-xl border p-3 text-left ${
                    unlocked
                      ? 'border-amber-200 bg-gradient-to-br from-amber-50 to-yellow-50 dark:border-amber-500/40 dark:from-amber-950/30 dark:to-yellow-950/20'
                      : 'border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-900/50'
                  }`}
                >
                  <Award
                    className={`h-4 w-4 ${
                      unlocked ? 'text-amber-500' : 'text-slate-400 dark:text-slate-600'
                    }`}
                    aria-hidden="true"
                  />
                  <p className="mt-1.5 line-clamp-1 text-xs font-semibold text-slate-900 dark:text-white">
                    {ach.title}
                  </p>
                  <p className="mt-0.5 font-mono text-[10px] tabular-nums text-slate-500 dark:text-slate-400">
                    {unlocked ? 'Earned!' : `${Math.min(val, ach.target)}/${ach.target}`}
                  </p>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
