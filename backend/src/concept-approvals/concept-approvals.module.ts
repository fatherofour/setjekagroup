import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { SignoffModule } from '../signoff/signoff.module.js';
import { ConceptApprovalsController } from './concept-approvals.controller.js';
import { ConceptApprovalsService } from './concept-approvals.service.js';

@Module({
  imports: [NotificationsModule, SignoffModule],
  controllers: [ConceptApprovalsController],
  providers: [ConceptApprovalsService],
  exports: [ConceptApprovalsService],
})
export class ConceptApprovalsModule {}
