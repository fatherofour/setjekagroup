import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { ArrayMaxSize, IsArray, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import { JwtAccessGuard } from '../auth/guards/jwt-access.guard.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { JwtPayload } from '../auth/jwt-payload.js';
import { PermissionsGuard } from '../permissions/guards/permissions.guard.js';
import { RequirePermission } from '../permissions/decorators/require-permission.decorator.js';
import { PhotoDisputesService } from './photo-disputes.service.js';

class RaiseDisputeDto {
  @IsString() @MinLength(5) @MaxLength(4000) statement!: string;
  @IsOptional() @IsArray() @ArrayMaxSize(20) @IsUUID('all', { each: true }) evidencePhotoIds?: string[];
}
class ResolveDisputeDto {
  @IsString() @MinLength(2) @MaxLength(4000) resolution!: string;
}

/** Disputing an upload, on the upload (29 Nov 2026 review, item 11). */
@Controller('projects/:projectId/site-photos/:photoId/disputes')
@UseGuards(JwtAccessGuard, PermissionsGuard)
export class PhotoDisputesController {
  constructor(private readonly disputes: PhotoDisputesService) {}

  @Get()
  @RequirePermission('SITE_PHOTOS', 'VIEW')
  list(@Param('projectId') projectId: string, @Param('photoId') photoId: string, @CurrentUser() u: JwtPayload) {
    return this.disputes.list(projectId, u.sub, photoId);
  }

  // Setjeka only, checked in the service (and audited there, with detail).
  @Post()
  raise(@Param('projectId') projectId: string, @Param('photoId') photoId: string, @CurrentUser() u: JwtPayload, @Body() dto: RaiseDisputeDto) {
    return this.disputes.raise(projectId, u.sub, photoId, dto);
  }

  @Post(':id/resolve')
  resolve(@Param('projectId') projectId: string, @Param('photoId') photoId: string, @Param('id') id: string, @CurrentUser() u: JwtPayload, @Body() dto: ResolveDisputeDto) {
    return this.disputes.resolve(projectId, u.sub, photoId, id, dto.resolution);
  }
}
