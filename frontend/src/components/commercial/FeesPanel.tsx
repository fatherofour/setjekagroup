'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, FileText, Receipt, Upload } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { ApiError } from '@/lib/api-client';
import { cardClass, inputClass, labelClass, primaryButton, secondaryButton } from '@/lib/stage0';
import { formatDate } from '@/lib/dates';
import { formatMoney } from '@/lib/money';
import { openSignedPath } from '@/lib/signoff';
import { DateInput } from '@/components/ui/DateInput';
import { Select } from '@/components/ui/Select';
import { CommentThread } from '@/components/project/CommentThread';

interface Invoice {
  id: string;
  reference: string;
  number: number;
  invoiceDate: string;
  dueDate: string | null;
  description: string;
  amount: number;
  vat: number;
  total: number;
  currency: string;
  status: 'ISSUED' | 'PAID' | 'CANCELLED';
  storedName: string | null;
  paidAt: string | null;
  paidAmount: number | null;
  paymentReference: string | null;
  cancelledReason: string | null;
  createdByName: string;
}
interface Fees {
  access: 'setjeka' | 'client';
  currency: string;
  schedule: { amount: number; frequency: 'MONTHLY' | 'QUARTERLY' | 'ONCE'; startDate: string; endDate: string; vatPct: number; notes: string | null } | null;
  instalments: { id: string; dueDate: string; amount: number; description: string; fromSchedule: boolean; invoice: Invoice | null }[];
  invoices: Invoice[];
  statement: { scheduled: number; invoiced: number; paid: number; outstanding: number; notYetInvoiced: number };
}

const today = () => new Date().toISOString().slice(0, 10);
const STATUS: Record<Invoice['status'], [string, string]> = {
  ISSUED: ['Awaiting payment', 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'],
  PAID: ['Paid', 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'],
  CANCELLED: ['Cancelled', 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'],
};

/** Setjeka's fees on the project (29 Nov 2026 review, item 6): the fee
 * schedule, the invoices raised from it or uploaded, "payment received on"
 * each, and the statement. The client sees its own invoices and statement;
 * nobody else outside Setjeka sees this tab. */
export function FeesPanel({ projectId }: { projectId: string }) {
  const { authedFetch, accessToken } = useAuth();
  const [data, setData] = useState<Fees | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [form, setForm] = useState({ amount: '', frequency: 'MONTHLY', startDate: '', endDate: '', vatPct: '0' });
  const [paying, setPaying] = useState<{ id: string; date: string; ref: string } | null>(null);
  const [upload, setUpload] = useState<{ file: File | null; number: string; amount: string; date: string; description: string }>({ file: null, number: '', amount: '', date: today(), description: '' });
  const base = `/projects/${projectId}/fees`;

  const load = useCallback(() => {
    authedFetch<Fees>(base)
      .then((d) => {
        setData(d);
        if (d.schedule) setForm({ amount: String(d.schedule.amount), frequency: d.schedule.frequency, startDate: d.schedule.startDate.slice(0, 10), endDate: d.schedule.endDate.slice(0, 10), vatPct: String(d.schedule.vatPct) });
      })
      .catch((e) => setError(e instanceof ApiError ? e.message : 'Could not load the fees.'));
  }, [authedFetch, base]);
  useEffect(load, [load]);

  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
      load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'That did not work.');
    } finally {
      setBusy(false);
    }
  }

  if (error && !data) return <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">{error}</p>;
  if (!data) return <p className="text-sm text-slate-400">Loading…</p>;
  const setjeka = data.access === 'setjeka';
  const ccy = data.currency;
  const money = (n: number) => formatMoney(n, ccy, 2);

  return (
    <div className="space-y-4" data-testid="fees-panel">
      <div className={cardClass}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
              <Receipt size={14} /> {setjeka ? "Setjeka's fees" : "Setjeka's invoices"}
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {setjeka ? 'The fee schedule, the invoices raised from it, and payments received. The client sees its invoices and this statement; contractors and consultants never do.' : 'Invoices from Setjeka for this project, and what has been paid.'}
            </p>
          </div>
          <button type="button" className={secondaryButton} onClick={() => openSignedPath(`${base}/statement.pdf`, accessToken)}>
            <FileText size={14} /> Statement (PDF)
          </button>
        </div>
        <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4" data-testid="fee-statement">
          {[
            ['Invoiced', data.statement.invoiced],
            ['Paid', data.statement.paid],
            ['Outstanding', data.statement.outstanding],
            ...(setjeka ? [['Still to invoice', data.statement.notYetInvoiced] as [string, number]] : []),
          ].map(([k, v]) => (
            <div key={k as string} className="rounded-lg bg-slate-50 p-2.5 dark:bg-slate-800/50">
              <dt className="text-[11px] uppercase tracking-wide text-slate-500">{k}</dt>
              <dd className="text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">{money(v as number)}</dd>
            </div>
          ))}
        </dl>
      </div>

      {error && <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">{error}</p>}

      {setjeka && (
        <form
          className={cardClass}
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            void run(() => authedFetch(`${base}/schedule`, { method: 'PUT', body: { amount: Number(form.amount), frequency: form.frequency, startDate: form.startDate, endDate: form.endDate, vatPct: Number(form.vatPct || 0) } }));
          }}
        >
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Fee schedule</h3>
          <p className="mt-0.5 text-xs text-slate-500">A fixed fee per month (or quarter, or once), in {ccy}. Saving makes the instalments below; invoiced ones are kept.</p>
          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-5">
            <label>
              <span className={labelClass}>Fee per period ({ccy})</span>
              <input className={inputClass} inputMode="decimal" aria-label="Fee per period" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} required />
            </label>
            <div>
              <span className={labelClass}>Every</span>
              <Select value={form.frequency} onChange={(v) => setForm({ ...form, frequency: v })} className={inputClass} options={[{ value: 'MONTHLY', label: 'Month' }, { value: 'QUARTERLY', label: 'Quarter' }, { value: 'ONCE', label: 'Once only' }]} />
            </div>
            <label>
              <span className={labelClass}>From</span>
              <DateInput className={inputClass} aria-label="From" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} required />
            </label>
            <label>
              <span className={labelClass}>To</span>
              <DateInput className={inputClass} aria-label="To" value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} required />
            </label>
            <label>
              <span className={labelClass}>VAT %</span>
              <input className={inputClass} inputMode="decimal" aria-label="VAT %" value={form.vatPct} onChange={(e) => setForm({ ...form, vatPct: e.target.value })} />
            </label>
          </div>
          <button type="submit" disabled={busy || !form.amount || !form.startDate || !form.endDate} className={`${primaryButton} mt-3`}>
            {data.schedule ? 'Update the schedule' : 'Save the schedule'}
          </button>
        </form>
      )}

      {setjeka && data.instalments.length > 0 && (
        <div className={cardClass}>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Instalments</h3>
          <ul className="mt-2 divide-y divide-slate-100 dark:divide-slate-800" data-testid="fee-instalments">
            {data.instalments.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                <span className="w-24 text-xs text-slate-500">{formatDate(i.dueDate)}</span>
                <span className="flex-1 text-slate-800 dark:text-slate-100">{i.description}</span>
                <span className="tabular-nums">{money(i.amount)}</span>
                {i.invoice ? (
                  <span className="text-xs text-slate-500">Invoiced: {i.invoice.reference}</span>
                ) : (
                  <button type="button" disabled={busy} className="text-xs font-medium text-emerald-700 hover:underline dark:text-emerald-400" onClick={() => run(() => authedFetch(`${base}/invoices`, { method: 'POST', body: { instalmentId: i.id } }))}>
                    Raise invoice
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className={cardClass}>
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Invoices</h3>
        {data.invoices.length === 0 ? (
          <p className="mt-2 text-sm text-slate-400">No invoices yet.</p>
        ) : (
          <ul className="mt-2 divide-y divide-slate-100 dark:divide-slate-800" data-testid="fee-invoices">
            {data.invoices.map((inv) => (
              <li key={inv.id} className="py-2 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <button type="button" className="font-mono text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-400" onClick={() => openSignedPath(`${base}/invoices/${inv.id}/file`, accessToken)}>
                    {inv.reference}
                  </button>
                  <span className="text-xs text-slate-500">{formatDate(inv.invoiceDate)}</span>
                  <span className="flex-1 text-slate-800 dark:text-slate-100">
                    {inv.description}
                    {inv.storedName && <span className="ml-1 text-xs text-slate-400">(uploaded)</span>}
                  </span>
                  <span className="tabular-nums">{money(inv.total)}</span>
                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${STATUS[inv.status][1]}`}>{STATUS[inv.status][0]}</span>
                </div>
                {inv.status === 'PAID' && inv.paidAt && (
                  <p className="mt-1 flex items-center gap-1 text-xs text-emerald-700 dark:text-emerald-400">
                    <CheckCircle2 size={12} /> Payment received on {formatDate(inv.paidAt)}
                    {inv.paidAmount != null && inv.paidAmount !== inv.total ? ` (${money(inv.paidAmount)})` : ''}
                    {inv.paymentReference ? ` · ${inv.paymentReference}` : ''}
                  </p>
                )}
                {inv.status === 'CANCELLED' && <p className="mt-1 text-xs text-slate-500">Cancelled: {inv.cancelledReason}</p>}
                {setjeka && (
                  <div className="mt-1 flex flex-wrap items-center gap-3 text-xs">
                    {inv.status === 'ISSUED' && paying?.id !== inv.id && (
                      <button type="button" className="font-medium text-emerald-700 hover:underline dark:text-emerald-400" onClick={() => setPaying({ id: inv.id, date: today(), ref: '' })}>
                        Payment received…
                      </button>
                    )}
                    {inv.status === 'PAID' && (
                      <button type="button" className="text-slate-500 hover:underline" onClick={() => run(() => authedFetch(`${base}/invoices/${inv.id}/unpaid`, { method: 'POST' }))}>
                        Undo payment
                      </button>
                    )}
                    {inv.status === 'ISSUED' && (
                      <button
                        type="button"
                        className="text-slate-500 hover:underline"
                        onClick={() => {
                          const reason = prompt(`Why cancel ${inv.reference}?`);
                          if (reason) void run(() => authedFetch(`${base}/invoices/${inv.id}/cancel`, { method: 'POST', body: { reason } }));
                        }}
                      >
                        Cancel invoice
                      </button>
                    )}
                    <button type="button" className="text-slate-500 hover:underline" onClick={() => setOpen(open === inv.id ? null : inv.id)}>
                      {open === inv.id ? 'Hide notes' : 'Notes & actions'}
                    </button>
                  </div>
                )}
                {!setjeka && (
                  <button type="button" className="mt-1 text-xs text-slate-500 hover:underline" onClick={() => setOpen(open === inv.id ? null : inv.id)}>
                    {open === inv.id ? 'Hide notes' : 'Notes'}
                  </button>
                )}
                {paying?.id === inv.id && (
                  <div className="mt-2 flex flex-wrap items-end gap-2">
                    <label>
                      <span className={labelClass}>Received on</span>
                      <DateInput className={inputClass} aria-label="Received on" value={paying.date} onChange={(e) => setPaying({ ...paying, date: e.target.value })} />
                    </label>
                    <label>
                      <span className={labelClass}>Reference (optional)</span>
                      <input className={inputClass} aria-label="Payment reference" value={paying.ref} onChange={(e) => setPaying({ ...paying, ref: e.target.value })} />
                    </label>
                    <button type="button" disabled={busy || !paying.date} className={primaryButton} onClick={() => run(() => authedFetch(`${base}/invoices/${inv.id}/paid`, { method: 'POST', body: { paidAt: paying.date, reference: paying.ref || undefined } }).then(() => setPaying(null)))}>
                      Record payment
                    </button>
                    <button type="button" className="text-xs text-slate-500" onClick={() => setPaying(null)}>
                      Cancel
                    </button>
                  </div>
                )}
                {open === inv.id && (
                  <div className="mt-2">
                    <CommentThread projectId={projectId} entityType="FEE_INVOICE" entityId={inv.id} />
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      {setjeka && (
        <form
          className={cardClass}
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            if (!upload.file) return;
            const fd = new FormData();
            fd.append('file', upload.file);
            if (upload.number) fd.append('externalNumber', upload.number);
            fd.append('amount', upload.amount);
            fd.append('invoiceDate', upload.date);
            if (upload.description) fd.append('description', upload.description);
            void run(() => authedFetch(`${base}/invoices/upload`, { method: 'POST', formData: fd }).then(() => setUpload({ file: null, number: '', amount: '', date: today(), description: '' })));
          }}
        >
          <h3 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
            <Upload size={14} /> Upload an invoice made elsewhere
          </h3>
          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-5">
            <label className="col-span-2 sm:col-span-1">
              <span className={labelClass}>File (PDF)</span>
              <input type="file" accept=".pdf,.png,.jpg,.jpeg" aria-label="Invoice file" className="text-xs" onChange={(e) => setUpload({ ...upload, file: e.target.files?.[0] ?? null })} />
            </label>
            <label>
              <span className={labelClass}>Its number</span>
              <input className={inputClass} aria-label="Invoice number" value={upload.number} onChange={(e) => setUpload({ ...upload, number: e.target.value })} placeholder="e.g. 23" />
            </label>
            <label>
              <span className={labelClass}>Total on it ({ccy})</span>
              <input className={inputClass} inputMode="decimal" aria-label="Uploaded amount" value={upload.amount} onChange={(e) => setUpload({ ...upload, amount: e.target.value })} />
            </label>
            <label>
              <span className={labelClass}>Date</span>
              <DateInput className={inputClass} aria-label="Invoice date" value={upload.date} onChange={(e) => setUpload({ ...upload, date: e.target.value })} />
            </label>
            <label>
              <span className={labelClass}>Description</span>
              <input className={inputClass} aria-label="Uploaded description" value={upload.description} onChange={(e) => setUpload({ ...upload, description: e.target.value })} />
            </label>
          </div>
          <button type="submit" disabled={busy || !upload.file || !upload.amount} className={`${secondaryButton} mt-3`}>
            Upload invoice
          </button>
        </form>
      )}
    </div>
  );
}
