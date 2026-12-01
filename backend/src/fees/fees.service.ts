import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import type { FeeFrequency } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuditLogService } from '../audit-log/audit-log.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { letterPdf } from '../common/letter-pdf.js';
import { formatDay } from '../common/dates.js';

export const invoiceRef = (i: { number: number; externalNumber: string | null }) => i.externalNumber || `INV-${String(i.number).padStart(4, '0')}`;
const money = (n: number, ccy: string) => `${ccy} ${n.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const round2 = (n: number) => Math.round(n * 100) / 100;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** Setjeka's own fee on each project (29 Nov 2026 review, item 6: "what I
 * actually need for a project commercially is just ... fees ... we get paid
 * 100,000 a month for six months"). A schedule makes the instalments, each
 * is invoiced (a PDF on the letterhead, or Setjeka's own invoice uploaded),
 * "payment received on <date>" is ticked against the invoice, and the
 * statement shows invoiced, paid and outstanding.
 *
 * Setjeka's administrators manage it: it is the company's own money, kept
 * in Finance apart from a project's Commercial (the user, 1 Dec 2026). The
 * project's client sees their own invoices and statement; nobody else does
 * (not Setjeka's other staff, the QS or a contractor). An invoice with no
 * project is to whoever billTo names, and only administrators see it. */
@Injectable()
export class FeesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    private readonly notifications: NotificationsService,
  ) {}

  /** 'setjeka' may manage; 'client' may read; anyone else is refused. */
  async access(projectId: string, userId: string): Promise<'setjeka' | 'client'> {
    const [user, project] = await Promise.all([
      this.prisma.user.findUnique({ where: { id: userId }, select: { role: true, accountType: true } }),
      this.prisma.project.findUnique({ where: { id: projectId }, select: { id: true } }),
    ]);
    if (!project) throw new NotFoundException('Project not found');
    if (user?.role === 'ADMIN') return 'setjeka';
    if (await this.prisma.projectMember.findFirst({ where: { projectId, userId, role: 'CLIENT' } })) return 'client';
    if (user?.accountType === 'INTERNAL') throw new ForbiddenException("Setjeka's fees are in Finance, open to its administrators");
    throw new NotFoundException('Project not found');
  }

  private async setjeka(projectId: string | null, userId: string) {
    if (projectId === null) {
      const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { role: true } });
      if (user?.role !== 'ADMIN') throw new ForbiddenException("Only Setjeka's administrators manage its finances");
      return;
    }
    if ((await this.access(projectId, userId)) !== 'setjeka') throw new ForbiddenException("Only Setjeka manages its fees");
  }

  private project(projectId: string) {
    return this.prisma.project.findUniqueOrThrow({ where: { id: projectId }, select: { id: true, name: true, projectCode: true, currency: true, client: true } });
  }

  async overview(projectId: string, userId: string) {
    const who = await this.access(projectId, userId);
    const [project, schedule, instalments, invoices] = await Promise.all([
      this.project(projectId),
      this.prisma.feeSchedule.findUnique({ where: { projectId } }),
      this.prisma.feeInstalment.findMany({ where: { projectId }, orderBy: { dueDate: 'asc' } }),
      this.prisma.feeInvoice.findMany({ where: { projectId }, orderBy: { number: 'asc' } }),
    ]);
    const live = invoices.filter((i) => i.status !== 'CANCELLED');
    const invoiced = round2(live.reduce((s, i) => s + i.total, 0));
    const paid = round2(live.reduce((s, i) => s + (i.status === 'PAID' ? (i.paidAmount ?? i.total) : 0), 0));
    const scheduled = round2(instalments.reduce((s, i) => s + i.amount, 0));
    const shown = who === 'client' ? live : invoices;
    return {
      access: who,
      currency: project.currency,
      schedule: who === 'setjeka' ? schedule : null,
      instalments: who === 'setjeka' ? instalments.map((i) => ({ ...i, invoice: invoices.find((v) => v.instalmentId === i.id && v.status !== 'CANCELLED') ?? null })) : [],
      invoices: shown.map((i) => ({ ...i, reference: invoiceRef(i) })),
      statement: { scheduled, invoiced, paid, outstanding: round2(invoiced - paid), notYetInvoiced: round2(Math.max(0, scheduled - live.filter((i) => i.instalmentId).reduce((s, i) => s + i.amount, 0))) },
    };
  }

  /** The instalments a schedule makes: one per month (or quarter) from the
   * start to the end, or one for a once-off fee. */
  static instalmentsFor(amount: number, frequency: FeeFrequency, start: Date, end: Date) {
    const out: { dueDate: Date; amount: number; description: string }[] = [];
    if (frequency === 'ONCE') return [{ dueDate: start, amount, description: 'Fee' }];
    const step = frequency === 'MONTHLY' ? 1 : 3;
    const d = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate()));
    while (d <= end && out.length < 240) {
      const label = frequency === 'MONTHLY' ? `${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}` : `Quarter from ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
      out.push({ dueDate: new Date(d), amount, description: `Fee for ${label}` });
      d.setUTCMonth(d.getUTCMonth() + step);
    }
    return out;
  }

  async setSchedule(projectId: string, userId: string, dto: { amount: number; frequency: FeeFrequency; startDate: string; endDate: string; vatPct?: number; notes?: string }) {
    await this.setjeka(projectId, userId);
    const start = new Date(dto.startDate);
    const end = new Date(dto.endDate);
    if (!(dto.amount > 0)) throw new BadRequestException('The fee must be more than 0');
    if (end < start) throw new BadRequestException('The end date is before the start date');
    const before = await this.prisma.feeSchedule.findUnique({ where: { projectId } });
    const data = { amount: dto.amount, frequency: dto.frequency, startDate: start, endDate: end, vatPct: dto.vatPct ?? 0, notes: dto.notes?.trim() || null, updatedById: userId };
    const schedule = await this.prisma.feeSchedule.upsert({ where: { projectId }, update: data, create: { projectId, ...data } });
    // Replace the schedule's instalments that aren't invoiced yet; invoiced
    // ones stand (their invoice is a record).
    const invoicedIds = (await this.prisma.feeInvoice.findMany({ where: { projectId, instalmentId: { not: null }, status: { not: 'CANCELLED' } }, select: { instalmentId: true } })).map((i) => i.instalmentId!);
    await this.prisma.feeInstalment.deleteMany({ where: { projectId, fromSchedule: true, id: { notIn: invoicedIds } } });
    const kept = await this.prisma.feeInstalment.findMany({ where: { projectId, id: { in: invoicedIds } }, select: { dueDate: true } });
    const keptMonths = new Set(kept.map((k) => k.dueDate.toISOString().slice(0, 7)));
    const fresh = FeesService.instalmentsFor(dto.amount, dto.frequency, start, end).filter((i) => !keptMonths.has(i.dueDate.toISOString().slice(0, 7)));
    if (fresh.length) await this.prisma.feeInstalment.createMany({ data: fresh.map((i) => ({ ...i, projectId, fromSchedule: true })) });
    await this.audit.log({
      userId,
      action: before ? 'EDIT' : 'CREATE',
      module: 'COMMERCIAL',
      entityType: 'FEE_SCHEDULE',
      entityId: schedule.id,
      projectId,
      metadata: { kind: 'FIELD_EDIT', model: 'FeeSchedule', changes: before ? diff(before, schedule, ['amount', 'frequency', 'startDate', 'endDate', 'vatPct', 'notes']) : [] },
    });
    return this.overview(projectId, userId);
  }

  async addInstalment(projectId: string, userId: string, dto: { dueDate: string; amount: number; description: string }) {
    await this.setjeka(projectId, userId);
    if (!(dto.amount > 0)) throw new BadRequestException('The amount must be more than 0');
    await this.prisma.feeInstalment.create({ data: { projectId, dueDate: new Date(dto.dueDate), amount: dto.amount, description: dto.description.trim() || 'Fee', fromSchedule: false } });
    return this.overview(projectId, userId);
  }

  async removeInstalment(projectId: string, userId: string, id: string) {
    await this.setjeka(projectId, userId);
    const i = await this.prisma.feeInstalment.findFirst({ where: { id, projectId } });
    if (!i) throw new NotFoundException('Instalment not found');
    if (await this.prisma.feeInvoice.findFirst({ where: { instalmentId: id, status: { not: 'CANCELLED' } } })) throw new BadRequestException('This instalment has been invoiced; cancel the invoice first');
    await this.prisma.feeInvoice.updateMany({ where: { instalmentId: id }, data: { instalmentId: null } });
    await this.prisma.feeInstalment.delete({ where: { id } });
    return this.overview(projectId, userId);
  }

  /** Next number in the one sequence across all projects. Retried if two
   * invoices are raised at the same moment (the number is unique). */
  async createNumbered(data: Omit<Prisma.FeeInvoiceUncheckedCreateInput, 'number'>) {
    for (let attempt = 0; attempt < 5; attempt++) {
      const max = await this.prisma.feeInvoice.aggregate({ _max: { number: true } });
      try {
        return await this.prisma.feeInvoice.create({ data: { ...data, number: (max._max.number ?? 0) + 1 } });
      } catch (e) {
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002' && String(e.meta?.target ?? '').includes('number')) continue;
        throw e;
      }
    }
    throw new BadRequestException('Could not number the invoice; please try again');
  }

  async raise(projectId: string, userId: string, dto: { instalmentId?: string; amount?: number; description?: string; invoiceDate?: string; dueDate?: string; vatPct?: number }, upload?: { storedName: string; originalFilename: string; mimeType: string; externalNumber?: string }) {
    await this.setjeka(projectId, userId);
    const [project, schedule, me] = await Promise.all([
      this.project(projectId),
      this.prisma.feeSchedule.findUnique({ where: { projectId } }),
      this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { fullName: true } }),
    ]);
    let amount = dto.amount;
    let description = dto.description?.trim();
    if (dto.instalmentId) {
      const inst = await this.prisma.feeInstalment.findFirst({ where: { id: dto.instalmentId, projectId } });
      if (!inst) throw new NotFoundException('Instalment not found');
      if (await this.prisma.feeInvoice.findFirst({ where: { instalmentId: inst.id, status: { not: 'CANCELLED' } } })) throw new BadRequestException('This instalment is already invoiced');
      // A cancelled invoice may still hold the link; free it.
      await this.prisma.feeInvoice.updateMany({ where: { instalmentId: inst.id }, data: { instalmentId: null } });
      amount ??= inst.amount;
      description ||= inst.description;
    }
    if (!(amount && amount > 0)) throw new BadRequestException('Give the amount to invoice');
    // An uploaded invoice was made elsewhere: the amount given is its total,
    // unless a VAT rate is given with it.
    const vatPct = dto.vatPct ?? (upload ? 0 : (schedule?.vatPct ?? 0));
    const vat = round2((amount * vatPct) / 100);
    const invoiceDate = dto.invoiceDate ? new Date(dto.invoiceDate) : new Date();
    const inv = await this.createNumbered({
      projectId,
      instalmentId: dto.instalmentId ?? null,
      invoiceDate,
      dueDate: dto.dueDate ? new Date(dto.dueDate) : new Date(invoiceDate.getTime() + 30 * 86_400_000),
      description: description || 'Project management fee',
      amount,
      vatPct,
      vat,
      total: round2(amount + vat),
      currency: project.currency,
      createdById: userId,
      createdByName: me.fullName,
      storedName: upload?.storedName ?? null,
      originalFilename: upload?.originalFilename ?? null,
      mimeType: upload?.mimeType ?? null,
      externalNumber: upload?.externalNumber?.trim() || null,
    });
    await this.audit.log({ userId, action: 'CREATE', module: 'COMMERCIAL', entityType: 'FEE_INVOICE', entityId: inv.id, projectId, metadata: { kind: 'CREATED', reference: invoiceRef(inv), total: inv.total, uploaded: Boolean(upload) } });
    // The client sees it in their portal.
    for (const c of await this.notifications.clientsOf(projectId)) {
      await this.notifications.notify({ userId: c.id, projectId, type: 'PAYMENT_CERTIFICATE_ISSUED', entityType: 'FEE_INVOICE', entityId: inv.id, message: `Setjeka's invoice ${invoiceRef(inv)} for ${money(inv.total, inv.currency)} on ${project.name}`, link: `/portal/projects/${projectId}#fees` });
    }
    return inv;
  }

  private async invoice(projectId: string | null, id: string) {
    const inv = await this.prisma.feeInvoice.findFirst({ where: { id, projectId } });
    if (!inv) throw new NotFoundException('Invoice not found');
    return inv;
  }

  /** "Payment received on <date>" for an invoice. */
  async markPaid(projectId: string | null, userId: string, id: string, dto: { paidAt: string; amount?: number; reference?: string }) {
    await this.setjeka(projectId, userId);
    const inv = await this.invoice(projectId, id);
    if (inv.status === 'CANCELLED') throw new BadRequestException('This invoice is cancelled');
    if (inv.status === 'PAID') throw new BadRequestException('Payment is already recorded on this invoice');
    const updated = await this.prisma.feeInvoice.update({ where: { id }, data: { status: 'PAID', paidAt: new Date(dto.paidAt), paidAmount: dto.amount ?? inv.total, paymentReference: dto.reference?.trim() || null, paymentRecordedById: userId } });
    await this.audit.log({ userId, action: 'EDIT', module: 'COMMERCIAL', entityType: 'FEE_INVOICE', entityId: id, projectId, metadata: { kind: 'PAID', reference: invoiceRef(inv), changes: diff(inv, updated, ['status', 'paidAt', 'paidAmount', 'paymentReference']) } });
    return updated;
  }

  async unmarkPaid(projectId: string | null, userId: string, id: string) {
    await this.setjeka(projectId, userId);
    const inv = await this.invoice(projectId, id);
    if (inv.status !== 'PAID') throw new BadRequestException('No payment is recorded on this invoice');
    const updated = await this.prisma.feeInvoice.update({ where: { id }, data: { status: 'ISSUED', paidAt: null, paidAmount: null, paymentReference: null, paymentRecordedById: null } });
    await this.audit.log({ userId, action: 'EDIT', module: 'COMMERCIAL', entityType: 'FEE_INVOICE', entityId: id, projectId, metadata: { kind: 'UNPAID', reference: invoiceRef(inv), changes: diff(inv, updated, ['status', 'paidAt', 'paidAmount', 'paymentReference']) } });
    return updated;
  }

  /** An invoice is never deleted (its number is used); it can be cancelled
   * while unpaid, with a reason. */
  async cancel(projectId: string | null, userId: string, id: string, reason: string) {
    await this.setjeka(projectId, userId);
    const inv = await this.invoice(projectId, id);
    if (inv.status !== 'ISSUED') throw new BadRequestException(inv.status === 'PAID' ? 'A paid invoice cannot be cancelled' : 'This invoice is already cancelled');
    if (!reason?.trim()) throw new BadRequestException('Give the reason for cancelling it');
    const updated = await this.prisma.feeInvoice.update({ where: { id }, data: { status: 'CANCELLED', cancelledReason: reason.trim() } });
    await this.audit.log({ userId, action: 'EDIT', module: 'COMMERCIAL', entityType: 'FEE_INVOICE', entityId: id, projectId, metadata: { kind: 'CANCELLED', reference: invoiceRef(inv), reason: reason.trim() } });
    return updated;
  }

  /** The uploaded invoice's file, or the platform's PDF on the letterhead. */
  async invoiceFile(projectId: string | null, userId: string, id: string): Promise<{ stored?: string; mimeType?: string; filename: string; pdf?: Uint8Array }> {
    const who = projectId === null ? (await this.setjeka(null, userId), 'setjeka') : await this.access(projectId, userId);
    const inv = await this.invoice(projectId, id);
    if (who === 'client' && inv.status === 'CANCELLED') throw new NotFoundException('Invoice not found');
    const ref = invoiceRef(inv);
    if (inv.storedName) return { stored: inv.storedName, mimeType: inv.mimeType ?? 'application/pdf', filename: inv.originalFilename ?? `${ref}.pdf` };
    // An invoice to someone other than a project's client (company Finance).
    const project = projectId === null ? { name: inv.description, projectCode: null as string | null, client: inv.billTo } : await this.project(projectId);
    const toRows: [string, string][] = projectId === null
      ? [['To', inv.billTo ?? '—'], ...(inv.billToAddress ? ([['Address', inv.billToAddress]] as [string, string][]) : [])]
      : [['To', project.client ?? 'The client'], ['Project', project.name]];
    const pdf = await letterPdf({
      title: `Tax invoice ${ref}`,
      subtitle: projectId === null ? (inv.billTo ?? '') : `${project.name}${project.projectCode ? ` (${project.projectCode})` : ''}`,
      footer: `Setjeka Group · Invoice ${ref}${projectId === null ? '' : ` · ${project.name}`}`,
      blocks: [
        { kind: 'facts', rows: [['Invoice number', ref], ['Invoice date', formatDay(inv.invoiceDate) ?? ''], ['Payment due', formatDay(inv.dueDate) ?? '—'], ...toRows] },
        { kind: 'space', height: 6 },
        {
          kind: 'table',
          columns: [{ label: 'Description', width: 5 }, { label: `Amount (${inv.currency})`, width: 2, align: 'right' }],
          rows: [[inv.description, money(inv.amount, '').trim()], ...(inv.vatPct ? [[`VAT at ${inv.vatPct}%`, money(inv.vat, '').trim()]] : [])],
          totals: ['Total due', money(inv.total, inv.currency)],
        },
        ...(inv.status === 'PAID' && inv.paidAt ? [{ kind: 'text' as const, text: `Payment received on ${formatDay(inv.paidAt)}${inv.paymentReference ? ` (${inv.paymentReference})` : ''}. Thank you.` }] : []),
        ...(inv.status === 'CANCELLED' ? [{ kind: 'text' as const, text: `CANCELLED: ${inv.cancelledReason ?? ''}` }] : []),
      ],
    });
    return { pdf, filename: `${ref}.pdf` };
  }

  /** The statement: every invoice, what was paid and when, and what is
   * outstanding, on the letterhead. */
  async statementPdf(projectId: string, userId: string) {
    const o = await this.overview(projectId, userId);
    const project = await this.project(projectId);
    const live = o.invoices.filter((i) => i.status !== 'CANCELLED');
    const m = (n: number) => money(n, '').trim();
    return letterPdf({
      title: 'Statement of account',
      subtitle: `${project.name}${project.projectCode ? ` (${project.projectCode})` : ''} · ${project.client ?? 'The client'} · as at ${formatDay(new Date())} · ${o.currency}`,
      footer: `Setjeka Group · Statement · ${project.name}`,
      blocks: [
        {
          kind: 'table',
          columns: [{ label: 'Invoice', width: 1.3 }, { label: 'Date', width: 1.3 }, { label: 'Description', width: 3 }, { label: 'Invoiced', width: 1.4, align: 'right' }, { label: 'Paid', width: 1.4, align: 'right' }, { label: 'Paid on', width: 1.3 }],
          rows: live.map((i) => [i.reference, formatDay(i.invoiceDate) ?? '', i.description, m(i.total), i.status === 'PAID' ? m(i.paidAmount ?? i.total) : '', i.paidAt ? (formatDay(i.paidAt) ?? '') : '']),
          totals: ['Total', '', '', m(o.statement.invoiced), m(o.statement.paid), ''],
        },
        { kind: 'facts', rows: [['Invoiced', money(o.statement.invoiced, o.currency)], ['Paid', money(o.statement.paid, o.currency)], ['Outstanding', money(o.statement.outstanding, o.currency)]] },
      ],
    });
  }
}

/** Field-by-field before and after, for the audit log (item 9). */
export function diff(before: Record<string, unknown>, after: Record<string, unknown>, fields: string[]) {
  const norm = (v: unknown) => (v instanceof Date ? v.toISOString() : (v ?? null));
  return fields.filter((f) => JSON.stringify(norm(before[f])) !== JSON.stringify(norm(after[f]))).map((f) => ({ field: f, from: norm(before[f]), to: norm(after[f]) }));
}
