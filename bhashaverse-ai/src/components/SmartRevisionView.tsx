import { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  HelpCircle,
  RefreshCw,
  RotateCcw,
} from 'lucide-react';
import { TOPICS, getSubjectById } from '../data/curriculum';
import { buildLessonRevisionQuestions, getSubjectColorClasses } from '../lib/learning';
import type { LearningState, TopicItem } from '../types';

interface SmartRevisionViewProps {
  state: LearningState;
  onOpenTopic: (topicId: string) => void;
  onOpenQuiz: (topicId: string) => void;
  onAskDoubt: (topic: TopicItem) => void;
}

export function SmartRevisionView({
  state,
  onOpenTopic,
  onOpenQuiz,
  onAskDoubt,
}: SmartRevisionViewProps) {
  const [selectedTopicId, setSelectedTopicId] = useState<string>('all');
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [showResults, setShowResults] = useState(false);

  const completedTopics = TOPICS.filter((t) => state.completedLessonIds.includes(t.id));
  const weakConcepts = state.assessments.flatMap((a) =>
    a.blindSpots.map((b) => ({
      ...b,
      topicId: a.topicId,
      topicTitle: a.topicTitle,
      completedAt: a.completedAt,
    })),
  );

  // Topics to revise: completed lessons + topics with recorded blind spots; fallback to starter topics if none yet
  const revisionPool = useMemo(() => {
    const ids = new Set<string>(state.completedLessonIds);
    for (const a of state.assessments) {
      if (a.blindSpots.length > 0 || a.scorePercent < 80) ids.add(a.topicId);
    }
    const matched = TOPICS.filter((t) => ids.has(t.id));
    if (selectedTopicId !== 'all') {
      const one = TOPICS.find((t) => t.id === selectedTopicId);
      return one ? [one] : [];
    }
    return matched.length > 0 ? matched : TOPICS.slice(0, 3);
  }, [selectedTopicId, state.assessments, state.completedLessonIds]);

  const questions = useMemo(() => buildLessonRevisionQuestions(revisionPool), [revisionPool]);
  const hasRealHistory = completedTopics.length > 0 || weakConcepts.length > 0;

  const answeredCount = questions.filter((q) => answers[q.id] !== undefined).length;
  const correctCount = questions.filter((q) => answers[q.id] === q.correctIndex).length;

  const resetPractice = () => {
    setAnswers({});
    setShowResults(false);
  };

  return (
    <div className="space-y-7">
      {/* Banner */}
      <section className="overflow-hidden rounded-3xl border border-violet-200/70 bg-gradient-to-br from-violet-50 via-white to-cyan-50 shadow-sm dark:border-slate-700/80 dark:from-[#1B1936] dark:via-[#11192E] dark:to-[#0F2433]">
        <div className="grid items-stretch lg:grid-cols-[1.2fr_1fr]">
          <div className="flex flex-col justify-center space-y-2.5 p-6 sm:p-8">
            <p className="text-xs font-semibold text-violet-700 dark:text-violet-300">
              Smart Revision Center
            </p>
            <h1 className="font-display text-3xl font-bold text-slate-900 dark:text-white">
              Revise Gently, Remember Longer
            </h1>
            <p className="max-w-xl text-sm text-slate-600 dark:text-slate-300">
              Revisit completed lessons, strengthen topics that felt tricky in quizzes, and practice real questions built straight from your lesson notes—with instant explanations.
            </p>
          </div>
          <div className="relative aspect-[16/9] w-full overflow-hidden bg-violet-50 lg:aspect-auto lg:h-full">
            <img
              src="/src/assets/images/banner_quiz_revision_1798058544909.jpg"
              alt="Colorful lightbulbs, flashcards, and connecting puzzle pieces for smart revision"
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover"
            />
          </div>
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-[1fr_1.35fr]">
        {/* Left: Topics Needing Practice + Completed Lessons */}
        <div className="space-y-5">
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-[#11192E]">
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 text-amber-500" aria-hidden="true" />
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Topics That Need More Practice
              </h2>
            </div>
            {weakConcepts.length === 0 ? (
              <p className="mt-2.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                No tricky spots recorded yet. Take a quiz in the Quiz Arena and any missed concept will appear here automatically.
              </p>
            ) : (
              <ul className="mt-3 space-y-2.5">
                {weakConcepts.slice(0, 5).map((item, idx) => (
                  <li
                    key={`${item.conceptName}_${idx}`}
                    className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 text-xs dark:border-amber-500/30 dark:bg-amber-950/20"
                  >
                    <p className="font-semibold text-slate-900 dark:text-amber-100">
                      {item.conceptName}
                    </p>
                    <p className="mt-0.5 text-slate-600 dark:text-slate-300">
                      {item.topicTitle} · {item.reviewTip}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => onOpenTopic(item.topicId)}
                        className="font-semibold text-blue-700 underline underline-offset-2 dark:text-cyan-300"
                      >
                        Review lesson
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenQuiz(item.topicId)}
                        className="font-semibold text-violet-700 underline underline-offset-2 dark:text-violet-300"
                      >
                        Retake quiz
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-[#11192E]">
            <div className="flex items-center gap-2">
              <BookOpen className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Completed Lessons ({completedTopics.length})
              </h2>
            </div>
            {completedTopics.length === 0 ? (
              <div className="mt-3 space-y-2.5 text-xs text-slate-600 dark:text-slate-400">
                <p>Finish your first lesson and it will show up here for easy quick revision.</p>
                <button
                  type="button"
                  onClick={() => onOpenTopic(TOPICS[0].id)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-500"
                >
                  <span>Start first lesson</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <div className="mt-3 space-y-2">
                {completedTopics.map((topic) => {
                  const colors = getSubjectColorClasses(topic.subjectId);
                  return (
                    <div
                      key={topic.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-900/60"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-slate-900 dark:text-white">
                          {topic.title}
                        </p>
                        <p className={`text-[11px] ${colors.text}`}>
                          {getSubjectById(topic.subjectId).name}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onAskDoubt(topic)}
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                        >
                          Ask Bot
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenTopic(topic.id)}
                          className="rounded-lg bg-blue-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-blue-500"
                        >
                          Open
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* Right: Quick Revision Practice (Real Lesson Content) */}
        <section className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-[#11192E]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Quick Revision Flash-Quiz
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                {hasRealHistory
                  ? 'Built from your real completed lessons and quiz practice areas.'
                  : 'Warm-up questions from beginner lessons until you complete your own.'}
              </p>
            </div>
            <button
              type="button"
              onClick={resetPractice}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset
            </button>
          </div>

          <label className="block space-y-1 text-xs font-medium text-slate-700 dark:text-slate-300">
            <span>Focus revision on</span>
            <select
              value={selectedTopicId}
              onChange={(e) => {
                setSelectedTopicId(e.target.value);
                resetPractice();
              }}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            >
              <option value="all">
                {hasRealHistory ? 'All completed & review topics' : 'Starter beginner concepts'}
              </option>
              {TOPICS.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title} ({state.completedLessonIds.includes(t.id) ? 'Completed' : 'Preview'})
                </option>
              ))}
            </select>
          </label>

          <div className="space-y-4">
            {questions.slice(0, 5).map((q, qIdx) => {
              const chosen = answers[q.id];
              const isCorrect = chosen === q.correctIndex;
              return (
                <div
                  key={q.id}
                  className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-900/50"
                >
                  <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Question {qIdx + 1} · {q.sourceLabel}
                  </p>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">{q.prompt}</p>
                  <div className="space-y-2">
                    {q.options.map((opt, optIdx) => {
                      const picked = chosen === optIdx;
                      const showRight = chosen !== undefined && optIdx === q.correctIndex;
                      const showWrong = picked && optIdx !== q.correctIndex;
                      return (
                        <button
                          key={`${q.id}_${optIdx}`}
                          type="button"
                          onClick={() => setAnswers((prev) => ({ ...prev, [q.id]: optIdx }))}
                          className={`w-full rounded-xl border px-3.5 py-2.5 text-left text-xs leading-relaxed transition-colors ${
                            showRight
                              ? 'border-emerald-400 bg-emerald-50 font-semibold text-emerald-900 dark:border-emerald-500/60 dark:bg-emerald-950/40 dark:text-emerald-200'
                              : showWrong
                                ? 'border-rose-400 bg-rose-50 text-rose-900 dark:border-rose-500/60 dark:bg-rose-950/40 dark:text-rose-200'
                                : picked
                                  ? 'border-blue-500 bg-blue-50 text-blue-900 dark:bg-blue-950/40 dark:text-blue-100'
                                  : 'border-slate-200 bg-white text-slate-700 hover:border-blue-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                          }`}
                        >
                          {opt}
                        </button>
                      );
                    })}
                  </div>

                  {chosen !== undefined && (
                    <div
                      className={`flex items-start gap-2 rounded-xl px-3 py-2 text-xs ${
                        isCorrect
                          ? 'bg-emerald-100/70 text-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200'
                          : 'bg-amber-100/70 text-amber-900 dark:bg-amber-950/50 dark:text-amber-200'
                      }`}
                    >
                      {isCorrect ? (
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      ) : (
                        <HelpCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      )}
                      <span>
                        <strong>{isCorrect ? 'Spot on!' : 'Good try!'}</strong> {q.explanation}
                      </span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4 dark:border-slate-800">
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Practice score:{' '}
              <strong className="font-mono tabular-nums text-slate-900 dark:text-white">
                {correctCount}/{Math.min(questions.length, 5)}
              </strong>{' '}
              ({answeredCount} answered · revision does not affect official XP)
            </p>
            <button
              type="button"
              onClick={() => setShowResults(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-violet-600 px-4 py-2 text-xs font-semibold text-white hover:bg-violet-500"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Check My Review Summary
            </button>
          </div>

          {showResults && (
            <div className="rounded-xl border border-violet-200 bg-violet-50 p-4 text-xs text-violet-900 dark:border-violet-500/40 dark:bg-violet-950/30 dark:text-violet-100">
              You got <strong>{correctCount}</strong> right out of{' '}
              <strong>{Math.min(questions.length, 5)}</strong> revision questions. Want an official AI quiz with saved progress and XP? Open Quiz Arena anytime.
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
