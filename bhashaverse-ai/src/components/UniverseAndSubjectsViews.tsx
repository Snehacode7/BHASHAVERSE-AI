import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Atom,
  BookOpen,
  Calculator,
  CheckCircle2,
  Code2,
  Compass,
  FlaskConical,
  Globe2,
  Languages,
  Maximize2,
  MessageSquare,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Target,
  Timer,
} from 'lucide-react';
import { SUBJECT_WORLDS, TOPICS, getLanguageByCode, getSubjectById } from '../data/curriculum';
import { explainLessonInLanguage } from '../lib/api';
import { getDifficultyBadge, getSubjectColorClasses } from '../lib/learning';
import { LearningUniverse3D } from './LearningUniverse3D';
import {
  VISUALIZATION_CATALOG,
  VisualizationRenderer,
  type VisualizationKey,
} from './ConceptVisualizations';
import type { SubjectId, TopicItem } from '../types';

function SubjectIcon({ id, className }: { id: SubjectId; className?: string }) {
  switch (id) {
    case 'science':
      return <Atom className={className} aria-hidden="true" />;
    case 'math':
      return <Calculator className={className} aria-hidden="true" />;
    case 'coding':
      return <Code2 className={className} aria-hidden="true" />;
    case 'language':
      return <BookOpen className={className} aria-hidden="true" />;
    case 'gk':
    default:
      return <Globe2 className={className} aria-hidden="true" />;
  }
}

interface UniverseViewProps {
  selectedSubjectId: SubjectId | null;
  completedLessonIds: string[];
  theme: 'light' | 'dark';
  onSelectSubject: (id: SubjectId) => void;
  onOpenTopic: (topicId: string) => void;
  onBackToDashboard: () => void;
  reducedMotion: boolean;
}

export function UniverseView({
  selectedSubjectId,
  completedLessonIds,
  theme,
  onSelectSubject,
  onOpenTopic,
  onBackToDashboard,
  reducedMotion,
}: UniverseViewProps) {
  const [previewId, setPreviewId] = useState<SubjectId>(selectedSubjectId ?? 'science');
  const active = SUBJECT_WORLDS.find((w) => w.id === previewId) ?? SUBJECT_WORLDS[0];
  const previewTopics = TOPICS.filter((t) => t.subjectId === active.id);
  const activeColors = getSubjectColorClasses(active.id);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-slate-900 dark:text-white">
            3D Learning Universe
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
            Spin the colorful galaxy, tap any planet to preview its concepts, and jump straight into lessons or labs.
          </p>
        </div>
        <button
          type="button"
          onClick={onBackToDashboard}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back to Dashboard
        </button>
      </div>

      <LearningUniverse3D
        selectedSubjectId={active.id}
        onSelectSubject={(id) => setPreviewId(id)}
        heightClass="h-[460px] sm:h-[520px]"
        reducedMotion={reducedMotion}
        theme={theme}
      />

      {/* Interactive Concept Preview Strip */}
      <section className={`rounded-3xl border p-5 shadow-sm ${activeColors.border} ${activeColors.soft}`}>
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div className="flex items-start gap-3.5">
            <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br ${activeColors.gradient} text-white`}>
              <SubjectIcon id={active.id} className="h-5 w-5" />
            </span>
            <div>
              <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                {active.worldTitle}
              </h2>
              <p className="text-sm text-slate-700 dark:text-slate-200">{active.description}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onSelectSubject(active.id)}
            className={`shrink-0 rounded-xl px-5 py-2.5 text-sm font-semibold text-white shadow-sm ${activeColors.bg} hover:opacity-95`}
          >
            Enter {active.name} World →
          </button>
        </div>

        <div className="mt-4 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {previewTopics.slice(0, 3).map((t) => {
            const done = completedLessonIds.includes(t.id);
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => onOpenTopic(t.id)}
                className="flex flex-col justify-between rounded-2xl border border-white/80 bg-white p-3.5 text-left shadow-sm transition-transform hover:-translate-y-0.5 dark:border-slate-700 dark:bg-slate-900/90"
              >
                <div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {getDifficultyBadge(t.difficulty)} · {t.estimatedMinutes} min
                    {done ? ' · Completed' : ''}
                  </p>
                  <p className="mt-0.5 font-display text-sm font-bold text-slate-900 dark:text-white">
                    {t.title}
                  </p>
                </div>
                <p className={`mt-2 text-xs font-semibold ${activeColors.text}`}>
                  {done ? 'Review lesson →' : 'Start lesson →'}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Colorful Subject World Cards with Progress */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {SUBJECT_WORLDS.map((w) => {
          const total = TOPICS.filter((t) => t.subjectId === w.id).length;
          const done = TOPICS.filter(
            (t) => t.subjectId === w.id && completedLessonIds.includes(t.id),
          ).length;
          const pct = total > 0 ? Math.round((done / total) * 100) : 0;
          const colors = getSubjectColorClasses(w.id);
          const isSelected = w.id === active.id;
          return (
            <button
              key={w.id}
              type="button"
              onClick={() => {
                setPreviewId(w.id);
              }}
              className={`card-lift rounded-2xl border p-4 text-left shadow-sm ${
                isSelected
                  ? `${colors.border} ${colors.soft}`
                  : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-[#11192E]'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className={`flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br ${colors.gradient} text-white`}>
                  <SubjectIcon id={w.id} className="h-4 w-4" />
                </span>
                <span className="font-mono text-xs font-semibold tabular-nums text-slate-600 dark:text-slate-300">
                  {done}/{total}
                </span>
              </div>
              <p className="mt-2.5 font-display text-sm font-bold text-slate-900 dark:text-white">
                {w.worldTitle}
              </p>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{w.tagline}</p>
              <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-slate-800">
                <div
                  className={`h-full rounded-full bg-gradient-to-r ${colors.gradient} transition-all`}
                  style={{ width: `${pct}%` }}
                />
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

interface SubjectExplorationProps {
  subjectId: SubjectId;
  completedLessonIds: string[];
  assessedTopicIds: string[];
  onSelectSubject: (id: SubjectId) => void;
  onOpenTopic: (topicId: string) => void;
  onOpenVisualization: (key: VisualizationKey) => void;
}

export function SubjectExplorationView({
  subjectId,
  completedLessonIds,
  assessedTopicIds,
  onSelectSubject,
  onOpenTopic,
  onOpenVisualization,
}: SubjectExplorationProps) {
  const subject = getSubjectById(subjectId);
  const colors = getSubjectColorClasses(subjectId);
  const topics = TOPICS.filter((t) => t.subjectId === subjectId);
  const completedCount = topics.filter((t) => completedLessonIds.includes(t.id)).length;
  const pct = topics.length > 0 ? Math.round((completedCount / topics.length) * 100) : 0;

  return (
    <div className="space-y-7">
      <div
        className="flex flex-wrap gap-1.5 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-sm dark:border-slate-800 dark:bg-[#11192E]"
        role="tablist"
        aria-label="Subjects"
      >
        {SUBJECT_WORLDS.map((w) => (
          <button
            key={w.id}
            type="button"
            role="tab"
            aria-selected={w.id === subjectId}
            onClick={() => onSelectSubject(w.id)}
            className={`whitespace-nowrap shrink-0 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors ${
              w.id === subjectId
                ? 'bg-blue-600 text-white'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
            }`}
          >
            {w.name}
          </button>
        ))}
      </div>

      <div className={`overflow-hidden rounded-3xl border shadow-sm ${colors.border} bg-white dark:bg-[#11192E]`}>
        <div className="grid items-stretch lg:grid-cols-[1.2fr_1fr]">
          <div className="flex flex-col justify-center p-6 sm:p-8">
            <p className={`text-xs font-semibold ${colors.text}`}>{subject.categories.join(' · ')}</p>
            <h1 className="mt-1 font-display text-3xl font-bold text-slate-900 dark:text-white">
              {subject.worldTitle}
            </h1>
            <p className="mt-2.5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              {subject.description}
            </p>
            <div className="mt-5 max-w-sm">
              <div className="flex items-center justify-between text-xs font-medium text-slate-700 dark:text-slate-300">
                <span>Your progress in {subject.name}</span>
                <span className={`font-mono font-semibold tabular-nums ${colors.text}`}>
                  {completedCount}/{topics.length} done ({pct}%)
                </span>
              </div>
              <div className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                <div
                  className={`h-full rounded-full bg-gradient-to-r ${colors.gradient} transition-all duration-500`}
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>
          </div>
          <div className="aspect-[16/9] w-full overflow-hidden bg-slate-100 dark:bg-slate-900 lg:aspect-auto lg:h-full">
            <img
              src={subject.imageUrl}
              alt={subject.worldTitle}
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover"
            />
          </div>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {topics.map((topic) => {
          const isDone = completedLessonIds.includes(topic.id);
          const isAssessed = assessedTopicIds.includes(topic.id);
          return (
            <div
              key={topic.id}
              className="card-lift flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-[#11192E]"
            >
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {topic.recommendedGrade} · {getDifficultyBadge(topic.difficulty)} · {topic.estimatedMinutes} min ·{' '}
                  <span className={isAssessed ? 'font-medium text-emerald-700 dark:text-emerald-300' : ''}>
                    {isAssessed ? 'Quiz taken' : 'Quiz not taken yet'}
                  </span>
                </p>
                <h2 className="mt-2 font-display text-xl font-bold text-slate-900 dark:text-white">
                  {topic.title}
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                  {topic.summary}
                </p>
              </div>
              <div className="mt-5 flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => onOpenTopic(topic.id)}
                  className={`flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-white shadow-sm ${
                    isDone ? 'bg-emerald-600 hover:bg-emerald-500' : `${colors.bg} hover:opacity-95`
                  }`}
                >
                  {isDone && <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />}
                  {isDone ? 'Review Lesson' : 'Start Lesson'}
                </button>
                {topic.visualizationKey && (
                  <button
                    type="button"
                    onClick={() => onOpenVisualization(topic.visualizationKey as VisualizationKey)}
                    className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  >
                    <Compass className="h-3.5 w-3.5 text-cyan-600 dark:text-cyan-400" aria-hidden="true" />
                    Try Interactive Lab
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

interface LessonViewProps {
  topic: TopicItem;
  languageCode: string;
  gradeLevel: string;
  isCompleted: boolean;
  onComplete: (topic: TopicItem) => Promise<{ ok: boolean; error?: string }>;
  onBack: () => void;
  onOpenVisualization: (key: VisualizationKey) => void;
  onStartQuiz: (topicId: string) => void;
  onAskDoubt?: (topic: TopicItem) => void;
}

export function LessonView({
  topic,
  languageCode,
  gradeLevel,
  isCompleted,
  onComplete,
  onBack,
  onOpenVisualization,
  onStartQuiz,
  onAskDoubt,
}: LessonViewProps) {
  const lang = getLanguageByCode(languageCode);
  const colors = getSubjectColorClasses(topic.subjectId);
  const [aiExplain, setAiExplain] = useState<{
    explanation: string;
    example: string;
    takeaway: string;
    terms: Array<{ term: string; localExplanation: string }>;
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const [completing, setCompleting] = useState(false);
  const [completeError, setCompleteError] = useState('');
  const [error, setError] = useState('');

  // Focus Learning Mode + Optional Study Timer
  const [focusMode, setFocusMode] = useState(false);
  const [timerMinutes, setTimerMinutes] = useState(15);
  const [secondsLeft, setSecondsLeft] = useState(15 * 60);
  const [timerRunning, setTimerRunning] = useState(false);
  const [breakReminder, setBreakReminder] = useState(false);

  useEffect(() => {
    if (!timerRunning) return;
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setTimerRunning(false);
          setBreakReminder(true);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerRunning]);

  const setPresetMinutes = (m: number) => {
    setTimerRunning(false);
    setBreakReminder(false);
    setTimerMinutes(m);
    setSecondsLeft(m * 60);
  };

  const fmtTime = (secs: number) => {
    const mm = Math.floor(secs / 60);
    const ss = secs % 60;
    return `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
  };

  const handleMarkComplete = async () => {
    setCompleteError('');
    setCompleting(true);
    try {
      const result = await onComplete(topic);
      if (!result.ok) {
        setCompleteError(result.error || 'Could not save lesson completion. Please try again.');
      }
    } finally {
      setCompleting(false);
    }
  };

  const handleExplain = async () => {
    setLoading(true);
    setError('');
    try {
      const combined = topic.blocks.map((b) => `${b.heading}\n${b.body}`).join('\n\n');
      const result = await explainLessonInLanguage({
        title: topic.lessonTitle,
        content: combined,
        targetLanguage: languageCode,
        gradeLevel,
      });
      setAiExplain(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not translate this explanation.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={`mx-auto space-y-6 ${focusMode ? 'max-w-2xl' : 'max-w-4xl'}`}>
      {/* Top Action Bar with Focus Mode & Timer */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-blue-700 dark:text-slate-400 dark:hover:text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back to {getSubjectById(topic.subjectId).name}
        </button>

        <div className="flex flex-wrap items-center gap-2">
          {onAskDoubt && (
            <button
              type="button"
              onClick={() => onAskDoubt(topic)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-violet-100 px-3 py-1.5 text-xs font-semibold text-violet-800 hover:bg-violet-200 dark:bg-violet-500/20 dark:text-violet-200"
            >
              <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
              Ask Doubt
            </button>
          )}
          <button
            type="button"
            onClick={() => setFocusMode((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
              focusMode
                ? 'border-blue-600 bg-blue-600 text-white'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
            }`}
          >
            {focusMode ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
            {focusMode ? 'Exit Focus Mode' : 'Focus Mode'}
          </button>
        </div>
      </div>

      {/* Gentle Optional Focus Timer Bar */}
      {focusMode && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-cyan-200 bg-cyan-50/70 px-4 py-3 dark:border-cyan-500/30 dark:bg-cyan-950/25">
          <div className="flex items-center gap-2.5 text-xs">
            <Timer className="h-4 w-4 text-cyan-700 dark:text-cyan-300" aria-hidden="true" />
            <span className="font-semibold text-slate-900 dark:text-white">
              Gentle Study Timer:
            </span>
            <span className="font-mono text-sm font-bold tabular-nums text-cyan-800 dark:text-cyan-200">
              {fmtTime(secondsLeft)}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {[10, 15, 25].map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setPresetMinutes(m)}
                className={`rounded-lg px-2 py-1 text-[11px] font-semibold ${
                  timerMinutes === m
                    ? 'bg-cyan-600 text-white'
                    : 'bg-white text-slate-700 hover:bg-cyan-100 dark:bg-slate-800 dark:text-slate-200'
                }`}
              >
                {m}m
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                setBreakReminder(false);
                setTimerRunning((r) => !r);
              }}
              className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-blue-500"
            >
              {timerRunning ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
              {timerRunning ? 'Pause' : 'Start'}
            </button>
            <button
              type="button"
              onClick={() => setPresetMinutes(timerMinutes)}
              aria-label="Reset timer"
              className="rounded-lg bg-white p-1 text-slate-600 hover:bg-slate-100 dark:bg-slate-800 dark:text-slate-300"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {breakReminder && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900 dark:border-amber-500/40 dark:bg-amber-950/30 dark:text-amber-100"
        >
          <span>Nice focus session! Drink some water, stretch your eyes, or keep going whenever you feel ready.</span>
          <button
            type="button"
            onClick={() => setBreakReminder(false)}
            className="font-semibold underline"
          >
            Got it
          </button>
        </div>
      )}

      {/* Lesson Header */}
      <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-[#11192E] sm:p-8">
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {topic.recommendedGrade} · {getDifficultyBadge(topic.difficulty)} · {topic.estimatedMinutes} min · +{topic.xpReward} XP
        </p>
        <h1 className="mt-1.5 font-display text-2xl font-bold text-slate-900 dark:text-white sm:text-3xl">
          {topic.lessonTitle}
        </h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 sm:text-base">
          {topic.lessonOverview}
        </p>

        {/* Learning Objectives */}
        <div className={`mt-5 rounded-2xl border p-4 ${colors.border} ${colors.soft}`}>
          <div className={`flex items-center gap-2 text-xs font-bold ${colors.text}`}>
            <Target className="h-4 w-4" aria-hidden="true" />
            <span>What You Will Learn</span>
          </div>
          <ul className="mt-2 space-y-1.5 text-xs text-slate-800 dark:text-slate-100 sm:text-sm">
            {topic.blocks.map((b) => (
              <li key={b.heading} className="flex items-start gap-2">
                <CheckCircle2 className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${colors.text}`} aria-hidden="true" />
                <span>{b.heading}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="mt-5 flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={handleExplain}
            disabled={loading}
            className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-teal-600 to-cyan-600 px-4 py-2.5 text-xs font-semibold text-white shadow-sm hover:opacity-95 disabled:opacity-60"
          >
            <Languages className="h-4 w-4" aria-hidden="true" />
            {loading ? `Explaining in ${lang.name}...` : `Explain Simply in ${lang.nativeName}`}
          </button>
          {topic.visualizationKey && (
            <button
              type="button"
              onClick={() => onOpenVisualization(topic.visualizationKey as VisualizationKey)}
              className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <Compass className="h-4 w-4 text-cyan-600 dark:text-cyan-400" aria-hidden="true" />
              Try Interactive Lab
            </button>
          )}
        </div>
      </div>

      {error && (
        <p role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800 dark:border-rose-500/40 dark:bg-rose-950/30 dark:text-rose-200">
          {error}
        </p>
      )}

      {aiExplain && (
        <div
          className="space-y-4 rounded-3xl border border-teal-200 bg-teal-50/70 p-6 dark:border-teal-500/40 dark:bg-teal-950/25"
          dir={lang.rtl ? 'rtl' : 'ltr'}
        >
          <div className="flex items-center gap-2 text-xs font-bold text-teal-800 dark:text-teal-300">
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            Simplified in {lang.name} ({lang.nativeName})
          </div>
          <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-900 dark:text-slate-100">
            {aiExplain.explanation}
          </p>
          {aiExplain.example && (
            <div className="border-t border-teal-200 pt-3 dark:border-teal-500/25">
              <p className="text-xs font-bold text-teal-800 dark:text-teal-200">Everyday Example</p>
              <p className="mt-1 text-sm text-slate-800 dark:text-slate-200">{aiExplain.example}</p>
            </div>
          )}
          {aiExplain.takeaway && (
            <div className="border-t border-teal-200 pt-3 dark:border-teal-500/25">
              <p className="text-xs font-bold text-teal-800 dark:text-teal-200">Key Takeaway</p>
              <p className="mt-1 text-sm text-slate-800 dark:text-slate-200">{aiExplain.takeaway}</p>
            </div>
          )}
        </div>
      )}

      <div className="space-y-5">
        {topic.blocks.map((block) => (
          <section
            key={block.heading}
            className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-[#11192E]"
          >
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              {block.heading}
            </h2>
            <p className="mt-2.5 text-sm leading-relaxed text-slate-700 dark:text-slate-300 sm:text-[15px]">
              {block.body}
            </p>
            {block.formula && (
              <p className="mt-4 rounded-xl border border-blue-200 bg-blue-50 px-4 py-2.5 font-mono text-sm font-medium text-blue-900 dark:border-blue-500/30 dark:bg-slate-900 dark:text-cyan-300">
                {block.formula}
              </p>
            )}
            {block.example && (
              <p className="mt-3 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                <strong className="font-semibold text-slate-900 dark:text-slate-200">Example: </strong>
                {block.example}
              </p>
            )}
          </section>
        ))}
      </div>

      {!focusMode && (
        <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-[#11192E]">
          <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
            Key Words To Remember
          </h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {topic.keyTerms.map((kt) => (
              <div key={kt.term} className="border-t border-slate-200 pt-3 dark:border-slate-800">
                <p className="text-sm font-bold text-blue-700 dark:text-cyan-300">{kt.term}</p>
                <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  {kt.definition}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="space-y-3 border-t border-slate-200 pt-6 dark:border-slate-800">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => void handleMarkComplete()}
            disabled={isCompleted || completing}
            className={`flex items-center gap-2 rounded-2xl px-6 py-3 text-sm font-semibold shadow-sm disabled:opacity-75 ${
              isCompleted
                ? 'border border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-950/30 dark:text-emerald-200'
                : 'bg-gradient-to-r from-blue-600 to-violet-600 text-white hover:opacity-95'
            }`}
          >
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            {isCompleted
              ? 'Lesson Completed'
              : completing
                ? 'Saving Progress...'
                : `Complete Lesson (+${topic.xpReward} XP)`}
          </button>
          <button
            type="button"
            onClick={() => onStartQuiz(topic.id)}
            className="rounded-2xl border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          >
            Take a Quick Quiz →
          </button>
        </div>
        {completeError && (
          <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-800 dark:border-rose-500/40 dark:bg-rose-950/30 dark:text-rose-200">
            {completeError}
          </p>
        )}
      </div>
    </div>
  );
}

interface VisualizationsViewProps {
  activeViz: VisualizationKey;
  onSelectViz: (key: VisualizationKey, label: string) => void;
  onAskDoubt?: (subject: string, title: string) => void;
}

export function VisualizationsView({
  activeViz,
  onSelectViz,
  onAskDoubt,
}: VisualizationsViewProps) {
  const [filter, setFilter] = useState<'All' | 'Science' | 'Mathematics' | 'Coding'>('All');
  const items =
    filter === 'All'
      ? VISUALIZATION_CATALOG
      : VISUALIZATION_CATALOG.filter((v) => v.subject === filter);
  const current =
    VISUALIZATION_CATALOG.find((v) => v.key === activeViz) ?? VISUALIZATION_CATALOG[0];

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
        <div>
          <h1 className="font-display text-3xl font-bold text-slate-900 dark:text-white">
            Interactive Labs
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
            Play with sliders and controls to see how science, math, and coding ideas work step by step.
          </p>
        </div>
        <div
          className="flex flex-wrap items-center gap-1 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-sm dark:border-slate-800 dark:bg-[#11192E]"
          role="tablist"
          aria-label="Filter labs by subject"
        >
          {(['All', 'Science', 'Mathematics', 'Coding'] as const).map((cat) => (
            <button
              key={cat}
              type="button"
              role="tab"
              aria-selected={filter === cat}
              onClick={() => setFilter(cat)}
              className={`rounded-xl px-3 py-1.5 text-xs font-semibold ${
                filter === cat
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {items.map((v) => {
          const active = v.key === activeViz;
          return (
            <button
              key={v.key}
              type="button"
              onClick={() => onSelectViz(v.key, v.title)}
              className={`card-lift rounded-2xl border p-4 text-left shadow-sm ${
                active
                  ? 'border-blue-400 bg-blue-50/80 dark:border-blue-500/60 dark:bg-blue-950/30'
                  : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-[#11192E]'
              }`}
            >
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-semibold text-cyan-700 dark:text-cyan-300">
                  {v.subject}
                </p>
                <FlaskConical className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              </div>
              <p className="mt-1 font-display text-sm font-bold text-slate-900 dark:text-white">
                {v.title}
              </p>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">{v.subtitle}</p>
            </button>
          );
        })}
      </div>

      <div className="space-y-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-[#11192E]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
              {current.title}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {current.subject} · {current.subtitle}
            </p>
          </div>
          {onAskDoubt && (
            <button
              type="button"
              onClick={() => onAskDoubt(current.subject, current.title)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-violet-100 px-3.5 py-2 text-xs font-semibold text-violet-800 hover:bg-violet-200 dark:bg-violet-500/20 dark:text-violet-200"
            >
              <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
              Ask Bhasha Bot about this lab
            </button>
          )}
        </div>
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-[#060A14] p-2 dark:border-slate-800">
          <VisualizationRenderer vizKey={activeViz} />
        </div>
      </div>
    </div>
  );
}
