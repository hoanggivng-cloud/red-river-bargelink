import { AuthModule } from '../auth/auth.module';
import {
  EirSessionController,
  EirSessionGate,
  EirSessionStatisticsController,
} from './eir-session.controller';
import { EirSessionStatisticsService } from './eir-session-statistics.service';
import { Module } from '@nestjs/common';
import { EirPersistenceModule } from '../eir-persistence/eir-persistence.module';
import { EirUploadModule } from '../eir-upload/eir-upload.module';
import { IntegrationsModule } from '../integrations/integrations.module';
import { PrismaModule } from '../prisma/prisma.module';
import {
  EirWorkflowAccessGuard,
  EirWorkflowAdmission,
} from './eir-workflow.admission';
import { EirWorkflowController } from './eir-workflow.controller';
import {
  EirBrowserReadController,
  EirBrowserReadGuard,
} from './eir-browser-read.controller';
import {
  EirLocalDemoController,
  EirLocalDemoGuard,
} from './eir-local-demo.controller';
import { EirLocalDemoService } from './eir-local-demo.service';
import { EirWorkflowService } from './eir-workflow.service';

@Module({
  imports: [
    AuthModule,
    EirUploadModule,
    EirPersistenceModule,
    IntegrationsModule,
    PrismaModule,
  ],
  controllers: [
    EirSessionController,
    EirSessionStatisticsController,
    EirWorkflowController,
    EirBrowserReadController,
    EirLocalDemoController,
  ],
  providers: [
    EirSessionGate,
    EirWorkflowAdmission,
    EirWorkflowAccessGuard,
    EirBrowserReadGuard,
    EirLocalDemoGuard,
    EirWorkflowService,
    EirLocalDemoService,
    EirSessionStatisticsService,
  ],
})
export class EirWorkflowModule {}
