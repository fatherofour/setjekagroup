'use client';

import { Fragment, useEffect, useState } from 'react';
import { ChevronDown, ChevronRight, FileText } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { ApiError } from '@/lib/api-client';
import { cardClass, secondaryButton } from '@/lib/stage0';
import { formatDate } from '@/lib/dates';
import { formatMoney } from '@/lib/money';
import { openSignedPath } from '@/lib/signoff';
import { SignedCopies } from '@/components/signoff/SignedCopies';

interface Cert {
  id: string;
  number: number;
  certificateNumber: string | null;
  valuationDate: string;
  isFinal: boolean;
  status: string;
  statusLabel: string;
  amountDue: number;
  preparedBy: string;
  submittedAt: string | null;
  certifiedBy: string | null;
  certifiedAt: string | null;
  decidedBy: string | null;
  decidedAt: string | null;
  paidAt: string | null;
  paymentReference: string | null;
}
interface Row {
  id: string;
  title: string;
  contractor: string;
  currency: string;
  contractSum: number;
  approvedVariations: number;
  pendingVariations: number;
  revisedValue: number;
  variations: { id: string; number: string; title: string; status: string; value: number }[];
  certificates: Cert[];
  certifiedToDate: number;
  paidToDate: number;
  remaining: number;
}
interface Register {
  contracts: Row[];
  totals: { currency: string; contractSum: number; approvedVariations: number; revisedValue: number; certifiedToDate: number; paidToDate: number; remaining: number } | null;
}

/** The contractor payment register (29 Nov 2026 review, item 7): for each
 * contract, its value, the variation orders that change it, every monthly
 * payment certificate (the QS prepares it, Setjeka certifies it, the client
 * approves it) and what has been paid and remains. Read-only: the work is
 * done under Contracts & valuations. */
export function PaymentRegisterPanel({ projectId }: { projectId: string }) {
  const { authedFetch, accessToken } = useAuth();
  const [data, setData] = useState<Register | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => {
    authedFetch<Register>(`/projects/${projectId}/payment-register`)
      .then(setData)
      .catch((e) => setError(e instanceof ApiError ? e.message : 'Could not load the register.'));
  }, [authedFetch, projectId]);

  if (error) return <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">{error}</p>;
  if (!data) return <p className="text-sm text-slate-400">Loading…</p>;
  const m = (n: number, c: string) => formatMoney(n, c, 2);

  return (
    <div className={cardClass} data-testid="payment-register">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Contractor payments</h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Each contract&apos;s value, variation orders, monthly payment certificates (prepared by the QS, certified by Setjeka, approved by the client), paid to date and what remains.
          </p>
        </div>
        <button type="button" className={secondaryButton} onClick={() => openSignedPath(`/projects/${projectId}/payment-register/pdf`, accessToken)}>
          <FileText size={14} /> Register (PDF)
        </button>
      </div>
      {data.contracts.length === 0 ? (
        <p className="mt-3 text-sm text-slate-400">No contracts on this project yet.</p>
      ) : (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-left text-xs text-slate-500 dark:border-slate-700">
                <th className="py-1.5 pr-2">Contract</th>
                <th className="py-1.5 pr-2 text-right">Contract value</th>
                <th className="py-1.5 pr-2 text-right">Variations</th>
                <th className="py-1.5 pr-2 text-right">Revised value</th>
                <th className="py-1.5 pr-2 text-right">Certified</th>
                <th className="py-1.5 pr-2 text-right">Paid to date</th>
                <th className="py-1.5 text-right">Remaining</th>
              </tr>
            </thead>
            <tbody>
              {data.contracts.map((c) => (
                <Fragment key={c.id}>
                  <tr className="cursor-pointer border-b border-slate-100 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/40" onClick={() => setOpen(open === c.id ? null : c.id)}>
                    <td className="py-2 pr-2">
                      <span className="inline-flex items-center gap-1 font-medium text-slate-800 dark:text-slate-100">
                        {open === c.id ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                        {c.contractor}
                      </span>
                      <span className="block pl-4 text-xs text-slate-500">{c.title}</span>
                    </td>
                    <td className="py-2 pr-2 text-right tabular-nums">{m(c.contractSum, c.currency)}</td>
                    <td className="py-2 pr-2 text-right tabular-nums">{m(c.approvedVariations, c.currency)}</td>
                    <td className="py-2 pr-2 text-right font-medium tabular-nums">{m(c.revisedValue, c.currency)}</td>
                    <td className="py-2 pr-2 text-right tabular-nums">{m(c.certifiedToDate, c.currency)}</td>
                    <td className="py-2 pr-2 text-right tabular-nums">{m(c.paidToDate, c.currency)}</td>
                    <td className="py-2 text-right font-medium tabular-nums">{m(c.remaining, c.currency)}</td>
                  </tr>
                  {open === c.id && (
                    <tr>
                      <td colSpan={7} className="bg-slate-50/60 px-3 py-3 dark:bg-slate-800/30">
                        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Variation orders</p>
                        {c.variations.length === 0 ? (
                          <p className="text-xs text-slate-400">None.</p>
                        ) : (
                          <ul className="mb-3 text-xs">
                            {c.variations.map((v) => (
                              <li key={v.id}>
                                {v.number} {v.title}: {m(v.value, c.currency)} ({v.status === 'APPROVED' ? 'approved' : 'with the client'})
                              </li>
                            ))}
                          </ul>
                        )}
                        <p className="mt-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Payment certificates</p>
                        {c.certificates.length === 0 ? (
                          <p className="text-xs text-slate-400">None yet.</p>
                        ) : (
                          <ul className="space-y-2 text-xs">
                            {c.certificates.map((v) => (
                              <li key={v.id} className="rounded-md border border-slate-200 bg-white p-2 dark:border-slate-700 dark:bg-slate-900">
                                <p className="flex flex-wrap items-center gap-2">
                                  <span className="font-medium text-slate-800 dark:text-slate-100">{v.certificateNumber ?? `Valuation ${v.number}`}{v.isFinal ? ' (final)' : ''}</span>
                                  <span className="text-slate-500">{formatDate(v.valuationDate)}</span>
                                  <span className="flex-1 text-slate-600 dark:text-slate-300">{v.status === 'PAID' && v.paidAt ? `Paid ${formatDate(v.paidAt)}${v.paymentReference ? ` (${v.paymentReference})` : ''}` : v.statusLabel}</span>
                                  <span className="tabular-nums">{m(v.amountDue, c.currency)}</span>
                                </p>
                                <p className="mt-0.5 text-slate-500">
                                  Prepared by {v.preparedBy} (QS){v.submittedAt ? ` on ${formatDate(v.submittedAt)}` : ''}
                                  {v.certifiedBy && ` · certified by ${v.certifiedBy} (Setjeka)${v.certifiedAt ? ` on ${formatDate(v.certifiedAt)}` : ''}`}
                                  {v.decidedBy && ` · ${v.status === 'REJECTED' ? 'rejected' : 'approved'} by ${v.decidedBy} (client)${v.decidedAt ? ` on ${formatDate(v.decidedAt)}` : ''}`}
                                </p>
                                <SignedCopies projectId={projectId} subjectId={v.id} compact />
                              </li>
                            ))}
                          </ul>
                        )}
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
            {data.totals && data.contracts.length > 1 && (
              <tfoot>
                <tr className="border-t border-slate-300 font-semibold dark:border-slate-600">
                  <td className="py-2 pr-2">Total</td>
                  <td className="py-2 pr-2 text-right tabular-nums">{m(data.totals.contractSum, data.totals.currency)}</td>
                  <td className="py-2 pr-2 text-right tabular-nums">{m(data.totals.approvedVariations, data.totals.currency)}</td>
                  <td className="py-2 pr-2 text-right tabular-nums">{m(data.totals.revisedValue, data.totals.currency)}</td>
                  <td className="py-2 pr-2 text-right tabular-nums">{m(data.totals.certifiedToDate, data.totals.currency)}</td>
                  <td className="py-2 pr-2 text-right tabular-nums">{m(data.totals.paidToDate, data.totals.currency)}</td>
                  <td className="py-2 text-right tabular-nums">{m(data.totals.remaining, data.totals.currency)}</td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      )}
    </div>
  );
}
