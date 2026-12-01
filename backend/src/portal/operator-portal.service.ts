import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { join } from 'node:path';
import { PrismaService } from '../prisma/prisma.service.js';
import { uploadRootDir } from '../project-documents/upload.util.js';
import { STAGE_LABEL } from '../reports/report-data.js';

const DAY = 86_400_000;

/** Where an activity should be today on its plan: the share of its planned
 * span already elapsed. */
function plannedPercent(start: Date, end: Date, now: number) {
  const s = start.getTime();
  const e = end.getTime();
  if (now <= s) return 0;
  if (now >= e) return 100;
  return Math.round(((now - s) / Math.max(e - s, DAY)) * 100);
}

/** The operator portal (29 Nov 2026 App Review). In hospitality the owner
 * pays Setjeka (the client) and a separate operator runs the hotel (e.g.
 * Mövenpick). The operator sees only: the projects it is on, their stage,
 * the current drawings, and the programme, planned against actual. Never
 * money, the team's contact details, approvals or Setjeka's records.
 * Everything is scoped to projects where the caller is an OPERATOR member,
 * re-read on every request; the rest of the API is closed to an
 * operator-only login by OperatorFenceInterceptor. */
@Injectable()
export class OperatorPortalService {
  constructor(private readonly prisma: PrismaService) {}

  private async assertOperator(userId: string, projectId?: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { accountType: true, status: true } });
    if (!user || user.accountType !== 'EXTERNAL' || user.status !== 'ACTIVE') throw new ForbiddenException('This account has no operator portal access');
    if (!projectId) {
      const any = await this.prisma.projectMember.findFirst({ where: { userId, role: 'OPERATOR' }, select: { id: true } });
      if (!any) throw new ForbiddenException('This account has no operator portal access');
      return;
    }
    const member = await this.prisma.projectMember.findFirst({ where: { projectId, userId, role: 'OPERATOR' }, select: { id: true } });
    if (!member) throw new NotFoundException('Project not found');
  }

  /** Planned against actual, from the latest baseline where there is one
   * (otherwise the current dates stand in for the plan). */
  private async programme(projectId: string) {
    const [acts, baseline] = await Promise.all([
      this.prisma.scheduleActivity.findMany({
        where: { projectId },
        select: { id: true, name: true, activityType: true, parentId: true, startDate: true, endDate: true, durationDays: true, percentComplete: true, status: true, isCriticalPath: true, sortOrder: true },
        orderBy: [{ startDate: 'asc' }, { sortOrder: 'asc' }],
      }),
      this.prisma.scheduleBaseline.findFirst({
        where: { projectId },
        orderBy: { createdAt: 'desc' },
        select: { name: true, createdAt: true, snapshots: { select: { activityId: true, baselineStart: true, baselineEnd: true } } },
      }),
    ]);
    if (!acts.length) return null;
    const now = Date.now();
    const snap = new Map((baseline?.snapshots ?? []).map((s) => [s.activityId, s]));
    const parents = new Set(acts.map((a) => a.parentId).filter(Boolean));
    const rows = acts.map((a) => {
      const b = snap.get(a.id);
      const plannedStart = b?.baselineStart ?? a.startDate;
      const plannedEnd = b?.baselineEnd ?? a.endDate;
      const planned = plannedPercent(plannedStart, plannedEnd, now);
      const slipDays = Math.round((a.endDate.getTime() - plannedEnd.getTime()) / DAY);
      const gap = a.percentComplete - planned;
      return {
        id: a.id,
        name: a.name,
        type: a.activityType,
        summary: parents.has(a.id),
        plannedStart,
        plannedEnd,
        forecastStart: a.startDate,
        forecastEnd: a.endDate,
        plannedPercent: planned,
        actualPercent: a.percentComplete,
        slipDays,
        critical: a.isCriticalPath,
        state: a.percentComplete >= 100 ? 'COMPLETE' : gap <= -10 || slipDays > 0 ? 'BEHIND' : gap >= 10 ? 'AHEAD' : 'ON_TRACK',
        durationDays: a.durationDays,
      };
    });
    // Overall, weighted by duration over the work itself (not summary rows).
    const work = rows.filter((r) => !r.summary && r.type === 'TASK');
    const weight = work.reduce((s, r) => s + Math.max(r.durationDays, 1), 0);
    const avg = (k: 'plannedPercent' | 'actualPercent') => (weight ? Math.round(work.reduce((s, r) => s + Math.max(r.durationDays, 1) * r[k], 0) / weight) : 0);
    const plannedFinish = rows.reduce((m, r) => (r.plannedEnd > m ? r.plannedEnd : m), rows[0].plannedEnd);
    const forecastFinish = rows.reduce((m, r) => (r.forecastEnd > m ? r.forecastEnd : m), rows[0].forecastEnd);
    return {
      baseline: baseline ? { name: baseline.name, setAt: baseline.createdAt } : null,
      plannedPercent: avg('plannedPercent'),
      actualPercent: avg('actualPercent'),
      start: rows.reduce((m, r) => (r.plannedStart < m ? r.plannedStart : m), rows[0].plannedStart),
      plannedFinish,
      forecastFinish,
      finishSlipDays: Math.round((forecastFinish.getTime() - plannedFinish.getTime()) / DAY),
      behind: work.filter((r) => r.state === 'BEHIND').length,
      activities: rows.map(({ durationDays: _d, ...r }) => r),
    };
  }

  async projects(userId: string) {
    await this.assertOperator(userId);
    const memberships = await this.prisma.projectMember.findMany({
      where: { userId, role: 'OPERATOR' },
      select: { project: { select: { id: true, name: true, projectCode: true, stage: true, status: true, location: true, startDate: true, endDate: true } } },
    });
    const out = [];
    for (const { project: p } of memberships) {
      const programme = await this.programme(p.id);
      const drawings = await this.prisma.projectDocument.count({ where: { projectId: p.id, deletedAt: null, drawingKey: { not: null } } });
      out.push({
        ...p,
        stageLabel: STAGE_LABEL[p.stage],
        drawings,
        plannedPercent: programme?.plannedPercent ?? null,
        actualPercent: programme?.actualPercent ?? null,
        forecastFinish: programme?.forecastFinish ?? p.endDate ?? null,
        finishSlipDays: programme?.finishSlipDays ?? null,
      });
    }
    return out;
  }

  async project(userId: string, projectId: string) {
    await this.assertOperator(userId, projectId);
    const [project, docs, programme, pm] = await Promise.all([
      this.prisma.project.findUniqueOrThrow({
        where: { id: projectId },
        select: { id: true, name: true, projectCode: true, description: true, stage: true, status: true, location: true, startDate: true, endDate: true },
      }),
      // The current drawings: the latest revision of each sheet on the register.
      this.prisma.projectDocument.findMany({
        where: { projectId, deletedAt: null, drawingKey: { not: null } },
        select: {
          id: true,
          drawingNumber: true,
          name: true,
          discipline: true,
          revisions: { orderBy: { uploadedAt: 'desc' }, take: 1, select: { id: true, revisionNumber: true, purpose: true, revisionDate: true, uploadedAt: true, originalFilename: true, mimeType: true } },
        },
      }),
      this.programme(projectId),
      // Who to call at Setjeka: the project manager's name only.
      this.prisma.projectMember.findFirst({ where: { projectId, role: 'PROJECT_MANAGER' }, select: { externalName: true, user: { select: { fullName: true } } } }),
    ]);
    const drawings = docs
      .filter((d) => d.revisions.length)
      .map(({ revisions, ...d }) => ({ ...d, current: revisions[0] }))
      .sort((a, b) => (a.drawingNumber ?? '').localeCompare(b.drawingNumber ?? '', 'en', { numeric: true }));
    return {
      project: { ...project, stageLabel: STAGE_LABEL[project.stage] },
      projectManager: pm?.user?.fullName ?? pm?.externalName ?? null,
      drawings,
      programme,
    };
  }

  /** A current drawing's file: only the latest revision of a sheet on a
   * project the operator is on. */
  async drawingFile(userId: string, projectId: string, documentId: string) {
    await this.assertOperator(userId, projectId);
    const doc = await this.prisma.projectDocument.findFirst({
      where: { id: documentId, projectId, deletedAt: null, drawingKey: { not: null } },
      select: { revisions: { orderBy: { uploadedAt: 'desc' }, take: 1, select: { storedFilename: true, originalFilename: true, mimeType: true } } },
    });
    const rev = doc?.revisions[0];
    if (!rev) throw new NotFoundException('Drawing not found');
    return { path: join(uploadRootDir(), rev.storedFilename), filename: rev.originalFilename, mimeType: rev.mimeType };
  }
}
