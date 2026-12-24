import { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  GitBranch,
  Lightbulb,
  MessageSquare,
  Play,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import { SUBJECT_WORLDS, TOPICS, getLanguageByCode, getSubjectById, getTopicById } from '../data/curriculum';
import { analyzeDiagnostics, generateAssessmentQuestions } from '../lib/api';
import { getSubjectColorClasses } from '../lib/learning';
import type { AssessmentQuestion, AssessmentRecord, SubjectId } from '../types';

interface AssessmentViewProps {
  initialTopicId?: string | null;
  languageCode: string;
  gradeLevel: string;
  previousAssessments: AssessmentRecord[];
  onRecordAssessment: (record: AssessmentRecord) => void;
  onOpenTopic: (topicId: string) => void;
  onAskDoubt?: (subject: string, topicTitle: string) => void;
}

type QuizDifficulty = 'Beginner' | 'Intermediate' | 'Advanced';

function difficultyGradeHint(diff: QuizDifficulty, baseGrade: string): string {
  if (diff === 'Beginner') return 'Class 6-7 beginner level (friendly and simple)';
  if (diff === 'Advanced') return `${baseGrade} advanced challenge level`;
  return `${baseGrade} intermediate level`;
}

export function AssessmentView({
  initialTopicId = null,
  languageCode,
  gradeLevel,
  previousAssessments,
  onRecordAssessment,
  onOpenTopic,
  onAskDoubt,
}: AssessmentViewProps) {
  const [subjectFilter, setSubjectFilter] = useState<SubjectId | 'all'>('all');
  const [selectedTopicId, setSelectedTopicId] = useState(initialTopicId || TOPICS[0].id);
  const [difficulty, setDifficulty] = useState<QuizDifficulty>('Beginner');
  const [phase, setPhase] = useState<'setup' | 'quiz' | 'analyzing' | 'report'>('setup');
  const [questions, setQuestions] = useState<AssessmentQuestion[]>([]);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [showHint, setShowHint] = useState(false);
  const [error, setError] = useState('');
  const [report, setReport] = useState<AssessmentRecord | null>(null);

  const visibleTopics =
    subjectFilter === 'all' ? TOPICS : TOPICS.filter((t) => t.subjectId === subjectFilter);
  const topic =
    getTopicById(selectedTopicId) ?? visibleTopics[0] ?? TOPICS[0];
  const lang = getLanguageByCode(languageCode);
  const reportLang = report ? getLanguageByCode(report.languageCode) : lang;
  const topicColors = getSubjectColorClasses(topic.subjectId);

  const existingBlindSpots = previousAssessments
    .filter((a) => a.topicId === topic.id)
    .flatMap((a) => a.blindSpots.map((b) => b.conceptName))
    .slice(0, 3);

  const topicScores = new Map<string, { attempts: number; best: number }>();
  for (const a of previousAssessments) {
    const prev = topicScores.get(a.topicId);
    topicScores.set(a.topicId, {
      attempts: (prev?.attempts ?? 0) + 1,
      best: Math.max(prev?.best ?? 0, Math.round(a.scorePercent)),
    });
  }

  const startQuiz = async () => {
    setError('');
    try {
      setPhase('analyzing');
      const subject = getSubjectById(topic.subjectId).name;
      const data = await generateAssessmentQuestions({
        subject,
        topic: topic.title,
        targetLanguage: languageCode,
        gradeLevel: difficultyGradeHint(difficulty, gradeLevel),
        blindSpots: existingBlindSpots,
        count: 4,
      });
      setQuestions(data.questions);
      setAnswers({});
      setCurrentIdx(0);
      setShowHint(false);
      setPhase('quiz');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create quiz questions.');
      setPhase('setup');
    }
  };

  const finishQuiz = async () => {
    setPhase('analyzing');
    setError('');
    const responses = questions.map((q) => {
      const chosenIdx = answers[q.id] ?? -1;
      const isCorrect = chosenIdx === q.correctIndex;
      return {
        conceptLabel: q.conceptLabel,
        question: q.question,
        studentAnswer: chosenIdx >= 0 ? q.options[chosenIdx] : 'Unanswered',
        correctAnswer: q.options[q.correctIndex] ?? '',
        isCorrect,
      };
    });
    const correctCount = responses.filter((r) => r.isCorrect).length;
    const scorePercent = questions.length > 0 ? (correctCount / questions.length) * 100 : 0;

    try {
      const subjectName = getSubjectById(topic.subjectId).name;
      const diag = await analyzeDiagnostics({
        subject: subjectName,
        topic: topic.title,
        targetLanguage: languageCode,
        responses,
      });

      const record: AssessmentRecord = {
        id: `as_${Date.now()}`,
        subjectId: topic.subjectId,
        topicId: topic.id,
        topicTitle: topic.title,
        languageCode,
        totalQuestions: questions.length,
        correctAnswers: correctCount,
        scorePercent,
        completedAt: new Date().toISOString(),
        blindSpots: diag.blindSpots,
        demonstratedStrengths: diag.demonstratedStrengths,
        prerequisiteSuggestions: diag.prerequisiteSuggestions,
        understandingSummary: diag.understandingSummary,
        nextSteps: diag.nextSteps,
      };
      setReport(record);
      onRecordAssessment(record);
      setPhase('report');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save quiz feedback right now.');
      setPhase('quiz');
    }
  };

  const activeQ = questions[currentIdx];
  const chosenAnswer = activeQ ? answers[activeQ.id] : undefined;
  const prereqTopics = topic.prerequisites.map((id) => getTopicById(id)).filter(Boolean);

  return (
    <div className="mx-auto max-w-5xl space-y-7">
      {/* Vibrant Quiz Arena Header */}
      <section className="overflow-hidden rounded-3xl border border-blue-200/80 bg-gradient-to-br from-blue-50 via-white to-amber-50/70 shadow-sm dark:border-slate-700/80 dark:from-[#161F3E] dark:via-[#11192E] dark:to-[#241E2B]">
        <div className="grid items-stretch lg:grid-cols-[1.25fr_1fr]">
          <div className="flex flex-col justify-center space-y-2 p-6 sm:p-8">
            <p className="text-xs font-semibold text-blue-700 dark:text-cyan-300">
              Interactive Quiz Arena
            </p>
            <h1 className="font-display text-3xl font-bold text-slate-900 dark:text-white">
              Test Your Curiosity — Not Your Speed
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Take relaxed quizzes in <strong>{lang.name}</strong> with instant feedback, clear explanations, and hints whenever you need one.
            </p>
          </div>
          <div className="aspect-[16/9] w-full overflow-hidden bg-violet-50 lg:aspect-auto lg:h-full">
            <img
              src="/src/assets/images/banner_quiz_revision_1798058544909.jpg"
              alt="Quiz arena illustration with lightbulbs, puzzle pieces, and flashcards"
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover"
            />
          </div>
        </div>
      </section>

      {error && (
        <p role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800 dark:border-rose-500/40 dark:bg-rose-950/30 dark:text-rose-200">
          {error}
        </p>
      )}

      {phase === 'setup' && (
        <div className="grid gap-6 lg:grid-cols-[1.3fr_1fr]">
          <div className="space-y-5 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-[#11192E]">
            {/* Subject Filter */}
            <div className="space-y-2">
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                1. Pick a subject
              </p>
              <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filter quiz topics by subject">
                <button
                  type="button"
                  role="tab"
                  aria-selected={subjectFilter === 'all'}
                  onClick={() => setSubjectFilter('all')}
                  className={`rounded-xl px-3 py-1.5 text-xs font-semibold ${
                    subjectFilter === 'all'
                      ? 'bg-blue-600 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  All
                </button>
                {SUBJECT_WORLDS.map((w) => (
                  <button
                    key={w.id}
                    type="button"
                    role="tab"
                    aria-selected={subjectFilter === w.id}
                    onClick={() => {
                      setSubjectFilter(w.id);
                      const first = TOPICS.find((t) => t.subjectId === w.id);
                      if (first) setSelectedTopicId(first.id);
                    }}
                    className={`rounded-xl px-3 py-1.5 text-xs font-semibold ${
                      subjectFilter === w.id
                        ? 'bg-blue-600 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    {w.name}
                  </button>
                ))}
              </div>
            </div>

            <label className="block space-y-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
              <span>2. Choose a topic</span>
              <select
                value={topic.id}
                onChange={(e) => setSelectedTopicId(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-normal text-slate-900 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              >
                {visibleTopics.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title} ({t.recommendedGrade})
                  </option>
                ))}
              </select>
            </label>

            {/* Difficulty selector */}
            <div className="space-y-2">
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                3. Choose difficulty
              </p>
              <div className="grid grid-cols-3 gap-2">
                {(['Beginner', 'Intermediate', 'Advanced'] as QuizDifficulty[]).map((level) => (
                  <button
                    key={level}
                    type="button"
                    onClick={() => setDifficulty(level)}
                    aria-pressed={difficulty === level}
                    className={`rounded-xl border px-3 py-2.5 text-xs font-semibold transition-colors ${
                      difficulty === level
                        ? level === 'Beginner'
                          ? 'border-emerald-500 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200'
                          : level === 'Intermediate'
                            ? 'border-blue-500 bg-blue-50 text-blue-800 dark:bg-blue-950/40 dark:text-blue-200'
                            : 'border-violet-500 bg-violet-50 text-violet-800 dark:bg-violet-950/40 dark:text-violet-200'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                    }`}
                  >
                    {level}
                  </button>
                ))}
              </div>
            </div>

            <div className={`rounded-2xl border p-4 text-sm ${topicColors.border} ${topicColors.soft}`}>
              <p className="font-medium text-slate-800 dark:text-slate-100">{topic.summary}</p>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                Language: {lang.name} ({lang.nativeName}) · 4 multiple-choice questions · No timer pressure
              </p>
            </div>

            {existingBlindSpots.length > 0 && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900 dark:border-amber-500/35 dark:bg-amber-950/25 dark:text-amber-100">
                This quiz will include extra practice on: <strong>{existingBlindSpots.join(', ')}</strong>.
              </div>
            )}

            <button
              type="button"
              onClick={startQuiz}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-blue-600 to-violet-600 px-5 py-3 text-sm font-semibold text-white shadow-md shadow-blue-600/20 hover:opacity-95 sm:w-auto"
            >
              <Play className="h-4 w-4" aria-hidden="true" />
              Start {difficulty} Quiz
            </button>
          </div>

          <div className="space-y-5">
            {/* Prerequisite Mapper */}
            <div className="space-y-3 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-[#11192E]">
              <div className="flex items-center gap-2">
                <GitBranch className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Helpful Basics Before This Quiz
                </h2>
              </div>
              {prereqTopics.length === 0 ? (
                <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  This is a great starting topic—no earlier lessons needed!
                </p>
              ) : (
                <div className="space-y-2.5">
                  {prereqTopics.map((pre) => pre && (
                    <button
                      key={pre.id}
                      type="button"
                      onClick={() => onOpenTopic(pre.id)}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-left text-xs hover:border-emerald-400 dark:border-slate-700 dark:bg-slate-900"
                    >
                      <p className="font-bold text-emerald-700 dark:text-emerald-300">{pre.title}</p>
                      <p className="mt-0.5 text-slate-600 dark:text-slate-400">{pre.summary}</p>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Real Topic-wise Performance */}
            <div className="space-y-3 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-[#11192E]">
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Your Quiz Track Record
              </h2>
              {topicScores.size === 0 ? (
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Complete your first quiz to see your topic-by-topic progress here.
                </p>
              ) : (
                <div className="space-y-2">
                  {Array.from(topicScores.entries()).slice(0, 5).map(([tid, info]) => {
                    const t = getTopicById(tid);
                    return (
                      <div key={tid} className="flex items-center justify-between gap-2 text-xs">
                        <span className="truncate text-slate-700 dark:text-slate-300">
                          {t?.title || tid}
                        </span>
                        <span className="shrink-0 font-mono font-semibold tabular-nums text-emerald-700 dark:text-emerald-300">
                          Best {info.best}% ({info.attempts}x)
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {phase === 'analyzing' && (
        <div className="rounded-3xl border border-blue-200 bg-white p-12 text-center shadow-sm dark:border-slate-800 dark:bg-[#11192E]">
          <Sparkles className="mx-auto h-8 w-8 text-blue-600 dark:text-cyan-400" aria-hidden="true" />
          <p className="mt-3 font-display text-xl font-bold text-slate-900 dark:text-white">
            {questions.length === 0 ? `Creating ${difficulty} questions...` : 'Reviewing your answers gently...'}
          </p>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
            Preparing clear feedback in {lang.name}.
          </p>
        </div>
      )}

      {phase === 'quiz' && activeQ && (
        <div className="space-y-6 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-[#11192E] sm:p-8">
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
              <span>
                Question {currentIdx + 1} of {questions.length} · {difficulty} · {activeQ.conceptLabel}
              </span>
              <span className="font-mono font-semibold tabular-nums">
                {Object.keys(answers).length}/{questions.length} answered
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
              <div
                className="h-full rounded-full bg-gradient-to-r from-blue-500 to-cyan-400 transition-all"
                style={{ width: `${((currentIdx + 1) / questions.length) * 100}%` }}
              />
            </div>
          </div>

          <h2
            className="font-display text-xl font-bold leading-snug text-slate-900 dark:text-white"
            dir={lang.rtl ? 'rtl' : 'ltr'}
          >
            {activeQ.question}
          </h2>

          <div className="space-y-2.5">
            {activeQ.options.map((opt, idx) => {
              const selected = chosenAnswer === idx;
              const isCorrect = chosenAnswer !== undefined && idx === activeQ.correctIndex;
              const isWrongSelected = selected && idx !== activeQ.correctIndex;
              return (
                <button
                  key={`${activeQ.id}_${idx}`}
                  type="button"
                  dir={lang.rtl ? 'rtl' : 'ltr'}
                  onClick={() => setAnswers((prev) => ({ ...prev, [activeQ.id]: idx }))}
                  className={`w-full rounded-2xl border px-4 py-3.5 text-start text-sm transition-colors ${
                    isCorrect
                      ? 'border-emerald-500 bg-emerald-50 font-semibold text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200'
                      : isWrongSelected
                        ? 'border-rose-400 bg-rose-50 text-rose-900 dark:bg-rose-950/40 dark:text-rose-200'
                        : selected
                          ? 'border-blue-500 bg-blue-50 text-blue-900 dark:bg-blue-950/40 dark:text-white'
                          : 'border-slate-200 bg-slate-50/70 text-slate-800 hover:border-blue-300 hover:bg-blue-50/40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                  }`}
                >
                  {opt}
                </button>
              );
            })}
          </div>

          {/* Instant Feedback & Explanation */}
          {chosenAnswer !== undefined && (
            <div
              className={`rounded-2xl border p-4 text-xs leading-relaxed sm:text-sm ${
                chosenAnswer === activeQ.correctIndex
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-500/40 dark:bg-emerald-950/30 dark:text-emerald-100'
                  : 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-500/40 dark:bg-amber-950/30 dark:text-amber-100'
              }`}
              dir={lang.rtl ? 'rtl' : 'ltr'}
            >
              <p className="font-bold">
                {chosenAnswer === activeQ.correctIndex
                  ? 'Awesome — you got it!'
                  : 'Nice try — here is the clear explanation:'}
              </p>
              <p className="mt-1">{activeQ.explanation}</p>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={() => setShowHint((h) => !h)}
              className="flex items-center gap-1.5 text-xs font-semibold text-amber-700 hover:text-amber-600 dark:text-amber-300"
            >
              <Lightbulb className="h-3.5 w-3.5" aria-hidden="true" />
              {showHint ? 'Hide Hint' : 'Need a Hint First?'}
            </button>
            {onAskDoubt && (
              <button
                type="button"
                onClick={() => onAskDoubt(getSubjectById(topic.subjectId).name, topic.title)}
                className="flex items-center gap-1.5 text-xs font-semibold text-violet-700 hover:text-violet-600 dark:text-violet-300"
              >
                <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                Ask Bhasha Bot
              </button>
            )}
          </div>

          {showHint && (
            <p
              dir={lang.rtl ? 'rtl' : 'ltr'}
              className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-500/35 dark:bg-amber-950/25 dark:text-amber-100"
            >
              {activeQ.hint}
            </p>
          )}

          <div className="flex items-center justify-between border-t border-slate-200 pt-5 dark:border-slate-800">
            <button
              type="button"
              disabled={currentIdx === 0}
              onClick={() => {
                setCurrentIdx((i) => i - 1);
                setShowHint(false);
              }}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              Previous
            </button>
            {currentIdx < questions.length - 1 ? (
              <button
                type="button"
                disabled={chosenAnswer === undefined}
                onClick={() => {
                  setCurrentIdx((i) => i + 1);
                  setShowHint(false);
                }}
                className="rounded-xl bg-blue-600 px-5 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-40"
              >
                Next Question
              </button>
            ) : (
              <button
                type="button"
                disabled={chosenAnswer === undefined}
                onClick={finishQuiz}
                className="rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 px-5 py-2 text-xs font-semibold text-white hover:opacity-95 disabled:opacity-40"
              >
                See My Results & Earn XP
              </button>
            )}
          </div>
        </div>
      )}

      {phase === 'report' && report && (
        <div className="space-y-6">
          <div className="rounded-3xl border border-emerald-200 bg-gradient-to-br from-emerald-50 via-white to-cyan-50 p-6 shadow-sm dark:border-emerald-500/40 dark:from-emerald-950/30 dark:via-[#11192E] dark:to-cyan-950/20">
            <div className="flex flex-wrap items-baseline justify-between gap-4 border-b border-emerald-200/80 pb-4 dark:border-slate-800">
              <div>
                <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                  Quiz Complete · {report.topicTitle}
                </p>
                <h2 className="mt-1 font-display text-2xl font-bold text-slate-900 dark:text-white">
                  {report.correctAnswers} / {report.totalQuestions} Correct — Every Attempt Builds Skill!
                </h2>
              </div>
              <p className="font-mono text-3xl font-bold tabular-nums text-emerald-700 dark:text-emerald-300">
                {Math.round(report.scorePercent)}%
              </p>
            </div>
            <p
              dir={reportLang.rtl ? 'rtl' : 'ltr'}
              className="mt-4 text-sm leading-relaxed text-slate-700 dark:text-slate-200"
            >
              {report.understandingSummary}
            </p>
          </div>

          <div className="grid gap-5 md:grid-cols-2">
            <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-[#11192E]">
              <div className="mb-3 flex items-center gap-2 text-sm font-bold text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                What You Know Well
              </div>
              {report.demonstratedStrengths.length === 0 ? (
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Keep exploring—review the lesson and try again anytime.
                </p>
              ) : (
                <ul
                  dir={reportLang.rtl ? 'rtl' : 'ltr'}
                  className="space-y-2 text-sm text-slate-800 dark:text-slate-200"
                >
                  {report.demonstratedStrengths.map((s, i) => (
                    <li key={`${s}_${i}`} className="border-t border-slate-100 pt-2 first:border-t-0 first:pt-0 dark:border-slate-800">
                      {s}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-[#11192E]">
              <div className="mb-3 flex items-center gap-2 text-sm font-bold text-amber-700 dark:text-amber-300">
                <AlertCircle className="h-4 w-4" aria-hidden="true" />
                Concepts Worth Revising
              </div>
              {report.blindSpots.length === 0 ? (
                <p className="text-xs text-emerald-700 dark:text-emerald-300">
                  Awesome! No weak spots found in this quiz.
                </p>
              ) : (
                <ul
                  dir={reportLang.rtl ? 'rtl' : 'ltr'}
                  className="space-y-3 text-xs"
                >
                  {report.blindSpots.map((b, i) => (
                    <li key={`${b.conceptName}_${i}`} className="border-t border-slate-100 pt-2.5 first:border-t-0 first:pt-0 dark:border-slate-800">
                      <p className="font-bold text-slate-900 dark:text-white">
                        {b.conceptName} · <span dir="ltr" className="text-amber-600 dark:text-amber-300">{b.severity}</span>
                      </p>
                      <p className="mt-1 text-slate-600 dark:text-slate-400">{b.evidenceNote}</p>
                      <p className="mt-1 text-emerald-700 dark:text-emerald-300">{b.reviewTip}</p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-[#11192E]">
            <p
              dir={reportLang.rtl ? 'rtl' : 'ltr'}
              className="max-w-xl text-sm text-slate-700 dark:text-slate-300"
            >
              <strong className="text-slate-900 dark:text-white">Recommended next step: </strong>
              {report.nextSteps}
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => onOpenTopic(report.topicId)}
                className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                Open Lesson
              </button>
              <button
                type="button"
                onClick={() => setPhase('setup')}
                className="flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Try Another Quiz
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
