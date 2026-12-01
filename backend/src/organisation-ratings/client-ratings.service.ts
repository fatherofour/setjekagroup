import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';

/** At the end of a project the client rates each firm, 1 to 5 with a comment,
 * in its portal; Setjeka then adds its own rating on top (29 Nov 2026 review,
 * item 21). Both are kept, and a firm's track record (consultant ranking,
 * RFQ lists) counts both. The client's rating can't be changed once given. */
@Injectable()
export class ClientRatingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  private async client(projectId: string, userId: string) {
    const [user, member, project] = await Promise.all([
      this.prisma.user.findUnique({ where: { id: userId }, select: { accountType: true } }),
      this.prisma.projectMember.findFirst({ where: { projectId, userId, role: 'CLIENT' } }),
      this.prisma.project.findUnique({ where: { id: projectId }, select: { id: true, name: true, stage: true, closureType: true } }),
    ]);
    if (!project || !member || user?.accountType !== 'EXTERNAL') throw new NotFoundException('Project not found');
    return project;
  }

  /** Rating is open at Close-out, or once the project is completed. */
  private open(p: { stage: string; closureType: string | null }) {
    return p.stage === 'CLOSEOUT' || p.closureType === 'COMPLETED';
  }

  async list(projectId: string, userId: string) {
    const project = await this.client(projectId, userId);
    const appointments = await this.prisma.organisationProjectAppointment.findMany({
      where: { projectId, appointmentStatus: { in: ['APPOINTED', 'ACTIVE', 'COMPLETED'] } },
      select: { id: true, role: true, contractor: { select: { id: true, name: true } }, ratings: { where: { raterType: 'CLIENT' }, select: { id: true, stars: true, comment: true, createdAt: true } } },
      orderBy: { createdAt: 'asc' },
    });
    return {
      open: this.open(project),
      firms: appointments.map((a) => ({ appointmentId: a.id, role: a.role, firm: a.contractor.name, yourRating: a.ratings[0] ?? null })),
    };
  }

  async rate(projectId: string, userId: string, dto: { appointmentId: string; stars: number; comment?: string }) {
    const project = await this.client(projectId, userId);
    if (!this.open(project)) throw new ForbiddenException('You rate the firms at the end of the project');
    const a = await this.prisma.organisationProjectAppointment.findFirst({ where: { id: dto.appointmentId, projectId }, select: { id: true, contractorId: true, contractor: { select: { name: true } } } });
    if (!a) throw new NotFoundException('Firm not found on this project');
    if (await this.prisma.organisationRating.count({ where: { appointmentId: a.id, raterType: 'CLIENT' } })) throw new BadRequestException('You have already rated this firm');
    const r = await this.prisma.organisationRating.create({ data: { contractorId: a.contractorId, appointmentId: a.id, raterType: 'CLIENT', stars: dto.stars, comment: dto.comment?.trim() || null, recordedById: userId } });
    for (const p of await this.notifications.setjekaTeamOf(projectId)) {
      await this.notifications.notify({ userId: p.id, projectId, type: 'ACTION_ASSIGNED', entityType: 'PROJECT', entityId: projectId, message: `${project.name}: the client rated ${a.contractor.name} ${dto.stars}/5. Add Setjeka's rating (Contractors › ${a.contractor.name} › Ratings).`, link: `/contractors/${a.contractorId}` });
    }
    return r;
  }
}
