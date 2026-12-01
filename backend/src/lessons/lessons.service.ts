import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { ProjectStage } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuditLogService } from '../audit-log/audit-log.service.js';
import { STAGE_LABEL } from '../reports/report-data.js';
import { letterPdf, type Block } from '../common/letter-pdf.js';
import { formatDay } from '../common/dates.js';
import { diff } from '../fees/fees.service.js';

const STAGES: ProjectStage[] = ['INITIATION', 'INCEPTION', 'CONCEPT', 'DESIGN', 'DOCUMENTATION_PROCUREMENT', 'CONSTRUCTION', 'CLOSEOUT'];

export interface LessonInput {
  stage?: ProjectStage;
  title?: string;
  whatHappened?: string;
  impact?: string | null;
  nextTime?: string;
  category?: string | null;
}

/** Lessons learned at every stage (29 Nov 2026 review, item 20: "at the end
 * of each project, we also have something called lessons learned ... to see
 * how we could have done the project better ... I almost want to add a
 * lessons learned tab at every stage"). What happened, its impact, what to do
 * next time, and who recorded it; and at the end the lessons learned report
 * on the letterhead. Setjeka's own record: outside parties don't see it. */
@Injectable()
export class LessonsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
  ) {}

  private async setjeka(projectId: string, userId: string) {
    const [user, project] = await Promise.all([
      this.prisma.user.findUnique({ where: { id: userId }, select: { role: true, accountType: true, fullName: true } }),
      this.prisma.project.findUnique({ where: { id: projectId }, select: { id: true, name: true, projectCode: true, stage: true, client: true } }),
    ]);
    if (!project) throw new NotFoundException('Project not found');
    if (user?.role !== 'ADMIN' && user?.accountType !== 'INTERNAL') throw new ForbiddenException("Lessons learned are Setjeka's own record");
    return { user: user!, project };
  }

  async list(projectId: string, userId: string) {
    await this.setjeka(projectId, userId);
    const rows = await this.prisma.lessonLearned.findMany({ where: { projectId }, orderBy: [{ createdAt: 'asc' }] });
    return rows.sort((a, b) => STAGES.indexOf(a.stage) - STAGES.indexOf(b.stage));
  }

  async create(projectId: string, userId: string, dto: LessonInput) {
    const { user, project } = await this.setjeka(projectId, userId);
    const row = await this.prisma.lessonLearned.create({
      data: {
        projectId,
        stage: dto.stage ?? project.stage,
        title: dto.title!.trim(),
        whatHappened: dto.whatHappened!.trim(),
        impact: dto.impact?.trim() || null,
        nextTime: dto.nextTime!.trim(),
        category: dto.category?.trim() || null,
        recordedById: userId,
        recordedByName: user.fullName,
      },
    });
    await this.audit.log({ userId, action: 'CREATE', module: 'PROJECT_STRUCTURE', entityType: 'LESSON_LEARNED', entityId: row.id, projectId, metadata: { kind: 'CREATED', title: row.title } });
    return row;
  }

  async update(projectId: string, userId: string, id: string, dto: LessonInput) {
    await this.setjeka(projectId, userId);
    const before = await this.prisma.lessonLearned.findFirst({ where: { id, projectId } });
    if (!before) throw new NotFoundException('Lesson not found');
    const after = await this.prisma.lessonLearned.update({
      where: { id },
      data: {
        stage: dto.stage,
        title: dto.title?.trim(),
        whatHappened: dto.whatHappened?.trim(),
        impact: dto.impact === undefined ? undefined : dto.impact?.trim() || null,
        nextTime: dto.nextTime?.trim(),
        category: dto.category === undefined ? undefined : dto.category?.trim() || null,
      },
    });
    const changes = diff(before, after, ['stage', 'title', 'whatHappened', 'impact', 'nextTime', 'category']);
    await this.audit.log({ userId, action: 'EDIT', module: 'PROJECT_STRUCTURE', entityType: 'LESSON_LEARNED', entityId: id, projectId, metadata: { kind: 'FIELD_EDIT', delegate: 'lessonLearned', recordId: id, changes } });
    return after;
  }

  async remove(projectId: string, userId: string, id: string) {
    await this.setjeka(projectId, userId);
    const row = await this.prisma.lessonLearned.findFirst({ where: { id, projectId } });
    if (!row) throw new NotFoundException('Lesson not found');
    await this.prisma.$transaction([
      this.prisma.comment.deleteMany({ where: { entityType: 'LESSON_LEARNED', entityId: id } }),
      this.prisma.lessonLearned.delete({ where: { id } }),
    ]);
    await this.audit.log({ userId, action: 'DELETE', module: 'PROJECT_STRUCTURE', entityType: 'LESSON_LEARNED', entityId: id, projectId, metadata: { kind: 'DELETED', title: row.title, whatHappened: row.whatHappened } });
  }

  /** The end-of-project lessons learned report, stage by stage. */
  async report(projectId: string, userId: string) {
    const { project } = await this.setjeka(projectId, userId);
    const rows = await this.list(projectId, userId);
    const blocks: Block[] = [
      { kind: 'facts', rows: [['Project', `${project.name}${project.projectCode ? ` (${project.projectCode})` : ''}`], ['Client', project.client ?? '-'], ['Lessons recorded', String(rows.length)], ['As at', formatDay(new Date()) ?? '']] },
    ];
    if (!rows.length) blocks.push({ kind: 'text', text: 'No lessons have been recorded on this project yet.', muted: true });
    for (const stage of STAGES) {
      const here = rows.filter((r) => r.stage === stage);
      if (!here.length) continue;
      blocks.push({ kind: 'heading', text: `Stage ${STAGES.indexOf(stage)}: ${STAGE_LABEL[stage]}` });
      for (const r of here) {
        blocks.push({ kind: 'text', text: `${r.title}${r.category ? ` (${r.category})` : ''}` });
        blocks.push({
          kind: 'facts',
          rows: [
            ['What happened', r.whatHappened],
            ...(r.impact ? ([['Its impact', r.impact]] as [string, string][]) : []),
            ['Next time', r.nextTime],
            ['Recorded by', `${r.recordedByName}, ${formatDay(r.createdAt)}`],
          ],
        });
      }
    }
    return letterPdf({ title: 'Lessons learned', subtitle: `${project.name} · how the project could have been done better, stage by stage`, footer: `Setjeka Group · Lessons learned · ${project.name}`, blocks });
  }
}
