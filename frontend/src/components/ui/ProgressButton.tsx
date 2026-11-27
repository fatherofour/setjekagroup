'use client';

import type { ReactNode } from 'react';
import { AlertTriangle, Check, Loader2 } from 'lucide-react';

export interface Progress {
  /** What is happening now, e.g. "Uploading" or "Reading the model". */
  phase: string;
  /** 0-100 across the whole job. */
  percent: number;
  /** Which step of how many, e.g. [2, 3]. */
  step?: [number, number];
  /** The percent is timed from earlier models rather than reported. */
  estimate?: boolean;
  tone?: 'working' | 'done' | 'error';
  /** A line under the button: the file, or what was found. */
  detail?: string;
}

/** An upload button that becomes its own progress bar (27 Nov): the button
 * fills from left to right as the job goes on, and says which step it is on
 * and how far it has got, until 100%. */
export function ProgressButton({ progress, onClick, disabled, children, className = '' }: { progress: Progress | null; onClick: () => void; disabled?: boolean; children: ReactNode; className?: string }) {
  if (!progress) {
    return (
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        className={`inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-emerald-700 px-3 text-sm font-semibold text-white transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50 ${className}`}
      >
        {children}
      </button>
    );
  }
  const pct = Math.max(0, Math.min(100, Math.round(progress.percent)));
  const tone = progress.tone ?? 'working';
  const track = tone === 'error' ? 'bg-red-100 dark:bg-red-950' : 'bg-emerald-100 dark:bg-emerald-950';
  const fill = tone === 'error' ? 'bg-red-600' : tone === 'done' ? 'bg-emerald-600' : 'bg-emerald-700';
  const label = tone === 'done' ? 'Done' : tone === 'error' ? 'Stopped' : progress.phase;
  return (
    <div className={`flex w-64 max-w-full flex-col items-stretch gap-1 ${className}`}>
      <div
        role="progressbar"
        aria-label={progress.phase}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        aria-valuetext={`${progress.phase}${progress.estimate && tone === 'working' ? ', about' : ''} ${pct}%`}
        className={`relative h-9 overflow-hidden rounded-lg ${track}`}
      >
        <div className={`absolute inset-y-0 left-0 ${fill} transition-[width] duration-500 ease-out motion-reduce:transition-none`} style={{ width: `${pct}%` }}>
          {tone === 'working' && <div className="progress-stripes absolute inset-0 opacity-25 motion-reduce:hidden" aria-hidden />}
        </div>
        {/* The text twice: dark on the empty part, white on the filled part. */}
        <ButtonText className="text-emerald-900 dark:text-emerald-100" label={label} pct={pct} progress={progress} />
        <div className="absolute inset-0 overflow-hidden" style={{ clipPath: `inset(0 ${100 - pct}% 0 0)` }} aria-hidden>
          <ButtonText className="text-white" label={label} pct={pct} progress={progress} />
        </div>
      </div>
      <p className="truncate text-[11px] text-slate-500 dark:text-slate-400" aria-live="polite" title={progress.detail}>
        {progress.step && tone === 'working' ? `Step ${progress.step[0]} of ${progress.step[1]}` : ''}
        {progress.step && tone === 'working' && progress.detail ? ' · ' : ''}
        {progress.detail}
      </p>
    </div>
  );
}

function ButtonText({ className, label, pct, progress }: { className: string; label: string; pct: number; progress: Progress }) {
  const tone = progress.tone ?? 'working';
  return (
    <div className={`absolute inset-0 flex items-center justify-between gap-2 px-3 text-sm font-semibold ${className}`}>
      <span className="flex min-w-0 items-center gap-1.5">
        {tone === 'working' && <Loader2 size={14} className="shrink-0 animate-spin motion-reduce:animate-none" aria-hidden />}
        {tone === 'done' && <Check size={14} className="shrink-0" aria-hidden />}
        {tone === 'error' && <AlertTriangle size={14} className="shrink-0" aria-hidden />}
        <span className="truncate">{label}</span>
      </span>
      <span className="shrink-0 tabular-nums">
        {progress.estimate && tone === 'working' ? '~' : ''}
        {pct}%
      </span>
    </div>
  );
}
