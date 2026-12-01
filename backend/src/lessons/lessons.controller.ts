import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { IsEnum, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { ProjectStage } from '../generated/prisma/enums.js';
import { JwtAccessGuard } from '../auth/guards/jwt-access.guard.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { JwtPayload } from '../auth/jwt-payload.js';
import { LessonsService } from './lessons.service.js';

class CreateLessonDto {
  @IsOptional() @IsEnum(ProjectStage) stage?: ProjectStage;
  @IsString() @MinLength(2) @MaxLength(200) title!: string;
  @IsString() @MinLength(2) @MaxLength(4000) whatHappened!: string;
  @IsOptional() @IsString() @MaxLength(4000) impact?: string;
  @IsString() @MinLength(2) @MaxLength(4000) nextTime!: string;
  @IsOptional() @IsString() @MaxLength(80) category?: string;
}
class UpdateLessonDto {
  @IsOptional() @IsEnum(ProjectStage) stage?: ProjectStage;
  @IsOptional() @IsString() @MinLength(2) @MaxLength(200) title?: string;
  @IsOptional() @IsString() @MinLength(2) @MaxLength(4000) whatHappened?: string;
  @IsOptional() @IsString() @MaxLength(4000) impact?: string | null;
  @IsOptional() @IsString() @MinLength(2) @MaxLength(4000) nextTime?: string;
  @IsOptional() @IsString() @MaxLength(80) category?: string | null;
}

/** Lessons learned (29 Nov 2026 review, item 20): Setjeka's staff, checked
 * in the service. */
@Controller('projects/:projectId/lessons')
@UseGuards(JwtAccessGuard)
export class LessonsController {
  constructor(private readonly lessons: LessonsService) {}

  @Get()
  list(@Param('projectId') projectId: string, @CurrentUser() u: JwtPayload) {
    return this.lessons.list(projectId, u.sub);
  }

  @Post()
  create(@Param('projectId') projectId: string, @CurrentUser() u: JwtPayload, @Body() dto: CreateLessonDto) {
    return this.lessons.create(projectId, u.sub, dto);
  }

  @Patch(':id')
  update(@Param('projectId') projectId: string, @Param('id') id: string, @CurrentUser() u: JwtPayload, @Body() dto: UpdateLessonDto) {
    return this.lessons.update(projectId, u.sub, id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('projectId') projectId: string, @Param('id') id: string, @CurrentUser() u: JwtPayload) {
    return this.lessons.remove(projectId, u.sub, id);
  }

  @Get('report.pdf')
  async report(@Param('projectId') projectId: string, @CurrentUser() u: JwtPayload, @Res() res: Response) {
    const pdf = await this.lessons.report(projectId, u.sub);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'inline; filename="Lessons learned.pdf"');
    res.end(Buffer.from(pdf));
  }
}
