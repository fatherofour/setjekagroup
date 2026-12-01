'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, MessageSquare, Paperclip, Plus } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { ApiError, apiFetchBlobUrl } from '@/lib/api-client';
import { formatDate } from '@/lib/dates';
import { formatMoney } from '@/lib/money';
import { openSignedPath } from '@/lib/signoff';
import { cardClass, inputClass, labelClass, primaryButton, secondaryButton } from '@/lib/stage0';
import { Select } from '@/components/ui/Select';
import { DateInput } from '@/components/ui/DateInput';
import { FinanceNotes } from './FinanceNotes';

interface Expense {
  id: string;
  expenseDate: string;
  payee: string;
  category: string;
  description: string | null;
  amount: number;
  vatPct: number;
  vat: number;
  total: number;
  currency: string;
  projectId: string | null;
  project: { id: string; name: string } | null;
  paidAt: string | null;
  paymentMethod: string | null;
  reference: string | null;
  hasReceipt: boolean;
  originalFilename: string | null;
}

const today = () => new Date().toISOString().slice(0, 10);
const CURRENCIES = ['ZAR', 'NGN', 'USD', 'EUR', 'GBP'];
const METHODS = ['EFT', 'Card', 'Cash', 'Debit order', 'Other'];
const blank = { id: '', expenseDate: today(), payee: '', category: '', description: '', amount: '', vatPct: '0', currency: 'ZAR', projectId: '', paid: true, paidAt: today(), paymentMethod: 'EFT', reference: '', file: null as File | null };

/** What Setjeka Group spends, with the receipt: the costs side of Finance. */
export function FinanceExpenses() {
  const { authedFetch, accessToken } = useAuth();
  const thisYear = new Date().getFullYear();
  const [year, setYear] = useState(thisYear);
  const [rows, setRows] = useState<Expense[] | null>(null);
  const [categories, setCategories] = useState<string[]>([]);
  const [projects, setProjects] = useState<{ id: string; name: string }[]>([]);
  const [form, setForm] = useState<typeof blank | null>(null);
  const [category, setCategory] = useState('');
  const [notesFor, setNotesFor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    authedFetch<Expense[]>(`/finance/expenses?year=${year}`)
      .then(setRows)
      .catch((e) => setError(e instanceof ApiError ? e.message : 'Could not load the expenses.'));
  }, [authedFetch, year]);
  useEffect(load, [load]);
  useEffect(() => {
    authedFetch<string[]>('/finance/categories').then(setCategories).catch(() => setCategories([]));
    authedFetch<{ id: string; name: string }[]>('/projects').then(setProjects).catch(() => setProjects([]));
  }, [authedFetch]);

  const shown = useMemo(() => (rows ?? []).filter((r) => !category || r.category === category), [rows, category]);
  const totals = useMemo(() => {
    const t = new Map<string, number>();
    for (const r of shown) t.set(r.currency, (t.get(r.currency) ?? 0) + r.total);
    return [...t.entries()];
  }, [shown]);

  async function save() {
    if (!form) return;
    setBusy(true);
    setError(null);
    try {
      const fd = new FormData();
      const fields: Record<string, string> = {
        expenseDate: form.expenseDate,
        payee: form.payee.trim(),
        category: form.category,
        description: form.description.trim(),
        amount: String(Number(form.amount)),
        vatPct: String(Number(form.vatPct) || 0),
        currency: form.currency,
        projectId: form.projectId,
        paidAt: form.paid ? form.paidAt : '',
        paymentMethod: form.paid ? form.paymentMethod : '',
        reference: form.reference.trim(),
      };
      for (const [k, v] of Object.entries(fields)) fd.append(k, v);
      if (form.file) fd.append('file', form.file);
      await authedFetch(form.id ? `/finance/expenses/${form.id}` : '/finance/expenses', { method: form.id ? 'PATCH' : 'POST', formData: fd });
      setForm(null);
      load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not save the expense.');
    } finally {
      setBusy(false);
    }
  }

  async function remove(e: Expense) {
    setError(null);
    try {
      await authedFetch(`/finance/expenses/${e.id}`, { method: 'DELETE' });
      load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not delete it.');
    }
  }

  async function csv() {
    const url = await apiFetchBlobUrl(`/finance/expenses.csv?year=${year}`, accessToken);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Setjeka expenses ${year}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }

  const valid = form && form.payee.trim() && form.category && Number(form.amount) > 0 && form.expenseDate;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Select aria-label="Year" className="w-28" value={String(year)} onChange={(v) => setYear(Number(v))} options={[thisYear, thisYear - 1, thisYear - 2].map((y) => ({ value: String(y), label: String(y) }))} />
        <Select aria-label="Category" className="w-56" value={category} onChange={setCategory} options={[{ value: '', label: 'Every category' }, ...categories.map((c) => ({ value: c, label: c }))]} />
        <span className="flex-1" />
        <button type="button" className={secondaryButton} onClick={() => void csv()}>
          <Download size={14} /> CSV for the accountant
        </button>
        <button type="button" className={primaryButton} onClick={() => setForm({ ...blank })}>
          <Plus size={15} /> Record an expense
        </button>
      </div>
      {error && <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">{error}</p>}

      {form && (
        <form
          aria-label={form.id ? 'Edit the expense' : 'Record an expense'}
          className={`${cardClass} space-y-3`}
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className={labelClass} htmlFor="exp-date">Date *</label>
              <DateInput id="exp-date" className={inputClass} value={form.expenseDate} onChange={(e) => setForm({ ...form, expenseDate: e.target.value })} />
            </div>
            <div>
              <label className={labelClass} htmlFor="exp-payee">Paid to *</label>
              <input id="exp-payee" className={inputClass} value={form.payee} onChange={(e) => setForm({ ...form, payee: e.target.value })} placeholder="Supplier or person" />
            </div>
            <div>
              <label className={labelClass} htmlFor="exp-cat">Category *</label>
              <Select id="exp-cat" aria-label="Expense category" value={form.category} onChange={(v) => setForm({ ...form, category: v })} options={[{ value: '', label: 'Choose' }, ...categories.map((c) => ({ value: c, label: c }))]} />
            </div>
            <div className="sm:col-span-3">
              <label className={labelClass} htmlFor="exp-desc">What for</label>
              <input id="exp-desc" className={inputClass} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </div>
            <div>
              <label className={labelClass} htmlFor="exp-amount">Amount before VAT *</label>
              <input id="exp-amount" type="number" min={0} step="0.01" className={inputClass} value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
            </div>
            <div>
              <label className={labelClass} htmlFor="exp-vat">VAT %</label>
              <input id="exp-vat" type="number" min={0} max={100} step="0.01" className={inputClass} value={form.vatPct} onChange={(e) => setForm({ ...form, vatPct: e.target.value })} />
            </div>
            <div>
              <label className={labelClass} htmlFor="exp-ccy">Currency</label>
              <Select id="exp-ccy" aria-label="Expense currency" value={form.currency} onChange={(v) => setForm({ ...form, currency: v })} options={CURRENCIES.map((c) => ({ value: c, label: c }))} />
            </div>
            <div>
              <label className={labelClass} htmlFor="exp-project">For a project (optional)</label>
              <Select id="exp-project" aria-label="Expense project" value={form.projectId} onChange={(v) => setForm({ ...form, projectId: v })} options={[{ value: '', label: 'The company (no project)' }, ...projects.map((p) => ({ value: p.id, label: p.name }))]} />
            </div>
            <div className="sm:col-span-2">
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={form.paid} onChange={(e) => setForm({ ...form, paid: e.target.checked })} /> Already paid
              </label>
              {form.paid && (
                <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <DateInput aria-label="Paid on" className={inputClass} value={form.paidAt} onChange={(e) => setForm({ ...form, paidAt: e.target.value })} />
                  <Select aria-label="How it was paid" value={form.paymentMethod} onChange={(v) => setForm({ ...form, paymentMethod: v })} options={METHODS.map((m) => ({ value: m, label: m }))} />
                  <input aria-label="Payment reference" placeholder="Reference" className={inputClass} value={form.reference} onChange={(e) => setForm({ ...form, reference: e.target.value })} />
                </div>
              )}
            </div>
            <div className="sm:col-span-3">
              <span className={labelClass}>
                <Paperclip size={12} className="mr-1 inline" />
                Receipt or supplier invoice{form.id ? ' (replaces the one attached)' : ''}
              </span>
              <input type="file" accept=".pdf,.png,.jpg,.jpeg" aria-label="Receipt" className="text-xs" onChange={(e) => setForm({ ...form, file: e.target.files?.[0] ?? null })} />
            </div>
          </div>
          <div className="flex gap-2">
            <button type="submit" className={primaryButton} disabled={!valid || busy}>
              {busy ? 'Saving…' : 'Save'}
            </button>
            <button type="button" className={secondaryButton} onClick={() => setForm(null)}>
              Cancel
            </button>
          </div>
        </form>
      )}

      {totals.length > 0 && (
        <p className="text-sm text-slate-600 dark:text-slate-300">
          {shown.length} expense{shown.length === 1 ? '' : 's'} in {year}: {totals.map(([c, t]) => formatMoney(t, c, 2)).join(' · ')}
        </p>
      )}
      {rows === null && !error && <p className="text-sm text-slate-500">Loading…</p>}
      {rows?.length === 0 && <p className="text-sm text-slate-500">No expenses recorded for {year}.</p>}
      <ul className="space-y-2">
        {shown.map((e) => (
          <li key={e.id} className={cardClass}>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="font-semibold text-slate-900 dark:text-slate-100">
                  {e.payee} <span className="font-normal text-slate-500">· {e.category}</span>
                </p>
                <p className="text-xs text-slate-500">
                  {formatDate(e.expenseDate)}
                  {e.description ? ` · ${e.description}` : ''}
                  {e.project ? ` · ${e.project.name}` : ''}
                </p>
                <p className={`text-xs ${e.paidAt ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}`}>
                  {e.paidAt ? `Paid on ${formatDate(e.paidAt)}${e.paymentMethod ? ` by ${e.paymentMethod}` : ''}${e.reference ? ` (${e.reference})` : ''}` : 'Not paid yet'}
                </p>
              </div>
              <div className="text-right">
                <p className="font-semibold tabular-nums">{formatMoney(e.total, e.currency, 2)}</p>
                {e.vat > 0 && <p className="text-xs text-slate-500">incl. VAT {formatMoney(e.vat, e.currency, 2)}</p>}
              </div>
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              {e.hasReceipt && (
                <button type="button" className={secondaryButton} onClick={() => void openSignedPath(`/finance/expenses/${e.id}/receipt`, accessToken)}>
                  <Paperclip size={14} /> Receipt
                </button>
              )}
              <button
                type="button"
                className={secondaryButton}
                onClick={() =>
                  setForm({
                    id: e.id,
                    expenseDate: e.expenseDate.slice(0, 10),
                    payee: e.payee,
                    category: e.category,
                    description: e.description ?? '',
                    amount: String(e.amount),
                    vatPct: String(e.vatPct),
                    currency: e.currency,
                    projectId: e.projectId ?? '',
                    paid: Boolean(e.paidAt),
                    paidAt: (e.paidAt ?? today()).slice(0, 10),
                    paymentMethod: e.paymentMethod ?? 'EFT',
                    reference: e.reference ?? '',
                    file: null,
                  })
                }
              >
                Edit
              </button>
              <button type="button" className={secondaryButton} onClick={() => setNotesFor(notesFor === e.id ? null : e.id)}>
                <MessageSquare size={14} /> Notes
              </button>
              <button type="button" className={`${secondaryButton} text-red-700 dark:text-red-400`} onClick={() => void remove(e)} aria-label={`Delete the expense to ${e.payee}`}>
                Delete
              </button>
            </div>
            {notesFor === e.id && (
              <div className="mt-3">
                <FinanceNotes kind="expense" id={e.id} />
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
