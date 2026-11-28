import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { uploadRootDir } from '../../project-documents/upload.util.js';
import type { Derived, ElementClass, MeasuredItem } from './measure.js';

/** The converter's raw rows, kept (gzip JSON) beside the project documents
 * so a take-off can be measured again without converting the model again. */
function dir() {
  const d = join(uploadRootDir(), 'takeoff-raw');
  if (!existsSync(d)) mkdirSync(d, { recursive: true });
  return d;
}

export function saveRaw(name: string, rows: unknown[]) {
  const file = `${name}.json.gz`;
  writeFileSync(join(dir(), file), gzipSync(Buffer.from(JSON.stringify(rows))));
  return file;
}

export function loadRaw(file: string): Record<string, unknown>[] | null {
  const path = join(dir(), file);
  if (!existsSync(path)) return null;
  return JSON.parse(gunzipSync(readFileSync(path)).toString('utf8')) as Record<string, unknown>[];
}

export function removeRaw(file: string | null | undefined) {
  if (!file) return;
  const path = join(dir(), file);
  if (existsSync(path)) unlinkSync(path);
}

/** The key a match is remembered by: class, type name and worked-out quantity. */
export function matchKey(cls: string | undefined, type: string, derived: string | null | undefined) {
  const base = type.replace(/ · .*$/, '').toLowerCase().replace(/\s+/g, ' ').trim();
  return `${cls ?? ''}|${base}|${derived ?? ''}`;
}

export interface WorkItemForMatch {
  id: string;
  code: string;
  name: string;
  unit: string;
  takeoffBasis: string | null;
  takeoffKeywords: string[];
  takeoffClasses: string[];
  takeoffDerived: string | null;
  minThicknessMm: number | null;
  maxThicknessMm: number | null;
}

/** How well a work item suits a measured row, 0 for not at all. Its classes
 * and worked-out quantity must agree where it states them; thickness and
 * keywords add to the score. Keywords alone still match older work items. */
export function suitability(w: WorkItemForMatch, cls: ElementClass | undefined, item: Pick<MeasuredItem, 'type' | 'material' | 'derived' | 'thickness_mm'>, category: string) {
  const text = `${category} ${item.type} ${item.material}`.toLowerCase();
  // Keywords: "glass" scores, "!glass" rules the item out, "+glass|shopfront"
  // requires one of them.
  const words = w.takeoffKeywords.map((k) => k.trim().toLowerCase()).filter(Boolean);
  if (words.some((k) => k.startsWith('!') && text.includes(k.slice(1)))) return 0;
  if (words.some((k) => k.startsWith('+') && !k.slice(1).split('|').some((alt) => alt && text.includes(alt)))) return 0;
  const keywordHit = words.some((k) => (k.startsWith('+') ? k.slice(1).split('|').some((alt) => alt && text.includes(alt)) : !k.startsWith('!') && text.includes(k)));
  if (w.takeoffClasses.length) {
    if (!cls || !w.takeoffClasses.includes(cls)) return 0;
    if ((w.takeoffDerived ?? null) !== ((item.derived as Derived | null) ?? null)) return 0;
    let score = 50;
    if (item.thickness_mm != null && (w.minThicknessMm != null || w.maxThicknessMm != null)) {
      const ok = (w.minThicknessMm == null || item.thickness_mm >= w.minThicknessMm) && (w.maxThicknessMm == null || item.thickness_mm <= w.maxThicknessMm);
      if (!ok) return 0;
      score += 30;
    }
    if (keywordHit) score += 15;
    return score;
  }
  return keywordHit ? 10 : 0;
}
