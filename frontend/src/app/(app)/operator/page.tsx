'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Building2, CalendarClock, FileImage, MapPin } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { ApiError } from '@/lib/api-client';
import { formatDate } from '@/lib/dates';
import { ProgressPair, slipText } from '@/components/operator/OperatorProgress';

interface OperatorProject {
  id: string;
  name: string;
  projectCode: string | null;
  stageLabel: string;
  location: string | null;
  drawings: number;
  plannedPercent: number | null;
  actualPercent: number | null;
  forecastFinish: string | null;
  finishSlipDays: number | null;
}

/** The operator portal home (29 Nov 2026), mobile first: the projects the
 * hotel operator is on, each with where it should be against where it is. */
export default function OperatorPortalHome() {
  const { authedFetch, user } = useAuth();
  const [projects, setProjects] = useState<OperatorProject[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    authedFetch<OperatorProject[]>('/operator-portal/projects')
      .then(setProjects)
      .catch((err) => setError(err instanceof ApiError ? err.message : 'Failed to load your projects.'));
  }, [authedFetch]);

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div>
        <p className="text-sm text-slate-500 dark:text-slate-400">Welcome{user ? `, ${user.fullName.split(' ')[0]}` : ''}</p>
        <h1 className="text-2xl font-semibold text-slate-900 dark:text-slate-100">Your projects</h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">The current drawings and the programme for each project: where it should be today against where it is.</p>
      </div>
      {error && <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">{error}</p>}
      {projects === null && !error && <p className="text-sm text-slate-500">Loading…</p>}
      {projects?.length === 0 && (
        <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500 dark:border-slate-700">
          No projects yet. Setjeka adds you to a project&apos;s team as its operator.
        </div>
      )}
      <ul className="space-y-3">
        {projects?.map((p) => (
          <li key={p.id}>
            <Link
              href={`/operator/projects/${p.id}`}
              className="block rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-emerald-400 dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex items-start gap-3">
                <Building2 size={20} className="mt-0.5 shrink-0 text-emerald-700 dark:text-emerald-400" />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-slate-900 dark:text-slate-100">{p.name}</p>
                  <p className="text-xs text-slate-500">
                    {p.projectCode ? `${p.projectCode} · ` : ''}
                    {p.stageLabel}
                  </p>
                  {p.location && (
                    <p className="mt-1 flex items-center gap-1 text-xs text-slate-500">
                      <MapPin size={12} /> {p.location}
                    </p>
                  )}
                </div>
                <ArrowRight size={16} className="mt-1 shrink-0 text-slate-400" />
              </div>
              {p.plannedPercent != null && p.actualPercent != null ? (
                <div className="mt-3">
                  <ProgressPair planned={p.plannedPercent} actual={p.actualPercent} />
                </div>
              ) : (
                <p className="mt-3 text-xs text-slate-500">No programme loaded yet.</p>
              )}
              <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-300">
                <span className="flex items-center gap-1">
                  <CalendarClock size={13} /> Finish {formatDate(p.forecastFinish)}
                  {p.finishSlipDays != null && <span className={p.finishSlipDays > 0 ? 'font-medium text-red-700 dark:text-red-400' : ''}> · {slipText(p.finishSlipDays)}</span>}
                </span>
                <span className="flex items-center gap-1">
                  <FileImage size={13} /> {p.drawings} drawing{p.drawings === 1 ? '' : 's'}
                </span>
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
