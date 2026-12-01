'use client';

import { useEffect, useState } from 'react';
import { Lock, RotateCcw } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { ApiError } from '@/lib/api-client';
import { formatDateTime } from '@/lib/dates';

export type ReopenSubject =
  | 'STAGE_DELIVERABLE'
  | 'STAGE_TRANSITION'
  | 'VARIATION'
  | 'DOCUMENT_REVISION'
  | 'PAYMENT_CERTIFICATE'
  | 'INVESTMENT_DECISION'
  | 'CLIENT_VISION'
  | 'CONCEPT_APPROVAL';

interface Reopening {
  id: string;
  reason: string;
  reopenedByName: string;
  previousOutcome: string | null;
  createdAt: string;
}

/** A client's decision is locked once made (29 Nov 2026 review, item 8).
 * Setjeka's staff see "Reopen for the client" with a reason box, and every
 * earlier reopening; the client and other outside parties see only that it
 * is locked. `decided` is whether the client has decided it now. */
export function ReopenDecision({ subject, subjectId, decided, onReopened, label = 'the client' }: { subject: ReopenSubject; subjectId: string; decided: boolean; onReopened?: () => void; label?: string }) {
  const { user, authedFetch } = useAuth();
  const setjeka = user?.role === 'ADMIN' || user?.accountType === 'INTERNAL';
  const [history, setHistory] = useState<Reopening[]>([]);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!setjeka) return;
    authedFetch<Reopening[]>(`/approvals/reopenings?subjectId=${subjectId}`)
      .then(setHistory)
      .catch(() => setHistory([]));
  }, [authedFetch, setjeka, subjectId, tick]);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      await authedFetch('/approvals/reopen', { method: 'POST', body: { subject, subjectId, reason } });
      setOpen(false);
      setReason('');
      setTick((t) => t + 1);
      onReopened?.();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not reopen it.');
    } finally {
      setBusy(false);
    }
  }

  if (!decided && history.length === 0) return null;
  return (
    <div className="mt-1 space-y-1 text-xs" data-testid="reopen-decision">
      {decided && (
        <p className="flex flex-wrap items-center gap-1.5 text-slate-500 dark:text-slate-400">
          <Lock size={11} aria-hidden /> Locked: {label}&apos;s decision.{' '}
          {setjeka ? (
            !open && (
              <button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-1 font-medium text-amber-700 hover:underline dark:text-amber-400">
                <RotateCcw size={11} /> Reopen for {label}
              </button>
            )
          ) : (
            <span>Only Setjeka can reopen it.</span>
          )}
        </p>
      )}
      {open && (
        <div className="space-y-1.5 rounded-md border border-amber-200 bg-amber-50 p-2 dark:border-amber-900 dark:bg-amber-950/40">
          <label className="block text-slate-700 dark:text-slate-200" htmlFor={`reopen-${subjectId}`}>
            Why reopen it? {label.replace(/^the /, 'The ')} will be told and asked to decide again; the signed decision stays on record.
          </label>
          <textarea
            id={`reopen-${subjectId}`}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            rows={2}
            className="w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-sm dark:border-slate-700 dark:bg-slate-900"
            placeholder="e.g. The client approved the wrong revision by mistake"
          />
          {error && <p className="text-red-600">{error}</p>}
          <div className="flex gap-2">
            <button type="button" disabled={busy || reason.trim().length < 5} onClick={submit} className="rounded-md bg-amber-600 px-2.5 py-1 font-medium text-white hover:bg-amber-700 disabled:opacity-50">
              {busy ? 'Reopening…' : 'Reopen'}
            </button>
            <button type="button" onClick={() => setOpen(false)} className="rounded-md px-2.5 py-1 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800">
              Cancel
            </button>
          </div>
        </div>
      )}
      {setjeka && history.length > 0 && (
        <ul className="space-y-0.5 text-slate-500 dark:text-slate-400">
          {history.map((h) => (
            <li key={h.id}>
              Reopened by {h.reopenedByName} on {formatDateTime(h.createdAt)}
              {h.previousOutcome ? ` (was ${h.previousOutcome.replace(/_/g, ' ').toLowerCase()})` : ''}: {h.reason}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
