import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { AuditLogService } from '../audit-log/audit-log.service.js';
import { SitePhotosService } from './site-photos.service.js';

/** Setjeka disputes a contractor's upload on the upload itself (29 Nov 2026
 * review, item 11: "the contractor is saying they've completed works on 7th
 * floor, but we know that they're only halfway there. We need to be able to
 * go into our own pictures"). Setjeka states what it disputes and attaches
 * its own photos as evidence; the uploader is told, can read it and see the
 * evidence attached, and Setjeka closes it with the outcome. */
@Injectable()
export class PhotoDisputesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly photos: SitePhotosService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditLogService,
  ) {}

  private async internal(userId: string) {
    const u = await this.prisma.user.findUnique({ where: { id: userId }, select: { role: true, accountType: true, fullName: true } });
    return { ok: u?.role === 'ADMIN' || u?.accountType === 'INTERNAL', fullName: u?.fullName ?? '' };
  }

  async list(projectId: string, userId: string, photoId: string) {
    await this.photos.findOne(projectId, userId, photoId);
    const rows = await this.prisma.photoDispute.findMany({ where: { projectId, photoId }, orderBy: { createdAt: 'desc' } });
    const ids = [...new Set(rows.flatMap((r) => r.evidencePhotoIds))];
    const evidence = ids.length ? await this.prisma.sitePhoto.findMany({ where: { id: { in: ids } }, select: { id: true, caption: true, takenAt: true, uploadedBy: { select: { fullName: true } } } }) : [];
    return rows.map((r) => ({ ...r, evidence: r.evidencePhotoIds.map((id) => evidence.find((e) => e.id === id)).filter(Boolean) }));
  }

  async raise(projectId: string, userId: string, photoId: string, dto: { statement: string; evidencePhotoIds?: string[] }) {
    const me = await this.internal(userId);
    if (!me.ok) throw new ForbiddenException('Only Setjeka disputes an upload');
    const photo = await this.prisma.sitePhoto.findFirst({ where: { id: photoId, projectId }, include: { uploadedBy: { select: { id: true, accountType: true, role: true } } } });
    if (!photo) throw new NotFoundException('Photo not found');
    if (photo.uploadedBy.accountType === 'INTERNAL' || photo.uploadedBy.role === 'ADMIN') throw new BadRequestException("This is one of Setjeka's own photos; dispute an upload by a contractor or another outside party");
    const statement = dto.statement?.trim();
    if (!statement || statement.length < 5) throw new BadRequestException('Say what is disputed');
    const evidenceIds = [...new Set(dto.evidencePhotoIds ?? [])];
    if (evidenceIds.length) {
      const own = await this.prisma.sitePhoto.findMany({ where: { id: { in: evidenceIds }, projectId, uploadedBy: { OR: [{ accountType: 'INTERNAL' }, { role: 'ADMIN' }] } }, select: { id: true } });
      if (own.length !== evidenceIds.length) throw new BadRequestException("Evidence must be Setjeka's own photos on this project");
    }
    const d = await this.prisma.photoDispute.create({ data: { projectId, photoId, statement, evidencePhotoIds: evidenceIds, raisedById: userId, raisedByName: me.fullName } });
    await this.audit.log({ userId, action: 'CREATE', module: 'SITE_PHOTOS', entityType: 'PHOTO_DISPUTE', entityId: d.id, projectId, metadata: { kind: 'CREATED', photoId, evidence: evidenceIds.length } });
    await this.notifications.notify({
      userId: photo.uploadedBy.id,
      projectId,
      type: 'PHOTO_DISPUTED',
      entityType: 'SITE_PHOTO',
      entityId: photoId,
      message: `Setjeka disputes your site photo${photo.caption ? ` "${photo.caption}"` : ''}: ${statement}`,
      link: `/projects/${projectId}?tab=photos&photo=${photoId}`,
    });
    return d;
  }

  async resolve(projectId: string, userId: string, photoId: string, id: string, resolution: string) {
    const me = await this.internal(userId);
    if (!me.ok) throw new ForbiddenException('Only Setjeka closes a dispute');
    const d = await this.prisma.photoDispute.findFirst({ where: { id, projectId, photoId } });
    if (!d) throw new NotFoundException('Dispute not found');
    if (d.status !== 'OPEN') throw new BadRequestException('This dispute is already closed');
    if (!resolution?.trim()) throw new BadRequestException('Say how it was resolved');
    const updated = await this.prisma.photoDispute.update({ where: { id }, data: { status: 'RESOLVED', resolution: resolution.trim(), resolvedAt: new Date(), resolvedById: userId, resolvedByName: me.fullName } });
    await this.audit.log({ userId, action: 'EDIT', module: 'SITE_PHOTOS', entityType: 'PHOTO_DISPUTE', entityId: id, projectId, metadata: { kind: 'RESOLVED', resolution: resolution.trim() } });
    return updated;
  }
}
