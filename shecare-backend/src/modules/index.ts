import { Global, Module } from '@nestjs/common';
import { AdminController } from './admin/admin.controller';
import { AnthropicProvider } from './assistant/ai-provider';
import { AdminAssistantController, AssistantController } from './assistant/assistant.controller';
import { AssistantService } from './assistant/assistant.service';
import { AuthController, SessionsController } from './auth/auth.controller';
import { AuthService } from './auth/auth.service';
import { SessionGuard } from './auth/session.guard';
import { SessionsService } from './auth/sessions.service';
import { BillingController } from './billing/billing.controller';
import { BillingService } from './billing/billing.service';
import { EntitlementService } from './billing/entitlements.service';
import { AdminContentController, ContentController } from './content/content.controller';
import { ContentService } from './content/content.service';
import { CycleController } from './cycle/cycle.controller';
import { CycleService } from './cycle/cycle.service';
import { DocumentsController, FilesController } from './documents/documents.controller';
import { DocumentsService } from './documents/documents.service';
import { EventsModule } from './events/domain-events';
import { HealthController } from './health/health.controller';
import { ImportsController } from './imports/imports.controller';
import { ImportsService } from './imports/imports.service';
import { InsightsService } from './insights/insights.service';
import { PregnanciesController, ProfilesController } from './life-stages/life-stage.controllers';
import { MailerModule } from './mailer/email-jobs.service';
import { NotificationsController } from './notifications/notifications.controller';
import { NotificationsService } from './notifications/notifications.service';
import { PredictionsController } from './predictions/predictions.controller';
import { PredictionsService } from './predictions/predictions.service';
import { PrivacyController } from './privacy/privacy.controller';
import { PrivacyService } from './privacy/privacy.service';
import { RECORD_CONTROLLERS } from './records/records.controller';
import { RecordsService } from './records/records.service';
import { ReportsController } from './reports/reports.controller';
import { ReportsService } from './reports/reports.service';
import { SupportController } from './support/support.controller';
import { SymptomsController } from './symptoms/symptoms.controller';
import { SymptomsService } from './symptoms/symptoms.service';
import { TimelineController } from './timeline/timeline.controller';
import { TrashController } from './trash/trash.controller';
import { TrashService } from './trash/trash.service';
import { TimelineService } from './timeline/timeline.service';
import { AccountService } from './users/account.service';
import { UsersController } from './users/users.controller';

const SERVICES = [
  AuthService, SessionsService, SessionGuard, AccountService, CycleService, PredictionsService, SymptomsService, RecordsService, TimelineService,
  PrivacyService, InsightsService, ReportsService, EntitlementService, BillingService, DocumentsService, ContentService, NotificationsService,
  AnthropicProvider, AssistantService, ImportsService, TrashService,
];

/** Application services shared by the API and the worker (modules talk through services, §12.3). */
@Global()
@Module({ imports: [EventsModule, MailerModule], providers: SERVICES, exports: SERVICES })
export class DomainServicesModule {}

@Module({
  controllers: [
    HealthController, AuthController, SessionsController, UsersController, PrivacyController,
    CycleController, PredictionsController, SymptomsController, ProfilesController, PregnanciesController, ...RECORD_CONTROLLERS,
    TimelineController, ReportsController, DocumentsController, FilesController,
    ContentController, AdminContentController, NotificationsController, BillingController,
    AssistantController, AdminAssistantController, AdminController, SupportController, ImportsController, TrashController,
  ],
})
export class ApiControllersModule {}

export const FeatureModules = [EventsModule, MailerModule, DomainServicesModule, ApiControllersModule];
