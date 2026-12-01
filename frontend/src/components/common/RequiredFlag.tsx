'use client';

import { useState } from 'react';
import { useAuth } from '@/lib/auth-context';
import { ApiError } from '@/lib/api-client';

/** "Required" or "Nice to have" on a stage checklist item (29 Nov 2026
 * review, item 15). Setjeka's staff click it to switch; the setting applies
 * to every project, and required items must be ticked before the stage
 * moves on. Everyone else just sees it. */
export function RequiredFlag({ stage, roleKey, code, required, onChanged }: { stage: string; roleKey: string; code: string; required: boolean; onChanged?: () => void }) {
  const { user, authedFetch } = useAuth();
  const setjeka = user?.role === 'ADMIN' || user?.accountType === 'INTERNAL';
  const [busy, setBusy] = useState(false);
  const label = required ? 'Required' : 'Nice to have';
  const tone = required ? 'border-amber-300 bg-amber-50 text-amber-700 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-300' : 'border-slate-200 bg-white text-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400';
  if (!setjeka) return <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] ${tone}`}>{label}</span>;
  return (
    <button
      type="button"
      disabled={busy}
      data-testid={`flag-${roleKey}-${code}`}
      title={`${label}: click to mark it ${required ? 'nice to have' : 'required'} on every project`}
      onClick={async (e) => {
        e.stopPropagation();
        setBusy(true);
        try {
          await authedFetch('/checklist-settings', { method: 'PUT', body: { stage, roleKey, code, required: !required } });
          onChanged?.();
        } catch (err) {
          alert(err instanceof ApiError ? err.message : 'Could not change it.');
        } finally {
          setBusy(false);
        }
      }}
      className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] hover:opacity-80 disabled:opacity-50 ${tone}`}
    >
      {label}
    </button>
  );
}
