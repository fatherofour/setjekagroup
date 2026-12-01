import { Body, Controller, Get, Put, UseGuards } from '@nestjs/common';
import { IsBoolean, IsString, MaxLength } from 'class-validator';
import { JwtAccessGuard } from '../auth/guards/jwt-access.guard.js';
import { InternalOnlyGuard } from '../auth/guards/internal-only.guard.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { JwtPayload } from '../auth/jwt-payload.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuditLogService } from '../audit-log/audit-log.service.js';
import { isRequired, loadChecklistFlags } from '../common/checklist-flags.js';

class SetFlagDto {
  @IsString() @MaxLength(40) stage!: string;
  @IsString() @MaxLength(60) roleKey!: string;
  @IsString() @MaxLength(20) code!: string;
  @IsBoolean() required!: boolean;
}

/** Setjeka marks each stage checklist item required or nice to have
 * (29 Nov 2026 review, item 15). Setjeka staff only; the setting applies to
 * every project. Required items must be ticked before the stage moves on. */
@Controller('checklist-settings')
@UseGuards(JwtAccessGuard, InternalOnlyGuard)
export class ChecklistsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
  ) {}

  @Get()
  list() {
    return this.prisma.checklistItemSetting.findMany({ orderBy: [{ stage: 'asc' }, { roleKey: 'asc' }, { code: 'asc' }] });
  }

  @Put()
  async set(@CurrentUser() user: JwtPayload, @Body() dto: SetFlagDto) {
    const me = await this.prisma.user.findUniqueOrThrow({ where: { id: user.sub }, select: { fullName: true } });
    const before = isRequired(await loadChecklistFlags(this.prisma), dto.stage, dto.roleKey, dto.code);
    const row = await this.prisma.checklistItemSetting.upsert({
      where: { stage_roleKey_code: { stage: dto.stage, roleKey: dto.roleKey, code: dto.code } },
      update: { required: dto.required, updatedById: user.sub, updatedByName: me.fullName },
      create: { ...dto, updatedById: user.sub, updatedByName: me.fullName },
    });
    await this.audit.log({
      userId: user.sub,
      action: 'EDIT',
      module: 'STAGE_GATE',
      entityType: 'CHECKLIST_ITEM',
      entityId: row.id,
      metadata: { kind: 'CHECKLIST_FLAG', item: `${dto.stage} ${dto.roleKey} ${dto.code}`, changes: [{ field: 'required', from: before, to: dto.required }] },
    });
    return row;
  }
}
