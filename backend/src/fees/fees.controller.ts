import { BadRequestException, Body, Controller, Delete, Get, Param, Post, Put, Res, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { createReadStream, existsSync } from 'node:fs';
import { join } from 'node:path';
import type { Response } from 'express';
import { IsDateString, IsIn, IsNumber, IsOptional, IsString, IsUUID, Max, MaxLength, Min, MinLength } from 'class-validator';
import { Type } from 'class-transformer';
import { JwtAccessGuard } from '../auth/guards/jwt-access.guard.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { JwtPayload } from '../auth/jwt-payload.js';
import { MAX_UPLOAD_BYTES, fileFilter, generateStoredName, uploadRootDir } from '../project-documents/upload.util.js';
import { FeesService } from './fees.service.js';

class ScheduleDto {
  @Type(() => Number) @IsNumber() @Min(0.01) amount!: number;
  @IsIn(['MONTHLY', 'QUARTERLY', 'ONCE']) frequency!: 'MONTHLY' | 'QUARTERLY' | 'ONCE';
  @IsDateString() startDate!: string;
  @IsDateString() endDate!: string;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) @Max(100) vatPct?: number;
  @IsOptional() @IsString() @MaxLength(2000) notes?: string;
}
class InstalmentDto {
  @IsDateString() dueDate!: string;
  @Type(() => Number) @IsNumber() @Min(0.01) amount!: number;
  @IsString() @MaxLength(300) description!: string;
}
class RaiseDto {
  @IsOptional() @IsUUID() instalmentId?: string;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0.01) amount?: number;
  @IsOptional() @IsString() @MaxLength(500) description?: string;
  @IsOptional() @IsDateString() invoiceDate?: string;
  @IsOptional() @IsDateString() dueDate?: string;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) @Max(100) vatPct?: number;
  /** Setjeka's own number, for an uploaded invoice. */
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

/** Setjeka's fees on a project (29 Nov 2026 review, item 6). The service
 * checks who may see and do what: Setjeka manages, the client reads. */
@Controller('projects/:projectId/fees')
@UseGuards(JwtAccessGuard)
export class FeesController {
  constructor(private readonly fees: FeesService) {}

  @Get()
  overview(@Param('projectId') projectId: string, @CurrentUser() u: JwtPayload) {
    return this.fees.overview(projectId, u.sub);
  }

  @Put('schedule')
  schedule(@Param('projectId') projectId: string, @CurrentUser() u: JwtPayload, @Body() dto: ScheduleDto) {
    return this.fees.setSchedule(projectId, u.sub, dto);
  }

  @Post('instalments')
  addInstalment(@Param('projectId') projectId: string, @CurrentUser() u: JwtPayload, @Body() dto: InstalmentDto) {
    return this.fees.addInstalment(projectId, u.sub, dto);
  }

  @Delete('instalments/:id')
  removeInstalment(@Param('projectId') projectId: string, @Param('id') id: string, @CurrentUser() u: JwtPayload) {
    return this.fees.removeInstalment(projectId, u.sub, id);
  }

  @Post('invoices')
  raise(@Param('projectId') projectId: string, @CurrentUser() u: JwtPayload, @Body() dto: RaiseDto) {
    return this.fees.raise(projectId, u.sub, dto);
  }

  /** Setjeka's own invoice, made elsewhere, uploaded (a PDF or a picture). */
  @Post('invoices/upload')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: diskStorage({ destination: (_r, _f, cb) => cb(null, uploadRootDir()), filename: (_r, f, cb) => cb(null, generateStoredName(f.originalname)) }),
      limits: { fileSize: MAX_UPLOAD_BYTES },
      fileFilter,
    }),
  )
  upload(@Param('projectId') projectId: string, @CurrentUser() u: JwtPayload, @Body() dto: RaiseDto, @UploadedFile() file?: Express.Multer.File) {
    if (!file) throw new BadRequestException('No file provided');
    return this.fees.raise(projectId, u.sub, dto, { storedName: file.filename, originalFilename: file.originalname, mimeType: file.mimetype, externalNumber: dto.externalNumber });
  }

  @Post('invoices/:id/paid')
  paid(@Param('projectId') projectId: string, @Param('id') id: string, @CurrentUser() u: JwtPayload, @Body() dto: PaidDto) {
    return this.fees.markPaid(projectId, u.sub, id, dto);
  }

  @Post('invoices/:id/unpaid')
  unpaid(@Param('projectId') projectId: string, @Param('id') id: string, @CurrentUser() u: JwtPayload) {
    return this.fees.unmarkPaid(projectId, u.sub, id);
  }

  @Post('invoices/:id/cancel')
  cancel(@Param('projectId') projectId: string, @Param('id') id: string, @CurrentUser() u: JwtPayload, @Body() dto: CancelDto) {
    return this.fees.cancel(projectId, u.sub, id, dto.reason);
  }

  @Get('invoices/:id/file')
  async file(@Param('projectId') projectId: string, @Param('id') id: string, @CurrentUser() u: JwtPayload, @Res() res: Response) {
    const f = await this.fees.invoiceFile(projectId, u.sub, id);
    res.setHeader('Content-Disposition', `inline; filename="${f.filename.replace(/"/g, '')}"`);
    if (f.pdf) {
      res.setHeader('Content-Type', 'application/pdf');
      res.end(Buffer.from(f.pdf));
      return;
    }
    const path = join(uploadRootDir(), f.stored!);
    if (!existsSync(path)) throw new BadRequestException('The uploaded file is missing on the server');
    res.setHeader('Content-Type', f.mimeType ?? 'application/octet-stream');
    createReadStream(path).pipe(res);
  }

  @Get('statement.pdf')
  async statement(@Param('projectId') projectId: string, @CurrentUser() u: JwtPayload, @Res() res: Response) {
    const pdf = await this.fees.statementPdf(projectId, u.sub);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'inline; filename="Statement.pdf"');
    res.end(Buffer.from(pdf));
  }
}
