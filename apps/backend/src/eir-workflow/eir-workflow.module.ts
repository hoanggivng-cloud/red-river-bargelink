import { Module } from '@nestjs/common';
import { EirPersistenceModule } from '../eir-persistence/eir-persistence.module';
import { EirUploadModule } from '../eir-upload/eir-upload.module';
import {
  EirWorkflowAccessGuard,
  EirWorkflowAdmission,
} from './eir-workflow.admission';
import { EirWorkflowController } from './eir-workflow.controller';
import {
  EirBrowserReadController,
  EirBrowserReadGuard,
} from './eir-browser-read.controller';
import { EirWorkflowService } from './eir-workflow.service';

@Module({
  imports: [EirUploadModule, EirPersistenceModule],
  controllers: [EirWorkflowController, EirBrowserReadController],
  providers: [
    EirWorkflowAdmission,
    EirWorkflowAccessGuard,
    EirBrowserReadGuard,
    EirWorkflowService,
  ],
})
export class EirWorkflowModule {}
