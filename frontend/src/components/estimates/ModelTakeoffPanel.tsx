'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Box, FileUp, Trash2 } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { ApiError } from '@/lib/api-client';
import { Select } from '@/components/ui/Select';
import { cardClass, inputClass, primaryButton, secondaryButton } from '@/lib/stage0';
import { TAKEOFF_BASIS_LABEL, formatQty, type TakeoffBasis, type WorkItem } from '@/lib/commercial';
import { SearchPicker } from '@/components/costs/SearchPicker';
import { formatDate } from '@/lib/dates';
import { ProgressButton, type Progress } from '@/components/ui/ProgressButton';

interface Suggestion {
  id: string;
  code: string;
  name: string;
  unit: string;
  takeoffBasis: TakeoffBasis | null;
  alreadyAdded: boolean;
}

interface TakeoffItem {
  type: string;
  material: string;
  count: number;
  area_m2: number;
  volume_m3: number;
  length_m: number;
  weight_kg: number;
  thickness_mm?: number | null;
  /** A quantity worked out from the element (finishes, formwork...). */
  derived?: string | null;
  note?: string | null;
  ref: string;
  suggestedBasis: TakeoffBasis;
  /** The work item this type was matched to last time (28 Nov 2026). */
  remembered?: { workItemId: string; basis: TakeoffBasis; factor: number } | null;
  suggestions: Suggestion[];
}

interface MeasureMeta {
  standard: string;
  rules: { wallVoidMaxM2: number; finishVoidMaxM2: number; formworkSeparate: boolean; steelUnit: 't' | 'kg' };
  lengthUnit: 'mm' | 'm';
  rows: number;
  placed: number;
  measured: number;
  unmeasured: { category: string; type: string; count: number }[];
  excluded: { category: string; count: number; reason: string }[];
  openingsAddedBack: { wall: string; count: number; area_m2: number }[];
}

// Allowances for work the model doesn't hold: a share of the measured works,
// as a starting point for the QS (28 Nov 2026).
const ALLOWANCES = [
  { key: 'foundations', label: 'Foundations and substructure', pct: 8, costCode: '03' },
  { key: 'electrical', label: 'Electrical installation', pct: 10, costCode: '10' },
  { key: 'plumbing', label: 'Plumbing and drainage pipework', pct: 6, costCode: '09' },
  { key: 'mechanical', label: 'Mechanical installation (air conditioning, ventilation)', pct: 8, costCode: '11' },
  { key: 'external', label: 'External works (paving, drainage, landscaping)', pct: 7, costCode: '12' },
];
const STANDARD_SHORT: Record<string, string> = { ASAQS: 'ASAQS', NIQS: 'NIQS BESMM4' };

interface Takeoff {
  id: string;
  fileName: string;
  format: string;
  totalElements: number;
  createdAt: string;
  standard: string | null;
  meta: MeasureMeta | null;
  canRemeasure: boolean;
  groups: { category: string; cls: string | null; totals: { count: number; area_m2: number; volume_m3: number; length_m: number; weight_kg?: number }; items: TakeoffItem[] }[];
}

interface TakeoffSummary {
  id: string;
  fileName: string;
  format: string;
  totalElements: number;
  createdAt: string;
  createdBy: { fullName: string };
}

interface RowChoice {
  include: boolean;
  workItemId: string | null;
  basis: TakeoffBasis;
  factor: string;
}

interface ConverterStatus {
  reachable: boolean;
  error: string | null;
  timings?: { format: string; bytes: number; ms: number }[];
}

/** How long the converter should take on this file, from how long earlier
 * files took (per MB, same format first), or a rough rule until there are
 * some: Revit is the slowest to export. */
function expectedMs(file: File, timings: ConverterStatus['timings']) {
  const ext = (file.name.split('.').pop() ?? '').toLowerCase();
  const mb = Math.max(file.size / 1048576, 0.5);
  const rate = (rows: NonNullable<ConverterStatus['timings']>) => {
    const r = rows.map((t) => t.ms / Math.max(t.bytes / 1048576, 0.5)).sort((a, b) => a - b);
    return r.length ? r[Math.floor(r.length / 2)] : null;
  };
  const same = rate((timings ?? []).filter((t) => t.format === ext));
  const any = rate(timings ?? []);
  const rough = ext === 'rvt' || ext === 'rfa' ? 4000 : ext === 'dxf' ? 400 : 1500;
  return Math.max(4000, 3000 + mb * (same ?? any ?? rough));
}

const QTY: Record<TakeoffBasis, keyof Pick<TakeoffItem, 'area_m2' | 'volume_m3' | 'length_m' | 'count' | 'weight_kg'>> = { AREA: 'area_m2', VOLUME: 'volume_m3', LENGTH: 'length_m', COUNT: 'count', WEIGHT: 'weight_kg' };
const BASIS_OPTIONS = (Object.keys(TAKEOFF_BASIS_LABEL) as TakeoffBasis[]).map((b) => ({ value: b, label: TAKEOFF_BASIS_LABEL[b] }));

/** Cost a BIM or CAD model: the converter measures every element group
 * (walls, slabs, columns…) and each group is priced as a work item, so the
 * build-ups multiply out into blocks, cement and labour automatically. */
export function ModelTakeoffPanel({
  estimateId,
  takeoffs,
  readOnly,
  onChanged,
  standard,
  currency,
  measuredWorks,
  hasAllowances,
}: {
  estimateId: string;
  takeoffs: TakeoffSummary[];
  readOnly: boolean;
  onChanged: () => void;
  standard: { id: string; short: string };
  currency: string;
  measuredWorks: number;
  hasAllowances: boolean;
}) {
  const [allowances, setAllowances] = useState<Record<string, { on: boolean; pct: string }>>(() => Object.fromEntries(ALLOWANCES.map((a) => [a.key, { on: false, pct: String(a.pct) }])));
  const [showLeftOut, setShowLeftOut] = useState(false);
  const { authedFetch } = useAuth();
  const fileRef = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState<ConverterStatus | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [workItems, setWorkItems] = useState<WorkItem[]>([]);
  const [open, setOpen] = useState<Takeoff | null>(null);
  const [choices, setChoices] = useState<Record<string, RowChoice>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    authedFetch<ConverterStatus>('/estimates/converter-status').then(setStatus).catch(() => setStatus({ reachable: false, error: 'Could not check the converter' }));
    authedFetch<WorkItem[]>('/work-items').then(setWorkItems).catch(() => {});
  }, [authedFetch]);

  const workItemOptions = useMemo(() => workItems.map((w) => ({ id: w.id, label: `${w.name} (${w.unit})`, hint: w.code })), [workItems]);

  function openTakeoff(t: Takeoff) {
    setOpen(t);
    const next: Record<string, RowChoice> = {};
    for (const g of t.groups) {
      for (const it of g.items) {
        // Last time's match first (remembered), then the best suggestion.
        const already = it.suggestions.find((x) => x.alreadyAdded) ?? null;
        const r = it.remembered && !it.suggestions.find((x) => x.id === it.remembered!.workItemId)?.alreadyAdded ? it.remembered : null;
        const s = r ? null : (it.suggestions.find((x) => !x.alreadyAdded) ?? null);
        const furniture = g.cls === 'FURNITURE';
        next[it.ref] = already
          ? { include: false, workItemId: already.id, basis: it.remembered?.basis ?? it.suggestedBasis ?? already.takeoffBasis ?? 'COUNT', factor: String(it.remembered?.factor ?? 1) }
          : r
          ? { include: true, workItemId: r.workItemId, basis: r.basis, factor: String(r.factor) }
          : { include: Boolean(s) && !furniture, workItemId: s?.id ?? null, basis: it.suggestedBasis ?? s?.takeoffBasis ?? 'COUNT', factor: '1' };
      }
    }
    setChoices(next);
  }

  async function load(id: string) {
    setError(null);
    try {
      openTakeoff(await authedFetch<Takeoff>(`/estimates/${estimateId}/takeoffs/${id}`));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to open the takeoff.');
    }
  }

  /** Three steps on the button (27 Nov): uploading (0-30%, the bytes sent,
   * exact), the converter reading the model (30-95%, timed from earlier
   * files, since the converter can't say how far it has got), then
   * measuring the quantities (95-100%). */
  async function upload(file: File) {
    setBusy('upload');
    setError(null);
    setMessage(null);
    const size = `${(file.size / 1048576).toFixed(1)} MB`;
    setProgress({ phase: 'Uploading', percent: 0, step: [1, 3], detail: `${file.name} · ${size}` });
    let timer: ReturnType<typeof setInterval> | undefined;
    const startReading = () => {
      if (timer) return;
      const t0 = Date.now();
      const expected = expectedMs(file, status?.timings);
      timer = setInterval(() => {
        // Eases towards 95% and slows as it nears it, so a slow model never
        // shows 100% before it is done.
        const f = 1 - Math.exp(-(Date.now() - t0) / (expected / 2.2));
        setProgress({ phase: 'Reading the model', percent: 30 + 65 * f, step: [2, 3], estimate: true, detail: `${file.name} · about ${Math.max(1, Math.round((expected - (Date.now() - t0)) / 1000))} s left` });
      }, 400);
    };
    try {
      const fd = new FormData();
      fd.append('file', file);
      const t = await authedFetch<Takeoff>(`/estimates/${estimateId}/takeoffs`, {
        method: 'POST',
        formData: fd,
        onUploadProgress: (f) => {
          if (f >= 1) startReading();
          else setProgress({ phase: 'Uploading', percent: 30 * f, step: [1, 3], detail: `${file.name} · ${size}` });
        },
      });
      if (timer) clearInterval(timer);
      setProgress({ phase: 'Measuring the quantities', percent: 98, step: [3, 3], detail: file.name });
      openTakeoff(t);
      onChanged();
      const groups = t.groups.length;
      setProgress({ phase: 'Done', percent: 100, tone: 'done', detail: `${t.totalElements.toLocaleString('en-GB')} elements in ${groups} categor${groups === 1 ? 'y' : 'ies'}` });
      setTimeout(() => setProgress(null), 4000);
    } catch (err) {
      if (timer) clearInterval(timer);
      setError(err instanceof ApiError ? err.message : 'The model could not be read.');
      setProgress((p) => ({ phase: p?.phase ?? 'Uploading', percent: p?.percent ?? 0, tone: 'error', detail: 'See the message above' }));
      setTimeout(() => setProgress(null), 5000);
    } finally {
      if (timer) clearInterval(timer);
      setBusy(null);
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  async function apply() {
    if (!open) return;
    const rows = open.groups.flatMap((g) =>
      g.items
        .filter((it) => choices[it.ref]?.include && choices[it.ref].workItemId)
        .map((it) => ({ category: g.category, type: it.type, workItemId: choices[it.ref].workItemId!, basis: choices[it.ref].basis, factor: Number(choices[it.ref].factor) || 1 })),
    );
    if (!rows.length) return;
    setBusy('apply');
    setError(null);
    try {
      await authedFetch(`/estimates/${estimateId}/takeoffs/${open.id}/apply`, { method: 'POST', body: { rows } });
      setMessage(`${rows.length} line${rows.length === 1 ? '' : 's'} added to the estimate from ${open.fileName}.`);
      onChanged();
      await load(open.id);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to add the lines.');
    } finally {
      setBusy(null);
    }
  }

  async function remove(id: string) {
    if (!confirm('Remove this takeoff? Lines already added stay on the estimate.')) return;
    try {
      await authedFetch(`/estimates/${estimateId}/takeoffs/${id}`, { method: 'DELETE' });
      if (open?.id === id) setOpen(null);
      onChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to remove the takeoff.');
    }
  }

  async function remeasure() {
    if (!open) return;
    setBusy('remeasure');
    setError(null);
    try {
      openTakeoff(await authedFetch<Takeoff>(`/estimates/${estimateId}/takeoffs/${open.id}/remeasure`, { method: 'POST' }));
      setMessage(`Measured again to ${standard.short}. Lines already added keep their quantities.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not measure it again.');
    } finally {
      setBusy(null);
    }
  }

  async function addAllowances() {
    const items = ALLOWANCES.filter((a) => allowances[a.key]?.on).map((a) => ({ label: a.label, pct: Number(allowances[a.key].pct) || 0, costCode: a.costCode }));
    if (!items.length) return;
    setBusy('allowances');
    setError(null);
    try {
      await authedFetch(`/estimates/${estimateId}/allowances`, { method: 'POST', body: { items } });
      setMessage(`${items.length} allowance${items.length === 1 ? '' : 's'} added to the bill of quantities.`);
      setAllowances(Object.fromEntries(ALLOWANCES.map((a) => [a.key, { on: false, pct: String(a.pct) }])));
      onChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not add the allowances.');
    } finally {
      setBusy(null);
    }
  }

  const set = (ref: string, patch: Partial<RowChoice>) => setChoices((c) => ({ ...c, [ref]: { ...c[ref], ...patch } }));
  const selected = Object.values(choices).filter((c) => c.include && c.workItemId).length;

  return (
    <div className="space-y-4">
      {error && <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">{error}</p>}
      {message && <p className="rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">{message}</p>}

      <div className={cardClass}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="max-w-2xl">
            <h2 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
              <Box size={14} />
              Cost from a BIM or CAD model
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Upload an IFC, Revit (.rvt/.rfa), DWG, DGN or DXF file. The model is measured by element type (areas of walls, volumes of slabs and columns, counts of doors and windows). Match each type to a work item, and its build-up works out the materials and labour.
            </p>
            {status && !status.reachable && <p className="mt-2 text-xs text-amber-700 dark:text-amber-400">{status.error}. Uploads will fail until it is started.</p>}
          </div>
          {!readOnly && (
            <>
              <input ref={fileRef} type="file" accept=".ifc,.rvt,.rfa,.dwg,.dgn,.dxf" className="hidden" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} aria-label="Model file" />
              <ProgressButton progress={progress} disabled={busy === 'upload'} onClick={() => fileRef.current?.click()}>
                <FileUp size={14} />
                Upload a model
              </ProgressButton>
            </>
          )}
        </div>
        {takeoffs.length > 0 && (
          <ul className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
            {takeoffs.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                <button type="button" onClick={() => load(t.id)} className={`font-medium hover:underline ${open?.id === t.id ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-800 dark:text-slate-100'}`}>
                  {t.fileName}
                </button>
                <span className="flex-1 text-xs text-slate-400">
                  {t.format.toUpperCase()} · {t.totalElements} elements · {t.createdBy.fullName} · {formatDate(t.createdAt)}
                </span>
                {!readOnly && (
                  <button type="button" aria-label={`Remove ${t.fileName}`} onClick={() => remove(t.id)} className="flex h-7 w-7 items-center justify-center rounded-md text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950">
                    <Trash2 size={13} />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      {!readOnly && measuredWorks > 0 && (
        <div className={cardClass}>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">What the model doesn&apos;t hold</h3>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Models rarely hold foundations, services or external works. Add them as allowances: a share of the measured works ({currency} {measuredWorks.toLocaleString('en-GB', { maximumFractionDigits: 0 })}
            ), as lump sums in the bill of quantities, until they are measured. The percentages are starting points for Setjeka&apos;s QS.
            {hasAllowances && ' Some allowances are already in the bill.'}
          </p>
          <ul className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
            {ALLOWANCES.map((a) => {
              const v = allowances[a.key];
              return (
                <li key={a.key} className="flex items-center gap-2 rounded-md border border-slate-100 px-2 py-1.5 text-sm dark:border-slate-800">
                  <input id={`allow-${a.key}`} type="checkbox" checked={v.on} onChange={(e) => setAllowances({ ...allowances, [a.key]: { ...v, on: e.target.checked } })} className="accent-emerald-600" />
                  <label htmlFor={`allow-${a.key}`} className="flex-1 text-slate-700 dark:text-slate-200">
                    {a.label}
                  </label>
                  <span className="w-20 shrink-0">
                    <input
                      aria-label={`${a.label} percentage`}
                      type="number"
                      min={0}
                      max={100}
                      step="any"
                      value={v.pct}
                      onChange={(e) => setAllowances({ ...allowances, [a.key]: { ...v, pct: e.target.value } })}
                      className={`${inputClass} h-8 text-right`}
                    />
                  </span>
                  <span className="text-xs text-slate-400">%</span>
                </li>
              );
            })}
          </ul>
          <button type="button" disabled={busy === 'allowances' || !Object.values(allowances).some((x) => x.on)} onClick={addAllowances} className={`${primaryButton} mt-3`}>
            {busy === 'allowances' ? 'Adding…' : 'Add the ticked allowances'}
          </button>
        </div>
      )}

      {open && (
        <div className={cardClass}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {open.fileName} — {open.totalElements} elements in {open.groups.length} categories
            </h3>
            {!readOnly && (
              <button type="button" disabled={!selected || busy === 'apply'} onClick={apply} className={primaryButton}>
                {busy === 'apply' ? 'Adding…' : `Add ${selected} line${selected === 1 ? '' : 's'} to the estimate`}
              </button>
            )}
          </div>
          {open.meta ? (
            <div className="mt-2 rounded-lg bg-slate-50 p-3 text-xs text-slate-600 dark:bg-slate-800/50 dark:text-slate-300">
              <p>
                Measured to <strong>{STANDARD_SHORT[open.meta.standard] ?? open.meta.standard}</strong>: <strong>{open.meta.measured}</strong> building elements from {open.meta.placed} placed objects (
                {open.meta.rows.toLocaleString('en-GB')} rows in the file).
                {open.meta.lengthUnit === 'mm' && ' Lengths, widths and heights converted from millimetres to metres.'}
                {open.meta.openingsAddedBack.length > 0 &&
                  ` Openings up to ${open.meta.rules.wallVoidMaxM2} m² not deducted: ${open.meta.openingsAddedBack.map((o) => `${o.count} in ${o.wall} (${o.area_m2} m²)`).join(', ')}.`}
              </p>
              <p className="mt-1">Rows marked with a dot (·) are worked out from the element: wall finishes on each face, slab edges, formwork, floor finishes.</p>
              <button type="button" onClick={() => setShowLeftOut((v) => !v)} className="mt-1 font-medium text-emerald-700 hover:underline dark:text-emerald-400">
                {showLeftOut ? 'Hide' : 'Show'} what was left out ({open.meta.excluded.reduce((n, e) => n + e.count, 0)} objects{open.meta.unmeasured.length ? `, ${open.meta.unmeasured.length} with no quantities` : ''})
              </button>
              {showLeftOut && (
                <ul className="mt-1 list-disc space-y-0.5 pl-5">
                  {open.meta.unmeasured.map((u) => (
                    <li key={`u-${u.category}-${u.type}`} className="text-amber-700 dark:text-amber-400">
                      {u.category}: {u.type} ({u.count}) has no quantities in the model; measure it by hand
                    </li>
                  ))}
                  {open.meta.excluded.map((e) => (
                    <li key={e.category}>
                      {e.category.replace(/^OST_/, '')} ({e.count}): {e.reason}
                    </li>
                  ))}
                </ul>
              )}
              {!readOnly && open.canRemeasure && open.standard !== standard.id && (
                <p className="mt-2 text-amber-700 dark:text-amber-400">
                  This estimate now follows {standard.short}.{' '}
                  <button type="button" disabled={busy === 'remeasure'} onClick={remeasure} className="font-medium underline">
                    {busy === 'remeasure' ? 'Measuring…' : `Measure it again to ${standard.short}`}
                  </button>
                </p>
              )}
            </div>
          ) : (
            <p className="mt-2 text-xs text-amber-700 dark:text-amber-400">
              This take-off was made before 28 Nov, with the converter&apos;s own grouping (lengths may be in millimetres). Upload the model again to measure it to {standard.short}.
            </p>
          )}
          {workItems.length === 0 && <p className="mt-2 text-xs text-amber-700 dark:text-amber-400">There are no work items yet. Create build-ups in the Cost database, with model keywords, so they can be matched here.</p>}
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[960px] text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-[11px] uppercase tracking-wide text-slate-400 dark:border-slate-700">
                  <th className="w-8 py-2" />
                  <th className="py-2 pr-2 font-medium">Model element type</th>
                  <th className="py-2 pr-2 text-right font-medium">Count</th>
                  <th className="py-2 pr-2 text-right font-medium">Area m²</th>
                  <th className="py-2 pr-2 text-right font-medium">Volume m³</th>
                  <th className="py-2 pr-2 text-right font-medium">Length m</th>
                  <th className="py-2 pr-2 text-right font-medium">Weight kg</th>
                  <th className="w-72 py-2 pr-2 font-medium">Price as work item</th>
                  <th className="w-36 py-2 pr-2 font-medium">Measured by</th>
                  <th className="w-20 py-2 pr-2 font-medium">× factor</th>
                  <th className="py-2 text-right font-medium">Quantity</th>
                </tr>
              </thead>
              {open.groups.map((g) => (
                <tbody key={g.category}>
                  <tr className="bg-slate-50 dark:bg-slate-800/40">
                    <td colSpan={11} className="px-2 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
                      {g.category}
                    </td>
                  </tr>
                  {g.items.map((it) => {
                    const c = choices[it.ref];
                    if (!c) return null;
                    const qty = (it[QTY[c.basis]] ?? 0) * (Number(c.factor) || 1);
                    const wi = workItems.find((w) => w.id === c.workItemId);
                    const added = it.suggestions.find((s) => s.id === c.workItemId)?.alreadyAdded;
                    const suggestedIds = new Set(it.suggestions.map((s) => s.id));
                    return (
                      <tr key={it.ref} className="border-b border-slate-100 dark:border-slate-800">
                        <td className="py-1.5">
                          <input type="checkbox" aria-label={`Include ${it.type}`} disabled={readOnly} checked={c.include} onChange={(e) => set(it.ref, { include: e.target.checked })} className="accent-emerald-600" />
                        </td>
                        <td className="py-1.5 pr-2">
                          <span className="text-slate-800 dark:text-slate-100">{it.type}</span>
                          {it.material && <span className="ml-1 text-xs text-slate-400">{it.material}</span>}
                          {it.thickness_mm ? <span className="ml-1 text-xs text-slate-400">{it.thickness_mm} mm</span> : null}
                          {added && <span className="ml-2 rounded bg-slate-100 px-1.5 text-[10px] text-slate-500 dark:bg-slate-800">already added</span>}
                          {it.remembered && c.workItemId === it.remembered.workItemId && <span className="ml-2 rounded bg-emerald-50 px-1.5 text-[10px] text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">matched as last time</span>}
                          {it.note && <span className="block text-[11px] text-slate-400">{it.note}</span>}
                        </td>
                        <td className="py-1.5 pr-2 text-right tabular-nums text-slate-500">{formatQty(it.count)}</td>
                        <td className="py-1.5 pr-2 text-right tabular-nums text-slate-500">{formatQty(it.area_m2)}</td>
                        <td className="py-1.5 pr-2 text-right tabular-nums text-slate-500">{formatQty(it.volume_m3)}</td>
                        <td className="py-1.5 pr-2 text-right tabular-nums text-slate-500">{formatQty(it.length_m)}</td>
                        <td className="py-1.5 pr-2 text-right tabular-nums text-slate-500">{it.weight_kg ? formatQty(it.weight_kg) : '—'}</td>
                        <td className="py-1.5 pr-2">
                          <SearchPicker
                            aria-label={`Work item for ${it.type}`}
                            options={[...workItemOptions.filter((o) => suggestedIds.has(o.id)).map((o) => ({ ...o, hint: `${o.hint} · suggested` })), ...workItemOptions.filter((o) => !suggestedIds.has(o.id))]}
                            value={c.workItemId}
                            placeholder="Choose a work item"
                            onChange={(id) => {
                              const w = workItems.find((x) => x.id === id);
                              set(it.ref, { workItemId: id, include: Boolean(id), basis: w?.takeoffBasis ?? c.basis });
                            }}
                          />
                        </td>
                        <td className="py-1.5 pr-2">
                          <Select aria-label={`Basis for ${it.type}`} value={c.basis} onChange={(v) => set(it.ref, { basis: v as TakeoffBasis })} options={BASIS_OPTIONS} className={`${inputClass} h-8`} />
                        </td>
                        <td className="py-1.5 pr-2">
                          <input aria-label={`Factor for ${it.type}`} type="number" min={0} step="any" className={`${inputClass} h-8 text-right`} value={c.factor} onChange={(e) => set(it.ref, { factor: e.target.value })} />
                        </td>
                        <td className={`py-1.5 text-right tabular-nums ${qty > 0 ? 'text-slate-800 dark:text-slate-100' : 'text-red-600'}`}>
                          {formatQty(qty)} {wi?.unit ?? ''}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              ))}
            </table>
          </div>
          <p className="mt-2 text-xs text-slate-500">
            Tip: wall finishes are worked out for each face already; use the factor for anything else priced more than once, e.g. × 3 coats where a work item is per coat.
          </p>
          {!readOnly && (
            <div className="mt-3 flex justify-end">
              <button type="button" onClick={() => setOpen(null)} className={secondaryButton}>
                Close
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
