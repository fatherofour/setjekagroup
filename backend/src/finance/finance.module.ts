import { Module } from '@nestjs/common';
import { AuditLogModule } from '../audit-log/audit-log.module.js';
import { FeesModule } from '../fees/fees.module.js';
import { FinanceController } from './finance.controller.js';
import { FinanceService } from './finance.service.js';

/** Setjeka Group's own finances (1 Dec 2026), apart from a project's Commercial. */
@Module({ imports: [AuditLogModule, FeesModule], controllers: [FinanceController], providers: [FinanceService] })
export class FinanceModule {}
