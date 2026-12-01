import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { OperatorFenceInterceptor } from './common/operator-fence.interceptor.js';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { MailModule } from './mail/mail.module.js';
import { CloseoutModule } from './closeout/closeout.module.js';
import { UsersModule } from './users/users.module.js';
import { AuthModule } from './auth/auth.module.js';
import { ProjectsModule } from './projects/projects.module.js';
import { ProjectNodesModule } from './project-nodes/project-nodes.module.js';
import { ProjectMembersModule } from './project-members/project-members.module.js';
import { ContractorsModule } from './contractors/contractors.module.js';
import { OrganisationContactsModule } from './organisation-contacts/organisation-contacts.module.js';
import { ComplianceRecordsModule } from './compliance-records/compliance-records.module.js';
import { OrganisationAppointmentsModule } from './organisation-appointments/organisation-appointments.module.js';
import { PaymentRecordsModule } from './payment-records/payment-records.module.js';
import { OrganisationRatingsModule } from './organisation-ratings/organisation-ratings.module.js';
import { ScheduleModule } from './schedule/schedule.module.js';
import { ProjectTasksModule } from './project-tasks/project-tasks.module.js';
import { ProjectIssuesModule } from './project-issues/project-issues.module.js';
import { CommentsModule } from './comments/comments.module.js';
import { NotificationsModule } from './notifications/notifications.module.js';
import { ProjectDashboardModule } from './project-dashboard/project-dashboard.module.js';
import { DocumentFoldersModule } from './document-folders/document-folders.module.js';
import { ProjectDocumentsModule } from './project-documents/project-documents.module.js';
import { SitePhotosModule } from './site-photos/site-photos.module.js';
import { SiteWeatherModule } from './site-weather/site-weather.module.js';
import { SignoffModule } from './signoff/signoff.module.js';
import { DeliveryModule } from './delivery/delivery.module.js';
import { ReportsModule } from './reports/reports.module.js';
import { CommunicationsModule } from './communications/communications.module.js';
import { InspectionsModule } from './inspections/inspections.module.js';
import { DrawingsModule } from './drawings/drawings.module.js';
import { AuthoritiesModule } from './authorities/authorities.module.js';
import { MarkupsModule } from './markups/markups.module.js';
import { ModelsModule } from './models/models.module.js';
import { FilesModule } from './files/files.module.js';
import { PunchModule } from './punch/punch.module.js';
import { BimModule } from './bim/bim.module.js';
import { RomModule } from './rom/rom.module.js';
import { GuideModule } from './guide/guide.module.js';
import { QsModule } from './quantity-surveying/qs.module.js';
import { NcrsModule } from './ncrs/ncrs.module.js';
import { QualityTestsModule } from './quality-tests/quality-tests.module.js';
import { SiteRecordsModule } from './site-records/site-records.module.js';
import { TimeClaimsModule } from './time-claims/time-claims.module.js';
import { DefectsModule } from './defects/defects.module.js';
import { HandoverModule } from './handover/handover.module.js';
import { PortfolioModule } from './portfolio/portfolio.module.js';
import { FirmDealsModule } from './firm-deals/firm-deals.module.js';
import { HseModule } from './hse/hse.module.js';
import { PermitsModule } from './permits/permits.module.js';
import { SiteDiaryModule } from './site-diary/site-diary.module.js';
import { PlantModule } from './plant/plant.module.js';
import { AssistantModule } from './assistant/assistant.module.js';
import { TransmittalsModule } from './transmittals/transmittals.module.js';
import { ProjectRisksModule } from './project-risks/project-risks.module.js';
import { RfisModule } from './rfis/rfis.module.js';
import { SubmittalsModule } from './submittals/submittals.module.js';
import { PermissionsModule } from './permissions/permissions.module.js';
import { AuditLogModule } from './audit-log/audit-log.module.js';
import { AuditLogInterceptor } from './audit-log/interceptors/audit-log.interceptor.js';
import { StageTransitionsModule } from './stage-transitions/stage-transitions.module.js';
import { RfqsModule } from './rfqs/rfqs.module.js';
import { QuotesModule } from './quotes/quotes.module.js';
import { PurchaseOrdersModule } from './purchase-orders/purchase-orders.module.js';
import { DeliveriesModule } from './deliveries/deliveries.module.js';
import { VendorScorecardsModule } from './vendor-scorecards/vendor-scorecards.module.js';
import { OpportunitiesModule } from './opportunities/opportunities.module.js';
import { ClientsModule } from './clients/clients.module.js';
import { PortalModule } from './portal/portal.module.js';
import { InceptionModule } from './inception/inception.module.js';
import { MeetingsModule } from './meetings/meetings.module.js';
import { ApprovalsModule } from './approvals/approvals.module.js';
import { CostDatabaseModule } from './cost-database/cost-database.module.js';
import { EstimatesModule } from './estimates/estimates.module.js';
import { CommercialModule } from './commercial/commercial.module.js';
import { ChecklistsModule } from './checklists/checklists.module.js';
import { FeesModule } from './fees/fees.module.js';
import { FinanceModule } from './finance/finance.module.js';
import { ConceptApprovalsModule } from './concept-approvals/concept-approvals.module.js';
import { LessonsModule } from './lessons/lessons.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    PrismaModule,
    MailModule,
    CloseoutModule,
    UsersModule,
    AuthModule,
    ProjectsModule,
    ProjectNodesModule,
    ProjectMembersModule,
    ContractorsModule,
    OrganisationContactsModule,
    ComplianceRecordsModule,
    OrganisationAppointmentsModule,
    PaymentRecordsModule,
    OrganisationRatingsModule,
    ScheduleModule,
    ProjectTasksModule,
    ProjectIssuesModule,
    CommentsModule,
    NotificationsModule,
    ProjectDashboardModule,
    DocumentFoldersModule,
    ProjectDocumentsModule,
    SitePhotosModule,
    SiteWeatherModule,
    SignoffModule,
    DeliveryModule,
    ReportsModule,
    CommunicationsModule,
    InspectionsModule,
    DrawingsModule,
    AuthoritiesModule,
    MarkupsModule,
    ModelsModule,
    FilesModule,
    PunchModule,
    BimModule,
    RomModule,
    GuideModule,
    QsModule,
    NcrsModule,
    QualityTestsModule,
    SiteRecordsModule,
    TimeClaimsModule,
    DefectsModule,
    HandoverModule,
    PortfolioModule,
    FirmDealsModule,
    HseModule,
    PermitsModule,
    SiteDiaryModule,
    PlantModule,
    AssistantModule,
    TransmittalsModule,
    ProjectRisksModule,
    RfisModule,
    SubmittalsModule,
    PermissionsModule,
    AuditLogModule,
    StageTransitionsModule,
    RfqsModule,
    QuotesModule,
    PurchaseOrdersModule,
    DeliveriesModule,
    VendorScorecardsModule,
    OpportunitiesModule,
    ClientsModule,
    PortalModule,
    InceptionModule,
    MeetingsModule,
    ApprovalsModule,
    CostDatabaseModule,
    EstimatesModule,
    CommercialModule,
    ChecklistsModule,
    FeesModule,
    FinanceModule,
    ConceptApprovalsModule,
    LessonsModule,
  ],
  controllers: [AppController],
  providers: [AppService, { provide: APP_INTERCEPTOR, useClass: AuditLogInterceptor }, { provide: APP_INTERCEPTOR, useClass: OperatorFenceInterceptor }],
})
export class AppModule {}
