import { useEffect } from 'react';
import { Award, Sparkles, X } from 'lucide-react';

interface CelebrationToastProps {
  title: string;
  subtitle?: string;
  xpEarned?: number;
  kind?: 'lesson' | 'badge' | 'quiz';
  onDismiss: () => void;
}

export function CelebrationToast({
  title,
  subtitle,
  xpEarned,
  kind = 'lesson',
  onDismiss,
}: CelebrationToastProps) {
  useEffect(() => {
    const timer = window.setTimeout(onDismiss, 5500);
    return () => window.clearTimeout(timer);
  }, [onDismiss]);

  const Icon = kind === 'badge' ? Award : Sparkles;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-20 right-4 z-50 flex max-w-sm items-start gap-3 rounded-2xl border border-emerald-200 bg-white p-4 shadow-xl shadow-blue-900/10 dark:border-emerald-500/40 dark:bg-[#131C33] dark:shadow-black/40 lg:bottom-6 lg:right-6"
    >
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-cyan-500 text-white shadow-sm">
        <Icon className="h-5 w-5" aria-hidden="true" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="font-display text-sm font-bold text-slate-900 dark:text-white">{title}</p>
        {subtitle && (
          <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">{subtitle}</p>
        )}
        {typeof xpEarned === 'number' && xpEarned > 0 && (
          <p className="mt-1 font-mono text-xs font-semibold tabular-nums text-emerald-700 dark:text-emerald-300">
            +{xpEarned} XP added to your progress
          </p>
        )}
      </div>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Close celebration message"
        className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
