'use client';

import { useEffect, useState } from 'react';
import { ChevronDown, ChevronRight, RotateCcw } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { ApiError } from '@/lib/api-client';
import { formatDate, formatDateTime } from '@/lib/dates';

interface Change {
  field: string;
  from: unknown;
  to: unknown;
}
interface AuditLogEntry {
  id: string;
  action: string;
  module: string;
  entityType: string | null;
  entityId: string | null;
  projectId: string | null;
  createdAt: string;
  metadata: { kind?: string; changes?: Change[]; reverses?: string; reason?: string | null; title?: string; previousOutcome?: string; [k: string]: unknown } | null;
  user: { id: string; fullName: string; email: string };
  project?: { id: string; name: string } | null;
  reversedBy: { entryId: string; by: string; at: string } | null;
}
interface Detail extends AuditLogEntry {
  reversible: { ok: boolean; why: string | null };
}

interface AuditLogResponse {
  total: number;
  page: number;
  pageSize: number;
  entries: AuditLogEntry[];
}

/** "createdById" → "Created by id"; "dueDate" → "Due date". */
const fieldLabel = (f: string) => f.replace(/Id$/, '').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase());
const ISO = /^\d{4}-\d{2}-\d{2}T/;
function show(v: unknown) {
  if (v === null || v === undefined || v === '') return '—';
  if (typeof v === 'string' && ISO.test(v)) return formatDateTime(v);
  if (typeof v === 'boolean') return v ? 'Yes' : 'No';
  if (Array.isArray(v)) return v.join(', ') || '—';
  return String(v);
}

function summary(e: AuditLogEntry) {
  const m = e.metadata;
  if (m?.reverses) return 'reversed an earlier edit';
  if (m?.kind === 'REOPENED') return `reopened the client's decision "${m.title ?? ''}"`;
  const what = (e.entityType ?? e.module).toLowerCase().replace(/_/g, ' ');
  if (m?.kind === 'FIELD_EDIT' && m.changes?.length) return `edited ${what}: ${m.changes.map((c) => fieldLabel(c.field).toLowerCase()).join(', ')}`;
  return `${e.action.toLowerCase()}d on ${e.module.toLowerCase().replace(/_/g, ' ')}`;
}

/** The audit log (29 Nov 2026 review, item 9): click an entry to see what
 * changed, field by field with its value before and after, and reverse a
 * simple edit. A reversal is itself an entry. */
export function AuditLogPanel() {
  const { authedFetch } = useAuth();
  const [data, setData] = useState<AuditLogResponse | null>(null);
  const [page, setPage] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<Detail | null>(null);
  const [busy, setBusy] = useState(false);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    authedFetch<AuditLogResponse>(`/audit-log?page=${page}`)
      .then(setData)
      .catch((err) => setError(err instanceof ApiError ? err.message : 'Failed to load the audit log.'));
  }, [page, authedFetch, tick]);

  async function toggle(e: AuditLogEntry) {
    if (open?.id === e.id) return setOpen(null);
    try {
      setOpen(await authedFetch<Detail>(`/audit-log/${e.id}`));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not open the entry.');
    }
  }

  async function reverse(e: Detail) {
    const reason = prompt('Reverse this edit? The fields go back to their values before it. Reason (optional):');
    if (reason === null) return;
    setBusy(true);
    setError(null);
    try {
      await authedFetch(`/audit-log/${e.id}/reverse`, { method: 'POST', body: { reason: reason || undefined } });
      setOpen(await authedFetch<Detail>(`/audit-log/${e.id}`));
      setTick((t) => t + 1);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not reverse it.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
      <h2 className="mb-1 text-sm font-semibold text-slate-900 dark:text-slate-100">Audit log</h2>
      <p className="mb-3 text-xs text-slate-500 dark:text-slate-400">Click an entry to see what changed. A simple edit can be reversed; the reversal is recorded too.</p>

      {error && (
        <p role="alert" className="mb-3 rounded-md bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-950 dark:text-red-300">
          {error}
        </p>
      )}

      {data === null ? (
        <p className="text-sm text-slate-400">Loading…</p>
      ) : data.entries.length === 0 ? (
        <p className="text-sm text-slate-400 dark:text-slate-500">No activity recorded yet.</p>
      ) : (
        <>
          <ul className="mb-3 divide-y divide-slate-100 dark:divide-slate-800" data-testid="audit-entries">
            {data.entries.map((e) => (
              <li key={e.id} className="py-2 text-sm">
                <button type="button" onClick={() => toggle(e)} className="flex w-full items-start gap-1.5 text-left" aria-expanded={open?.id === e.id}>
                  {open?.id === e.id ? <ChevronDown size={14} className="mt-0.5 shrink-0 text-slate-400" /> : <ChevronRight size={14} className="mt-0.5 shrink-0 text-slate-400" />}
                  <span className="min-w-0 flex-1">
                    <span className="text-slate-800 dark:text-slate-100">
                      <span className="font-medium">{e.user.fullName}</span> <span className="text-slate-500 dark:text-slate-400">{summary(e)}</span>
                      {e.reversedBy && <span className="ml-1 rounded-full bg-amber-100 px-1.5 py-0.5 text-[11px] text-amber-800 dark:bg-amber-950 dark:text-amber-300">reversed</span>}
                    </span>
                    <span className="block text-xs text-slate-400 dark:text-slate-500">
                      {formatDateTime(e.createdAt)}
                      {e.project ? ` · ${e.project.name}` : ''}
                    </span>
                  </span>
                </button>
                {open?.id === e.id && (
                  <div className="ml-5 mt-2 rounded-md border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-700 dark:bg-slate-800/50" data-testid="audit-detail">
                    {open.metadata?.changes?.length ? (
                      <table className="w-full">
                        <thead>
                          <tr className="text-left text-slate-500">
                            <th className="pb-1 pr-2 font-medium">Field</th>
                            <th className="pb-1 pr-2 font-medium">Before</th>
                            <th className="pb-1 font-medium">After</th>
                          </tr>
                        </thead>
                        <tbody>
                          {open.metadata.changes.map((c) => (
                            <tr key={c.field} className="align-top">
                              <td className="py-0.5 pr-2 text-slate-600 dark:text-slate-300">{fieldLabel(c.field)}</td>
                              <td className="py-0.5 pr-2 text-red-700 line-through decoration-red-300 dark:text-red-300">{show(c.from)}</td>
                              <td className="py-0.5 text-emerald-700 dark:text-emerald-300">{show(c.to)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    ) : open.metadata ? (
                      <dl className="space-y-0.5">
                        {Object.entries(open.metadata)
                          .filter(([k]) => !['changes', 'delegate', 'recordId'].includes(k))
                          .map(([k, v]) => (
                            <div key={k} className="flex gap-2">
                              <dt className="w-32 shrink-0 text-slate-500">{fieldLabel(k)}</dt>
                              <dd className="text-slate-700 dark:text-slate-200">{show(v)}</dd>
                            </div>
                          ))}
                      </dl>
                    ) : (
                      <p className="text-slate-500">No detail was recorded for this entry (recorded before 1 Dec 2026, or an action rather than an edit).</p>
                    )}
                    {open.metadata?.reason && <p className="mt-2 text-slate-600 dark:text-slate-300">Reason: {String(open.metadata.reason)}</p>}
                    {open.reversedBy ? (
                      <p className="mt-2 text-amber-800 dark:text-amber-300">
                        Reversed by {open.reversedBy.by} on {formatDate(open.reversedBy.at)}.
                      </p>
                    ) : open.reversible.ok ? (
                      <div className="mt-2">
                        {open.reversible.why && <p className="mb-1 text-slate-500">{open.reversible.why}</p>}
                        <button type="button" disabled={busy} onClick={() => reverse(open)} className="inline-flex items-center gap-1 rounded-md bg-amber-600 px-2.5 py-1 font-medium text-white hover:bg-amber-700 disabled:opacity-50">
                          <RotateCcw size={12} /> Reverse this edit
                        </button>
                      </div>
                    ) : (
                      open.metadata?.kind === 'FIELD_EDIT' && open.reversible.why && <p className="mt-2 text-slate-500">Can&apos;t be reversed: {open.reversible.why}.</p>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
          <div className="flex items-center justify-between text-xs text-slate-400 dark:text-slate-500">
            <span>
              Page {data.page} of {Math.max(1, Math.ceil(data.total / data.pageSize))} ({data.total} total)
            </span>
            <div className="flex gap-2">
              <button
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="rounded border border-slate-200 px-2 py-1 disabled:opacity-40 dark:border-slate-700"
              >
                Previous
              </button>
              <button
                disabled={data.page * data.pageSize >= data.total}
                onClick={() => setPage((p) => p + 1)}
                className="rounded border border-slate-200 px-2 py-1 disabled:opacity-40 dark:border-slate-700"
              >
                Next
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
