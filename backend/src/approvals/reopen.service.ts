import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { AuditLogService } from '../audit-log/audit-log.service.js';
import { STAGE_LABEL } from '../reports/report-data.js';
import { INCEPTION_DELIVERABLES } from '../inception/procsa.js';
import type { CommentEntityType, PermissionModule } from '../generated/prisma/enums.js';

/** What can be reopened: every decision the client signs, plus the Stage 0
 * vision confirmation and (item 18) the concept approval. */
export const REOPENABLE = ['STAGE_DELIVERABLE', 'STAGE_TRANSITION', 'VARIATION', 'DOCUMENT_REVISION', 'PAYMENT_CERTIFICATE', 'INVESTMENT_DECISION', 'CLIENT_VISION', 'CONCEPT_APPROVAL'] as const;
export type ReopenSubject = (typeof REOPENABLE)[number];

interface Reopened {
  projectId: string | null;
  opportunityId: string | null;
  title: string;
  previousOutcome: string | null;
  approvalRecordId: string | null;
  module: PermissionModule;
  entityType: CommentEntityType;
  entityId: string;
  /** Where the client goes to decide again. */
  clientLink: string;
}

/** The client's decisions are locked once made (29 Nov 2026 review, item 8:
 * "once it's approved, basically the system locks it in. It's irreversible
 * on their side, but on our side, we can make the change so that they can
 * resubmit"). Every client decide endpoint already refuses a decided record;
 * this is the one way back: Setjeka's own staff reopen it with a reason. The
 * signed record stays as it was, the reopening is logged beside it and in the
 * audit log, and the client is told (in the app and by email). */
@Injectable()
export class ReopenService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditLogService,
  ) {}

  private async setjekaUser(userId: string) {
    const u = await this.prisma.user.findUnique({ where: { id: userId }, select: { role: true, accountType: true, fullName: true } });
    if (!u || (u.role !== 'ADMIN' && u.accountType !== 'INTERNAL')) throw new ForbiddenException(`Only Setjeka can reopen a client's decision`);
    return u;
  }

  async list(userId: string, subjectId: string) {
    await this.setjekaUser(userId);
    return this.prisma.approvalReopening.findMany({ where: { subjectId }, orderBy: { createdAt: 'desc' } });
  }

  async reopen(userId: string, subject: string, subjectId: string, reason: string) {
    const me = await this.setjekaUser(userId);
    if (!REOPENABLE.includes(subject as ReopenSubject)) throw new BadRequestException('This kind of decision cannot be reopened');
    const why = reason?.trim();
    if (!why || why.length < 5) throw new BadRequestException('Give the reason for reopening the decision (at least 5 characters)');

    const r = await this.apply(subject as ReopenSubject, subjectId, userId);
    const row = await this.prisma.approvalReopening.create({
      data: {
        projectId: r.projectId,
        opportunityId: r.opportunityId,
        subject,
        subjectId,
        title: r.title,
        previousOutcome: r.previousOutcome,
        approvalRecordId: r.approvalRecordId,
        reason: why,
        reopenedById: userId,
        reopenedByName: me.fullName,
      },
    });
    await this.audit.log({
      userId,
      action: 'EDIT',
      module: r.module,
      entityType: subject,
      entityId: subjectId,
      projectId: r.projectId,
      metadata: { kind: 'REOPENED', title: r.title, previousOutcome: r.previousOutcome, reason: why, opportunityId: r.opportunityId },
    });

    // Tell the client: their logins on the project, or the opportunity's client.
    const people = r.projectId
      ? await this.notifications.clientsOf(r.projectId)
      : await this.prisma.user.findMany({
          where: { status: 'ACTIVE', accountType: 'EXTERNAL', client: { opportunities: { some: { id: r.opportunityId! } } } },
          select: { id: true, email: true, fullName: true },
        });
    await this.notifications.notifyByEmailToo(
      people,
      {
        projectId: r.projectId,
        opportunityId: r.opportunityId,
        type: 'APPROVAL_REOPENED',
        entityType: r.entityType,
        entityId: r.entityId,
        message: `Setjeka reopened "${r.title}" so you can decide again. Reason: ${why}`,
        link: r.clientLink,
      },
      {
        subject: `Setjeka reopened "${r.title}" for you`,
        paragraphs: [`Setjeka (${me.fullName}) has reopened your decision on "${r.title}" so you can decide on it again.`, `Reason: ${why}`, 'Your earlier signed decision stays on record.'],
        action: { label: 'Open it', path: r.clientLink },
      },
    );
    return row;
  }

  private async latestRecord(subject: string, subjectId: string) {
    return this.prisma.approvalRecord.findFirst({ where: { subject: subject as never, subjectId }, orderBy: { signedAt: 'desc' }, select: { id: true, outcome: true } });
  }

  /** Puts the record back to "waiting for the client", refusing where that
   * would undo work that has moved on since. */
  private async apply(subject: ReopenSubject, id: string, userId: string): Promise<Reopened> {
    switch (subject) {
      case 'STAGE_DELIVERABLE': {
        const d = await this.prisma.stageDeliverable.findUnique({ where: { id } });
        if (!d) throw new NotFoundException('Document not found');
        if (d.status !== 'APPROVED' && d.status !== 'REVISION_REQUESTED') throw new BadRequestException('The client has not decided on this document');
        const rec = await this.latestRecord(subject, id);
        await this.prisma.$transaction([
          this.prisma.stageDeliverable.update({ where: { id }, data: { status: 'SUBMITTED', decidedById: null, decidedAt: null, decisionComment: null, decisionOutcome: null } }),
          this.prisma.stageDeliverableEvent.create({ data: { deliverableId: id, type: 'REOPENED', version: d.version, actorId: userId, comment: 'Reopened by Setjeka for the client to decide again' } }),
        ]);
        return { projectId: d.projectId, opportunityId: null, title: `${INCEPTION_DELIVERABLES.find((x) => x.key === d.key)?.title ?? d.key} (v${d.version})`, previousOutcome: d.decisionOutcome ?? d.status, approvalRecordId: rec?.id ?? null, module: 'PROJECT_DEFINITION', entityType: 'STAGE_DELIVERABLE', entityId: id, clientLink: `/projects/${d.projectId}?tab=inception` };
      }
      case 'STAGE_TRANSITION': {
        const t = await this.prisma.stageTransition.findUnique({ where: { id }, include: { project: { select: { stage: true } } } });
        if (!t) throw new NotFoundException('Stage move not found');
        const title = `Move from ${STAGE_LABEL[t.fromStage]} to ${STAGE_LABEL[t.toStage]}`;
        const rec = await this.latestRecord(subject, id);
        const clear = { decidedById: null, decidedAt: null, decisionComment: null, decisionOutcome: null };
        if (t.status === 'ADVANCED_BY_SETJEKA') {
          // Setjeka moved the project itself: the stage stays; only the
          // client's sign-off is asked for again.
          if (!t.decidedAt) throw new BadRequestException('The client has not signed this move yet');
          await this.prisma.stageTransition.update({ where: { id }, data: clear });
        } else if (t.status === 'REJECTED') {
          if (t.project.stage !== t.fromStage) throw new BadRequestException('The project has moved stage since; request a new move instead');
          await this.prisma.stageTransition.update({ where: { id }, data: { ...clear, status: 'PENDING' } });
        } else if (t.status === 'APPROVED') {
          // The approval moved the project on; reopening moves it back, but
          // only if nothing has happened at a later stage since.
          const later = await this.prisma.stageTransition.findFirst({ where: { projectId: t.projectId, createdAt: { gt: t.createdAt }, status: { not: 'REJECTED' } } });
          if (later || t.project.stage !== t.toStage) throw new BadRequestException('The project has moved on since this approval; it cannot be reopened');
          await this.prisma.$transaction([
            this.prisma.stageTransition.update({ where: { id }, data: { ...clear, status: 'PENDING' } }),
            this.prisma.project.update({ where: { id: t.projectId }, data: { stage: t.fromStage } }),
          ]);
        } else throw new BadRequestException('The client has not decided on this move');
        return { projectId: t.projectId, opportunityId: null, title, previousOutcome: t.decisionOutcome ?? t.status, approvalRecordId: rec?.id ?? null, module: 'STAGE_GATE', entityType: 'STAGE_TRANSITION', entityId: id, clientLink: `/portal/projects/${t.projectId}#approvals` };
      }
      case 'VARIATION': {
        const v = await this.prisma.variation.findUnique({ where: { id } });
        if (!v) throw new NotFoundException('Variation not found');
        if (v.status !== 'APPROVED' && v.status !== 'REJECTED') throw new BadRequestException('The client has not decided on this variation');
        if (v.status === 'APPROVED' && v.contractId && v.decidedAt) {
          // A payment certificate issued since may already include it.
          const certified = await this.prisma.valuation.findFirst({ where: { contractId: v.contractId, status: { in: ['CERTIFIED', 'APPROVED', 'PAID'] }, createdAt: { gt: v.decidedAt } } });
          if (certified) throw new BadRequestException(`A payment certificate (${certified.number}) has been issued on this contract since the variation was approved; it cannot be reopened`);
        }
        const rec = await this.latestRecord(subject, id);
        await this.prisma.variation.update({ where: { id }, data: { status: 'SUBMITTED', decidedById: null, decidedAt: null, decisionComment: null, decisionOutcome: null } });
        return { projectId: v.projectId, opportunityId: null, title: `Variation ${v.number}: ${v.title}`, previousOutcome: v.decisionOutcome ?? v.status, approvalRecordId: rec?.id ?? null, module: 'COMMERCIAL', entityType: 'VARIATION', entityId: id, clientLink: `/projects/${v.projectId}?tab=commercial&ctab=variations&variation=${id}` };
      }
      case 'DOCUMENT_REVISION': {
        // `id` is the revision; its latest decided request is reopened.
        const r = await this.prisma.documentApprovalRequest.findFirst({ where: { revisionId: id, status: 'DECIDED' }, orderBy: { decidedAt: 'desc' }, include: { revision: { include: { document: true } } } });
        if (!r) throw new BadRequestException('The client has not decided on this document');
        const rec = await this.latestRecord(subject, id);
        await this.prisma.documentApprovalRequest.update({ where: { id: r.id }, data: { status: 'PENDING', outcome: null, comment: null, decidedById: null, decidedAt: null } });
        return { projectId: r.projectId, opportunityId: null, title: `${r.revision.document.name} (Rev ${r.revision.revisionNumber})`, previousOutcome: r.outcome, approvalRecordId: rec?.id ?? null, module: 'DOCUMENTS', entityType: 'DOCUMENT_REVISION', entityId: id, clientLink: `/projects/${r.projectId}?tab=documents` };
      }
      case 'PAYMENT_CERTIFICATE': {
        const v = await this.prisma.valuation.findUnique({ where: { id } });
        if (!v) throw new NotFoundException('Payment certificate not found');
        if (v.status === 'PAID') throw new BadRequestException('This certificate has been paid; it cannot be reopened');
        if (v.status !== 'APPROVED' && v.status !== 'REJECTED') throw new BadRequestException('The client has not decided on this certificate');
        const rec = await this.latestRecord(subject, id);
        await this.prisma.valuation.update({ where: { id }, data: { status: 'CERTIFIED', decidedById: null, decidedAt: null, decisionOutcome: null, decisionComment: null } });
        return { projectId: v.projectId, opportunityId: null, title: `Payment certificate ${v.certificateNumber ?? `valuation ${v.number}`}`, previousOutcome: v.decisionOutcome ?? v.status, approvalRecordId: rec?.id ?? null, module: 'COMMERCIAL', entityType: 'VALUATION', entityId: id, clientLink: `/projects/${v.projectId}?tab=commercial&ctab=contracts` };
      }
      case 'INVESTMENT_DECISION': {
        const d = await this.prisma.investmentDecision.findUnique({ where: { id }, include: { opportunity: { select: { name: true, stage: true } } } });
        if (!d) throw new NotFoundException('Investment decision not found');
        if (d.status === 'PENDING') throw new BadRequestException('The client has not decided yet');
        if (d.opportunity.stage === 'APPROVED' || d.opportunity.stage === 'CONVERTED') {
          throw new BadRequestException(`The opportunity is already ${d.opportunity.stage === 'APPROVED' ? 'at Approved: move it back to Under evaluation first' : 'a project'}`);
        }
        const latest = await this.prisma.investmentDecision.findFirst({ where: { opportunityId: d.opportunityId }, orderBy: { createdAt: 'desc' } });
        if (latest?.id !== d.id) throw new BadRequestException('Only the latest decision can be reopened');
        await this.prisma.investmentDecision.update({ where: { id }, data: { status: 'PENDING', outcome: null, decidedById: null, decidedAt: null, decisionComment: null, approvalRecordId: null } });
        return { projectId: null, opportunityId: d.opportunityId, title: `Investment decision: ${d.opportunity.name}`, previousOutcome: d.outcome ?? d.status, approvalRecordId: d.approvalRecordId, module: 'STAGE_GATE', entityType: 'OPPORTUNITY', entityId: d.opportunityId, clientLink: `/portal/opportunities/${d.opportunityId}` };
      }
      case 'CLIENT_VISION': {
        const o = await this.prisma.opportunity.findUnique({ where: { id } });
        if (!o) throw new NotFoundException('Opportunity not found');
        if (!o.visionConfirmedAt) throw new BadRequestException('The client has not confirmed the vision');
        if (o.stage === 'CONVERTED') throw new BadRequestException('This development is already a project');
        await this.prisma.opportunity.update({ where: { id }, data: { visionConfirmedAt: null, visionConfirmedById: null } });
        await this.prisma.developmentMilestone.updateMany({ where: { opportunityId: id, key: 'CLIENT_VISION' }, data: { actualDate: null } });
        return { projectId: null, opportunityId: id, title: `The vision for ${o.name}`, previousOutcome: 'CONFIRMED', approvalRecordId: null, module: 'STAGE_GATE', entityType: 'OPPORTUNITY', entityId: id, clientLink: `/portal/opportunities/${id}` };
      }
      case 'CONCEPT_APPROVAL':
        return this.reopenConcept(id);
    }
  }

  /** The client's concept approval (item 18): back to the client while the
   * project is still at Concept (or earlier). */
  protected async reopenConcept(id: string): Promise<Reopened> {
    const c = await this.prisma.conceptApproval.findUnique({ where: { id } });
    if (!c) throw new NotFoundException('Concept approval not found');
    if (c.status !== 'APPROVED' && c.status !== 'REJECTED') throw new BadRequestException('The client has not decided on the concept');
    const project = await this.prisma.project.findUniqueOrThrow({ where: { id: c.projectId }, select: { stage: true, name: true } });
    if (!['INCEPTION', 'CONCEPT'].includes(project.stage)) throw new BadRequestException('The project has moved on to design since; it cannot be reopened');
    const latest = await this.prisma.conceptApproval.findFirst({ where: { projectId: c.projectId }, orderBy: { createdAt: 'desc' } });
    if (latest?.id !== c.id) throw new BadRequestException('Only the latest concept approval can be reopened');
    await this.prisma.conceptApproval.update({ where: { id }, data: { status: 'PENDING', outcome: null, decidedById: null, decidedAt: null, decisionComment: null, approvalRecordId: null } });
    return { projectId: c.projectId, opportunityId: null, title: `${project.name}: concept design`, previousOutcome: c.outcome ?? c.status, approvalRecordId: c.approvalRecordId, module: 'STAGE_GATE', entityType: 'PROJECT', entityId: c.projectId, clientLink: `/portal/projects/${c.projectId}#concept` };
  }
}
