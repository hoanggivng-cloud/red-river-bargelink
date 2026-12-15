import { BusinessAuthorizationGuard } from './auth/business-authorization.guard';
import { AuthModule } from './auth/auth.module';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_INTERCEPTOR, APP_GUARD } from '@nestjs/core';
import { validateEnvironment } from './config/environment';
import { HealthModule } from './health/health.module';
import { CapabilitiesModule } from './capabilities/capabilities.module';
import { HttpExceptionFilter } from './common/http-exception.filter';
import { LoggingInterceptor } from './common/logging.interceptor';
import { PlansModule } from './plans/plans.module';
import { LocationsModule } from './locations/locations.module';
import { RoutesModule } from './routes/routes.module';
import { TariffsModule } from './tariffs/tariffs.module';
import { ShipmentsModule } from './shipments/shipments.module';
import { ImportsModule } from './imports/imports.module';
import { IntegrationsModule } from './integrations/integrations.module';
import { EirUploadModule } from './eir-upload/eir-upload.module';
import { EirPersistenceModule } from './eir-persistence/eir-persistence.module';
import { EirWorkflowModule } from './eir-workflow/eir-workflow.module';
import { Tv2ResearchModule } from './tv2-research/tv2-research.module';
import { ResearchOptimizerModule } from './research-optimizer/research-optimizer.module';
import { ResearchPlanningModule } from './research-planning/research-planning.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnvironment }),
    AuthModule,
    HealthModule,
    CapabilitiesModule,
    PlansModule,
    LocationsModule,
    RoutesModule,
    TariffsModule,
    ShipmentsModule,
    ImportsModule,
    IntegrationsModule,
    EirUploadModule,
    EirPersistenceModule,
    EirWorkflowModule,
    Tv2ResearchModule,
    ResearchOptimizerModule,
    ResearchPlanningModule,
  ],
  providers: [
    { provide: APP_GUARD, useExisting: BusinessAuthorizationGuard },
    { provide: APP_FILTER, useClass: HttpExceptionFilter },
    { provide: APP_INTERCEPTOR, useClass: LoggingInterceptor },
  ],
})
export class AppModule {}
