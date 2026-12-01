import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuditLogService } from '../audit-log/audit-log.service.js';
import { FeesService, diff, invoiceRef } from '../fees/fees.service.js';
import { letterPdf } from '../common/letter-pdf.js';
import { formatDay } from '../common/dates.js';

const round2 = (n: number) => Math.round(n * 100) / 100;
const money = (n: number, ccy: string) => `${ccy} ${n.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`.trim();

export interface InvoiceInput {
  projectId?: string;
  instalmentId?: string;
  billTo?: string;
  billToAddress?: string;
  billToEmail?: string;
  currency?: string;
  amount?: number;
  description?: string;
  invoiceDate?: string;
  dueDate?: string;
  vatPct?: number;
  externalNumber?: string;
}

type Upload = { storedName: string; originalFilename: string; mimeType: string };

/** Setjeka Group's own finances (the user, 1 Dec 2026), apart from a
 * project's Commercial: kept simple, "just invoice generation and income".
 * Every invoice the company raises (a project's fee or to anyone else), the
 * payments received on them, and what is still owed. Administrators only:
 * the controller is behind AdminGuard. */
@Injectable()
export class FinanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    private readonly fees: FeesService,
  ) {}

  private async me(userId: string) {
    return this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { fullName: true } });
  }

  private async projectNames(ids: (string | null)[]) {
    const wanted = [...new Set(ids.filter((x): x is string => Boolean(x)))];
    const rows = wanted.length ? await this.prisma.project.findMany({ where: { id: { in: wanted } }, select: { id: true, name: true, projectCode: true, client: true, currency: true } }) : [];
    return new Map(rows.map((r) => [r.id, r]));
  }

  // ---- Invoices ------------------------------------------------------------

  async invoices() {
    const rows = await this.prisma.feeInvoice.findMany({ orderBy: { number: 'desc' } });
    const projects = await this.projectNames(rows.map((r) => r.projectId));
    const now = Date.now();
    return rows.map((r) => {
      const p = r.projectId ? projects.get(r.projectId) : null;
      return {
        ...r,
        reference: invoiceRef(r),
        project: p ? { id: p.id, name: p.name, projectCode: p.projectCode } : null,
        to: r.projectId ? (p?.client ?? 'The client') : (r.billTo ?? '—'),
        overdue: r.status === 'ISSUED' && r.dueDate != null && r.dueDate.getTime() < now,
      };
    });
  }

  /** An invoice for a project's fee (through the project's fees, so its
   * instalments and the client's portal follow), or to anyone else. */
  async raise(userId: string, dto: InvoiceInput, upload?: Upload) {
    if (dto.projectId) {
      return this.fees.raise(dto.projectId, userId, dto, upload ? { ...upload, externalNumber: dto.externalNumber } : undefined);
    }
    const billTo = dto.billTo?.trim();
    if (!billTo) throw new BadRequestException('Say who the invoice is to');
    if (!dto.currency) throw new BadRequestException('Choose the currency');
    if (!(dto.amount && dto.amount > 0)) throw new BadRequestException('Give the amount to invoice');
    const vatPct = dto.vatPct ?? 0;
    const vat = round2((dto.amount * vatPct) / 100);
    const invoiceDate = dto.invoiceDate ? new Date(dto.invoiceDate) : new Date();
    const me = await this.me(userId);
    const inv = await this.fees.createNumbered({
      projectId: null,
      billTo,
      billToAddress: dto.billToAddress?.trim() || null,
      billToEmail: dto.billToEmail?.trim() || null,
      invoiceDate,
      dueDate: dto.dueDate ? new Date(dto.dueDate) : new Date(invoiceDate.getTime() + 30 * 86_400_000),
      description: dto.description?.trim() || 'Professional services',
      amount: dto.amount,
      vatPct,
      vat,
      total: round2(dto.amount + vat),
      currency: dto.currency,
      createdById: userId,
      createdByName: me.fullName,
      storedName: upload?.storedName ?? null,
      originalFilename: upload?.originalFilename ?? null,
      mimeType: upload?.mimeType ?? null,
      externalNumber: dto.externalNumber?.trim() || null,
    });
    await this.audit.log({ userId, action: 'CREATE', module: 'COMMERCIAL', entityType: 'FEE_INVOICE', entityId: inv.id, projectId: null, metadata: { kind: 'CREATED', reference: invoiceRef(inv), total: inv.total, to: billTo, uploaded: Boolean(upload) } });
    return inv;
  }

  private async invoiceProject(id: string) {
    const inv = await this.prisma.feeInvoice.findUnique({ where: { id }, select: { projectId: true } });
    if (!inv) throw new NotFoundException('Invoice not found');
    return inv.projectId;
  }

  async markPaid(userId: string, id: string, dto: { paidAt: string; amount?: number; reference?: string }) {
    return this.fees.markPaid(await this.invoiceProject(id), userId, id, dto);
  }

  async unmarkPaid(userId: string, id: string) {
    return this.fees.unmarkPaid(await this.invoiceProject(id), userId, id);
  }

  async cancel(userId: string, id: string, reason: string) {
    return this.fees.cancel(await this.invoiceProject(id), userId, id, reason);
  }

  async invoiceFile(userId: string, id: string) {
    return this.fees.invoiceFile(await this.invoiceProject(id), userId, id);
  }

  /** A statement for one customer who isn't a project's client (a project's
   * statement is on its fees). */
  async statementPdf(billTo: string) {
    const rows = (await this.prisma.feeInvoice.findMany({ where: { projectId: null, billTo, status: { not: 'CANCELLED' } }, orderBy: { number: 'asc' } }));
    if (!rows.length) throw new NotFoundException('No invoices to this customer');
    const byCcy = new Map<string, typeof rows>();
    for (const r of rows) byCcy.set(r.currency, [...(byCcy.get(r.currency) ?? []), r]);
    const m = (n: number) => money(n, '');
    return letterPdf({
      title: 'Statement of account',
      subtitle: `${billTo} · as at ${formatDay(new Date())}`,
      footer: `Setjeka Group · Statement · ${billTo}`,
      blocks: [...byCcy.entries()].flatMap(([ccy, list]) => {
        const invoiced = round2(list.reduce((s, i) => s + i.total, 0));
        const paid = round2(list.reduce((s, i) => s + (i.status === 'PAID' ? (i.paidAmount ?? i.total) : 0), 0));
        return [
          {
            kind: 'table' as const,
            columns: [{ label: 'Invoice', width: 1.3 }, { label: 'Date', width: 1.3 }, { label: 'Description', width: 3 }, { label: `Invoiced (${ccy})`, width: 1.5, align: 'right' as const }, { label: 'Paid', width: 1.4, align: 'right' as const }, { label: 'Paid on', width: 1.3 }],
            rows: list.map((i) => [invoiceRef(i), formatDay(i.invoiceDate) ?? '', i.description, m(i.total), i.status === 'PAID' ? m(i.paidAmount ?? i.total) : '', i.paidAt ? (formatDay(i.paidAt) ?? '') : '']),
            totals: ['Total', '', '', m(invoiced), m(paid), ''],
          },
          { kind: 'facts' as const, rows: [['Invoiced', money(invoiced, ccy)], ['Paid', money(paid, ccy)], ['Outstanding', money(round2(invoiced - paid), ccy)]] as [string, string][] },
          { kind: 'space' as const, height: 8 },
        ];
      }),
    });
  }

  // ---- Income ---------------------------------------------------------------

  /** Income for the year, per currency (rand and naira are never added
   * together): what was received, month by month, each payment, and what is
   * still owed now. */
  async income(year: number) {
    const from = new Date(Date.UTC(year, 0, 1));
    const to = new Date(Date.UTC(year + 1, 0, 1));
    const invoices = await this.prisma.feeInvoice.findMany({ where: { status: { not: 'CANCELLED' } }, orderBy: { paidAt: 'desc' } });
    const projects = await this.projectNames(invoices.map((i) => i.projectId));
    const now = Date.now();
    const toWhom = (i: (typeof invoices)[number]) => (i.projectId ? (projects.get(i.projectId)?.client ?? 'The client') : (i.billTo ?? '—'));
    const projectOf = (i: (typeof invoices)[number]) => (i.projectId ? (projects.get(i.projectId)?.name ?? null) : null);
    const paidInYear = invoices.filter((i) => i.status === 'PAID' && i.paidAt && i.paidAt >= from && i.paidAt < to);
    const open = invoices.filter((i) => i.status === 'ISSUED');
    const currencies = [...new Set([...paidInYear.map((i) => i.currency), ...open.map((i) => i.currency)])].sort();
    return {
      year,
      currencies: currencies.map((ccy) => {
        const paid = paidInYear.filter((i) => i.currency === ccy);
        const owed = open.filter((i) => i.currency === ccy);
        const months = Array.from({ length: 12 }, () => 0);
        for (const i of paid) months[i.paidAt!.getUTCMonth()] += i.paidAmount ?? i.total;
        return {
          currency: ccy,
          received: round2(paid.reduce((s, i) => s + (i.paidAmount ?? i.total), 0)),
          months: months.map(round2),
          outstanding: round2(owed.reduce((s, i) => s + i.total, 0)),
          overdue: round2(owed.filter((i) => i.dueDate && i.dueDate.getTime() < now).reduce((s, i) => s + i.total, 0)),
        };
      }),
      received: paidInYear.map((i) => ({ id: i.id, reference: invoiceRef(i), from: toWhom(i), project: projectOf(i), amount: i.paidAmount ?? i.total, currency: i.currency, paidAt: i.paidAt, paymentReference: i.paymentReference })),
      owing: open
        .sort((a, b) => (a.dueDate?.getTime() ?? 0) - (b.dueDate?.getTime() ?? 0))
        .map((i) => ({ id: i.id, reference: invoiceRef(i), to: toWhom(i), project: projectOf(i), total: i.total, currency: i.currency, dueDate: i.dueDate, overdue: Boolean(i.dueDate && i.dueDate.getTime() < now) })),
    };
  }

  // ---- Notes on company records -------------------------------------------

  /** Notes on an invoice (the standing rule: every record gets its notes
   * thread). Administrators only, like the rest of Finance. */
  private async noteTarget(kind: string, id: string) {
    if (kind === 'invoice') {
      const inv = await this.prisma.feeInvoice.findUnique({ where: { id }, select: { id: true, projectId: true } });
      if (!inv) throw new NotFoundException('Invoice not found');
      return { entityType: 'FEE_INVOICE' as const, projectId: inv.projectId };
    }
    throw new NotFoundException('Not found');
  }

  async notes(kind: string, id: string) {
    const t = await this.noteTarget(kind, id);
    return this.prisma.comment.findMany({ where: { entityType: t.entityType, entityId: id }, include: { author: { select: { id: true, fullName: true } } }, orderBy: { createdAt: 'asc' } });
  }

  async addNote(userId: string, kind: string, id: string, body: string) {
    const t = await this.noteTarget(kind, id);
    if (!body?.trim()) throw new BadRequestException('Write the note');
    return this.prisma.comment.create({ data: { entityType: t.entityType, entityId: id, projectId: t.projectId, authorId: userId, body: body.trim() }, include: { author: { select: { id: true, fullName: true } } } });
  }
}
