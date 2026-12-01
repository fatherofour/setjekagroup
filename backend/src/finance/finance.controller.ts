import { BadRequestException, Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, Res, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { createReadStream, existsSync } from 'node:fs';
import { join } from 'node:path';
import type { Response } from 'express';
import { IsDateString, IsEmail, IsIn, IsNumber, IsOptional, IsString, IsUUID, Max, MaxLength, Min, MinLength, ValidateIf } from 'class-validator';
import { Type } from 'class-transformer';
import { JwtAccessGuard } from '../auth/guards/jwt-access.guard.js';
import { AdminGuard } from '../auth/guards/admin.guard.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { JwtPayload } from '../auth/jwt-payload.js';
import { MAX_UPLOAD_BYTES, fileFilter, generateStoredName, uploadRootDir } from '../project-documents/upload.util.js';
import { FinanceService } from './finance.service.js';

const CURRENCIES = ['ZAR', 'NGN', 'USD', 'EUR', 'GBP'];

class InvoiceDto {
  @IsOptional() @IsUUID() projectId?: string;
  @IsOptional() @IsUUID() instalmentId?: string;
  @ValidateIf((d: InvoiceDto) => !d.projectId) @IsString() @MinLength(2) @MaxLength(200) billTo?: string;
  @IsOptional() @IsString() @MaxLength(500) billToAddress?: string;
  @IsOptional() @IsEmail() billToEmail?: string;
  @ValidateIf((d: InvoiceDto) => !d.projectId) @IsIn(CURRENCIES) currency?: string;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0.01) amount?: number;
  @IsOptional() @IsString() @MaxLength(500) description?: string;
  @IsOptional() @IsDateString() invoiceDate?: string;
  @IsOptional() @IsDateString() dueDate?: string;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) @Max(100) vatPct?: number;
  @IsOptional() @IsString() @MaxLength(40) externalNumber?: string;
}
class PaidDto {
  @IsDateString() paidAt!: string;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0.01) amount?: number;
  @IsOptional() @IsString() @MaxLength(200) reference?: string;
}
class CancelDto {
  @IsString() @MinLength(3) @MaxLength(500) reason!: string;
}
class NoteDto {
  @IsString() @MinLength(1) @MaxLength(5000) body!: string;
}

const upload = FileInterceptor('file', {
  storage: diskStorage({ destination: (_r, _f, cb) => cb(null, uploadRootDir()), filename: (_r, f, cb) => cb(null, generateStoredName(f.originalname)) }),
  limits: { fileSize: MAX_UPLOAD_BYTES },
  fileFilter,
});
const asUpload = (f?: Express.Multer.File) => (f ? { storedName: f.filename, originalFilename: f.originalname, mimeType: f.mimetype } : undefined);

function sendFile(res: Response, f: { stored?: string; mimeType?: string; filename: string; pdf?: Uint8Array }) {
  res.setHeader('Content-Disposition', `inline; filename="${f.filename.replace(/"/g, '')}"`);
  if (f.pdf) {
    res.setHeader('Content-Type', 'application/pdf');
    res.end(Buffer.from(f.pdf));
    return;
  }
  const path = join(uploadRootDir(), f.stored!);
  if (!existsSync(path)) throw new BadRequestException('The file is missing on the server');
  res.setHeader('Content-Type', f.mimeType ?? 'application/octet-stream');
  createReadStream(path).pipe(res);
}

/** Setjeka Group's invoices and income (1 Dec 2026). Administrators only. */
@Controller('finance')
@UseGuards(JwtAccessGuard, AdminGuard)
export class FinanceController {
  constructor(private readonly finance: FinanceService) {}

  @Get('income')
  income(@Query('year') year?: string) {
    return this.finance.income(Number(year) || new Date().getUTCFullYear());
  }

  @Get('invoices')
  invoices() {
    return this.finance.invoices();
  }

  @Post('invoices')
  raise(@CurrentUser() u: JwtPayload, @Body() dto: InvoiceDto) {
    return this.finance.raise(u.sub, dto);
  }

  /** An invoice made elsewhere, uploaded. */
  @Post('invoices/upload')
  @UseInterceptors(upload)
  uploadInvoice(@CurrentUser() u: JwtPayload, @Body() dto: InvoiceDto, @UploadedFile() file?: Express.Multer.File) {
    if (!file) throw new BadRequestException('No file provided');
    return this.finance.raise(u.sub, dto, asUpload(file));
  }

  @Post('invoices/:id/paid')
  paid(@CurrentUser() u: JwtPayload, @Param('id', ParseUUIDPipe) id: string, @Body() dto: PaidDto) {
    return this.finance.markPaid(u.sub, id, dto);
  }

  @Post('invoices/:id/unpaid')
  unpaid(@CurrentUser() u: JwtPayload, @Param('id', ParseUUIDPipe) id: string) {
    return this.finance.unmarkPaid(u.sub, id);
  }

  @Post('invoices/:id/cancel')
  cancel(@CurrentUser() u: JwtPayload, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CancelDto) {
    return this.finance.cancel(u.sub, id, dto.reason);
  }

  @Get('invoices/:id/file')
  async invoiceFile(@CurrentUser() u: JwtPayload, @Param('id', ParseUUIDPipe) id: string, @Res() res: Response) {
    sendFile(res, await this.finance.invoiceFile(u.sub, id));
  }

  @Get('statement.pdf')
  async statement(@Query('billTo') billTo: string, @Res() res: Response) {
    if (!billTo?.trim()) throw new BadRequestException('Say whose statement');
    const pdf = await this.finance.statementPdf(billTo.trim());
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'inline; filename="Statement.pdf"');
    res.end(Buffer.from(pdf));
  }

  @Get('notes/:kind/:id')
  notes(@Param('kind') kind: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.finance.notes(kind, id);
  }

  @Post('notes/:kind/:id')
  addNote(@CurrentUser() u: JwtPayload, @Param('kind') kind: string, @Param('id', ParseUUIDPipe) id: string, @Body() dto: NoteDto) {
    return this.finance.addNote(u.sub, kind, id, dto.body);
  }
}
