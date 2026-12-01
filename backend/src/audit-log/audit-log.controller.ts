import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { AuditLogService } from './audit-log.service.js';
import { JwtAccessGuard } from '../auth/guards/jwt-access.guard.js';
import { AdminGuard } from '../auth/guards/admin.guard.js';
import { InternalOnlyGuard } from '../auth/guards/internal-only.guard.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { JwtPayload } from '../auth/jwt-payload.js';
import type { PermissionModule, PermissionAction } from '../generated/prisma/enums.js';

class ReverseDto {
  @IsOptional() @IsString() @MaxLength(1000) reason?: string;
}

@Controller('audit-log')
@UseGuards(JwtAccessGuard)
export class AuditLogController {
  constructor(private readonly auditLogService: AuditLogService) {}

  @Get()
  @UseGuards(AdminGuard)
  findAll(
    @Query('userId') userId?: string,
    @Query('projectId') projectId?: string,
    @Query('module') module?: PermissionModule,
    @Query('action') action?: PermissionAction,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('page') page?: string,
  ) {
    return this.auditLogService.findAll({
      userId,
      projectId,
      module,
      action,
      from: from ? new Date(from) : undefined,
      to: to ? new Date(to) : undefined,
      page: page ? Number.parseInt(page, 10) : undefined,
    });
  }

  /** One entry with what changed and whether it can be reversed (item 9).
   * Setjeka's staff. */
  @Get(':id')
  @UseGuards(InternalOnlyGuard)
  findOne(@Param('id') id: string) {
    return this.auditLogService.findOne(id);
  }

  /** Puts a simple edit back; audited itself (29 Nov 2026 review, item 9). */
  @Post(':id/reverse')
  @UseGuards(InternalOnlyGuard)
  reverse(@Param('id') id: string, @CurrentUser() user: JwtPayload, @Body() dto: ReverseDto) {
    return this.auditLogService.reverse(id, user.sub, dto.reason);
  }
}
