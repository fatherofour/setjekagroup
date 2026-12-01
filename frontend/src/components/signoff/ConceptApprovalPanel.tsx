'use client';

import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Clock, PenTool, XCircle } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { ApiError } from '@/lib/api-client';
import { cardClass, inputClass, primaryButton, secondaryButton } from '@/lib/stage0';
import { formatDate } from '@/lib/dates';
import { DecisionDialog } from './DecisionDialog';
import { SignedCopies } from './SignedCopies';
import { ReopenDecision } from './ReopenDecision';

interface Concept {
  id: string;
  summary: string;
  requestComment: string | null;
  documentIds: string[];
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'WITHDRAWN';
  outcome: string | null;
  decisionComment: string | null;
  decidedAt: string | null;
  createdAt: string;
  requestedBy: { fullName: string };
  decidedBy: { fullName: string } | null;
}
const OUTCOME: Record<string, string> = { APPROVED: 'Approved', APPROVED_WITH_COMMENTS: 'Approved with comments', REJECTED: 'Rejected', REJECTED_WITH_COMMENTS: 'Rejected with comments' };

/** The client's approval of the concept design (29 Nov 2026 review, item
 * 18), before the project moves from Concept to Design. Setjeka sends it
 * with the concept drawings; the client decides and signs it, like the
 * investment decision. `asClient` is the portal's view. */
export function ConceptApprovalPanel({ projectId, stage, asClient = false }: { projectId: string; stage: string; asClient?: boolean }) {
  const { authedFetch, user } = useAuth();
  const setjeka = !asClient && (user?.role === 'ADMIN' || user?.accountType === 'INTERNAL');
  const [rows, setRows] = useState<Concept[] | null>(null);
  const [docs, setDocs] = useState<{ id: string; name: string }[]>([]);
  const [summary, setSummary] = useState('');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [deciding, setDeciding] = useState<Concept | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const base = `/projects/${projectId}/concept-approvals`;

  const load = useCallback(() => {
    authedFetch<Concept[]>(base)
      .then(setRows)
      .catch(() => setRows([]));
  }, [authedFetch, base]);
  useEffect(load, [load]);
  useEffect(() => {
    if (!setjeka) return;
    authedFetch<{ id: string; name: string }[]>(`/projects/${projectId}/documents`)
      .then((d) => setDocs(Array.isArray(d) ? d : []))
      .catch(() => setDocs([]));
  }, [authedFetch, projectId, setjeka]);

  const latest = rows?.find((r) => r.status !== 'WITHDRAWN') ?? null;
  const pending = latest?.status === 'PENDING' ? latest : null;
  const relevant = ['INCEPTION', 'CONCEPT'].includes(stage) || (rows?.length ?? 0) > 0;
  if (!rows || !relevant || (asClient && !rows.length)) return null;

  async function send() {
    setBusy(true);
    setError(null);
    try {
      await authedFetch(base, { method: 'POST', body: { summary, documentIds: [...picked] } });
      setSummary('');
      setPicked(new Set());
      load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not send it.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div id="concept" className={`${cardClass} scroll-mt-20 ${asClient && pending ? 'ring-2 ring-amber-300 dark:ring-amber-800' : ''}`} data-testid="concept-approval">
      <h2 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
        <PenTool size={14} /> Concept design approval <span className="font-normal text-slate-400">· the client signs</span>
      </h2>
      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
        {asClient ? 'Setjeka asks you to approve the concept design before the design is developed.' : 'The client approves the concept design (approved, with comments, or rejected) before the project moves from Concept to Design.'}
      </p>
      {error && <p className="mt-2 rounded-md bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-950 dark:text-red-300">{error}</p>}

      {latest && (
        <div className={`mt-3 rounded-lg border p-3 text-sm ${latest.status === 'APPROVED' ? 'border-emerald-200 bg-emerald-50/60 dark:border-emerald-900 dark:bg-emerald-950/30' : latest.status === 'REJECTED' ? 'border-amber-200 bg-amber-50/60 dark:border-amber-900 dark:bg-amber-950/30' : 'border-blue-200 bg-blue-50/60 dark:border-blue-900 dark:bg-blue-950/30'}`}>
          <p className="flex items-center gap-1.5 font-medium text-slate-800 dark:text-slate-100">
            {latest.status === 'APPROVED' ? <CheckCircle2 size={15} className="text-emerald-600" /> : latest.status === 'REJECTED' ? <XCircle size={15} className="text-amber-600" /> : <Clock size={15} className="text-blue-600" />}
            {latest.status === 'PENDING' ? (asClient ? 'Your decision is needed' : "Waiting for the client's sign-off") : `The client: ${OUTCOME[latest.outcome ?? ''] ?? latest.status.toLowerCase()}`}
          </p>
          <p className="mt-1 whitespace-pre-line text-slate-700 dark:text-slate-200">{latest.summary}</p>
          <p className="mt-1 text-xs text-slate-500">
            Sent by {latest.requestedBy.fullName} on {formatDate(latest.createdAt)}
            {latest.documentIds.length ? ` · ${latest.documentIds.length} drawing(s) shared under Documents` : ''}
            {latest.decidedBy && ` · signed by ${latest.decidedBy.fullName} on ${formatDate(latest.decidedAt)}`}
          </p>
          {latest.decisionComment && <p className="mt-1 text-xs text-slate-700 dark:text-slate-200">&ldquo;{latest.decisionComment}&rdquo;</p>}
          {latest.status !== 'PENDING' && <SignedCopies projectId={projectId} subjectId={latest.id} compact />}
          {!asClient && <ReopenDecision subject="CONCEPT_APPROVAL" subjectId={latest.id} decided={latest.status === 'APPROVED' || latest.status === 'REJECTED'} onReopened={load} />}
          {asClient && pending && (
            <button type="button" onClick={() => setDeciding(pending)} className={`${primaryButton} mt-3`}>
              Decide and sign
            </button>
          )}
          {setjeka && pending && (
            <button type="button" disabled={busy} onClick={() => authedFetch(`${base}/${pending.id}/withdraw`, { method: 'POST' }).then(load)} className={`${secondaryButton} mt-3`}>
              Withdraw
            </button>
          )}
        </div>
      )}

      {setjeka && !pending && latest?.status !== 'APPROVED' && (
        <div className="mt-3 space-y-2">
          <textarea aria-label="The concept, for the client" rows={3} className={`${inputClass} h-auto py-2`} placeholder="Describe the concept for the client (e.g. a 120-room hotel over 8 floors, a pool deck on the podium…)" value={summary} onChange={(e) => setSummary(e.target.value)} />
          {docs.length > 0 && (
            <div>
              <p className="text-xs text-slate-500">Concept drawings to send (shared with the client):</p>
              <div className="mt-1 flex max-h-32 flex-wrap gap-1.5 overflow-y-auto">
                {docs.map((d) => (
                  <label key={d.id} className="flex items-center gap-1 rounded-full border border-slate-200 px-2 py-0.5 text-xs dark:border-slate-700">
                    <input type="checkbox" checked={picked.has(d.id)} onChange={() => setPicked((s) => { const n = new Set(s); if (n.has(d.id)) n.delete(d.id); else n.add(d.id); return n; })} className="h-3 w-3 accent-emerald-700" />
                    {d.name}
                  </label>
                ))}
              </div>
            </div>
          )}
          <button type="button" disabled={busy || summary.trim().length < 3} onClick={send} className={primaryButton}>
            {latest?.status === 'REJECTED' ? 'Send to the client again' : 'Send to the client for approval'}
          </button>
        </div>
      )}

      {deciding && (
        <DecisionDialog
          projectId={projectId}
          title="Concept design"
          context={deciding.summary.slice(0, 120)}
          endpoint={`${base}/${deciding.id}/decide`}
          method="POST"
          subjectId={deciding.id}
          onClose={() => setDeciding(null)}
          onDecided={() => load()}
        />
      )}
    </div>
  );
}
