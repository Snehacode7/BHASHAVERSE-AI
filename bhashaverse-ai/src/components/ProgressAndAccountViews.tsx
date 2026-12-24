import { useEffect, useState, type FormEvent } from 'react';
import {
  Award,
  CheckCircle2,
  Database,
  Download,
  LogOut,
  Moon,
  RotateCcw,
  Sun,
} from 'lucide-react';
import {
  ACHIEVEMENTS,
  GRADE_LEVELS,
  LANGUAGES,
  LEARNING_MISSIONS,
  SUBJECT_WORLDS,
  TOPICS,
  getLanguageByCode,
} from '../data/curriculum';
import {
  getAchievementCategory,
  getLevelInfo,
  getSubjectColorClasses,
} from '../lib/learning';
import { isSupabaseClientConfigured } from '../lib/supabase';
import type { ThemeMode } from '../lib/theme';
import type { GradeLevel, LearningState, StudentProfile } from '../types';

export function ProgressView({ state }: { state: LearningState }) {
  const assessedMap = new Map<string, number>();
  for (const a of state.assessments) {
    assessedMap.set(a.topicId, Math.max(assessedMap.get(a.topicId) ?? 0, a.scorePercent));
  }
  const levelInfo = getLevelInfo(state.xp);

  return (
    <div className="space-y-8">
      <div className="rounded-3xl border border-blue-200/70 bg-gradient-to-br from-blue-50 via-white to-emerald-50 p-6 shadow-sm dark:border-slate-700/80 dark:from-[#12203B] dark:via-[#11192E] dark:to-[#0F2625]">
        <h1 className="font-display text-3xl font-bold text-slate-900 dark:text-white">
          My Progress
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
          See every lesson you have finished, your best quiz scores, and your growth at your own pace.
        </p>
        <div className="mt-5 max-w-md">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-200">
            <span>Level {levelInfo.level}: {levelInfo.title}</span>
            <span className="font-mono tabular-nums text-blue-700 dark:text-cyan-300">
              {levelInfo.currentXp} / {levelInfo.nextXp} XP
            </span>
          </div>
          <div className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
            <div
              className="h-full rounded-full bg-gradient-to-r from-blue-600 via-cyan-500 to-emerald-400"
              style={{ width: `${levelInfo.progressPct}%` }}
            />
          </div>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {SUBJECT_WORLDS.map((w) => {
          const subjectTopics = TOPICS.filter((t) => t.subjectId === w.id);
          const doneCount = subjectTopics.filter((t) =>
            state.completedLessonIds.includes(t.id),
          ).length;
          const pct =
            subjectTopics.length > 0 ? Math.round((doneCount / subjectTopics.length) * 100) : 0;
          const colors = getSubjectColorClasses(w.id);
          return (
            <div
              key={w.id}
              className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-[#11192E]"
            >
              <p className="font-display text-base font-bold text-slate-900 dark:text-white">
                {w.worldTitle}
              </p>
              <p className={`mt-1 font-mono text-xs font-semibold tabular-nums ${colors.text}`}>
                {doneCount}/{subjectTopics.length} lessons completed ({pct}%)
              </p>
              <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                <div
                  className={`h-full rounded-full bg-gradient-to-r ${colors.gradient} transition-all`}
                  style={{ width: `${pct}%` }}
                />
              </div>
              <ul className="mt-4 space-y-2 text-xs">
                {subjectTopics.map((t) => {
                  const score = assessedMap.get(t.id);
                  return (
                    <li
                      key={t.id}
                      className="flex items-center justify-between gap-2 text-slate-700 dark:text-slate-300"
                    >
                      <span className="truncate">{t.title}</span>
                      <span
                        className={`shrink-0 font-mono tabular-nums ${
                          score !== undefined
                            ? 'font-semibold text-emerald-700 dark:text-emerald-300'
                            : 'text-slate-400 dark:text-slate-500'
                        }`}
                      >
                        {score !== undefined ? `${Math.round(score)}%` : 'Not quizzed'}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </div>

      <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-[#11192E]">
        <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
          Quiz History
        </h2>
        {state.assessments.length === 0 ? (
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            No quizzes taken yet. Try one in the Quiz Arena anytime!
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <th className="pb-2 font-semibold">Topic</th>
                  <th className="pb-2 font-semibold">Language</th>
                  <th className="pb-2 font-semibold">Score</th>
                  <th className="pb-2 font-semibold">Topics to Revise</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-800 dark:divide-slate-800/80 dark:text-slate-200">
                {state.assessments.map((a) => (
                  <tr key={a.id}>
                    <td className="py-3 font-semibold">{a.topicTitle}</td>
                    <td className="py-3 text-slate-500 dark:text-slate-400">
                      {getLanguageByCode(a.languageCode).name}
                    </td>
                    <td className="py-3 font-mono font-semibold tabular-nums text-emerald-700 dark:text-emerald-300">
                      {a.correctAnswers}/{a.totalQuestions} ({Math.round(a.scorePercent)}%)
                    </td>
                    <td className="py-3 text-slate-500 dark:text-slate-400">
                      {a.blindSpots.length}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

export function AchievementsView({ state }: { state: LearningState }) {
  const metrics = {
    lessonsCompleted: state.completedLessonIds.length,
    mentorQuestions: state.mentorQuestionsCount,
    visualizationsUsed: state.exploredVisualizations.length,
    assessmentsCompleted: state.assessments.length,
    textbookQueries: state.textbookQueriesCount,
    languagesUsedCount: state.languagesUsed.length,
  };

  const levelInfo = getLevelInfo(state.xp);
  const categories = Array.from(new Set(ACHIEVEMENTS.map((a) => getAchievementCategory(a.id))));
  const unlockedCount = ACHIEVEMENTS.filter(
    (ach) => state.unlockedAchievementIds.includes(ach.id) || metrics[ach.metric] >= ach.target,
  ).length;

  return (
    <div className="space-y-8">
      {/* Gallery Header */}
      <div className="rounded-3xl border border-amber-200/80 bg-gradient-to-br from-amber-50 via-white to-violet-50 p-6 shadow-sm dark:border-amber-500/30 dark:from-[#261E14] dark:via-[#11192E] dark:to-[#1C1838] sm:p-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold text-amber-700 dark:text-amber-300">
              Student Achievement Gallery
            </p>
            <h1 className="mt-1 font-display text-3xl font-bold text-slate-900 dark:text-white">
              Badges & Study Goals
            </h1>
            <p className="mt-1 max-w-xl text-sm text-slate-600 dark:text-slate-300">
              Every badge celebrates genuine learning—finishing lessons, asking curious questions, exploring labs, and learning across languages.
            </p>
          </div>
          <div className="rounded-2xl border border-amber-200 bg-white px-4 py-3 text-right shadow-sm dark:border-amber-500/35 dark:bg-slate-900">
            <p className="font-mono text-2xl font-bold tabular-nums text-amber-600 dark:text-amber-300">
              {unlockedCount} / {ACHIEVEMENTS.length}
            </p>
            <p className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
              Badges · Level {levelInfo.level} ({state.xp} XP)
            </p>
          </div>
        </div>
      </div>

      {/* Categorized Badge Collection */}
      {categories.map((cat) => {
        const items = ACHIEVEMENTS.filter((a) => getAchievementCategory(a.id) === cat);
        return (
          <section key={cat} className="space-y-3">
            <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">{cat}</h2>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {items.map((ach) => {
                const val = metrics[ach.metric];
                const unlocked = state.unlockedAchievementIds.includes(ach.id) || val >= ach.target;
                const pct = Math.min(100, Math.round((val / ach.target) * 100));
                return (
                  <div
                    key={ach.id}
                    className={`card-lift rounded-3xl border p-5 shadow-sm ${
                      unlocked
                        ? 'border-amber-300 bg-gradient-to-br from-amber-50 via-white to-yellow-50 dark:border-amber-500/50 dark:from-amber-950/30 dark:via-[#11192E] dark:to-yellow-950/20'
                        : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-[#11192E]'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span
                        className={`flex h-11 w-11 items-center justify-center rounded-2xl ${
                          unlocked
                            ? 'bg-gradient-to-br from-amber-400 to-orange-500 text-white shadow-sm'
                            : 'bg-slate-100 text-slate-400 dark:bg-slate-800 dark:text-slate-500'
                        }`}
                      >
                        <Award className="h-5 w-5" aria-hidden="true" />
                      </span>
                      <span className="font-mono text-xs font-semibold tabular-nums text-slate-500 dark:text-slate-400">
                        +{ach.xpBonus} XP
                      </span>
                    </div>
                    <h3 className="mt-3 font-display text-base font-bold text-slate-900 dark:text-white">
                      {ach.title}
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                      {ach.description}
                    </p>
                    <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-slate-800">
                      <div
                        className={`h-full rounded-full ${
                          unlocked
                            ? 'bg-gradient-to-r from-amber-400 to-emerald-500'
                            : 'bg-blue-500'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <p
                      className={`mt-2 flex items-center gap-1.5 text-xs font-semibold ${
                        unlocked
                          ? 'text-emerald-700 dark:text-emerald-300'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {unlocked && <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />}
                      {unlocked
                        ? 'Earned!'
                        : `${Math.min(val, ach.target)} / ${ach.target} · ${ach.criteriaLabel}`}
                    </p>
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}

      {/* Active Study Missions */}
      <section className="space-y-4">
        <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
          Milestone Goals
        </h2>
        <div className="grid gap-4 md:grid-cols-2">
          {LEARNING_MISSIONS.map((m) => {
            const cur = Math.min(metrics[m.metric], m.target);
            const pct = Math.round((cur / m.target) * 100);
            return (
              <div
                key={m.id}
                className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-[#11192E]"
              >
                <div className="flex items-baseline justify-between gap-2">
                  <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                    {m.title}
                  </h3>
                  <span className="font-mono text-xs font-semibold tabular-nums text-blue-700 dark:text-cyan-300">
                    +{m.xpReward} XP
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">{m.description}</p>
                <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-blue-600 to-cyan-400 transition-all"
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <p className="mt-2 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                  Progress: {cur}/{m.target} ({pct}%)
                </p>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}

interface ProfileViewProps {
  profile: StudentProfile;
  state: LearningState;
  onSaveProfile: (updated: StudentProfile) => Promise<{ ok: boolean; error?: string }>;
  onSignOut: () => Promise<{ ok: boolean; error?: string }>;
}

export function ProfileView({ profile, state, onSaveProfile, onSignOut }: ProfileViewProps) {
  const [name, setName] = useState(profile.displayName);
  const [grade, setGrade] = useState<GradeLevel>(profile.gradeLevel);
  const [goal, setGoal] = useState(profile.learningGoal);
  const [savedMsg, setSavedMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [saving, setSaving] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    setName(profile.displayName);
    setGrade(profile.gradeLevel);
    setGoal(profile.learningGoal);
  }, [profile]);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSavedMsg('');
    setErrorMsg('');
    setSaving(true);
    try {
      const result = await onSaveProfile({
        ...profile,
        displayName: name.trim() || 'Student',
        gradeLevel: grade,
        learningGoal: goal.trim(),
      });
      if (result.ok) {
        setSavedMsg(profile.authMode === 'supabase' ? 'Profile saved to your account.' : 'Profile saved.');
        setTimeout(() => setSavedMsg(''), 3000);
      } else {
        setErrorMsg(result.error || 'Could not save profile changes.');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleSignOut = async () => {
    setErrorMsg('');
    setSigningOut(true);
    try {
      const result = await onSignOut();
      if (!result.ok) {
        setErrorMsg(result.error || 'Could not sign out. Please try again.');
      }
    } finally {
      setSigningOut(false);
    }
  };

  const handleExport = () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'bhashaverse-progress.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="font-display text-3xl font-bold text-slate-900 dark:text-white">
          Student Profile
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          {profile.authMode === 'supabase'
            ? 'Synced with your Supabase account.'
            : 'Stored locally in this browser (Guest Mode).'}
        </p>
      </div>

      <form
        onSubmit={handleSave}
        className="space-y-4 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-[#11192E]"
      >
        <label className="block space-y-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
          <span>Display Name</span>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-normal text-slate-900 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
          />
        </label>
        <label className="block space-y-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
          <span>Email</span>
          <input
            type="email"
            disabled
            value={profile.email}
            className="w-full rounded-xl border border-slate-200 bg-slate-100 px-3.5 py-2.5 text-sm font-normal text-slate-500 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-400"
          />
        </label>
        <label className="block space-y-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
          <span>Grade / Level</span>
          <select
            value={grade}
            onChange={(e) => setGrade(e.target.value as GradeLevel)}
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-normal text-slate-900 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
          >
            {GRADE_LEVELS.map((g) => (
              <option key={g} value={g}>{g}</option>
            ))}
          </select>
        </label>
        <label className="block space-y-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
          <span>Learning Goal</span>
          <textarea
            rows={2}
            value={goal}
            onChange={(e) => setGoal(e.target.value)}
            className="w-full resize-none rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-normal text-slate-900 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
          />
        </label>
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
          <button
            type="submit"
            disabled={saving}
            className="rounded-xl bg-blue-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-60"
          >
            {saving ? 'Saving...' : 'Save Changes'}
          </button>
          {savedMsg && (
            <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
              {savedMsg}
            </span>
          )}
        </div>
        {errorMsg && (
          <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-red-500/40 dark:bg-red-500/10 dark:text-red-200">
            {errorMsg}
          </p>
        )}
      </form>

      {profile.authMode === 'supabase' && (
        <div className="flex items-center justify-between gap-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-[#11192E]">
          <div>
            <p className="text-sm font-bold text-slate-900 dark:text-white">Account Session</p>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Sign out of your account and clear local learner state on this device.
            </p>
          </div>
          <button
            type="button"
            disabled={signingOut}
            onClick={handleSignOut}
            className="flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <LogOut className="h-3.5 w-3.5" />
            {signingOut ? 'Signing Out...' : 'Sign Out'}
          </button>
        </div>
      )}

      <div className="flex items-center justify-between gap-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-[#11192E]">
        <div>
          <p className="text-sm font-bold text-slate-900 dark:text-white">Export Learning Data</p>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Download your progress, quizzes, and activity history as JSON.
          </p>
        </div>
        <button
          type="button"
          onClick={handleExport}
          className="flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
        >
          <Download className="h-3.5 w-3.5" />
          Export JSON
        </button>
      </div>
    </div>
  );
}

interface SettingsViewProps {
  profile: StudentProfile;
  theme: ThemeMode;
  onChangeTheme: (theme: ThemeMode) => void;
  onUpdateProfile: (updated: StudentProfile) => Promise<{ ok: boolean; error?: string }>;
  onSignOut: () => Promise<{ ok: boolean; error?: string }>;
  onResetAllData: () => void;
}

export function SettingsView({
  profile,
  theme,
  onChangeTheme,
  onUpdateProfile,
  onSignOut,
  onResetAllData,
}: SettingsViewProps) {
  const [confirmReset, setConfirmReset] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [signingOut, setSigningOut] = useState(false);

  const applySetting = async (updated: StudentProfile) => {
    setErrorMsg('');
    const result = await onUpdateProfile(updated);
    if (!result.ok) {
      setErrorMsg(result.error || 'Could not save setting to your account.');
    }
  };

  const handleSignOut = async () => {
    setErrorMsg('');
    setSigningOut(true);
    try {
      const result = await onSignOut();
      if (!result.ok) {
        setErrorMsg(result.error || 'Could not sign out. Please try again.');
      }
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="font-display text-3xl font-bold text-slate-900 dark:text-white">Settings</h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Customize theme, language defaults, voice options, and accessibility.
        </p>
      </div>

      {errorMsg && (
        <p className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-800 dark:border-red-500/40 dark:bg-red-500/10 dark:text-red-200">
          {errorMsg}
        </p>
      )}

      {/* Theme Selector */}
      <div className="space-y-3 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-[#11192E]">
        <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
          Appearance
        </h2>
        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => onChangeTheme('light')}
            aria-pressed={theme === 'light'}
            className={`flex items-center justify-center gap-2 rounded-2xl border px-4 py-3 text-sm font-semibold transition-colors ${
              theme === 'light'
                ? 'border-blue-500 bg-blue-50 text-blue-800'
                : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
            }`}
          >
            <Sun className="h-4 w-4 text-amber-500" aria-hidden="true" />
            Bright Light Mode
          </button>
          <button
            type="button"
            onClick={() => onChangeTheme('dark')}
            aria-pressed={theme === 'dark'}
            className={`flex items-center justify-center gap-2 rounded-2xl border px-4 py-3 text-sm font-semibold transition-colors ${
              theme === 'dark'
                ? 'border-violet-500 bg-violet-950/50 text-violet-200'
                : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
            }`}
          >
            <Moon className="h-4 w-4 text-violet-500 dark:text-violet-300" aria-hidden="true" />
            Comfortable Dark Mode
          </button>
        </div>
      </div>

      <div className="space-y-4 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-[#11192E]">
        <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
          Language & Voice
        </h2>
        <label className="flex items-center justify-between gap-4 text-sm text-slate-800 dark:text-slate-200">
          <span>Default Language</span>
          <select
            value={profile.primaryLanguage}
            onChange={(e) => void applySetting({ ...profile, primaryLanguage: e.target.value })}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
          >
            {LANGUAGES.map((l) => (
              <option key={l.code} value={l.code}>
                {l.name} ({l.nativeName})
              </option>
            ))}
          </select>
        </label>
        <label className="flex cursor-pointer items-center justify-between gap-4 border-t border-slate-100 pt-4 text-sm text-slate-800 dark:border-slate-800 dark:text-slate-200">
          <span>Enable Voice Input & Read-Aloud</span>
          <input
            type="checkbox"
            checked={profile.voiceEnabled}
            onChange={(e) => void applySetting({ ...profile, voiceEnabled: e.target.checked })}
            className="h-4 w-4 accent-blue-600"
          />
        </label>
        <label className="flex cursor-pointer items-center justify-between gap-4 border-t border-slate-100 pt-4 text-sm text-slate-800 dark:border-slate-800 dark:text-slate-200">
          <span>Auto Read-Aloud Mentor Replies</span>
          <input
            type="checkbox"
            checked={profile.autoReadAloud}
            onChange={(e) => void applySetting({ ...profile, autoReadAloud: e.target.checked })}
            className="h-4 w-4 accent-blue-600"
          />
        </label>
        <label className="flex cursor-pointer items-center justify-between gap-4 border-t border-slate-100 pt-4 text-sm text-slate-800 dark:border-slate-800 dark:text-slate-200">
          <span>Reduced Motion (Calmer 3D Animations)</span>
          <input
            type="checkbox"
            checked={profile.reducedMotion}
            onChange={(e) => void applySetting({ ...profile, reducedMotion: e.target.checked })}
            className="h-4 w-4 accent-blue-600"
          />
        </label>
      </div>

      <div className="space-y-3 rounded-3xl border border-slate-200 bg-white p-6 text-xs text-slate-600 shadow-sm dark:border-slate-800 dark:bg-[#11192E] dark:text-slate-400">
        <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
          <Database className="h-4 w-4 text-emerald-600 dark:text-teal-400" />
          Data Storage Status
        </div>
        <p>
          Connection state:{' '}
          <span className="font-semibold text-slate-900 dark:text-slate-200">
            {isSupabaseClientConfigured
              ? 'Connected to Supabase PostgreSQL & Storage'
              : 'Local browser fallback active'}
          </span>
        </p>
      </div>

      {profile.authMode === 'supabase' && (
        <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-[#11192E]">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-sm font-bold text-slate-900 dark:text-white">Sign Out</p>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Ends your session and clears local learner state from this browser.
              </p>
            </div>
            <button
              type="button"
              disabled={signingOut}
              onClick={handleSignOut}
              className="flex items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <LogOut className="h-3.5 w-3.5" />
              {signingOut ? 'Signing Out...' : 'Sign Out'}
            </button>
          </div>
        </div>
      )}

      <div className="rounded-3xl border border-rose-200 bg-rose-50/70 p-6 dark:border-red-500/30 dark:bg-red-500/5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-sm font-bold text-slate-900 dark:text-white">Reset Local Progress</p>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Clears locally saved XP, quizzes, and completed lessons (guest mode only).
            </p>
          </div>
          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="flex items-center gap-1.5 rounded-xl border border-rose-300 bg-white px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 dark:border-red-500/40 dark:bg-transparent dark:text-red-200"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset Data
            </button>
          ) : (
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  onResetAllData();
                  setConfirmReset(false);
                }}
                className="rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-500"
              >
                Confirm Reset
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
