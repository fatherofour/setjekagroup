import { Module } from '@nestjs/common';
import { OrganisationRatingsController } from './organisation-ratings.controller.js';
import { OrganisationRatingsService } from './organisation-ratings.service.js';
import { ClientRatingsController } from './client-ratings.controller.js';
import { ClientRatingsService } from './client-ratings.service.js';
import { ContractorsModule } from '../contractors/contractors.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';

@Module({
  imports: [ContractorsModule, NotificationsModule],
  controllers: [OrganisationRatingsController, ClientRatingsController],
  providers: [OrganisationRatingsService, ClientRatingsService],
})
export class OrganisationRatingsModule {}
