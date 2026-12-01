import type { PrismaService } from '../prisma/prisma.service.js';

/** Required or nice to have, per stage checklist item (29 Nov 2026 review,
 * item 15). Setjeka sets it (ChecklistItemSetting); with no row an item keeps
 * the platform default: required for the Stage 0 items that always held up
 * conversion (0.4, E.1, C.2), nice to have for everything else, so nothing
 * blocks a stage move until Setjeka marks it required. */
const DEFAULT_REQUIRED = new Set(['INITIATION:DEVELOPMENT_MANAGER:0.4', 'INITIATION:EXECUTIVE:E.1', 'INITIATION:CLIENT:C.2']);

export type ChecklistFlags = Map<string, boolean>;

export const flagKey = (stage: string, roleKey: string, code: string) => `${stage}:${roleKey}:${code}`;

export async function loadChecklistFlags(prisma: PrismaService): Promise<ChecklistFlags> {
  const rows = await prisma.checklistItemSetting.findMany({ select: { stage: true, roleKey: true, code: true, required: true } });
  return new Map(rows.map((r) => [flagKey(r.stage, r.roleKey, r.code), r.required]));
}

export function isRequired(flags: ChecklistFlags | undefined, stage: string, roleKey: string, code: string) {
  const k = flagKey(stage, roleKey, code);
  return flags?.has(k) ? flags.get(k)! : DEFAULT_REQUIRED.has(k);
}
