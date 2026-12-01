'use client';

import { useEffect, useState } from 'react';
import { CheckCircle2, FileSignature, Gavel, XCircle } from 'lucide-react';
import { ReopenDecision } from '@/components/signoff/ReopenDecision';
import { useAuth } from '@/lib/auth-context';
import { ApiError } from '@/lib/api-client';
import { acquisitionLabel, cardClass, formatMoney, inputClass, primaryButton } from '@/lib/stage0';
import { OUTCOMES, openSignedPath, type ApprovalOutcome } from '@/lib/signoff';
import { formatDate } from '@/lib/dates';

interface Decision {
  id: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  outcome: ApprovalOutcome | null;
  approvalRecordId: string | null;
  requestComment: string | null;
  decisionComment: string | null;
  createdAt: string;
  decidedAt: string | null;
  requestedBy: { id: string; fullName: string };
  decidedBy: { id: string; fullName: string } | null;
  snapshot: {
    client?: string;
    visionConfirmedAt?: string | null;
    currency?: string | null;
    businessCase?: { name: string; result: { totalDevelopmentCost: number; grossDevelopmentValue: number; profitOnCostPct: number | null; yieldOnCostPct: number | null; viable: boolean } };
    site?: { name: string; acquisitionStatus: string; agreedPrice: number | null } | null;
    landRights?: { status: string }[];
    marketResearch?: unknown[];
    consultants?: unknown[];
  } | null;
}

const outcomeLabel = (d: Decision) => (d.outcome ? (OUTCOMES.find((o) => o.value === d.outcome)?.label ?? d.outcome) : d.status === 'APPROVED' ? 'Approved' : 'Rejected');

/** The investment decision (28 Nov 2026, the user's rule). Setjeka sends it
 * to the client; the client decides and signs it in their portal (Approved,
 * Approved with comments, Rejected, Rejected with comments). Once the client
 * has approved, any Setjeka staff member moves the opportunity to Approved,
 * then Move to Inception creates the project. */
export function InvestmentDecisionPanel({ opportunityId, stage, onChanged }: { opportunityId: string; stage: string; onChanged: () => void }) {
  const { authedFetch, accessToken } = useAuth();
  const [decisions, setDecisions] = useState<Decision[] | null>(null);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const base = `/opportunities/${opportunityId}/decisions`;

  const [tick, setTick] = useState(0);
  useEffect(() => {
    authedFetch<Decision[]>(base)
      .then(setDecisions)
      .catch((err) => setError(err instanceof ApiError ? err.message : 'Failed to load decisions.'));
  }, [authedFetch, base, tick]);

  async function send() {
    setBusy(true);
    setError(null);
    try {
      setDecisions(await authedFetch<Decision[]>(base, { method: 'POST', body: { comment: comment.trim() || undefined } }));
      setComment('');
      onChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not send it to the client.');
    } finally {
      setBusy(false);
    }
  }

  async function moveToApproved() {
    setBusy(true);
    setError(null);
    try {
      await authedFetch(`/opportunities/${opportunityId}/stage`, { method: 'PATCH', body: { stage: 'APPROVED' } });
      onChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not move it to Approved.');
    } finally {
      setBusy(false);
    }
  }

  const latest = decisions?.[0];
  const pending = latest?.status === 'PENDING' ? latest : null;
  const clientApproved = latest?.status === 'APPROVED' ? latest : null;
  const clientRejected = latest?.status === 'REJECTED' ? latest : null;
  const approvedStage = stage === 'APPROVED' || stage === 'CONVERTED';
  // Locked once the client decides (29 Nov 2026, item 8); Setjeka can
  // reopen the latest decision while the opportunity isn't yet Approved.
  const reopen = (d: Decision) => (
    <ReopenDecision subject="INVESTMENT_DECISION" subjectId={d.id} decided={d.status !== 'PENDING' && !approvedStage} onReopened={() => { setTick((t) => t + 1); onChanged(); }} />
  );
  const canSend = !pending && !clientApproved && ['IDENTIFIED', 'UNDER_EVALUATION', 'ON_HOLD'].includes(stage);
  const signed = (d: Decision) =>
    d.approvalRecordId && (
      <button type="button" onClick={() => openSignedPath(`/opportunities/${opportunityId}/signed/${d.approvalRecordId}`, accessToken)} className="inline-flex items-center gap-1 font-medium text-emerald-700 hover:underline dark:text-emerald-400">
        <FileSignature size={12} /> Signed copy
      </button>
    );

  return (
    <div className={cardClass}>
      <h2 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
        <Gavel size={14} />
        Investment decision <span className="font-normal text-slate-400">· the client signs</span>
      </h2>
      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
        Send it to the client once the client, the need and a preferred business case are on file. The client decides and signs it in their portal: approved, approved with comments, rejected or
        rejected with comments. Once they approve, move the opportunity to Approved, then Move to Inception creates the project.
      </p>
      {error && <p className="mt-2 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">{error}</p>}

      {pending && (
        <div className="mt-3 rounded-lg border border-blue-200 bg-blue-50/60 p-3 dark:border-blue-900 dark:bg-blue-950/40">
          <p className="text-sm text-slate-800 dark:text-slate-100">
            Waiting for the client&apos;s sign-off — sent by {pending.requestedBy.fullName} on {formatDate(pending.createdAt)}
          </p>
          {pending.requestComment && <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">“{pending.requestComment}”</p>}
          {pending.snapshot && <SnapshotSummary snapshot={pending.snapshot} />}
          <p className="mt-2 text-xs text-slate-500">It is in their portal under My developments, and in their Approvals.</p>
        </div>
      )}

      {clientApproved && (
        <div className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50/60 p-3 dark:border-emerald-900 dark:bg-emerald-950/40">
          <p className="flex items-center gap-1.5 text-sm font-medium text-emerald-800 dark:text-emerald-200">
            <CheckCircle2 size={15} /> The client: {outcomeLabel(clientApproved).toLowerCase()}
          </p>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
            Signed by {clientApproved.decidedBy?.fullName} on {clientApproved.decidedAt && formatDate(clientApproved.decidedAt)}. {signed(clientApproved)}
          </p>
          {clientApproved.decisionComment && <p className="mt-1 text-xs text-slate-700 dark:text-slate-200">“{clientApproved.decisionComment}”</p>}
          {reopen(clientApproved)}
          {approvedStage ? (
            <p className="mt-2 text-xs text-emerald-800 dark:text-emerald-300">{stage === 'CONVERTED' ? 'Approved and converted into a project.' : 'Approved. Next: Move to Inception creates the project.'}</p>
          ) : (
            <button type="button" disabled={busy} onClick={moveToApproved} className={`${primaryButton} mt-3`}>
              {busy ? 'Moving…' : 'Move to Approved'}
            </button>
          )}
        </div>
      )}

      {clientRejected && (
        <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50/60 p-3 dark:border-amber-900 dark:bg-amber-950/40">
          <p className="flex items-center gap-1.5 text-sm font-medium text-amber-800 dark:text-amber-200">
            <XCircle size={15} /> The client: {outcomeLabel(clientRejected).toLowerCase()}
          </p>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
            Signed by {clientRejected.decidedBy?.fullName} on {clientRejected.decidedAt && formatDate(clientRejected.decidedAt)}. {signed(clientRejected)}
          </p>
          {clientRejected.decisionComment && <p className="mt-1 text-xs text-slate-700 dark:text-slate-200">“{clientRejected.decisionComment}”</p>}
          {reopen(clientRejected)}
          <p className="mt-2 text-xs text-slate-500">Rework the case and send it again, or move the opportunity to On hold or Rejected.</p>
        </div>
      )}

      {canSend && (
        <div className="mt-3 flex flex-wrap gap-2">
          <input aria-label="Note to the client" className={`${inputClass} h-8 min-w-[200px] flex-1 text-xs`} placeholder="Note to the client (optional)" value={comment} onChange={(e) => setComment(e.target.value)} />
          <button type="button" disabled={busy} onClick={send} className={primaryButton}>
            {busy ? 'Sending…' : clientRejected ? 'Send to the client again' : 'Send to the client for sign-off'}
          </button>
        </div>
      )}

      {decisions && decisions.length > 1 && (
        <ul className="mt-3 space-y-1.5 border-t border-slate-100 pt-3 dark:border-slate-800">
          {decisions.slice(1).map((d) => (
            <li key={d.id} className="text-xs text-slate-600 dark:text-slate-300">
              <span className="text-slate-400">{formatDate(d.createdAt)}</span> — {d.status === 'PENDING' ? 'waiting' : outcomeLabel(d)}
              {d.decidedBy && ` by ${d.decidedBy.fullName}`}
              {d.decisionComment && ` — ${d.decisionComment}`} {signed(d)}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function SnapshotSummary({ snapshot }: { snapshot: NonNullable<Decision['snapshot']> }) {
  const r = snapshot.businessCase?.result;
  const granted = snapshot.landRights?.filter((l) => l.status === 'APPROVED').length ?? 0;
  return (
    <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-xs sm:grid-cols-3">
      <div>
        <dt className="text-slate-400">Client</dt>
        <dd className="text-slate-700 dark:text-slate-200">
          {snapshot.client ?? '—'} {snapshot.visionConfirmedAt ? '· vision confirmed' : '· vision not confirmed'}
        </dd>
      </div>
      {r && (
        <>
          <div>
            <dt className="text-slate-400">Business case ({snapshot.businessCase!.name})</dt>
            <dd className="text-slate-700 dark:text-slate-200">
              Cost {formatMoney(r.totalDevelopmentCost, snapshot.currency)} · value {formatMoney(r.grossDevelopmentValue, snapshot.currency)}
            </dd>
          </div>
          <div>
            <dt className="text-slate-400">Return</dt>
            <dd className={r.viable ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-600'}>
              {r.profitOnCostPct?.toFixed(1)}% on cost{r.yieldOnCostPct !== null ? ` · ${r.yieldOnCostPct.toFixed(1)}% yield` : ''}
            </dd>
          </div>
        </>
      )}
      <div>
        <dt className="text-slate-400">Site</dt>
        <dd className="text-slate-700 dark:text-slate-200">{snapshot.site ? `${snapshot.site.name} · ${acquisitionLabel(snapshot.site.acquisitionStatus)}` : 'None selected'}</dd>
      </div>
      <div>
        <dt className="text-slate-400">Land rights</dt>
        <dd className="text-slate-700 dark:text-slate-200">
          {granted} of {snapshot.landRights?.length ?? 0} granted
        </dd>
      </div>
      <div>
        <dt className="text-slate-400">Research · consultants</dt>
        <dd className="text-slate-700 dark:text-slate-200">
          {snapshot.marketResearch?.length ?? 0} report(s) · {snapshot.consultants?.length ?? 0} appointed
        </dd>
      </div>
    </dl>
  );
}
