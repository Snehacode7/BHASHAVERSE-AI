import { useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Compass,
  GitBranch,
  Lock,
  Sparkles,
} from 'lucide-react';
import { SUBJECT_WORLDS, getSubjectById } from '../data/curriculum';
import { buildLearningPath, getDifficultyBadge, getSubjectColorClasses } from '../lib/learning';
import type { LearningState, SubjectId } from '../types';

interface LearningPathViewProps {
  state: LearningState;
  onOpenTopic: (topicId: string) => void;
  onOpenQuiz: (topicId: string) => void;
}

export function LearningPathView({ state, onOpenTopic, onOpenQuiz }: LearningPathViewProps) {
  const [filter, setFilter] = useState<SubjectId | 'all'>('all');
  const { nodes, recommendedNext } = buildLearningPath(
    state.completedLessonIds,
    state.assessments,
    filter,
  );
  const completedCount = state.completedLessonIds.length;
  const totalCount = buildLearningPath(state.completedLessonIds, state.assessments, 'all').nodes.length;
  const overallPct = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

  return (
    <div className="space-y-7">
      <div className="rounded-3xl border border-blue-200/70 bg-gradient-to-br from-blue-50 via-white to-violet-50 p-6 shadow-sm dark:border-slate-700/80 dark:from-[#131C33] dark:via-[#11192E] dark:to-[#191834] sm:p-8">
        <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-center">
          <div className="space-y-2">
            <p className="text-xs font-semibold text-violet-700 dark:text-violet-300">
              Guided step-by-step journey
            </p>
            <h1 className="font-display text-3xl font-bold text-slate-900 dark:text-white">
              My Learning Path
            </h1>
            <p className="max-w-2xl text-sm text-slate-600 dark:text-slate-300">
              See which lessons unlock next, review prerequisite ideas before starting harder topics, and move at your own comfortable pace.
            </p>
          </div>
          {recommendedNext && (
            <button
              type="button"
              onClick={() => onOpenTopic(recommendedNext.id)}
              className="inline-flex shrink-0 items-center gap-2 self-start rounded-2xl bg-gradient-to-r from-blue-600 to-violet-600 px-5 py-3 text-sm font-semibold text-white shadow-md shadow-blue-600/20 transition-transform hover:-translate-y-0.5 lg:self-auto"
            >
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              <span>Next: {recommendedNext.title}</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="mt-6">
          <div className="flex items-center justify-between text-xs font-medium text-slate-700 dark:text-slate-300">
            <span>Path Progress</span>
            <span className="font-mono tabular-nums text-blue-700 dark:text-cyan-300">
              {completedCount} / {totalCount} lessons ({overallPct}%)
            </span>
          </div>
          <div className="mt-2 h-3 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-slate-800">
            <div
              className="h-full rounded-full bg-gradient-to-r from-blue-500 via-cyan-400 to-emerald-400 transition-all duration-500"
              style={{ width: `${overallPct}%` }}
            />
          </div>
        </div>
      </div>

      {/* Filter Tabs */}
      <div
        role="tablist"
        aria-label="Filter learning path by subject"
        className="flex flex-wrap gap-1.5 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-sm dark:border-slate-800 dark:bg-[#11192E]"
      >
        <button
          type="button"
          role="tab"
          aria-selected={filter === 'all'}
          onClick={() => setFilter('all')}
          className={`whitespace-nowrap rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors ${
            filter === 'all'
              ? 'bg-blue-600 text-white'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
          }`}
        >
          All Subjects
        </button>
        {SUBJECT_WORLDS.map((w) => (
          <button
            key={w.id}
            type="button"
            role="tab"
            aria-selected={filter === w.id}
            onClick={() => setFilter(w.id)}
            className={`whitespace-nowrap rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors ${
              filter === w.id
                ? 'bg-blue-600 text-white'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            {w.name}
          </button>
        ))}
      </div>

      {/* Visual Step Path */}
      <ol className="relative space-y-4">
        {nodes.map((node, index) => {
          const subject = getSubjectById(node.topic.subjectId);
          const colors = getSubjectColorClasses(node.topic.subjectId);
          const isRecommended = recommendedNext?.id === node.topic.id;
          return (
            <li
              key={node.topic.id}
              className={`card-lift relative flex flex-col justify-between gap-4 rounded-2xl border p-5 shadow-sm sm:flex-row sm:items-center ${
                node.status === 'completed'
                  ? 'border-emerald-200 bg-emerald-50/50 dark:border-emerald-500/35 dark:bg-emerald-950/20'
                  : isRecommended
                    ? 'border-blue-300 bg-blue-50/60 dark:border-blue-500/50 dark:bg-blue-950/25'
                    : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-[#11192E]'
              }`}
            >
              <div className="flex items-start gap-4">
                <div
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl font-mono text-sm font-bold ${
                    node.status === 'completed'
                      ? 'bg-emerald-500 text-white'
                      : node.status === 'ready'
                        ? `bg-gradient-to-br ${colors.gradient} text-white`
                        : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                  }`}
                >
                  {node.status === 'completed' ? (
                    <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                  ) : node.status === 'upcoming' ? (
                    <Lock className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    index + 1
                  )}
                </div>

                <div className="min-w-0 space-y-1">
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    <span className={`font-semibold ${colors.text}`}>{subject.name}</span>
                    <span aria-hidden="true"> · </span>
                    <span>{getDifficultyBadge(node.topic.difficulty)}</span>
                    <span aria-hidden="true"> · </span>
                    <span>{node.topic.estimatedMinutes} min</span>
                    <span aria-hidden="true"> · </span>
                    <span className="font-mono tabular-nums">+{node.topic.xpReward} XP</span>
                  </p>
                  <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                    {node.topic.title}
                  </h2>
                  <p className="text-sm text-slate-600 dark:text-slate-300">{node.topic.summary}</p>

                  {node.missingPrerequisites.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2 pt-1.5 text-xs text-amber-800 dark:text-amber-200">
                      <GitBranch className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>Helpful first:</span>
                      {node.missingPrerequisites.map((pre) => (
                        <button
                          key={pre.id}
                          type="button"
                          onClick={() => onOpenTopic(pre.id)}
                          className="font-semibold underline decoration-amber-400 underline-offset-2 hover:text-amber-600 dark:hover:text-amber-100"
                        >
                          {pre.title}
                        </button>
                      ))}
                    </div>
                  )}

                  {node.bestScore !== null && (
                    <p className="pt-1 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                      Best quiz score: {Math.round(node.bestScore)}%
                    </p>
                  )}
                </div>
              </div>

              <div className="flex shrink-0 flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => onOpenTopic(node.topic.id)}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition-colors ${
                    node.status === 'completed'
                      ? 'border border-emerald-300 bg-white text-emerald-800 hover:bg-emerald-50 dark:border-emerald-500/40 dark:bg-emerald-950/30 dark:text-emerald-200'
                      : node.status === 'ready'
                        ? 'bg-blue-600 text-white hover:bg-blue-500'
                        : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                  }`}
                >
                  <Compass className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {node.status === 'completed'
                      ? 'Revise'
                      : node.status === 'ready'
                        ? 'Start Lesson'
                        : 'Preview Anyway'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenQuiz(node.topic.id)}
                  className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  Quiz
                </button>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
