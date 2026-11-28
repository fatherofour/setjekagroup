import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { computeViability } from '../inception/viability.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { SignoffService, type RequestMeta } from '../signoff/signoff.service.js';
import { OUTCOME_LABEL, isApproval, resolveOutcome, type DecisionDto } from '../signoff/dto/decision.dto.js';
import { formatDay } from '../common/dates.js';
import { copyFileSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { signoffRootDir } from '../signoff/signoff.service.js';
import { uploadRootDir } from '../compliance-records/upload.util.js';

const INCLUDE = {
  requestedBy: { select: { id: true, fullName: true } },
  decidedBy: { select: { id: true, fullName: true } },
} as const;

/** The investment decision on an opportunity (28 Nov 2026, the user's rule):
 * Setjeka sends it to the client, and the client decides and signs it in
 * their portal: Approved, Approved with comments, Rejected or Rejected with
 * comments, with a signed certificate. Once the client has approved, any
 * Setjeka staff member moves the opportunity to Approved (whoever sent it)
 * and then converts it into a project. Before 28 Nov a second Setjeka
 * Executive made this decision. */
@Injectable()
export class InvestmentDecisionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly signoff: SignoffService,
  ) {}

  findAll(opportunityId: string) {
    return this.prisma.investmentDecision.findMany({ where: { opportunityId }, include: INCLUDE, orderBy: { createdAt: 'desc' } });
  }

  async request(opportunityId: string, userId: string, comment?: string) {
    const o = await this.prisma.opportunity.findUnique({
      where: { id: opportunityId },
      include: {
        client: { select: { name: true } },
        businessCases: { where: { isPreferred: true } },
        sites: { where: { status: 'SELECTED' } },
        approvals: { select: { approvalType: true, category: true, status: true } },
        marketResearch: { where: { status: 'COMPLETED' }, select: { title: true, recommendedProduct: true } },
        appointments: { select: { discipline: true, contractValue: true, currency: true, contractor: { select: { name: true } } } },
      },
    });
    if (!o) throw new NotFoundException('Opportunity not found');
    if (!['IDENTIFIED', 'UNDER_EVALUATION', 'ON_HOLD'].includes(o.stage)) {
      throw new BadRequestException(`An opportunity that is ${o.stage.toLowerCase().replace('_', ' ')} can't be put to an investment decision`);
    }
    const missing = [!o.clientId && 'a client', !o.needAndDesirability?.trim() && 'the need and desirability (0.1)', !o.businessCases.length && 'a preferred first business case (0.2)'].filter(Boolean);
    if (missing.length) throw new BadRequestException(`Before asking for a decision, add ${missing.join(', ')}`);
    if (await this.prisma.investmentDecision.count({ where: { opportunityId, status: 'PENDING' } })) {
      throw new BadRequestException("The client's decision is already pending");
    }
    // The client signs it in the portal, so someone there must have a login.
    const signers = await this.prisma.user.findMany({ where: { clientId: o.clientId!, status: 'ACTIVE' }, select: { id: true } });
    if (!signers.length) {
      throw new BadRequestException(`${o.client?.name ?? 'The client'} has no portal login yet. Give them portal access (Clients › ${o.client?.name ?? 'the client'} › Portal access) so they can sign the decision.`);
    }

    // What the Executive is deciding on, kept with the decision.
    const bc = o.businessCases[0];
    const snapshot = {
      name: o.name,
      client: o.client?.name,
      needAndDesirability: o.needAndDesirability,
      clientVision: o.clientVision,
      visionConfirmedAt: o.visionConfirmedAt,
      estimatedValue: o.estimatedValue,
      currency: o.currency,
      businessCase: { name: bc.name, inputs: bc, result: computeViability(bc) },
      site: o.sites[0] ? { name: o.sites[0].name, address: o.sites[0].address, acquisitionStatus: o.sites[0].acquisitionStatus, agreedPrice: o.sites[0].agreedPrice } : null,
      landRights: o.approvals,
      marketResearch: o.marketResearch,
      consultants: o.appointments.map((a) => ({ firm: a.contractor.name, discipline: a.discipline, fee: a.contractValue, currency: a.currency })),
    };

    await this.prisma.$transaction([
      this.prisma.investmentDecision.create({
        data: { opportunityId, requestedById: userId, requestComment: comment?.trim() || null, snapshot: snapshot as unknown as Prisma.InputJsonValue },
      }),
      ...(o.stage !== 'UNDER_EVALUATION'
        ? [
            this.prisma.opportunity.update({ where: { id: opportunityId }, data: { stage: 'UNDER_EVALUATION' } }),
            this.prisma.opportunityStageHistory.create({
              data: { opportunityId, previousStage: o.stage, newStage: 'UNDER_EVALUATION', changedById: userId, comment: "Sent to the client for the investment decision" },
            }),
          ]
        : []),
    ]);
    for (const u of signers) {
      await this.notifications.notify({
        userId: u.id,
        projectId: null,
        opportunityId,
        type: 'DOCUMENT_APPROVAL_REQUESTED',
        entityType: 'OPPORTUNITY',
        entityId: opportunityId,
        message: `Setjeka asks for your investment decision on ${o.name}: approve or reject taking it forward.`,
        link: `/portal/opportunities/${opportunityId}`,
        collapse: true,
      });
    }
    return this.findAll(opportunityId);
  }

  /** The client's decision, signed in the portal. Only a login of the
   * opportunity's own client. Approving doesn't move the stage: Setjeka
   * does that next (moveToApproved). */
  async clientDecide(opportunityId: string, userId: string, dto: DecisionDto, meta: RequestMeta) {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { clientId: true, accountType: true, status: true } });
    const o = await this.prisma.opportunity.findUnique({
      where: { id: opportunityId },
      include: { client: { select: { name: true } }, sites: { where: { status: 'SELECTED' }, select: { name: true } }, businessCases: { where: { isPreferred: true } } },
    });
    if (!o || !user?.clientId || user.clientId !== o.clientId) throw new NotFoundException('Opportunity not found');
    if (user.accountType !== 'EXTERNAL') throw new ForbiddenException('The client makes the investment decision');
    const decision = await this.prisma.investmentDecision.findFirst({ where: { opportunityId, status: 'PENDING' }, include: INCLUDE, orderBy: { createdAt: 'desc' } });
    if (!decision) throw new BadRequestException('There is no investment decision waiting for you');
    const { outcome, comment } = resolveOutcome(dto);

    const bc = o.businessCases[0];
    const viability = bc ? computeViability(bc) : null;
    const record = await this.signoff.sign({
      opportunityId,
      subject: 'INVESTMENT_DECISION',
      subjectId: decision.id,
      title: `Investment decision: ${o.name}`,
      kind: 'Investment decision',
      outcome,
      comment,
      signature: dto.signature,
      signedName: dto.signedName,
      requireName: true,
      signerId: userId,
      meta,
      facts: [
        ['Development', o.name],
        ['Client', o.client?.name ?? '-'],
        ['Site', o.sites[0]?.name ?? 'Not selected yet'],
        ['Business case', bc ? `${bc.name}${viability?.profitOnCostPct != null ? `, ${viability.profitOnCostPct.toFixed(1)}% profit on cost` : ''}` : '-'],
        ['Decision asked for', `${formatDay(decision.createdAt)} by ${decision.requestedBy.fullName} (Setjeka)`],
        ['The question', 'Take this development forward into Stage 1 (Inception)?'],
      ],
    });
    const now = new Date();
    await this.fileSigned(opportunityId, decision.id, record.id, `Investment decision — ${OUTCOME_LABEL[outcome]} (signed)`, userId);
    await this.prisma.investmentDecision.update({
      where: { id: decision.id },
      data: { status: isApproval(outcome) ? 'APPROVED' : 'REJECTED', outcome, decidedById: userId, decidedAt: now, decisionComment: comment ?? null, approvalRecordId: record.id },
    });
    // Tell whoever asked, and the opportunity's owner.
    const told = new Set([decision.requestedById, o.ownerId].filter((x): x is string => Boolean(x)));
    for (const id of told) {
      await this.notifications.notify({
        userId: id,
        projectId: null,
        opportunityId,
        type: 'DOCUMENT_APPROVAL_DECIDED',
        entityType: 'OPPORTUNITY',
        entityId: opportunityId,
        message: `${o.client?.name ?? 'The client'}: ${OUTCOME_LABEL[outcome].toLowerCase()} on the investment decision for ${o.name}${isApproval(outcome) ? '. Move it to Approved to create the project.' : '.'}`,
      });
    }
    return this.findAll(opportunityId);
  }

  /** Files a signed copy in the development's documents (on the server
   * for now; SharePoint once it is connected), where Setjeka sees it in
   * the Documents tab and the client in their portal. */
  async fileSigned(opportunityId: string, decisionId: string, recordId: string, title: string, signerId: string) {
    const r = await this.prisma.approvalRecord.findUnique({ where: { id: recordId } });
    if (!r?.signedFilename) return null;
    if (await this.prisma.opportunityDocument.findFirst({ where: { opportunityId, linkType: 'SIGNED_DECISION', linkId: decisionId } })) return null;
    const source = join(signoffRootDir('signed'), r.signedFilename);
    if (!existsSync(source)) return null;
    const storedName = `${randomUUID()}.pdf`;
    copyFileSync(source, join(uploadRootDir(), storedName));
    const safe = title.replace(/[^\w\- ().]+/g, '').trim() || 'Signed decision';
    return this.prisma.opportunityDocument.create({
      data: { opportunityId, title, linkType: 'SIGNED_DECISION', linkId: decisionId, storedName, originalFilename: `${safe}.pdf`, mimeType: 'application/pdf', size: statSync(source).size, uploadedById: signerId },
    });
  }

  /** The latest decision, if the client approved it: what lets Setjeka move
   * the opportunity to Approved. */
  async clientApproval(opportunityId: string) {
    const latest = await this.prisma.investmentDecision.findFirst({ where: { opportunityId }, orderBy: { createdAt: 'desc' }, include: INCLUDE });
    return latest?.status === 'APPROVED' ? latest : null;
  }

}
