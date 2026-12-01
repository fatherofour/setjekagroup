'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { FileText, MessageSquare, Plus, Upload } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { ApiError } from '@/lib/api-client';
import { formatDate } from '@/lib/dates';
import { formatMoney } from '@/lib/money';
import { openSignedPath } from '@/lib/signoff';
import { cardClass, inputClass, labelClass, primaryButton, secondaryButton } from '@/lib/stage0';
import { Select } from '@/components/ui/Select';
import { DateInput } from '@/components/ui/DateInput';
import { FinanceNotes } from './FinanceNotes';

interface Invoice {
  id: string;
  reference: string;
  projectId: string | null;
  project: { id: string; name: string; projectCode: string | null } | null;
  to: string;
  billTo: string | null;
  invoiceDate: string;
  dueDate: string | null;
  description: string;
  amount: number;
  vat: number;
  total: number;
  currency: string;
  status: 'ISSUED' | 'PAID' | 'CANCELLED';
  overdue: boolean;
  paidAt: string | null;
  paidAmount: number | null;
  paymentReference: string | null;
  cancelledReason: string | null;
  storedName: string | null;
}

const today = () => new Date().toISOString().slice(0, 10);
const CURRENCIES = ['ZAR', 'NGN', 'USD', 'EUR', 'GBP'];
const STATUS = {
  ISSUED: { label: 'Unpaid', cls: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300' },
  PAID: { label: 'Paid', cls: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300' },
  CANCELLED: { label: 'Cancelled', cls: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400' },
};
type Filter = 'ALL' | 'UNPAID' | 'OVERDUE' | 'PAID' | 'CANCELLED';

const blank = { forProject: true, projectId: '', billTo: '', billToAddress: '', billToEmail: '', currency: 'ZAR', amount: '', vatPct: '0', description: '', invoiceDate: today(), dueDate: '', file: null as File | null, externalNumber: '' };

/** Every invoice Setjeka raises: a project's fee or to anyone else. */
export function FinanceInvoices() {
  const { authedFetch, accessToken } = useAuth();
  const [rows, setRows] = useState<Invoice[] | null>(null);
  const [projects, setProjects] = useState<{ id: string; name: string; projectCode: string | null }[]>([]);
  const [filter, setFilter] = useState<Filter>('ALL');
  const [form, setForm] = useState<typeof blank | null>(null);
  const [paying, setPaying] = useState<{ id: string; paidAt: string; amount: string; reference: string } | null>(null);
  const [cancelling, setCancelling] = useState<{ id: string; reason: string } | null>(null);
  const [notesFor, setNotesFor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    authedFetch<Invoice[]>('/finance/invoices')
      .then(setRows)
      .catch((e) => setError(e instanceof ApiError ? e.message : 'Could not load the invoices.'));
  }, [authedFetch]);
  useEffect(load, [load]);
  useEffect(() => {
    authedFetch<{ id: string; name: string; projectCode: string | null }[]>('/projects')
      .then((p) => setProjects(p))
      .catch(() => setProjects([]));
  }, [authedFetch]);

  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
      load();
      return true;
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'That did not work.');
      return false;
    } finally {
      setBusy(false);
    }
  }

  const shown = useMemo(() => {
    const r = rows ?? [];
    if (filter === 'UNPAID') return r.filter((i) => i.status === 'ISSUED');
    if (filter === 'OVERDUE') return r.filter((i) => i.overdue);
    if (filter === 'PAID') return r.filter((i) => i.status === 'PAID');
    if (filter === 'CANCELLED') return r.filter((i) => i.status === 'CANCELLED');
    return r;
  }, [rows, filter]);
  const customers = useMemo(() => [...new Set((rows ?? []).filter((r) => !r.projectId && r.billTo && r.status !== 'CANCELLED').map((r) => r.billTo!))].sort(), [rows]);

  async function save() {
    if (!form) return;
    const body: Record<string, unknown> = {
      amount: Number(form.amount),
      description: form.description.trim() || undefined,
      invoiceDate: form.invoiceDate || undefined,
      dueDate: form.dueDate || undefined,
      vatPct: Number(form.vatPct) || 0,
    };
    if (form.forProject) body.projectId = form.projectId;
    else Object.assign(body, { billTo: form.billTo.trim(), billToAddress: form.billToAddress.trim() || undefined, billToEmail: form.billToEmail.trim() || undefined, currency: form.currency });
    const ok = await run(async () => {
      if (form.file) {
        const fd = new FormData();
        fd.append('file', form.file);
        for (const [k, v] of Object.entries(body)) if (v !== undefined) fd.append(k, String(v));
        if (form.externalNumber.trim()) fd.append('externalNumber', form.externalNumber.trim());
        await authedFetch('/finance/invoices/upload', { method: 'POST', formData: fd });
      } else {
        await authedFetch('/finance/invoices', { method: 'POST', body });
      }
    });
    if (ok) setForm(null);
  }

  const valid = form && Number(form.amount) > 0 && (form.forProject ? Boolean(form.projectId) : form.billTo.trim().length >= 2);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            ['ALL', 'All'],
            ['UNPAID', 'Unpaid'],
            ['OVERDUE', 'Overdue'],
            ['PAID', 'Paid'],
            ['CANCELLED', 'Cancelled'],
          ] as const
        ).map(([k, label]) => (
          <button key={k} type="button" onClick={() => setFilter(k)} className={`rounded-full px-3 py-1.5 text-xs font-medium ring-1 ${filter === k ? 'bg-emerald-700 text-white ring-emerald-700' : 'bg-white text-slate-700 ring-slate-300 hover:ring-emerald-500 dark:bg-slate-900 dark:text-slate-200 dark:ring-slate-700'}`}>
            {label}
          </button>
        ))}
        <span className="flex-1" />
        {customers.length > 0 && (
          <Select
            aria-label="Statement for"
            className="w-56"
            value=""
            onChange={(v) => {
              if (v) void openSignedPath(`/finance/statement.pdf?billTo=${encodeURIComponent(v)}`, accessToken);
            }}
            options={[{ value: '', label: 'Statement for…' }, ...customers.map((c) => ({ value: c, label: c }))]}
          />
        )}
        <button type="button" className={primaryButton} onClick={() => setForm({ ...blank })}>
          <Plus size={15} /> New invoice
        </button>
      </div>
      {error && <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">{error}</p>}

      {form && (
        <form
          className={`${cardClass} space-y-3`}
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
          aria-label="New invoice"
        >
          <div className="flex flex-wrap gap-4 text-sm">
            <label className="flex items-center gap-1.5">
              <input type="radio" checked={form.forProject} onChange={() => setForm({ ...form, forProject: true })} /> A project&apos;s fee
            </label>
            <label className="flex items-center gap-1.5">
              <input type="radio" checked={!form.forProject} onChange={() => setForm({ ...form, forProject: false })} /> To someone else (not a project)
            </label>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {form.forProject ? (
              <div className="sm:col-span-3">
                <label className={labelClass} htmlFor="inv-project">Project</label>
                <Select id="inv-project" aria-label="Project" value={form.projectId} onChange={(v) => setForm({ ...form, projectId: v })} options={[{ value: '', label: 'Choose the project' }, ...projects.map((p) => ({ value: p.id, label: `${p.name}${p.projectCode ? ` (${p.projectCode})` : ''}` }))]} />
                <p className="mt-1 text-xs text-slate-500">To the project&apos;s client, in the project&apos;s currency. To invoice a scheduled month, use Fee schedules.</p>
              </div>
            ) : (
              <>
                <div>
                  <label className={labelClass} htmlFor="inv-to">To *</label>
                  <input id="inv-to" className={inputClass} value={form.billTo} onChange={(e) => setForm({ ...form, billTo: e.target.value })} placeholder="Company or person" />
                </div>
                <div>
                  <label className={labelClass} htmlFor="inv-email">Their email</label>
                  <input id="inv-email" type="email" className={inputClass} value={form.billToEmail} onChange={(e) => setForm({ ...form, billToEmail: e.target.value })} />
                </div>
                <div>
                  <label className={labelClass} htmlFor="inv-ccy">Currency</label>
                  <Select id="inv-ccy" aria-label="Currency" value={form.currency} onChange={(v) => setForm({ ...form, currency: v })} options={CURRENCIES.map((c) => ({ value: c, label: c }))} />
                </div>
                <div className="sm:col-span-3">
                  <label className={labelClass} htmlFor="inv-address">Their address</label>
                  <input id="inv-address" className={inputClass} value={form.billToAddress} onChange={(e) => setForm({ ...form, billToAddress: e.target.value })} />
                </div>
              </>
            )}
            <div className="sm:col-span-3">
              <label className={labelClass} htmlFor="inv-desc">Description</label>
              <input id="inv-desc" className={inputClass} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder={form.forProject ? 'Project management fee' : 'Professional services'} />
            </div>
            <div>
              <label className={labelClass} htmlFor="inv-amount">Amount before VAT *</label>
              <input id="inv-amount" type="number" min={0} step="0.01" className={inputClass} value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
            </div>
            <div>
              <label className={labelClass} htmlFor="inv-vat">VAT %</label>
              <input id="inv-vat" type="number" min={0} max={100} step="0.01" className={inputClass} value={form.vatPct} onChange={(e) => setForm({ ...form, vatPct: e.target.value })} />
            </div>
            <div>
              <label className={labelClass} htmlFor="inv-date">Invoice date</label>
              <DateInput id="inv-date" className={inputClass} value={form.invoiceDate} onChange={(e) => setForm({ ...form, invoiceDate: e.target.value })} />
            </div>
            <div>
              <label className={labelClass} htmlFor="inv-due">Payment due (30 days if blank)</label>
              <DateInput id="inv-due" className={inputClass} value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} />
            </div>
            <div className="sm:col-span-2">
              <span className={labelClass}>
                <Upload size={12} className="mr-1 inline" />
                Made elsewhere? Attach it (otherwise the platform writes it on the letterhead)
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <input type="file" accept=".pdf,.png,.jpg,.jpeg" aria-label="Invoice file" className="text-xs" onChange={(e) => setForm({ ...form, file: e.target.files?.[0] ?? null })} />
                {form.file && <input className={`${inputClass} w-40`} aria-label="Its own number" placeholder="Its own number" value={form.externalNumber} onChange={(e) => setForm({ ...form, externalNumber: e.target.value })} />}
              </div>
            </div>
          </div>
          <div className="flex gap-2">
            <button type="submit" className={primaryButton} disabled={!valid || busy}>
              {busy ? 'Saving…' : 'Raise the invoice'}
            </button>
            <button type="button" className={secondaryButton} onClick={() => setForm(null)}>
              Cancel
            </button>
          </div>
        </form>
      )}

      {rows === null && !error && <p className="text-sm text-slate-500">Loading…</p>}
      {rows?.length === 0 && <p className="text-sm text-slate-500">No invoices yet.</p>}
      <ul className="space-y-2">
        {shown.map((i) => (
          <li key={i.id} className={cardClass}>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="font-semibold text-slate-900 dark:text-slate-100">
                  {i.reference} · {i.to}
                </p>
                <p className="text-xs text-slate-500">
                  {i.project ? `${i.project.name} · ` : ''}
                  {i.description} · {formatDate(i.invoiceDate)}
                  {i.dueDate ? ` · due ${formatDate(i.dueDate)}` : ''}
                </p>
                {i.status === 'PAID' && (
                  <p className="text-xs text-emerald-700 dark:text-emerald-400">
                    Payment received on {formatDate(i.paidAt)}
                    {i.paymentReference ? ` (${i.paymentReference})` : ''}
                    {i.paidAmount != null && i.paidAmount !== i.total ? `: ${formatMoney(i.paidAmount, i.currency, 2)}` : ''}
                  </p>
                )}
                {i.status === 'CANCELLED' && <p className="text-xs text-slate-500">Cancelled: {i.cancelledReason}</p>}
              </div>
              <div className="flex items-center gap-2">
                {i.overdue && <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-800 dark:bg-red-950 dark:text-red-300">Overdue</span>}
                <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATUS[i.status].cls}`}>{STATUS[i.status].label}</span>
                <span className="font-semibold tabular-nums">{formatMoney(i.total, i.currency, 2)}</span>
              </div>
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              <button type="button" className={secondaryButton} onClick={() => void openSignedPath(`/finance/invoices/${i.id}/file`, accessToken)}>
                <FileText size={14} /> Open
              </button>
              {i.status === 'ISSUED' && (
                <button type="button" className={secondaryButton} onClick={() => setPaying({ id: i.id, paidAt: today(), amount: String(i.total), reference: '' })}>
                  Payment received
                </button>
              )}
              {i.status === 'PAID' && (
                <button type="button" className={secondaryButton} disabled={busy} onClick={() => void run(() => authedFetch(`/finance/invoices/${i.id}/unpaid`, { method: 'POST' }))}>
                  Undo payment
                </button>
              )}
              {i.status === 'ISSUED' && (
                <button type="button" className={secondaryButton} onClick={() => setCancelling({ id: i.id, reason: '' })}>
                  Cancel invoice
                </button>
              )}
              <button type="button" className={secondaryButton} onClick={() => setNotesFor(notesFor === i.id ? null : i.id)}>
                <MessageSquare size={14} /> Notes
              </button>
            </div>
            {paying?.id === i.id && (
              <div className="mt-3 grid grid-cols-1 items-end gap-2 sm:grid-cols-4">
                <div>
                  <label className={labelClass} htmlFor={`paid-on-${i.id}`}>Received on</label>
                  <DateInput id={`paid-on-${i.id}`} className={inputClass} value={paying.paidAt} onChange={(e) => setPaying({ ...paying, paidAt: e.target.value })} />
                </div>
                <div>
                  <label className={labelClass} htmlFor={`paid-amt-${i.id}`}>Amount received</label>
                  <input id={`paid-amt-${i.id}`} type="number" step="0.01" className={inputClass} value={paying.amount} onChange={(e) => setPaying({ ...paying, amount: e.target.value })} />
                </div>
                <div>
                  <label className={labelClass} htmlFor={`paid-ref-${i.id}`}>Reference</label>
                  <input id={`paid-ref-${i.id}`} className={inputClass} value={paying.reference} onChange={(e) => setPaying({ ...paying, reference: e.target.value })} />
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    className={primaryButton}
                    disabled={busy || !paying.paidAt}
                    onClick={() => void run(() => authedFetch(`/finance/invoices/${i.id}/paid`, { method: 'POST', body: { paidAt: paying.paidAt, amount: Number(paying.amount) || undefined, reference: paying.reference || undefined } })).then((ok) => ok && setPaying(null))}
                  >
                    Save
                  </button>
                  <button type="button" className={secondaryButton} onClick={() => setPaying(null)}>
                    Cancel
                  </button>
                </div>
              </div>
            )}
            {cancelling?.id === i.id && (
              <div className="mt-3 flex flex-wrap items-end gap-2">
                <div className="min-w-[240px] flex-1">
                  <label className={labelClass} htmlFor={`cancel-${i.id}`}>Why is it cancelled?</label>
                  <input id={`cancel-${i.id}`} className={inputClass} value={cancelling.reason} onChange={(e) => setCancelling({ ...cancelling, reason: e.target.value })} />
                </div>
                <button
                  type="button"
                  className={primaryButton}
                  disabled={busy || cancelling.reason.trim().length < 3}
                  onClick={() => void run(() => authedFetch(`/finance/invoices/${i.id}/cancel`, { method: 'POST', body: { reason: cancelling.reason } })).then((ok) => ok && setCancelling(null))}
                >
                  Cancel the invoice
                </button>
                <button type="button" className={secondaryButton} onClick={() => setCancelling(null)}>
                  Keep it
                </button>
              </div>
            )}
            {notesFor === i.id && (
              <div className="mt-3">
                <FinanceNotes kind="invoice" id={i.id} />
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
