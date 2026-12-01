'use client';

import { useCallback, useEffect, useState } from 'react';
import { Scale } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { ApiError } from '@/lib/api-client';
import { formatDate, formatDateTime } from '@/lib/dates';
import { AuthedImage } from './AuthedImage';
import type { SitePhoto } from '@/lib/sitePhotos';

interface Dispute {
  id: string;
  statement: string;
  status: 'OPEN' | 'RESOLVED';
  raisedByName: string;
  createdAt: string;
  resolution: string | null;
  resolvedByName: string | null;
  resolvedAt: string | null;
  evidence: { id: string; caption: string | null; takenAt: string; uploadedBy: { fullName: string } }[];
}

/** Disputing an outside party's upload, on the upload (29 Nov 2026 review,
 * item 11), with Setjeka's own photos as evidence. Setjeka raises and closes
 * it; the uploader sees it and the evidence attached. */
export function PhotoDisputes({ projectId, photo }: { projectId: string; photo: SitePhoto }) {
  const { authedFetch, user } = useAuth();
  const setjeka = user?.role === 'ADMIN' || user?.accountType === 'INTERNAL';
  const base = `/projects/${projectId}/site-photos/${photo.id}/disputes`;
  const [rows, setRows] = useState<Dispute[] | null>(null);
  const [writing, setWriting] = useState(false);
  const [statement, setStatement] = useState('');
  const [ours, setOurs] = useState<SitePhoto[] | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    authedFetch<Dispute[]>(base)
      .then(setRows)
      .catch(() => setRows([]));
  }, [authedFetch, base]);
  useEffect(load, [load]);

  useEffect(() => {
    if (!writing || ours) return;
    authedFetch<SitePhoto[]>(`/projects/${projectId}/site-photos?source=setjeka`)
      .then(setOurs)
      .catch(() => setOurs([]));
  }, [writing, ours, authedFetch, projectId]);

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

  if (photo.bySetjeka) return null;
  if (!setjeka && !rows?.length) return null;
  return (
    <div className="mt-5 border-t border-slate-100 pt-4 dark:border-slate-800" data-testid="photo-disputes">
      <h3 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
        <Scale size={14} /> Disputes
      </h3>
      {error && <p className="mt-2 rounded-md bg-red-50 px-2 py-1 text-xs text-red-700 dark:bg-red-950 dark:text-red-300">{error}</p>}
      {rows?.map((d) => (
        <div key={d.id} className={`mt-2 rounded-lg border p-2.5 text-sm ${d.status === 'OPEN' ? 'border-red-200 bg-red-50/60 dark:border-red-900 dark:bg-red-950/30' : 'border-slate-200 dark:border-slate-700'}`}>
          <p className="text-slate-800 dark:text-slate-100">{d.statement}</p>
          <p className="mt-0.5 text-xs text-slate-500">
            Disputed by {d.raisedByName} (Setjeka), {formatDateTime(d.createdAt)} · {d.status === 'OPEN' ? 'open' : 'resolved'}
          </p>
          {d.evidence.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {d.evidence.map((e) => (
                <figure key={e.id} className="w-20">
                  <AuthedImage path={`/projects/${projectId}/site-photos/${e.id}/file?size=thumb`} alt={e.caption ?? "Setjeka's photo"} className="h-16 w-20 rounded object-cover" />
                  <figcaption className="truncate text-[10px] text-slate-500">{formatDate(e.takenAt)}</figcaption>
                </figure>
              ))}
            </div>
          )}
          {d.status === 'RESOLVED' && (
            <p className="mt-1 text-xs text-emerald-700 dark:text-emerald-400">
              Resolved by {d.resolvedByName}{d.resolvedAt ? ` on ${formatDate(d.resolvedAt)}` : ''}: {d.resolution}
            </p>
          )}
          {setjeka && d.status === 'OPEN' && (
            <button
              type="button"
              disabled={busy}
              className="mt-1 text-xs font-medium text-emerald-700 hover:underline dark:text-emerald-400"
              onClick={() => {
                const resolution = prompt('How was it resolved?');
                if (resolution) void run(() => authedFetch(`${base}/${d.id}/resolve`, { method: 'POST', body: { resolution } }));
              }}
            >
              Close the dispute…
            </button>
          )}
        </div>
      ))}
      {setjeka && !writing && (
        <button type="button" onClick={() => setWriting(true)} className="mt-2 inline-flex items-center gap-1 rounded-md border border-red-300 px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-50 dark:border-red-800 dark:text-red-300 dark:hover:bg-red-950">
          <Scale size={12} /> Dispute this upload
        </button>
      )}
      {writing && (
        <div className="mt-2 space-y-2 rounded-lg border border-slate-200 p-2.5 dark:border-slate-700">
          <label className="block text-xs text-slate-600 dark:text-slate-300" htmlFor={`dispute-${photo.id}`}>
            What is disputed? (e.g. the 7th floor is about half done, not complete)
          </label>
          <textarea id={`dispute-${photo.id}`} rows={3} value={statement} onChange={(e) => setStatement(e.target.value)} className="w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-sm dark:border-slate-700 dark:bg-slate-900" />
          <p className="text-xs text-slate-600 dark:text-slate-300">Attach Setjeka&apos;s own photos as evidence:</p>
          {ours === null ? (
            <p className="text-xs text-slate-400">Loading…</p>
          ) : ours.length === 0 ? (
            <p className="text-xs text-slate-400">Setjeka has no photos on this project yet.</p>
          ) : (
            <div className="flex max-h-48 flex-wrap gap-1.5 overflow-y-auto" data-testid="evidence-picker">
              {ours.map((p) => {
                const on = picked.has(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    aria-pressed={on}
                    title={`${p.caption ?? 'Photo'} · ${formatDate(p.takenAt)}`}
                    onClick={() => setPicked((s) => { const n = new Set(s); if (on) n.delete(p.id); else n.add(p.id); return n; })}
                    className={`rounded ring-2 ${on ? 'ring-emerald-600' : 'ring-transparent'}`}
                  >
                    <AuthedImage path={`/projects/${projectId}/site-photos/${p.id}/file?size=thumb`} alt={p.caption ?? 'Photo'} className="h-16 w-20 rounded object-cover" />
                  </button>
                );
              })}
            </div>
          )}
          <div className="flex gap-2">
            <button
              type="button"
              disabled={busy || statement.trim().length < 5}
              onClick={async () => {
                if (await run(() => authedFetch(base, { method: 'POST', body: { statement, evidencePhotoIds: [...picked] } }))) {
                  setWriting(false);
                  setStatement('');
                  setPicked(new Set());
                }
              }}
              className="rounded-md bg-red-700 px-2.5 py-1 text-xs font-medium text-white hover:bg-red-800 disabled:opacity-50"
            >
              Raise the dispute
            </button>
            <button type="button" onClick={() => setWriting(false)} className="text-xs text-slate-500">
              Cancel
            </button>
          </div>
          <p className="text-[11px] text-slate-500">The uploader is told and sees the evidence you attach. Discuss it in the notes below.</p>
        </div>
      )}
    </div>
  );
}
