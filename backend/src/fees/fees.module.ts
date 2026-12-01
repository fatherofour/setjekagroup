import { Module } from '@nestjs/common';
import { AuditLogModule } from '../audit-log/audit-log.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { FeesController } from './fees.controller.js';
import { FeesService } from './fees.service.js';

@Module({ imports: [AuditLogModule, NotificationsModule], controllers: [FeesController], providers: [FeesService], exports: [FeesService] })
export class FeesModule {}
