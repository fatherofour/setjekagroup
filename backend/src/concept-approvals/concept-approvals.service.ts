import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { SignoffService, type RequestMeta } from '../signoff/signoff.service.js';
import { OUTCOME_LABEL, isApproval, resolveOutcome, type DecisionDto } from '../signoff/dto/decision.dto.js';
import { formatDay } from '../common/dates.js';

const PERSON = { select: { id: true, fullName: true } } as const;

/** The client approves the concept design before design proceeds (29 Nov
 * 2026 review, item 18: "sometimes you have to have the client to approve a
 * concept before you can go ahead and then start doing the design"). Like
 * the investment decision: Setjeka sends it, the client decides and signs it
 * on the portal (approved, approved with comments, rejected, rejected with
 * comments), and the project can't be put forward from Concept to Design
 * until the latest answer is an approval. Locked once decided; Setjeka can
 * reopen it (ReopenService). */
@Injectable()
export class ConceptApprovalsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly signoff: SignoffService,
  ) {}

  private async who(projectId: string, userId: string) {
    const [user, project, client] = await Promise.all([
      this.prisma.user.findUnique({ where: { id: userId }, select: { role: true, accountType: true } }),
      this.prisma.project.findUnique({ where: { id: projectId }, select: { id: true, name: true, stage: true } }),
      this.prisma.projectMember.findFirst({ where: { projectId, userId, role: 'CLIENT' } }),
    ]);
    if (!project) throw new NotFoundException('Project not found');
    const internal = user?.role === 'ADMIN' || user?.accountType === 'INTERNAL';
    const member = internal || Boolean(await this.prisma.projectMember.findFirst({ where: { projectId, userId } }));
    if (!member) throw new NotFoundException('Project not found');
    return { internal, client: !internal && Boolean(client) && user?.accountType === 'EXTERNAL', project };
  }

  async list(projectId: string, userId: string) {
    await this.who(projectId, userId);
    return this.prisma.conceptApproval.findMany({ where: { projectId }, include: { requestedBy: PERSON, decidedBy: PERSON }, orderBy: { createdAt: 'desc' } });
  }

  /** Whether the latest concept approval is the client's approval. */
  async approved(projectId: string) {
    const latest = await this.prisma.conceptApproval.findFirst({ where: { projectId }, orderBy: { createdAt: 'desc' } });
    return latest?.status === 'APPROVED';
  }

  async request(projectId: string, userId: string, dto: { summary: string; comment?: string; documentIds?: string[] }) {
    const w = await this.who(projectId, userId);
    if (!w.internal) throw new ForbiddenException('Setjeka sends the concept to the client');
    if (!['INCEPTION', 'CONCEPT'].includes(w.project.stage)) throw new BadRequestException('The concept is approved at the Concept stage');
    if (await this.prisma.conceptApproval.findFirst({ where: { projectId, status: 'PENDING' } })) throw new BadRequestException('The concept is already with the client');
    const docs = dto.documentIds?.length ? await this.prisma.projectDocument.findMany({ where: { id: { in: dto.documentIds }, projectId, deletedAt: null }, select: { id: true } }) : [];
    if (docs.length !== (dto.documentIds?.length ?? 0)) throw new BadRequestException('A document is not on this project');
    // The client must be able to open the drawings it approves.
    if (docs.length) await this.prisma.projectDocument.updateMany({ where: { id: { in: docs.map((d) => d.id) } }, data: { clientVisible: true } });
    const clients = await this.notifications.clientsOf(projectId);
    if (!clients.length) throw new BadRequestException('This project has no client login yet. Add the client to the team first');
    const row = await this.prisma.conceptApproval.create({
      data: { projectId, summary: dto.summary.trim(), requestComment: dto.comment?.trim() || null, documentIds: docs.map((d) => d.id), requestedById: userId },
      include: { requestedBy: PERSON, decidedBy: PERSON },
    });
    await this.notifications.notifyByEmailToo(
      clients,
      { projectId, type: 'DOCUMENT_APPROVAL_REQUESTED', entityType: 'PROJECT', entityId: projectId, message: `${w.project.name}: Setjeka asks you to approve the concept design`, link: `/portal/projects/${projectId}#concept` },
      {
        subject: `${w.project.name}: please approve the concept design`,
        paragraphs: [`Setjeka asks you to approve the concept design for ${w.project.name} before the design goes further.`, dto.summary.trim(), 'Approve it (with or without comments) or reject it in the portal; you sign as you do other decisions.'],
        action: { label: 'Review and sign', path: `/portal/projects/${projectId}#concept` },
      },
    );
    return row;
  }

  async withdraw(projectId: string, userId: string, id: string) {
    const w = await this.who(projectId, userId);
    if (!w.internal) throw new ForbiddenException('Only Setjeka withdraws it');
    const row = await this.prisma.conceptApproval.findFirst({ where: { id, projectId } });
    if (!row) throw new NotFoundException('Not found');
    if (row.status !== 'PENDING') throw new BadRequestException('Only one still with the client can be withdrawn');
    return this.prisma.conceptApproval.update({ where: { id }, data: { status: 'WITHDRAWN' } });
  }

  /** The client's signed decision. Locked once made (item 8). */
  async decide(projectId: string, userId: string, id: string, dto: DecisionDto, meta: RequestMeta) {
    const w = await this.who(projectId, userId);
    if (!w.client) throw new ForbiddenException('Only the client approves the concept design');
    const row = await this.prisma.conceptApproval.findFirst({ where: { id, projectId }, include: { requestedBy: PERSON } });
    if (!row) throw new NotFoundException('Not found');
    if (row.status !== 'PENDING') throw new BadRequestException('This has already been decided. Ask Setjeka to reopen it if it needs changing');
    const { outcome, comment } = resolveOutcome(dto);
    const docs = row.documentIds.length ? await this.prisma.projectDocument.findMany({ where: { id: { in: row.documentIds } }, select: { name: true } }) : [];
    const record = await this.signoff.sign({
      projectId,
      subject: 'CONCEPT_APPROVAL',
      subjectId: id,
      title: `${w.project.name}: concept design`,
      kind: 'Concept design approval',
      outcome,
      comment,
      signature: dto.signature,
      signedName: dto.signedName,
      requireName: true,
      signerId: userId,
      meta,
      facts: [
        ['Project', w.project.name],
        ['The concept', row.summary],
        ['Drawings', docs.map((d) => d.name).join('; ') || 'None attached'],
        ['Asked for', `${formatDay(row.createdAt)} by ${row.requestedBy.fullName} (Setjeka)`],
        ['The question', 'Approve this concept design, so the design can be developed?'],
      ],
    });
    const updated = await this.prisma.conceptApproval.update({
      where: { id },
      data: { status: isApproval(outcome) ? 'APPROVED' : 'REJECTED', outcome, decidedById: userId, decidedAt: new Date(), decisionComment: comment ?? null, approvalRecordId: record.id },
      include: { requestedBy: PERSON, decidedBy: PERSON },
    });
    await this.signoff.fileInDocuments(record.id, ['Sign-offs and certificates', 'Concept design'], `Concept design - ${OUTCOME_LABEL[outcome]}`).catch(() => undefined);
    for (const p of await this.notifications.setjekaTeamOf(projectId)) {
      await this.notifications.notify({ userId: p.id, projectId, type: 'DOCUMENT_APPROVAL_DECIDED', entityType: 'PROJECT', entityId: projectId, message: `${w.project.name}: the client ${OUTCOME_LABEL[outcome].toLowerCase()} the concept design${comment ? ` - ${comment}` : ''}`, link: `/projects/${projectId}?tab=overview` });
    }
    return updated;
  }
}
