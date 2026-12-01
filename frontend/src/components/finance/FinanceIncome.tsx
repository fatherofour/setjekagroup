'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '@/lib/auth-context';
import { ApiError } from '@/lib/api-client';
import { formatDate } from '@/lib/dates';
import { formatMoney } from '@/lib/money';
import { cardClass } from '@/lib/stage0';
import { Select } from '@/components/ui/Select';

interface Income {
  year: number;
  currencies: { currency: string; received: number; months: number[]; outstanding: number; overdue: number }[];
  received: { id: string; reference: string; from: string; project: string | null; amount: number; currency: string; paidAt: string; paymentReference: string | null }[];
  owing: { id: string; reference: string; to: string; project: string | null; total: number; currency: string; dueDate: string | null; overdue: boolean }[];
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Income (1 Dec 2026): what Setjeka received in the year, month by month,
 * and what is still owed. One block per currency. */
export function FinanceIncome() {
  const { authedFetch } = useAuth();
  const thisYear = new Date().getFullYear();
  const [year, setYear] = useState(thisYear);
  const [data, setData] = useState<Income | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    authedFetch<Income>(`/finance/income?year=${year}`)
      .then(setData)
      .catch((e) => setError(e instanceof ApiError ? e.message : 'Could not load the income.'));
  }, [authedFetch, year]);

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <span className="text-sm text-slate-600 dark:text-slate-300">Year</span>
        <Select aria-label="Year" className="w-28" value={String(year)} onChange={(v) => setYear(Number(v))} options={[thisYear, thisYear - 1, thisYear - 2].map((y) => ({ value: String(y), label: String(y) }))} />
      </div>
      {error && <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">{error}</p>}
      {!data && !error && <p className="text-sm text-slate-500">Loading…</p>}
      {data && data.currencies.length === 0 && <p className={`${cardClass} text-sm text-slate-600 dark:text-slate-300`}>No income yet. Raise an invoice and record its payment in Invoices.</p>}

      {data?.currencies.map((c) => {
        const peak = Math.max(1, ...c.months);
        return (
          <section key={c.currency} className={cardClass} aria-label={`Income in ${c.currency}`}>
            <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <dt className="text-xs text-slate-500">Received in {data.year}</dt>
                <dd className="text-2xl font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">{formatMoney(c.received, c.currency, 2)}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Still owed</dt>
                <dd className="text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">{formatMoney(c.outstanding, c.currency, 2)}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Of which overdue</dt>
                <dd className={`text-2xl font-semibold tabular-nums ${c.overdue > 0 ? 'text-red-700 dark:text-red-400' : 'text-slate-900 dark:text-slate-100'}`}>{formatMoney(c.overdue, c.currency, 2)}</dd>
              </div>
            </dl>
            <div className="mt-4 flex h-28 items-end gap-1.5 overflow-x-auto" role="img" aria-label="Received by month">
              {c.months.map((m, i) => (
                <div key={i} className="flex min-w-[26px] flex-1 flex-col items-center gap-1" title={`${MONTHS[i]}: ${formatMoney(m, c.currency, 2)}`}>
                  <div className="flex h-20 w-full items-end justify-center">
                    <div className="w-3/4 rounded-t bg-emerald-600" style={{ height: `${(m / peak) * 100}%` }} />
                  </div>
                  <span className="text-[10px] text-slate-500">{MONTHS[i]}</span>
                </div>
              ))}
            </div>
          </section>
        );
      })}

      {data && data.received.length > 0 && (
        <section className={cardClass}>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Payments received in {data.year}</h2>
          <ul className="mt-2 divide-y divide-slate-100 text-sm dark:divide-slate-800">
            {data.received.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="min-w-0">
                  {formatDate(r.paidAt)} · <span className="font-medium">{r.reference}</span> · {r.from}
                  {r.project && <span className="text-slate-500"> · {r.project}</span>}
                  {r.paymentReference && <span className="text-slate-500"> · {r.paymentReference}</span>}
                </span>
                <span className="font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">{formatMoney(r.amount, r.currency, 2)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {data && data.owing.length > 0 && (
        <section className={cardClass}>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Still owed</h2>
          <ul className="mt-2 divide-y divide-slate-100 text-sm dark:divide-slate-800">
            {data.owing.map((o) => (
              <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="min-w-0">
                  <span className="font-medium">{o.reference}</span> · {o.to}
                  {o.project && <span className="text-slate-500"> · {o.project}</span>}
                </span>
                <span className="flex items-center gap-2">
                  {o.overdue && <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-800 dark:bg-red-950 dark:text-red-300">Overdue</span>}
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
