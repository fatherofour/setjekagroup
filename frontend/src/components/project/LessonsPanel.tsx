'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { FileText, Lightbulb, Pencil, Plus, Trash2 } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { ApiError } from '@/lib/api-client';
import { cardClass, inputClass, labelClass, primaryButton, secondaryButton } from '@/lib/stage0';
import { formatDate } from '@/lib/dates';
import { openSignedPath } from '@/lib/signoff';
import { PROJECT_STAGES } from '@/lib/projectStages';
import { Select } from '@/components/ui/Select';
import { CommentThread } from './CommentThread';

interface Lesson {
  id: string;
  stage: string;
  title: string;
  whatHappened: string;
  impact: string | null;
  nextTime: string;
  category: string | null;
  recordedByName: string;
  createdAt: string;
}
const blank = (stage: string) => ({ stage, title: '', whatHappened: '', impact: '', nextTime: '', category: '' });

/** Lessons learned at every stage (29 Nov 2026 review, item 20): what
 * happened, its impact, what to do next time and who recorded it, stage by
 * stage, and the end-of-project report on the letterhead. Setjeka's own. */
export function LessonsPanel({ projectId, currentStage }: { projectId: string; currentStage: string }) {
  const { authedFetch, accessToken } = useAuth();
  const [rows, setRows] = useState<Lesson[] | null>(null);
  const [stage, setStage] = useState(currentStage);
  const [editing, setEditing] = useState<string | null>(null);
  const [form, setForm] = useState(blank(currentStage));
  const [open, setOpen] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const base = `/projects/${projectId}/lessons`;
  const stages = PROJECT_STAGES as readonly { value: string; label: string }[];
  const label = (v: string) => stages.find((s) => s.value === v)?.label ?? v;

  const load = useCallback(() => {
    authedFetch<Lesson[]>(base)
      .then(setRows)
      .catch((e) => setError(e instanceof ApiError ? e.message : 'Could not load the lessons.'));
  }, [authedFetch, base]);
  useEffect(load, [load]);

  async function save(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const body = { ...form, impact: form.impact || undefined, category: form.category || undefined };
      if (editing === 'new') await authedFetch(base, { method: 'POST', body });
      else await authedFetch(`${base}/${editing}`, { method: 'PATCH', body });
      setEditing(null);
      setStage(form.stage);
      load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save it.');
    }
  }

  const shown = (rows ?? []).filter((r) => stage === 'ALL' || r.stage === stage);
  const count = (v: string) => (rows ?? []).filter((r) => r.stage === v).length;

  return (
    <div className="space-y-4" data-testid="lessons-panel">
      <div className={cardClass}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
              <Lightbulb size={14} /> Lessons learned
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">How the project could have been done better, recorded at every stage: what happened, its impact and what to do next time. Setjeka&apos;s own record.</p>
          </div>
          <div className="flex gap-2">
            <button type="button" className={secondaryButton} onClick={() => openSignedPath(`${base}/report.pdf`, accessToken)}>
              <FileText size={14} /> Lessons learned report (PDF)
            </button>
            {editing === null && (
              <button type="button" className={primaryButton} onClick={() => { setEditing('new'); setForm(blank(stage === 'ALL' ? currentStage : stage)); }}>
                <Plus size={14} /> Add a lesson
              </button>
            )}
          </div>
        </div>
        <div className="mt-3 flex flex-wrap gap-1.5" role="tablist" aria-label="Stages">
          {[{ value: 'ALL', label: 'All stages' }, ...stages].map((s) => (
            <button
              key={s.value}
              type="button"
              role="tab"
              aria-selected={stage === s.value}
              onClick={() => setStage(s.value)}
              className={`rounded-full border px-2.5 py-1 text-xs font-medium ${stage === s.value ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'}`}
            >
              {s.label}
              {s.value !== 'ALL' && count(s.value) > 0 ? ` · ${count(s.value)}` : ''}
            </button>
          ))}
        </div>
        {error && <p className="mt-3 rounded-md bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-950 dark:text-red-300">{error}</p>}
        {editing !== null && (
          <form onSubmit={save} className="mt-3 grid grid-cols-1 gap-3 rounded-lg border border-slate-200 p-3 sm:grid-cols-2 dark:border-slate-700">
            <div>
              <span className={labelClass}>Stage</span>
              <Select value={form.stage} onChange={(v) => setForm({ ...form, stage: v })} className={inputClass} options={[...stages]} aria-label="Stage" />
            </div>
            <label>
              <span className={labelClass}>Lesson</span>
              <input className={inputClass} aria-label="Lesson" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g. Late geotechnical report" />
            </label>
            <label className="sm:col-span-2">
              <span className={labelClass}>What happened</span>
              <textarea className={`${inputClass} h-16 py-2`} aria-label="What happened" value={form.whatHappened} onChange={(e) => setForm({ ...form, whatHappened: e.target.value })} />
            </label>
            <label>
              <span className={labelClass}>Its impact</span>
              <textarea className={`${inputClass} h-16 py-2`} aria-label="Its impact" value={form.impact} onChange={(e) => setForm({ ...form, impact: e.target.value })} />
            </label>
            <label>
              <span className={labelClass}>What to do next time</span>
              <textarea className={`${inputClass} h-16 py-2`} aria-label="What to do next time" value={form.nextTime} onChange={(e) => setForm({ ...form, nextTime: e.target.value })} />
            </label>
            <label>
              <span className={labelClass}>Category (optional)</span>
              <input className={inputClass} aria-label="Category" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} placeholder="e.g. Programme, Cost, Quality" />
            </label>
            <div className="flex items-end gap-2">
              <button type="submit" disabled={!form.title.trim() || !form.whatHappened.trim() || !form.nextTime.trim()} className={primaryButton}>
                Save
              </button>
              <button type="button" onClick={() => setEditing(null)} className={secondaryButton}>
                Cancel
              </button>
            </div>
          </form>
        )}
      </div>

      {rows === null ? (
        <p className="text-sm text-slate-400">Loading…</p>
      ) : shown.length === 0 ? (
        <p className="text-sm text-slate-400">No lessons recorded {stage === 'ALL' ? 'yet' : `at ${label(stage)}`}.</p>
      ) : (
        shown.map((r) => (
          <div key={r.id} className={cardClass}>
            <div className="flex flex-wrap items-start gap-2">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">{r.title}</p>
                <p className="text-xs text-slate-500">
                  {label(r.stage)}
                  {r.category ? ` · ${r.category}` : ''} · recorded by {r.recordedByName} on {formatDate(r.createdAt)}
                </p>
              </div>
              <button type="button" aria-label="Edit lesson" onClick={() => { setEditing(r.id); setForm({ stage: r.stage, title: r.title, whatHappened: r.whatHappened, impact: r.impact ?? '', nextTime: r.nextTime, category: r.category ?? '' }); }} className="flex h-7 w-7 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800">
                <Pencil size={13} />
              </button>
              <button type="button" aria-label="Delete lesson" onClick={() => confirm('Delete this lesson?') && authedFetch(`${base}/${r.id}`, { method: 'DELETE' }).then(load)} className="flex h-7 w-7 items-center justify-center rounded-md text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950">
                <Trash2 size={13} />
              </button>
            </div>
            <dl className="mt-2 grid grid-cols-1 gap-2 text-sm sm:grid-cols-3">
              <div><dt className="text-xs text-slate-500">What happened</dt><dd className="whitespace-pre-line text-slate-800 dark:text-slate-100">{r.whatHappened}</dd></div>
              <div><dt className="text-xs text-slate-500">Its impact</dt><dd className="whitespace-pre-line text-slate-800 dark:text-slate-100">{r.impact ?? '—'}</dd></div>
              <div><dt className="text-xs text-slate-500">Next time</dt><dd className="whitespace-pre-line text-slate-800 dark:text-slate-100">{r.nextTime}</dd></div>
            </dl>
            <button type="button" className="mt-2 text-xs text-slate-500 hover:underline" onClick={() => setOpen(open === r.id ? null : r.id)}>
              {open === r.id ? 'Hide notes' : 'Notes & actions'}
            </button>
            {open === r.id && (
              <div className="mt-2">
                <CommentThread projectId={projectId} entityType="LESSON_LEARNED" entityId={r.id} />
              </div>
            )}
          </div>
        ))
      )}
    </div>
  );
}
