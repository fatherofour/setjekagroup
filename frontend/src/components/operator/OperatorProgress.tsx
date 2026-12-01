/** Planned against actual, as two bars (29 Nov 2026, operator portal): the
 * thin bar is where the work should be today, the thick one where it is. */
export function ProgressPair({ planned, actual, compact = false }: { planned: number; actual: number; compact?: boolean }) {
  const behind = actual < planned - 5;
  const ahead = actual > planned + 5;
  const tone = behind ? 'bg-red-600' : 'bg-emerald-600';
  return (
    <div className={compact ? 'space-y-0.5' : 'space-y-1'} aria-label={`Planned ${planned}%, actual ${actual}%`}>
      {!compact && (
        <div className="flex justify-between text-xs text-slate-600 dark:text-slate-300">
          <span>
            Actual <span className="font-semibold tabular-nums text-slate-900 dark:text-slate-100">{actual}%</span>
          </span>
          <span>
            Planned by today <span className="font-semibold tabular-nums text-slate-900 dark:text-slate-100">{planned}%</span>
          </span>
        </div>
      )}
      <div className="relative h-2.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
        <div className={`absolute inset-y-0 left-0 rounded-full ${tone}`} style={{ width: `${Math.min(actual, 100)}%` }} />
      </div>
      <div className="relative h-1 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800/60">
        <div className="absolute inset-y-0 left-0 rounded-full bg-slate-500 dark:bg-slate-400" style={{ width: `${Math.min(planned, 100)}%` }} />
      </div>
      {!compact && (behind || ahead) && (
        <p className={`text-xs font-medium ${behind ? 'text-red-700 dark:text-red-400' : 'text-emerald-700 dark:text-emerald-400'}`}>
          {behind ? `${planned - actual} points behind plan` : `${actual - planned} points ahead of plan`}
        </p>
      )}
    </div>
  );
}

export function slipText(days: number) {
  if (days === 0) return 'on the planned date';
  const n = Math.abs(days);
  return days > 0 ? `${n} day${n === 1 ? '' : 's'} late` : `${n} day${n === 1 ? '' : 's'} early`;
}

export const STATE_LABEL: Record<string, { label: string; cls: string }> = {
  COMPLETE: { label: 'Complete', cls: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300' },
  BEHIND: { label: 'Behind', cls: 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300' },
  AHEAD: { label: 'Ahead', cls: 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300' },
  ON_TRACK: { label: 'On track', cls: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300' },
};
