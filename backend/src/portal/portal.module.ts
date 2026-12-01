import { Module } from '@nestjs/common';
import { UsersModule } from '../users/users.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { PortalAccessService } from './portal-access.service.js';
import { PortalAccessController } from './portal-access.controller.js';
import { PortalViewsService } from './portal-views.service.js';
import { ClientProjectsService } from './client-projects.service.js';
import { CommercialModule } from '../commercial/commercial.module.js';
import { OpportunitiesModule } from '../opportunities/opportunities.module.js';
import { SignoffModule } from '../signoff/signoff.module.js';
import { ClientPortalController, VendorPortalController } from './portal-views.controller.js';
import { OperatorPortalController } from './operator-portal.controller.js';
import { OperatorPortalService } from './operator-portal.service.js';

@Module({
  imports: [UsersModule, AuthModule, CommercialModule, OpportunitiesModule, SignoffModule],
  controllers: [PortalAccessController, ClientPortalController, VendorPortalController, OperatorPortalController],
  providers: [PortalAccessService, PortalViewsService, ClientProjectsService, OperatorPortalService],
})
export class PortalModule {}
