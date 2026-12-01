import { Body, Controller, Get, Post, Query, UseGuards } from '@nestjs/common';
import { JwtAccessGuard } from '../auth/guards/jwt-access.guard.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { JwtPayload } from '../auth/jwt-payload.js';
import { ApprovalsService } from './approvals.service.js';
import { ReopenService } from './reopen.service.js';
import { ReopenDto } from './reopen.dto.js';

@Controller('approvals')
@UseGuards(JwtAccessGuard)
export class ApprovalsController {
  constructor(
    private readonly approvals: ApprovalsService,
    private readonly reopening: ReopenService,
  ) {}

  @Get()
  mine(@CurrentUser() user: JwtPayload) {
    return this.approvals.forUser(user.sub);
  }

  /** Setjeka reopens a client's decision so the client can decide again
   * (29 Nov 2026 review, item 8). Setjeka staff only, with a reason. */
  @Post('reopen')
  reopen(@CurrentUser() user: JwtPayload, @Body() dto: ReopenDto) {
    return this.reopening.reopen(user.sub, dto.subject, dto.subjectId, dto.reason);
  }

  @Get('reopenings')
  reopenings(@CurrentUser() user: JwtPayload, @Query('subjectId') subjectId: string) {
    return this.reopening.list(user.sub, subjectId);
  }
}
