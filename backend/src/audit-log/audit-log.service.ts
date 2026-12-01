import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import type { PermissionModule, PermissionAction } from '../generated/prisma/enums.js';
import type { Prisma } from '../generated/prisma/client.js';
import { NOT_REVERSIBLE, fieldChanges, type FieldChange } from './audit-edits.js';

export interface AuditLogFilter {
  userId?: string;
  projectId?: string;
  module?: PermissionModule;
  action?: PermissionAction;
  from?: Date;
  to?: Date;
  page?: number;
  pageSize?: number;
}

type Delegate = {
  findUnique: (a: { where: { id: string } }) => Promise<Record<string, unknown> | null>;
  update: (a: { where: { id: string }; data: Record<string, unknown> }) => Promise<Record<string, unknown>>;
};
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;
const same = (a: unknown, b: unknown) => JSON.stringify(a instanceof Date ? a.toISOString() : (a ?? null)) === JSON.stringify(b ?? null);

@Injectable()
export class AuditLogService {
  constructor(private readonly prisma: PrismaService) {}

  log(entry: {
    userId: string;
    action: PermissionAction;
    module: PermissionModule;
    entityType?: string;
    entityId?: string | null;
    projectId?: string | null;
    /** What changed, e.g. { kind: 'FIELD_EDIT', changes: [{ field, from, to }] }. */
    metadata?: Prisma.InputJsonValue;
  }) {
    return this.prisma.auditLogEntry.create({ data: entry });
  }

  async findAll(filter: AuditLogFilter) {
    const page = filter.page ?? 1;
    const pageSize = filter.pageSize ?? 50;
    const where = {
      userId: filter.userId,
      projectId: filter.projectId,
      module: filter.module,
      action: filter.action,
      createdAt: filter.from || filter.to ? { gte: filter.from, lte: filter.to } : undefined,
    };
    const [total, entries] = await Promise.all([
      this.prisma.auditLogEntry.count({ where }),
      this.prisma.auditLogEntry.findMany({
        where,
        include: { user: { select: { id: true, fullName: true, email: true } }, project: { select: { id: true, name: true } } },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);
    return { total, page, pageSize, entries: await this.withReversals(entries) };
  }

  /** Marks each entry that has been reversed, and by whom. */
  private async withReversals<T extends { id: string }>(entries: T[]) {
    if (!entries.length) return entries.map((e) => ({ ...e, reversedBy: null }));
    const reversals = await this.prisma.auditLogEntry.findMany({
      where: { OR: entries.map((e) => ({ metadata: { path: ['reverses'], equals: e.id } })) },
      include: { user: { select: { fullName: true } } },
    });
    return entries.map((e) => {
      const r = reversals.find((x) => (x.metadata as { reverses?: string } | null)?.reverses === e.id);
      return { ...e, reversedBy: r ? { entryId: r.id, by: r.user.fullName, at: r.createdAt } : null };
    });
  }

  async findOne(id: string) {
    const e = await this.prisma.auditLogEntry.findUnique({ where: { id }, include: { user: { select: { id: true, fullName: true, email: true } }, project: { select: { id: true, name: true } } } });
    if (!e) throw new NotFoundException('Audit entry not found');
    const [withRev] = await this.withReversals([e]);
    return { ...withRev, reversible: await this.reversibility(e) };
  }

  /** Whether an edit can be put back, and if not why. */
  private async reversibility(e: { metadata: unknown }) {
    const m = e.metadata as { kind?: string; delegate?: string; recordId?: string; changes?: FieldChange[]; reverses?: string } | null;
    if (m?.kind !== 'FIELD_EDIT' || !m.delegate || !m.recordId) return { ok: false, why: 'Only a simple edit of a record can be reversed' };
    if (!m.changes?.length) return { ok: false, why: 'Nothing changed in this edit' };
    const blocked = m.changes.filter((c) => NOT_REVERSIBLE.has(c.field) || Array.isArray(c.to) || Array.isArray(c.from));
    if (blocked.length === m.changes.length) return { ok: false, why: `Only workflow steps changed (${blocked.map((b) => b.field).join(', ')}); undo those through their own step` };
    const delegate = (this.prisma as unknown as Record<string, Delegate>)[m.delegate];
    const current = delegate ? await delegate.findUnique({ where: { id: m.recordId } }) : null;
    if (!current) return { ok: false, why: 'The record no longer exists' };
    const moved = m.changes.filter((c) => !NOT_REVERSIBLE.has(c.field) && !Array.isArray(c.to) && !same(current[c.field], c.to));
    if (moved.length) return { ok: false, why: `Changed again since: ${moved.map((c) => c.field).join(', ')}` };
    return { ok: true, why: blocked.length ? `Workflow fields are left as they are: ${blocked.map((b) => b.field).join(', ')}` : null };
  }

  /** Puts a simple edit back (item 9), Setjeka's staff only; the reversal is
   * itself an audit entry, pointing at the one it reverses. */
  async reverse(id: string, userId: string, reason?: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { role: true, accountType: true } });
    if (user?.role !== 'ADMIN' && user?.accountType !== 'INTERNAL') throw new ForbiddenException('Only Setjeka can reverse an edit');
    const e = await this.prisma.auditLogEntry.findUnique({ where: { id } });
    if (!e) throw new NotFoundException('Audit entry not found');
    if ((await this.withReversals([e]))[0].reversedBy) throw new BadRequestException('This edit has already been reversed');
    const r = await this.reversibility(e);
    if (!r.ok) throw new BadRequestException(r.why ?? 'This edit cannot be reversed');
    const m = e.metadata as unknown as { delegate: string; recordId: string; changes: FieldChange[] };
    const delegate = (this.prisma as unknown as Record<string, Delegate>)[m.delegate];
    const before = await delegate.findUnique({ where: { id: m.recordId } });
    const data: Record<string, unknown> = {};
    for (const c of m.changes) {
      if (NOT_REVERSIBLE.has(c.field) || Array.isArray(c.to) || Array.isArray(c.from)) continue;
      data[c.field] = typeof c.from === 'string' && ISO.test(c.from) && before?.[c.field] instanceof Date ? new Date(c.from) : c.from;
    }
    const after = await delegate.update({ where: { id: m.recordId }, data });
    return this.log({
      userId,
      action: 'EDIT',
      module: e.module,
      entityType: e.entityType ?? undefined,
      entityId: e.entityId,
      projectId: e.projectId,
      metadata: { kind: 'FIELD_EDIT', delegate: m.delegate, recordId: m.recordId, reverses: e.id, reason: reason?.trim() || null, changes: fieldChanges(before, after) as never },
    });
  }
}
