import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { round } from '../cost-database/pricing.js';
import { QsAccessService } from './qs-access.service.js';
import { letterPdf } from '../common/letter-pdf.js';
import { formatDay } from '../common/dates.js';

const CERTIFIED = ['CERTIFIED', 'APPROVED', 'PAID'];
const PERSON = { select: { fullName: true } } as const;
const STATUS_LABEL: Record<string, string> = {
  DRAFT: 'QS preparing',
  SUBMITTED: 'With Setjeka to certify',
  RETURNED: 'Returned to the QS',
  CERTIFIED: 'Certified, with the client',
  APPROVED: 'Approved for payment',
  REJECTED: 'Rejected by the client',
  PAID: 'Paid',
};

/** The contractor payment record (29 Nov 2026 review, item 7: "this was how
 * much the contractor's ... contractual value is. And then from there, we
 * manage how much they actually get paid, if there are any variation
 * orders"). A register over what the QS module already keeps: each
 * contract's value, its approved variations, every monthly payment
 * certificate (prepared by the QS, certified by Setjeka, approved by the
 * client, paid), paid to date and what remains.
 *
 * Setjeka, the QS and the client see every contract; a contractor sees only
 * its own firm's (the user's rule of 14 Nov 2026). */
@Injectable()
export class PaymentRegisterService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: QsAccessService,
  ) {}

  async register(projectId: string, userId: string) {
    const a = await this.access.of(projectId, userId);
    let firmId: string | null = null;
    if (!a.internal && !a.qs && !a.client) {
      const [user, member] = await Promise.all([
        this.prisma.user.findUnique({ where: { id: userId }, select: { contractorId: true } }),
        this.prisma.projectMember.findFirst({ where: { projectId, userId, contractorId: { not: null } }, select: { contractorId: true } }),
      ]);
      firmId = member?.contractorId ?? user?.contractorId ?? null;
      if (!firmId) return { contracts: [], totals: null };
    }
    const contracts = await this.prisma.projectContract.findMany({
      where: { projectId, ...(firmId ? { contractorId: firmId } : {}) },
      include: { contractor: { select: { id: true, name: true } } },
      orderBy: { createdAt: 'asc' },
    });
    const ids = contracts.map((c) => c.id);
    const [valuations, variations, records] = await Promise.all([
      this.prisma.valuation.findMany({
        where: { contractId: { in: ids }, ...(a.internal || a.qs ? {} : { status: { in: CERTIFIED.concat('REJECTED') as never } }) },
        include: { preparedBy: PERSON, certifiedBy: PERSON, decidedBy: PERSON },
        orderBy: [{ contractId: 'asc' }, { number: 'asc' }],
      }),
      this.prisma.variation.findMany({ where: { contractId: { in: ids }, status: { in: ['APPROVED', 'SUBMITTED'] } }, select: { id: true, contractId: true, number: true, title: true, status: true, assessedValue: true, estimatedValue: true, decidedAt: true } }),
      this.prisma.approvalRecord.findMany({ where: { projectId, subject: 'PAYMENT_CERTIFICATE' }, select: { id: true, subjectId: true, outcome: true, signerName: true, signerRole: true, signedAt: true }, orderBy: { signedAt: 'asc' } }),
    ]);
    const value = (v: { assessedValue: number | null; estimatedValue: number }) => v.assessedValue ?? v.estimatedValue;
    const rows = contracts.map((c) => {
      const vos = variations.filter((v) => v.contractId === c.id);
      const approved = round(vos.filter((v) => v.status === 'APPROVED').reduce((s, v) => s + value(v), 0));
      const certs = valuations.filter((v) => v.contractId === c.id);
      const revised = round(c.contractSum + approved);
      const certifiedGross = [...certs].reverse().find((v) => CERTIFIED.includes(v.status))?.grossValuation ?? 0;
      const paid = round(certs.filter((v) => v.status === 'PAID').reduce((s, v) => s + v.amountDue, 0));
      const certifiedDue = round(certs.filter((v) => CERTIFIED.includes(v.status)).reduce((s, v) => s + v.amountDue, 0));
      return {
        id: c.id,
        title: c.title,
        contractor: c.contractor.name,
        currency: c.currency,
        contractSum: c.contractSum,
        approvedVariations: approved,
        pendingVariations: round(vos.filter((v) => v.status === 'SUBMITTED').reduce((s, v) => s + value(v), 0)),
        revisedValue: revised,
        variations: vos.map((v) => ({ id: v.id, number: v.number, title: v.title, status: v.status, value: value(v), decidedAt: v.decidedAt })),
        certificates: certs.map((v) => ({
          id: v.id,
          number: v.number,
          certificateNumber: v.certificateNumber,
          valuationDate: v.valuationDate,
          isFinal: v.isFinal,
          status: v.status,
          statusLabel: STATUS_LABEL[v.status] ?? v.status,
          grossValuation: v.grossValuation,
          amountDue: v.amountDue,
          preparedBy: v.preparedBy.fullName,
          submittedAt: v.submittedAt,
          certifiedBy: v.certifiedBy?.fullName ?? null,
          certifiedAt: v.certifiedAt,
          decidedBy: v.decidedBy?.fullName ?? null,
          decidedAt: v.decidedAt,
          paidAt: v.paidAt,
          paymentReference: v.paymentReference,
          signed: records.filter((r) => r.subjectId === v.id).map((r) => ({ id: r.id, outcome: r.outcome, signerName: r.signerName, signerRole: r.signerRole, signedAt: r.signedAt })),
        })),
        certifiedGross,
        certifiedToDate: certifiedDue,
        paidToDate: paid,
        // What is still to be paid against the contract as varied.
        remaining: round(revised - paid),
      };
    });
    const sum = (k: 'contractSum' | 'approvedVariations' | 'revisedValue' | 'paidToDate' | 'remaining' | 'certifiedToDate') => round(rows.reduce((s, r) => s + r[k], 0));
    const currencies = [...new Set(rows.map((r) => r.currency))];
    return {
      contracts: rows,
      totals: currencies.length === 1 ? { currency: currencies[0], contractSum: sum('contractSum'), approvedVariations: sum('approvedVariations'), revisedValue: sum('revisedValue'), certifiedToDate: sum('certifiedToDate'), paidToDate: sum('paidToDate'), remaining: sum('remaining') } : null,
    };
  }

  async registerPdf(projectId: string, userId: string) {
    const r = await this.register(projectId, userId);
    const project = await this.prisma.project.findUniqueOrThrow({ where: { id: projectId }, select: { name: true, projectCode: true } });
    const m = (n: number) => n.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return letterPdf({
      title: 'Contractor payment register',
      subtitle: `${project.name}${project.projectCode ? ` (${project.projectCode})` : ''} · as at ${formatDay(new Date())}`,
      footer: `Setjeka Group · Payment register · ${project.name}`,
      blocks: r.contracts.flatMap((c) => [
        { kind: 'heading' as const, text: `${c.title} · ${c.contractor} (${c.currency})` },
        { kind: 'facts' as const, rows: [['Contract value', m(c.contractSum)], ['Approved variations', m(c.approvedVariations)], ['Revised value', m(c.revisedValue)], ['Paid to date', m(c.paidToDate)], ['Remaining', m(c.remaining)]] as [string, string][] },
        {
          kind: 'table' as const,
          columns: [{ label: 'Certificate', width: 1.4 }, { label: 'Date', width: 1.3 }, { label: 'QS', width: 1.6 }, { label: 'Certified by', width: 1.8 }, { label: 'Status', width: 1.8 }, { label: 'Amount due', width: 1.4, align: 'right' as const }],
          rows: c.certificates.map((v) => [v.certificateNumber ?? `Val ${v.number}`, formatDay(v.valuationDate) ?? '', v.preparedBy, v.certifiedBy ? `${v.certifiedBy}${v.certifiedAt ? `, ${formatDay(v.certifiedAt)}` : ''}` : '', v.status === 'PAID' && v.paidAt ? `Paid ${formatDay(v.paidAt)}` : v.statusLabel, m(v.amountDue)]),
        },
      ]),
    });
  }
}
