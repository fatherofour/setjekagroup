import { REGISTRATION_STATUS_LABEL, REGISTRATION_STATUS_TONE, type OrganisationRegistrationStatus } from '@/lib/organisationMeta';

export interface ComplianceSummary {
  required: number;
  onFile: number;
  verified: number;
  expired: number;
}

/** A firm's registration status and how complete its compliance file is.
 * Information only: the user's rule (29 Nov 2026 review, item 16) is that
 * compliance documents are kept on file and never block an RFQ or progress,
 * so an unapproved or unverified firm is listed and can be invited. */
export function VendorStandingBadge({ status, compliance }: { status: string; compliance?: ComplianceSummary | null }) {
  const s = status as OrganisationRegistrationStatus;
  const docsTone = !compliance
    ? ''
    : compliance.expired > 0
      ? 'bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300'
      : compliance.verified >= compliance.required
        ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
        : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300';
  return (
    <span className="inline-flex shrink-0 flex-wrap items-center gap-1" data-testid="vendor-standing">
      {s !== 'APPROVED' && (
        <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${REGISTRATION_STATUS_TONE[s] ?? ''}`} title="Registration status: shown for information, never a block">
          {s === 'DRAFT' || s === 'SUBMITTED' || s === 'UNDER_REVIEW' || s === 'MORE_INFO_REQUIRED' ? 'Not yet approved' : (REGISTRATION_STATUS_LABEL[s] ?? status)}
        </span>
      )}
      {compliance && (
        <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${docsTone}`} title="Compliance documents on file: kept for the record, never a block">
          Docs {compliance.verified}/{compliance.required} verified{compliance.expired ? ` · ${compliance.expired} expired` : ''}
        </span>
      )}
    </span>
  );
}

/** The same, as plain text for a dropdown option. */
export function vendorStandingText(status: string, compliance?: ComplianceSummary | null) {
  const parts: string[] = [];
  if (status !== 'APPROVED') parts.push(['DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'MORE_INFO_REQUIRED'].includes(status) ? 'not yet approved' : (REGISTRATION_STATUS_LABEL[status as OrganisationRegistrationStatus] ?? status).toLowerCase());
  if (compliance) parts.push(`docs ${compliance.verified}/${compliance.required} verified${compliance.expired ? `, ${compliance.expired} expired` : ''}`);
  return parts.length ? ` (${parts.join(' · ')})` : '';
}
