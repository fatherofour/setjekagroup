import { Module } from '@nestjs/common';
import { PermissionsModule } from '../permissions/permissions.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { AuditLogModule } from '../audit-log/audit-log.module.js';
import { ApprovalsController } from './approvals.controller.js';
import { ApprovalsService } from './approvals.service.js';
import { ReopenService } from './reopen.service.js';

@Module({
  imports: [PermissionsModule, NotificationsModule, AuditLogModule],
  controllers: [ApprovalsController],
  providers: [ApprovalsService, ReopenService],
  exports: [ReopenService],
})
export class ApprovalsModule {}
