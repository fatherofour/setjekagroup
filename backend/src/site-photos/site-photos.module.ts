import { Module } from '@nestjs/common';
import { SitePhotosController } from './site-photos.controller.js';
import { SitePhotosService } from './site-photos.service.js';
import { PhotoDisputesController } from './photo-disputes.controller.js';
import { PhotoDisputesService } from './photo-disputes.service.js';
import { ProjectsModule } from '../projects/projects.module.js';
import { PermissionsModule } from '../permissions/permissions.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { AuditLogModule } from '../audit-log/audit-log.module.js';

@Module({
  imports: [ProjectsModule, PermissionsModule, NotificationsModule, AuditLogModule],
  controllers: [SitePhotosController, PhotoDisputesController],
  providers: [SitePhotosService, PhotoDisputesService],
})
export class SitePhotosModule {}
