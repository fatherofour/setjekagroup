'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ChevronLeft, Diamond, FileImage, MapPin } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { ApiError } from '@/lib/api-client';
import { formatDate } from '@/lib/dates';
import { openSignedPath } from '@/lib/signoff';
import { ProgressPair, STATE_LABEL, slipText } from '@/components/operator/OperatorProgress';

interface Activity {
  id: string;
  name: string;
  type: string;
  summary: boolean;
  plannedStart: string;
  plannedEnd: string;
  forecastStart: string;
  forecastEnd: string;
  plannedPercent: number;
  actualPercent: number;
  slipDays: number;
  critical: boolean;
  state: string;
}

interface OperatorProjectView {
  project: { id: string; name: string; projectCode: string | null; description: string | null; stageLabel: string; location: string | null; startDate: string | null; endDate: string | null };
  projectManager: string | null;
  drawings: {
    id: string;
    drawingNumber: string | null;
    name: string;
    discipline: string | null;
    current: { id: string; revisionNumber: string; purpose: string | null; revisionDate: string | null; uploadedAt: string; originalFilename: string; mimeType: string };
  }[];
  programme: {
    baseline: { name: string; setAt: string } | null;
    plannedPercent: number;
    actualPercent: number;
    start: string;
    plannedFinish: string;
    forecastFinish: string;
    finishSlipDays: number;
    behind: number;
    activities: Activity[];
  } | null;
}

type Filter = 'ALL' | 'BEHIND' | 'MILESTONES' | 'NOW';

/** One project in the operator portal (29 Nov 2026): the programme, planned
 * against actual, and the current drawings. Read-only. */
export default function OperatorProjectPage() {
  const { id } = useParams<{ id: string }>();
  const { authedFetch, accessToken } = useAuth();
  const [data, setData] = useState<OperatorProjectView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('NOW');
  const [tab, setTab] = useState<'programme' | 'drawings'>('programme');
  // "Now" for the filter: when the page opened.
  const [now] = useState(() => Date.now());

  useEffect(() => {
    authedFetch<OperatorProjectView>(`/operator-portal/projects/${id}`)
      .then(setData)
      .catch((err) => setError(err instanceof ApiError ? err.message : 'Failed to load the project.'));
  }, [authedFetch, id]);

  const shown = useMemo(() => {
    const acts = data?.programme?.activities ?? [];
    if (filter === 'BEHIND') return acts.filter((a) => a.state === 'BEHIND' && !a.summary);
    if (filter === 'MILESTONES') return acts.filter((a) => a.type === 'MILESTONE');
    // In progress now or due to be: started on the plan or forecast, not finished.
    if (filter === 'NOW') return acts.filter((a) => !a.summary && a.actualPercent < 100 && (new Date(a.plannedStart).getTime() <= now + 14 * 86_400_000 || new Date(a.forecastStart).getTime() <= now + 14 * 86_400_000));
    return acts;
  }, [data, filter, now]);

  if (error) return <p className="mx-auto max-w-3xl rounded-md bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">{error}</p>;
  if (!data) return <p className="mx-auto max-w-3xl text-sm text-slate-500">Loading…</p>;
  const { project: p, programme } = data;

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Link href="/operator" className="inline-flex items-center gap-1 text-sm font-medium text-emerald-700 hover:underline dark:text-emerald-400">
        <ChevronLeft size={15} /> Your projects
      </Link>
      <div>
        <h1 className="text-2xl font-semibold text-slate-900 dark:text-slate-100">{p.name}</h1>
        <p className="text-sm text-slate-500">
          {p.projectCode ? `${p.projectCode} · ` : ''}
          {p.stageLabel}
        </p>
        {p.location && (
          <p className="mt-1 flex items-center gap-1 text-sm text-slate-500">
            <MapPin size={13} /> {p.location}
          </p>
        )}
        {data.projectManager && <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Setjeka project manager: {data.projectManager}</p>}
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Where we should be against where we are</h2>
        {programme ? (
          <>
            <div className="mt-3">
              <ProgressPair planned={programme.plannedPercent} actual={programme.actualPercent} />
            </div>
            <dl className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
              <div>
                <dt className="text-xs text-slate-500">Start</dt>
                <dd className="font-medium">{formatDate(programme.start)}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Planned finish</dt>
                <dd className="font-medium">{formatDate(programme.plannedFinish)}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Forecast finish</dt>
                <dd className={`font-medium ${programme.finishSlipDays > 0 ? 'text-red-700 dark:text-red-400' : ''}`}>{formatDate(programme.forecastFinish)}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Against plan</dt>
                <dd className={`font-medium ${programme.finishSlipDays > 0 ? 'text-red-700 dark:text-red-400' : ''}`}>{slipText(programme.finishSlipDays)}</dd>
              </div>
            </dl>
            <p className="mt-2 text-xs text-slate-500">
              {programme.baseline ? `Planned dates are from the baseline "${programme.baseline.name}" set on ${formatDate(programme.baseline.setAt)}.` : 'No baseline has been set yet, so the current dates stand in for the plan.'}
            </p>
          </>
        ) : (
          <p className="mt-2 text-sm text-slate-500">The programme hasn&apos;t been loaded yet.</p>
        )}
      </section>

      <div className="flex gap-1 border-b border-slate-200 dark:border-slate-800" role="tablist">
        {(
          [
            ['programme', 'Programme'],
            ['drawings', `Drawings (${data.drawings.length})`],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            role="tab"
            aria-selected={tab === k}
            onClick={() => setTab(k)}
            className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium ${tab === k ? 'border-emerald-600 text-emerald-800 dark:text-emerald-300' : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'}`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'programme' && programme && (
        <section className="space-y-3">
          <div className="flex flex-wrap gap-2">
            {(
              [
                ['NOW', 'Now and next 2 weeks'],
                ['BEHIND', `Behind (${programme.behind})`],
                ['MILESTONES', 'Milestones'],
                ['ALL', 'Everything'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                onClick={() => setFilter(k)}
                className={`rounded-full px-3 py-1.5 text-xs font-medium ring-1 ${filter === k ? 'bg-emerald-700 text-white ring-emerald-700' : 'bg-white text-slate-700 ring-slate-300 hover:ring-emerald-500 dark:bg-slate-900 dark:text-slate-200 dark:ring-slate-700'}`}
              >
                {label}
              </button>
            ))}
          </div>
          {shown.length === 0 && <p className="text-sm text-slate-500">Nothing here.</p>}
          <ul className="space-y-2">
            {shown.map((a) => (
              <li key={a.id} className={`rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900 ${a.summary ? 'bg-slate-50 dark:bg-slate-900/60' : ''}`}>
                <div className="flex items-start justify-between gap-2">
                  <p className={`text-sm ${a.summary ? 'font-semibold' : 'font-medium'} text-slate-900 dark:text-slate-100`}>
                    {a.type === 'MILESTONE' && <Diamond size={12} className="mr-1 inline text-amber-600" />}
                    {a.name}
                    {a.critical && <span className="ml-1.5 rounded bg-amber-100 px-1 py-0.5 text-[10px] font-semibold text-amber-800 dark:bg-amber-950 dark:text-amber-300">Critical</span>}
                  </p>
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${STATE_LABEL[a.state]?.cls ?? ''}`}>{STATE_LABEL[a.state]?.label ?? a.state}</span>
                </div>
                <div className="mt-2">
                  <ProgressPair planned={a.plannedPercent} actual={a.actualPercent} compact />
                </div>
                <p className="mt-1.5 text-xs text-slate-500">
                  Planned {formatDate(a.plannedStart)} – {formatDate(a.plannedEnd)} · Forecast {formatDate(a.forecastStart)} – {formatDate(a.forecastEnd)}
                  {a.slipDays !== 0 && <span className={a.slipDays > 0 ? ' font-medium text-red-700 dark:text-red-400' : ''}> · {slipText(a.slipDays)}</span>}
                  {' · '}
                  {a.actualPercent}% done (planned {a.plannedPercent}%)
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}

      {tab === 'drawings' && (
        <section>
          {data.drawings.length === 0 ? (
            <p className="text-sm text-slate-500">No drawings on the register yet.</p>
          ) : (
            <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
              {data.drawings.map((d) => (
                <li key={d.id} className="flex items-center gap-3 p-3">
                  <FileImage size={18} className="shrink-0 text-emerald-700 dark:text-emerald-400" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                      {d.drawingNumber ? `${d.drawingNumber} · ` : ''}
                      {d.name}
                    </p>
                    <p className="text-xs text-slate-500">
                      Rev {d.current.revisionNumber}
                      {d.discipline ? ` · ${d.discipline}` : ''} · {formatDate(d.current.revisionDate ?? d.current.uploadedAt)}
                    </p>
                  </div>
                  <button
                    onClick={() => void openSignedPath(`/operator-portal/projects/${p.id}/drawings/${d.id}/file`, accessToken)}
                    className="min-h-[44px] shrink-0 rounded-md px-3 text-sm font-medium text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950"
                  >
                    Open
                  </button>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-2 text-xs text-slate-500">The latest revision of each drawing on the register.</p>
        </section>
      )}
    </div>
  );
}
