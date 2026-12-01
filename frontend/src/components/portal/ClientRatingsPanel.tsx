'use client';

import { useCallback, useEffect, useState } from 'react';
import { Star } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { ApiError } from '@/lib/api-client';
import { cardClass, primaryButton } from '@/lib/stage0';
import { StarRating } from '@/components/ui/StarRating';
import { formatDate } from '@/lib/dates';

interface Firm {
  appointmentId: string;
  role: string;
  firm: string;
  yourRating: { stars: number; comment: string | null; createdAt: string } | null;
}

/** At the end of the project the client rates each firm, 1 to 5 with a
 * comment (29 Nov 2026 review, item 21). Setjeka adds its own rating after;
 * both count in the firm's track record. Once given, it can't be changed. */
export function ClientRatingsPanel({ projectId }: { projectId: string }) {
  const { authedFetch } = useAuth();
  const [data, setData] = useState<{ open: boolean; firms: Firm[] } | null>(null);
  const [draft, setDraft] = useState<Record<string, { stars: number; comment: string }>>({});
  const [error, setError] = useState<string | null>(null);
  const base = `/client-portal/projects/${projectId}/ratings`;

  const load = useCallback(() => {
    authedFetch<{ open: boolean; firms: Firm[] }>(base)
      .then(setData)
      .catch(() => setData(null));
  }, [authedFetch, base]);
  useEffect(load, [load]);

  if (!data || !data.open || !data.firms.length) return null;
  return (
    <section id="ratings" className={`${cardClass} scroll-mt-20`} data-testid="client-ratings">
      <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-slate-100">
        <Star size={18} className="text-amber-500" /> Rate the firms on this project
      </h2>
      <p className="mt-1 text-xs text-slate-500">How did each firm do, from 1 (poor) to 5 (very good)? Setjeka adds its own rating after yours. A rating can&apos;t be changed once given.</p>
      {error && <p className="mt-2 rounded-md bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-950 dark:text-red-300">{error}</p>}
      <ul className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
        {data.firms.map((f) => {
          const d = draft[f.appointmentId] ?? { stars: 0, comment: '' };
          return (
            <li key={f.appointmentId} className="py-3">
              <p className="text-sm font-medium text-slate-800 dark:text-slate-100">
                {f.firm} <span className="font-normal text-slate-500">· {f.role.replace(/_/g, ' ').toLowerCase()}</span>
              </p>
              {f.yourRating ? (
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                  You rated {f.yourRating.stars}/5 on {formatDate(f.yourRating.createdAt)}
                  {f.yourRating.comment ? `: "${f.yourRating.comment}"` : ''}
                </p>
              ) : (
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <StarRating value={d.stars} onChange={(stars: number) => setDraft({ ...draft, [f.appointmentId]: { ...d, stars } })} />
                  <input aria-label={`Comment on ${f.firm}`} className="h-8 min-w-[200px] flex-1 rounded-md border border-slate-300 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-900" placeholder="A comment (optional)" value={d.comment} onChange={(e) => setDraft({ ...draft, [f.appointmentId]: { ...d, comment: e.target.value } })} />
                  <button
                    type="button"
                    disabled={!d.stars}
                    className={primaryButton}
                    onClick={async () => {
                      setError(null);
                      try {
                        await authedFetch(base, { method: 'POST', body: { appointmentId: f.appointmentId, stars: d.stars, comment: d.comment || undefined } });
                        load();
                      } catch (e) {
                        setError(e instanceof ApiError ? e.message : 'Could not save your rating.');
                      }
                    }}
                  >
                    Submit rating
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
