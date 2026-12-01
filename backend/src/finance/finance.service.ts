import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuditLogService } from '../audit-log/audit-log.service.js';
import { FeesService, diff, invoiceRef } from '../fees/fees.service.js';
import { letterPdf } from '../common/letter-pdf.js';
import { formatDay } from '../common/dates.js';

const round2 = (n: number) => Math.round(n * 100) / 100;
const money = (n: number, ccy: string) => `${ccy} ${n.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`.trim();

/** What an expense is for. A list Setjeka can extend later; anything else
 * is "Other". */
export const EXPENSE_CATEGORIES = [
  'Salaries and wages',
  'Rent and office',
  'Travel and accommodation',
  'Vehicle and fuel',
  'Software and subscriptions',
  'Professional fees',
  'Insurance',
  'Telephone and internet',
  'Marketing',
  'Bank charges',
  'Taxes and levies',
  'Equipment',
  'Training',
  'Entertainment',
  'Other',
] as const;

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

export interface ExpenseInput {
  expenseDate: string;
  payee: string;
  category: string;
  description?: string;
  amount: number;
  vatPct?: number;
  currency: string;
  projectId?: string | null;
  paidAt?: string | null;
  paymentMethod?: string;
  reference?: string;
}

type Upload = { storedName: string; originalFilename: string; mimeType: string };

/** Setjeka Group's own finances (the user, 1 Dec 2026): "finance is
 * separate where she handles [the] finance of Setjeka Group, create
 * invoices and have her finances in the system". Apart from a project's
 * Commercial (budgets, estimates, variations, valuations), which stays as it
 * was. Every invoice the company raises (for a project's fee or to anyone
 * else), the payments received, the company's expenses, and the overview.
 * Administrators only: the controller is behind AdminGuard. */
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

  // ---- Fee schedules -------------------------------------------------------

  /** Every project with a fee: the schedule and where it stands. */
  async feeSchedules() {
    const [schedules, invoices, instalments] = await Promise.all([
      this.prisma.feeSchedule.findMany(),
      this.prisma.feeInvoice.findMany({ where: { projectId: { not: null }, status: { not: 'CANCELLED' } } }),
      this.prisma.feeInstalment.findMany(),
    ]);
    const ids = [...new Set([...schedules.map((s) => s.projectId), ...invoices.map((i) => i.projectId!)])];
    const projects = await this.projectNames(ids);
    return ids
      .map((id) => {
        const p = projects.get(id);
        const sch = schedules.find((s) => s.projectId === id) ?? null;
        const inv = invoices.filter((i) => i.projectId === id);
        const invoiced = round2(inv.reduce((s, i) => s + i.total, 0));
        const paid = round2(inv.reduce((s, i) => s + (i.status === 'PAID' ? (i.paidAmount ?? i.total) : 0), 0));
        return {
          projectId: id,
          name: p?.name ?? 'A deleted project',
          projectCode: p?.projectCode ?? null,
          client: p?.client ?? null,
          currency: p?.currency ?? inv[0]?.currency ?? '',
          schedule: sch ? { amount: sch.amount, frequency: sch.frequency, startDate: sch.startDate, endDate: sch.endDate, vatPct: sch.vatPct } : null,
          scheduled: round2(instalments.filter((i) => i.projectId === id).reduce((s, i) => s + i.amount, 0)),
          invoiced,
          paid,
          outstanding: round2(invoiced - paid),
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  // ---- Expenses ------------------------------------------------------------

  async expenses(year?: number) {
    const where = year ? { expenseDate: { gte: new Date(Date.UTC(year, 0, 1)), lt: new Date(Date.UTC(year + 1, 0, 1)) } } : {};
    const rows = await this.prisma.companyExpense.findMany({ where, orderBy: [{ expenseDate: 'desc' }, { createdAt: 'desc' }] });
    const projects = await this.projectNames(rows.map((r) => r.projectId));
    return rows.map((r) => ({ ...r, project: r.projectId ? (projects.get(r.projectId) ?? null) : null, hasReceipt: Boolean(r.storedName), storedName: undefined }));
  }

  private expenseData(dto: Partial<ExpenseInput>) {
    if (dto.category !== undefined && !(EXPENSE_CATEGORIES as readonly string[]).includes(dto.category)) throw new BadRequestException('Choose a category from the list');
    const out: Record<string, unknown> = {};
    if (dto.expenseDate !== undefined) out.expenseDate = new Date(dto.expenseDate);
    if (dto.payee !== undefined) {
      if (!dto.payee.trim()) throw new BadRequestException('Say who was paid');
      out.payee = dto.payee.trim();
    }
    if (dto.category !== undefined) out.category = dto.category;
    if (dto.description !== undefined) out.description = dto.description?.trim() || null;
    if (dto.currency !== undefined) out.currency = dto.currency;
    if (dto.projectId !== undefined) out.projectId = dto.projectId || null;
    if (dto.paidAt !== undefined) out.paidAt = dto.paidAt ? new Date(dto.paidAt) : null;
    if (dto.paymentMethod !== undefined) out.paymentMethod = dto.paymentMethod?.trim() || null;
    if (dto.reference !== undefined) out.reference = dto.reference?.trim() || null;
    return out;
  }

  private withTotals(amount: number, vatPct: number) {
    if (!(amount > 0)) throw new BadRequestException('The amount must be more than 0');
    const vat = round2((amount * vatPct) / 100);
    return { amount, vatPct, vat, total: round2(amount + vat) };
  }

  async createExpense(userId: string, dto: ExpenseInput, receipt?: Upload) {
    const me = await this.me(userId);
    const row = await this.prisma.companyExpense.create({
      data: {
        ...(this.expenseData(dto) as object),
        expenseDate: new Date(dto.expenseDate),
        payee: dto.payee.trim(),
        category: dto.category,
        currency: dto.currency,
        ...this.withTotals(dto.amount, dto.vatPct ?? 0),
        storedName: receipt?.storedName ?? null,
        originalFilename: receipt?.originalFilename ?? null,
        mimeType: receipt?.mimeType ?? null,
        createdById: userId,
        createdByName: me.fullName,
      },
    });
    await this.audit.log({ userId, action: 'CREATE', module: 'COMMERCIAL', entityType: 'COMPANY_EXPENSE', entityId: row.id, projectId: null, metadata: { kind: 'CREATED', payee: row.payee, total: row.total, currency: row.currency } });
    return row;
  }

  private async expense(id: string) {
    const row = await this.prisma.companyExpense.findUnique({ where: { id } });
    if (!row) throw new NotFoundException('Expense not found');
    return row;
  }

  async updateExpense(userId: string, id: string, dto: Partial<ExpenseInput>, receipt?: Upload) {
    const before = await this.expense(id);
    const data: Record<string, unknown> = this.expenseData(dto);
    if (dto.amount !== undefined || dto.vatPct !== undefined) Object.assign(data, this.withTotals(dto.amount ?? before.amount, dto.vatPct ?? before.vatPct));
    if (receipt) Object.assign(data, { storedName: receipt.storedName, originalFilename: receipt.originalFilename, mimeType: receipt.mimeType });
    const row = await this.prisma.companyExpense.update({ where: { id }, data });
    const fields = ['expenseDate', 'payee', 'category', 'description', 'amount', 'vatPct', 'total', 'currency', 'projectId', 'paidAt', 'paymentMethod', 'reference'];
    await this.audit.log({ userId, action: 'EDIT', module: 'COMMERCIAL', entityType: 'COMPANY_EXPENSE', entityId: id, projectId: null, metadata: { kind: 'FIELD_EDIT', model: 'CompanyExpense', changes: diff(before, row, fields), receiptReplaced: Boolean(receipt) } });
    return row;
  }

  async deleteExpense(userId: string, id: string) {
    const row = await this.expense(id);
    await this.prisma.companyExpense.delete({ where: { id } });
    await this.audit.log({ userId, action: 'DELETE', module: 'COMMERCIAL', entityType: 'COMPANY_EXPENSE', entityId: id, projectId: null, metadata: { kind: 'DELETED', payee: row.payee, total: row.total, currency: row.currency, date: row.expenseDate.toISOString() } });
  }

  async receipt(id: string) {
    const row = await this.expense(id);
    if (!row.storedName) throw new NotFoundException('No receipt is attached');
    return { stored: row.storedName, mimeType: row.mimeType ?? 'application/octet-stream', filename: row.originalFilename ?? 'receipt' };
  }

  /** The expenses as CSV, for the accountant. */
  async expensesCsv(year?: number) {
    const rows = await this.expenses(year);
    const q = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const head = ['Date', 'Payee', 'Category', 'Description', 'Project', 'Currency', 'Amount', 'VAT %', 'VAT', 'Total', 'Paid on', 'Method', 'Reference'];
    const lines = rows.map((r) => [formatDay(r.expenseDate), r.payee, r.category, r.description, r.project?.name, r.currency, r.amount, r.vatPct, r.vat, r.total, r.paidAt ? formatDay(r.paidAt) : '', r.paymentMethod, r.reference].map(q).join(','));
    return [head.map(q).join(','), ...lines].join('\r\n');
  }

  // ---- Overview ------------------------------------------------------------

  /** The year at a glance, per currency: invoiced, received, outstanding,
   * overdue, spent and net, month by month; who owes what. */
  async overview(year: number) {
    const from = new Date(Date.UTC(year, 0, 1));
    const to = new Date(Date.UTC(year + 1, 0, 1));
    const [invoices, expenses] = await Promise.all([
      this.prisma.feeInvoice.findMany({ where: { status: { not: 'CANCELLED' } } }),
      this.prisma.companyExpense.findMany({ where: { expenseDate: { gte: from, lt: to } } }),
    ]);
    const projects = await this.projectNames(invoices.map((i) => i.projectId));
    const now = Date.now();
    const currencies = [...new Set([...invoices.map((i) => i.currency), ...expenses.map((e) => e.currency)])].sort();
    const inYear = (d: Date | null) => d != null && d >= from && d < to;
    const month = (d: Date) => d.getUTCMonth();
    const per = currencies.map((ccy) => {
      const inv = invoices.filter((i) => i.currency === ccy);
      const exp = expenses.filter((e) => e.currency === ccy);
      const months = Array.from({ length: 12 }, () => ({ invoiced: 0, received: 0, spent: 0 }));
      for (const i of inv) {
        if (inYear(i.invoiceDate)) months[month(i.invoiceDate)].invoiced += i.total;
        if (i.status === 'PAID' && inYear(i.paidAt)) months[month(i.paidAt!)].received += i.paidAmount ?? i.total;
      }
      for (const e of exp) months[month(e.expenseDate)].spent += e.total;
      const open = inv.filter((i) => i.status === 'ISSUED');
      const sum = (k: 'invoiced' | 'received' | 'spent') => round2(months.reduce((s, m) => s + m[k], 0));
      return {
        currency: ccy,
        invoiced: sum('invoiced'),
        received: sum('received'),
        spent: sum('spent'),
        net: round2(sum('received') - sum('spent')),
        outstanding: round2(open.reduce((s, i) => s + i.total, 0)),
        overdue: round2(open.filter((i) => i.dueDate && i.dueDate.getTime() < now).reduce((s, i) => s + i.total, 0)),
        months: months.map((m) => ({ invoiced: round2(m.invoiced), received: round2(m.received), spent: round2(m.spent) })),
        byCategory: [...new Set(exp.map((e) => e.category))].map((c) => ({ category: c, total: round2(exp.filter((e) => e.category === c).reduce((s, e) => s + e.total, 0)) })).sort((a, b) => b.total - a.total),
      };
    });
    const owing = invoices
      .filter((i) => i.status === 'ISSUED')
      .sort((a, b) => (a.dueDate?.getTime() ?? 0) - (b.dueDate?.getTime() ?? 0))
      .slice(0, 25)
      .map((i) => {
        const p = i.projectId ? projects.get(i.projectId) : null;
        return { id: i.id, reference: invoiceRef(i), to: i.projectId ? (p?.client ?? 'The client') : (i.billTo ?? '—'), project: p ? p.name : null, total: i.total, currency: i.currency, dueDate: i.dueDate, overdue: Boolean(i.dueDate && i.dueDate.getTime() < now) };
      });
    return { year, currencies: per, owing };
  }

  // ---- Notes on company records -------------------------------------------

  /** Notes on an invoice or an expense (the standing rule: every record
   * gets its notes thread). Administrators only, like the rest of Finance. */
  private async noteTarget(kind: string, id: string) {
    if (kind === 'invoice') {
      const inv = await this.prisma.feeInvoice.findUnique({ where: { id }, select: { id: true, projectId: true } });
      if (!inv) throw new NotFoundException('Invoice not found');
      return { entityType: 'FEE_INVOICE' as const, projectId: inv.projectId };
    }
    if (kind === 'expense') {
      await this.expense(id);
      return { entityType: 'COMPANY_EXPENSE' as const, projectId: null };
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
