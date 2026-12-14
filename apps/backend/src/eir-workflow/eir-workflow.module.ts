import { Module } from '@nestjs/common';
import { EirPersistenceModule } from '../eir-persistence/eir-persistence.module';
import { EirUploadModule } from '../eir-upload/eir-upload.module';
import { IntegrationsModule } from '../integrations/integrations.module';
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
  imports: [EirUploadModule, EirPersistenceModule, IntegrationsModule],
  controllers: [
    EirWorkflowController,
    EirBrowserReadController,
    EirLocalDemoController,
  ],
  providers: [
    EirWorkflowAdmission,
    EirWorkflowAccessGuard,
    EirBrowserReadGuard,
    EirLocalDemoGuard,
    EirWorkflowService,
    EirLocalDemoService,
  ],
})
export class EirWorkflowModule {}
