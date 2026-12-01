import { Body, Controller, Get, Param, Post, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { ArrayMaxSize, IsArray, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import { JwtAccessGuard } from '../auth/guards/jwt-access.guard.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { JwtPayload } from '../auth/jwt-payload.js';
import { DecisionDto } from '../signoff/dto/decision.dto.js';
import { requestMeta } from '../signoff/signoff.controller.js';
import { ConceptApprovalsService } from './concept-approvals.service.js';

class RequestConceptDto {
  @IsString() @MinLength(3) @MaxLength(4000) summary!: string;
  @IsOptional() @IsString() @MaxLength(2000) comment?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(30) @IsUUID('all', { each: true }) documentIds?: string[];
}

/** The client's concept design approval (29 Nov 2026 review, item 18). The
 * service checks who may do what. */
@Controller('projects/:projectId/concept-approvals')
@UseGuards(JwtAccessGuard)
export class ConceptApprovalsController {
  constructor(private readonly concepts: ConceptApprovalsService) {}

  @Get()
  list(@Param('projectId') projectId: string, @CurrentUser() u: JwtPayload) {
    return this.concepts.list(projectId, u.sub);
  }

  @Post()
  request(@Param('projectId') projectId: string, @CurrentUser() u: JwtPayload, @Body() dto: RequestConceptDto) {
    return this.concepts.request(projectId, u.sub, dto);
  }

  @Post(':id/withdraw')
  withdraw(@Param('projectId') projectId: string, @Param('id') id: string, @CurrentUser() u: JwtPayload) {
    return this.concepts.withdraw(projectId, u.sub, id);
  }

  @Post(':id/decide')
  decide(@Param('projectId') projectId: string, @Param('id') id: string, @CurrentUser() u: JwtPayload, @Body() dto: DecisionDto, @Req() req: Request) {
    return this.concepts.decide(projectId, u.sub, id, dto, requestMeta(req));
  }
}
