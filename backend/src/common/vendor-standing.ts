import type { OrganisationClassification } from '../generated/prisma/enums.js';
import type { PrismaService } from '../prisma/prisma.service.js';

// The documents each kind of firm is asked for. Same list as the frontend's
// lib/organisationMeta.ts (the compliance tab's "Required / Uploaded /
// Verified" counter); kept here so RFQ lists can show it as a badge.
const REQUIRED_DOCS: Record<OrganisationClassification, string[]> = {
  CONTRACTOR: ['Company Registration', 'Contractor Licence', 'Tax Certificate', 'Insurance Certificate', 'HSE Certificate', 'Company Profile'],
  SPECIALIST_CONTRACTOR: ['Company Registration', 'Contractor Licence', 'Tax Certificate', 'Insurance Certificate', 'HSE Certificate'],
  SUBCONTRACTOR: ['Company Registration', 'Tax Certificate', 'Insurance Certificate', 'HSE Certificate'],
  CONSULTANT: ['Company Registration', 'Professional Registration', 'Practising Certificate', 'Professional Indemnity Insurance', 'Tax Certificate'],
  SUPPLIER: ['Company Registration', 'Tax Certificate', 'Product Catalogue'],
  MANUFACTURER: ['Company Registration', 'Tax Certificate', 'Product Catalogue'],
  SERVICE_PROVIDER: ['Company Registration', 'Tax Certificate'],
  OTHER: ['Company Registration', 'Tax Certificate'],
};

export function requiredDocuments(classifications: OrganisationClassification[]) {
  const set = new Set<string>();
  for (const c of classifications) for (const d of REQUIRED_DOCS[c] ?? []) set.add(d);
  if (!set.size) for (const d of REQUIRED_DOCS.OTHER) set.add(d);
  return [...set];
}

export interface ComplianceSummary {
  required: number;
  onFile: number;
  verified: number;
  expired: number;
}

/** How complete each firm's compliance file is. Shown as a badge only: the
 * user's rule (29 Nov 2026 review, item 16) is that compliance documents are
 * kept on file and never stop an RFQ, an appointment or progress. */
export async function complianceSummaries(prisma: PrismaService, contractorIds: string[]) {
  const out = new Map<string, ComplianceSummary>();
  if (!contractorIds.length) return out;
  const firms = await prisma.contractor.findMany({
    where: { id: { in: contractorIds } },
    select: { id: true, classifications: true, complianceRecords: { select: { documentType: true, verificationStatus: true, expiryDate: true } } },
  });
  const now = Date.now();
  for (const f of firms) {
    const required = requiredDocuments(f.classifications);
    const has = (t: string, pred: (r: (typeof f.complianceRecords)[number]) => boolean = () => true) =>
      f.complianceRecords.some((r) => r.documentType.trim().toLowerCase() === t.toLowerCase() && pred(r));
    out.set(f.id, {
      required: required.length,
      onFile: required.filter((t) => has(t)).length,
      verified: required.filter((t) => has(t, (r) => r.verificationStatus === 'VERIFIED' && !(r.expiryDate && r.expiryDate.getTime() < now))).length,
      expired: f.complianceRecords.filter((r) => r.expiryDate && r.expiryDate.getTime() < now).length,
    });
  }
  return out;
}
