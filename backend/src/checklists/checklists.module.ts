import { Module } from '@nestjs/common';
import { AuditLogModule } from '../audit-log/audit-log.module.js';
import { ChecklistsController } from './checklists.controller.js';

@Module({ imports: [AuditLogModule], controllers: [ChecklistsController] })
export class ChecklistsModule {}
