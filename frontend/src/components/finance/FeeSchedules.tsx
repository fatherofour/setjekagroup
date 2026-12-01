'use client';

import { useCallback, useEffect, useState } from 'react';
import { ChevronDown, ChevronRight, FileText } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { ApiError } from '@/lib/api-client';
import { formatDate } from '@/lib/dates';
import { formatMoney } from '@/lib/money';
import { openSignedPath } from '@/lib/signoff';
import { cardClass, secondaryButton } from '@/lib/stage0';
import { Select } from '@/components/ui/Select';
import { FeesPanel } from '@/components/commercial/FeesPanel';

interface Row {
  projectId: string;
  name: string;
  projectCode: string | null;
  client: string | null;
  currency: string;
  schedule: { amount: number; frequency: string; startDate: string; endDate: string; vatPct: number } | null;
  scheduled: number;
  invoiced: number;
  paid: number;
  outstanding: number;
}

const FREQ: Record<string, string> = { MONTHLY: 'a month', QUARTERLY: 'a quarter', ONCE: 'once' };

/** Each project's fee to Setjeka: the schedule, invoiced, paid and
 * outstanding. Opening one shows its schedule, instalments and invoices
 * (the same as the project's fees). */
export function FeeSchedules() {
  const { authedFetch, accessToken } = useAuth();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [projects, setProjects] = useState<{ id: string; name: string }[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    authedFetch<Row[]>('/finance/fee-schedules')
      .then(setRows)
      .catch((e) => setError(e instanceof ApiError ? e.message : 'Could not load the fee schedules.'));
  }, [authedFetch]);
  useEffect(load, [load]);
  useEffect(() => {
    authedFetch<{ id: string; name: string }[]>('/projects').then(setProjects).catch(() => setProjects([]));
  }, [authedFetch]);

  const withoutFee = projects.filter((p) => !rows?.some((r) => r.projectId === p.id));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="flex-1 text-sm text-slate-600 dark:text-slate-300">Setjeka&apos;s fee on each project: set the schedule (e.g. a fixed amount a month), invoice each instalment, and record payments.</p>
        {withoutFee.length > 0 && (
          <Select aria-label="Set a fee on a project" className="w-64" value="" onChange={(v) => v && setOpen(v)} options={[{ value: '', label: 'Set a fee on a project…' }, ...withoutFee.map((p) => ({ value: p.id, label: p.name }))]} />
        )}
      </div>
      {error && <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">{error}</p>}
      {rows?.length === 0 && !open && <p className="text-sm text-slate-500">No project has a fee yet.</p>}
      {open && !rows?.some((r) => r.projectId === open) && (
        <section className={cardClass}>
          <h2 className="mb-2 text-sm font-semibold">{projects.find((p) => p.id === open)?.name}</h2>
          <FeesPanel projectId={open} />
          <button type="button" className={`${secondaryButton} mt-3`} onClick={() => { setOpen(null); load(); }}>
            Done
          </button>
        </section>
      )}
      <ul className="space-y-2">
        {rows?.map((r) => (
          <li key={r.projectId} className={cardClass}>
            <button type="button" className="flex w-full flex-wrap items-start justify-between gap-2 text-left" onClick={() => setOpen(open === r.projectId ? null : r.projectId)} aria-expanded={open === r.projectId}>
              <span className="flex min-w-0 items-start gap-2">
                {open === r.projectId ? <ChevronDown size={16} className="mt-0.5" /> : <ChevronRight size={16} className="mt-0.5" />}
                <span>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">{r.name}</span>
                  <span className="block text-xs text-slate-500">
                    {r.client ?? 'No client set'}
                    {r.schedule ? ` · ${formatMoney(r.schedule.amount, r.currency, 2)} ${FREQ[r.schedule.frequency] ?? ''}, ${formatDate(r.schedule.startDate)} to ${formatDate(r.schedule.endDate)}` : ' · no schedule'}
                  </span>
                </span>
              </span>
              <span className="grid grid-cols-3 gap-4 text-right text-xs">
                <span>
                  <span className="block text-slate-500">Invoiced</span>
                  <span className="font-semibold tabular-nums">{formatMoney(r.invoiced, r.currency)}</span>
                </span>
                <span>
                  <span className="block text-slate-500">Paid</span>
                  <span className="font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">{formatMoney(r.paid, r.currency)}</span>
                </span>
                <span>
                  <span className="block text-slate-500">Outstanding</span>
                  <span className={`font-semibold tabular-nums ${r.outstanding > 0 ? 'text-amber-700 dark:text-amber-400' : ''}`}>{formatMoney(r.outstanding, r.currency)}</span>
                </span>
              </span>
            </button>
            {open === r.projectId && (
              <div className="mt-3 space-y-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                <button type="button" className={secondaryButton} onClick={() => void openSignedPath(`/projects/${r.projectId}/fees/statement.pdf`, accessToken)}>
                  <FileText size={14} /> Statement
                </button>
                <FeesPanel projectId={r.projectId} />
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
