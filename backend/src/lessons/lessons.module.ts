import { Module } from '@nestjs/common';
import { AuditLogModule } from '../audit-log/audit-log.module.js';
import { LessonsController } from './lessons.controller.js';
import { LessonsService } from './lessons.service.js';

@Module({ imports: [AuditLogModule], controllers: [LessonsController], providers: [LessonsService] })
export class LessonsModule {}
