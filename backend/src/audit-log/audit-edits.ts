import type { PermissionModule } from '../generated/prisma/enums.js';

/** The edit routes whose record is read before and after, so the audit log
 * shows what changed: field, before, after (29 Nov 2026 review, item 9:
 * "when you click, you see what they edited and what line they changed. And
 * if you want to return back to the previous line or reverse what they did,
 * you can"). Matched on the route's own path; `param` names the record's id. */
export const EDIT_ROUTES: { path: RegExp; delegate: string; module: PermissionModule; entityType: string; param: string }[] = [
  { path: /\/projects\/:projectId\/tasks\/:id$/, delegate: 'projectTask', module: 'TASKS', entityType: 'TASK', param: 'id' },
  { path: /\/projects\/:projectId\/issues\/:id$/, delegate: 'projectIssue', module: 'ISSUES', entityType: 'ISSUE', param: 'id' },
  { path: /\/projects\/:projectId\/risks\/:id$/, delegate: 'projectRisk', module: 'RISKS', entityType: 'RISK', param: 'id' },
  { path: /\/projects\/:projectId\/rfis\/:id$/, delegate: 'rfi', module: 'RFIS', entityType: 'RFI', param: 'id' },
  { path: /\/projects\/:projectId\/meetings\/:id$/, delegate: 'meeting', module: 'MEETINGS', entityType: 'MEETING', param: 'id' },
  { path: /\/projects\/:projectId\/schedule\/activities\/:id$/, delegate: 'scheduleActivity', module: 'SCHEDULE', entityType: 'SCHEDULE_ACTIVITY', param: 'id' },
  { path: /\/projects\/:projectId\/commercial\/variations\/:id$/, delegate: 'variation', module: 'COMMERCIAL', entityType: 'VARIATION', param: 'id' },
  { path: /\/projects\/:projectId\/nodes\/:id$/, delegate: 'projectNode', module: 'PROJECT_STRUCTURE', entityType: 'PROJECT_NODE', param: 'id' },
  { path: /\/projects\/:projectId\/members\/:id$/, delegate: 'projectMember', module: 'TEAM', entityType: 'PROJECT_MEMBER', param: 'id' },
  { path: /\/projects\/:projectId\/documents\/:id$/, delegate: 'projectDocument', module: 'DOCUMENTS', entityType: 'PROJECT_DOCUMENT', param: 'id' },
  { path: /\/projects\/:projectId\/purchase-orders\/:id$/, delegate: 'purchaseOrder', module: 'PROCUREMENT', entityType: 'PURCHASE_ORDER', param: 'id' },
  { path: /\/projects\/:projectId\/rfqs\/:id$/, delegate: 'rfq', module: 'PROCUREMENT', entityType: 'RFQ', param: 'id' },
  { path: /\/projects\/:projectId\/plant\/:id$/, delegate: 'plantItem', module: 'INSPECTIONS', entityType: 'PLANT_ITEM', param: 'id' },
  { path: /\/projects\/:projectId\/inspections\/:id$/, delegate: 'siteInspection', module: 'INSPECTIONS', entityType: 'INSPECTION', param: 'id' },
  { path: /\/projects\/:projectId\/ncrs\/:id$/, delegate: 'nonConformance', module: 'INSPECTIONS', entityType: 'NCR', param: 'id' },
  { path: /\/projects\/:projectId\/communications\/:id$/, delegate: 'projectCommunication', module: 'COMMUNICATIONS', entityType: 'COMMUNICATION', param: 'id' },
  { path: /\/projects\/:projectId\/qs\/contracts\/:id$/, delegate: 'projectContract', module: 'COMMERCIAL', entityType: 'PROJECT_CONTRACT', param: 'id' },
  { path: /\/projects\/:id$/, delegate: 'project', module: 'PROJECT_STRUCTURE', entityType: 'PROJECT', param: 'id' },
];

/** Never put back by a reversal: workflow states (moved on by their own
 * steps, with signatures and notices) and bookkeeping. */
export const NOT_REVERSIBLE = new Set(['status', 'stage', 'closureType', 'closedAt', 'updatedAt', 'createdAt', 'id', 'projectId', 'number', 'deletedAt', 'decidedAt', 'decidedById', 'decisionOutcome', 'decisionComment', 'submittedAt', 'approvedAt']);

const scalar = (v: unknown) => v === null || ['string', 'number', 'boolean'].includes(typeof v) || v instanceof Date;
const norm = (v: unknown) => (v instanceof Date ? v.toISOString() : v);

export interface FieldChange {
  field: string;
  from: unknown;
  to: unknown;
}

/** The scalar fields that changed, with their values before and after. */
export function fieldChanges(before: Record<string, unknown> | null, after: Record<string, unknown> | null): FieldChange[] {
  if (!before || !after) return [];
  const out: FieldChange[] = [];
  for (const k of Object.keys(after)) {
    if (k === 'updatedAt' || k === 'createdAt') continue;
    const a = before[k];
    const b = after[k];
    if (!scalar(a) || !scalar(b)) {
      if (Array.isArray(a) && Array.isArray(b) && JSON.stringify(a) !== JSON.stringify(b)) out.push({ field: k, from: a, to: b });
      continue;
    }
    if (norm(a) !== norm(b)) out.push({ field: k, from: norm(a) ?? null, to: norm(b) ?? null });
  }
  return out;
}
