import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';
import { JwtAccessGuard } from '../auth/guards/jwt-access.guard.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { JwtPayload } from '../auth/jwt-payload.js';
import { ClientRatingsService } from './client-ratings.service.js';

class ClientRateDto {
  @IsUUID() appointmentId!: string;
  @IsInt() @Min(1) @Max(5) stars!: number;
  @IsOptional() @IsString() @MaxLength(2000) comment?: string;
}

/** The client rates the project's firms (29 Nov 2026 review, item 21). */
@Controller('client-portal/projects/:projectId/ratings')
@UseGuards(JwtAccessGuard)
export class ClientRatingsController {
  constructor(private readonly ratings: ClientRatingsService) {}

  @Get()
  list(@Param('projectId') projectId: string, @CurrentUser() u: JwtPayload) {
    return this.ratings.list(projectId, u.sub);
  }

  @Post()
  rate(@Param('projectId') projectId: string, @CurrentUser() u: JwtPayload, @Body() dto: ClientRateDto) {
    return this.ratings.rate(projectId, u.sub, dto);
  }
}
