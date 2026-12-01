'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { AlertTriangle } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { ApiError } from '@/lib/api-client';
import { formatDate } from '@/lib/dates';
import { formatMoney } from '@/lib/money';
import { cardClass } from '@/lib/stage0';
import { Select } from '@/components/ui/Select';

interface Overview {
  year: number;
  currencies: {
    currency: string;
    invoiced: number;
    received: number;
    spent: number;
    net: number;
    outstanding: number;
    overdue: number;
    months: { invoiced: number; received: number; spent: number }[];
    byCategory: { category: string; total: number }[];
  }[];
  owing: { id: string; reference: string; to: string; project: string | null; total: number; currency: string; dueDate: string | null; overdue: boolean }[];
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** The year at a glance, one block per currency (rand and naira are never
 * added together). */
export function FinanceOverview() {
  const { authedFetch } = useAuth();
  const thisYear = new Date().getFullYear();
  const [year, setYear] = useState(thisYear);
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    authedFetch<Overview>(`/finance/overview?year=${year}`)
      .then(setData)
      .catch((e) => setError(e instanceof ApiError ? e.message : 'Could not load the overview.'));
  }, [authedFetch, year]);

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <span className="text-sm text-slate-600 dark:text-slate-300">Year</span>
        <Select aria-label="Year" className="w-28" value={String(year)} onChange={(v) => setYear(Number(v))} options={[thisYear + 1, thisYear, thisYear - 1, thisYear - 2].map((y) => ({ value: String(y), label: String(y) }))} />
      </div>
      {error && <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">{error}</p>}
      {!data && !error && <p className="text-sm text-slate-500">Loading…</p>}
      {data && data.currencies.length === 0 && (
        <div className={`${cardClass} text-sm text-slate-600 dark:text-slate-300`}>
          Nothing recorded yet. Raise an invoice in <Link className="font-medium text-emerald-700 hover:underline dark:text-emerald-400" href="/finance?tab=invoices">Invoices</Link>, or record a cost in{' '}
          <Link className="font-medium text-emerald-700 hover:underline dark:text-emerald-400" href="/finance?tab=expenses">Expenses</Link>.
        </div>
      )}
      {data?.currencies.map((c) => {
        const peak = Math.max(1, ...c.months.flatMap((m) => [m.received, m.spent, m.invoiced]));
        return (
          <section key={c.currency} className={cardClass} aria-label={`${c.currency} for ${data.year}`}>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {c.currency} · {data.year}
            </h2>
            <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              {(
                [
                  ['Invoiced', c.invoiced, ''],
                  ['Received', c.received, 'text-emerald-700 dark:text-emerald-400'],
                  ['Spent', c.spent, ''],
                  ['Net (received − spent)', c.net, c.net < 0 ? 'text-red-700 dark:text-red-400' : 'text-emerald-700 dark:text-emerald-400'],
                  ['Outstanding now', c.outstanding, ''],
                  ['Overdue now', c.overdue, c.overdue > 0 ? 'text-red-700 dark:text-red-400' : ''],
                ] as const
              ).map(([label, v, tone]) => (
                <div key={label}>
                  <dt className="text-xs text-slate-500">{label}</dt>
                  <dd className={`text-lg font-semibold tabular-nums ${tone || 'text-slate-900 dark:text-slate-100'}`}>{formatMoney(v, c.currency)}</dd>
                </div>
              ))}
            </dl>
            <div className="mt-4">
              <div className="mb-1 flex gap-4 text-xs text-slate-500">
                <span className="flex items-center gap-1"><span className="inline-block h-2 w-3 rounded-sm bg-emerald-600" /> Received</span>
                <span className="flex items-center gap-1"><span className="inline-block h-2 w-3 rounded-sm bg-slate-400" /> Spent</span>
              </div>
              <div className="flex h-32 items-end gap-1.5 overflow-x-auto" role="img" aria-label="Received and spent by month">
                {c.months.map((m, i) => (
                  <div key={i} className="flex min-w-[28px] flex-1 flex-col items-center gap-1" title={`${MONTHS[i]}: received ${formatMoney(m.received, c.currency)}, spent ${formatMoney(m.spent, c.currency)}, invoiced ${formatMoney(m.invoiced, c.currency)}`}>
                    <div className="flex h-24 w-full items-end justify-center gap-0.5">
                      <div className="w-1/2 rounded-t bg-emerald-600" style={{ height: `${(m.received / peak) * 100}%` }} />
                      <div className="w-1/2 rounded-t bg-slate-400" style={{ height: `${(m.spent / peak) * 100}%` }} />
                    </div>
                    <span className="text-[10px] text-slate-500">{MONTHS[i]}</span>
                  </div>
                ))}
              </div>
            </div>
            {c.byCategory.length > 0 && (
              <div className="mt-4">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Spent by category</h3>
                <ul className="mt-1 grid gap-x-6 gap-y-0.5 text-sm sm:grid-cols-2">
                  {c.byCategory.map((b) => (
                    <li key={b.category} className="flex justify-between border-b border-slate-100 py-1 dark:border-slate-800">
                      <span>{b.category}</span>
                      <span className="tabular-nums">{formatMoney(b.total, c.currency)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        );
      })}
      {data && data.owing.length > 0 && (
        <section className={cardClass}>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Who owes what</h2>
          <ul className="mt-2 divide-y divide-slate-100 text-sm dark:divide-slate-800">
            {data.owing.map((o) => (
              <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="min-w-0">
                  <span className="font-medium">{o.reference}</span> · {o.to}
                  {o.project && <span className="text-slate-500"> · {o.project}</span>}
                </span>
                <span className="flex items-center gap-2">
                  {o.overdue && (
                    <span className="flex items-center gap-1 rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-800 dark:bg-red-950 dark:text-red-300">
                      <AlertTriangle size={12} /> Overdue
                    </span>
                  )}
                  <span className="text-xs text-slate-500">due {formatDate(o.dueDate)}</span>
                  <span className="font-semibold tabular-nums">{formatMoney(o.total, o.currency, 2)}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
