'use client';

import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/lib/auth-context';
import { ApiError } from '@/lib/api-client';
import { formatDateTime } from '@/lib/dates';
import { inputClass, secondaryButton } from '@/lib/stage0';

interface Note {
  id: string;
  body: string;
  createdAt: string;
  author: { fullName: string };
}

/** Notes on a company invoice or expense (every record has its notes). */
export function FinanceNotes({ kind, id }: { kind: 'invoice' | 'expense'; id: string }) {
  const { authedFetch } = useAuth();
  const [notes, setNotes] = useState<Note[] | null>(null);
  const [body, setBody] = useState('');
  const [error, setError] = useState<string | null>(null);
  const base = `/finance/notes/${kind}/${id}`;
  const load = useCallback(() => {
    authedFetch<Note[]>(base)
      .then(setNotes)
      .catch(() => setNotes([]));
  }, [authedFetch, base]);
  useEffect(load, [load]);

  async function add() {
    setError(null);
    try {
      await authedFetch(base, { method: 'POST', body: { body } });
      setBody('');
      load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not save the note.');
    }
  }

  return (
    <div className="space-y-2 rounded-md bg-slate-50 p-3 dark:bg-slate-900/60">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Notes</p>
      {notes?.length === 0 && <p className="text-xs text-slate-500">No notes yet.</p>}
      <ul className="space-y-1.5">
        {notes?.map((n) => (
          <li key={n.id} className="text-sm">
            <span className="text-xs text-slate-500">
              {n.author.fullName} · {formatDateTime(n.createdAt)}
            </span>
            <p className="whitespace-pre-wrap text-slate-800 dark:text-slate-200">{n.body}</p>
          </li>
        ))}
      </ul>
      <div className="flex gap-2">
        <input className={inputClass} aria-label="Add a note" placeholder="Add a note" value={body} onChange={(e) => setBody(e.target.value)} />
        <button type="button" className={secondaryButton} disabled={!body.trim()} onClick={() => void add()}>
          Add
        </button>
      </div>
      {error && <p className="text-xs text-red-700 dark:text-red-400">{error}</p>}
    </div>
  );
}
