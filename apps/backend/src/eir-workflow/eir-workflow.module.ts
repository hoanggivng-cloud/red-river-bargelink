import { Module } from '@nestjs/common';
import { EirPersistenceModule } from '../eir-persistence/eir-persistence.module';
import { EirUploadModule } from '../eir-upload/eir-upload.module';
import {
  EirWorkflowAccessGuard,
  EirWorkflowAdmission,
} from './eir-workflow.admission';
import { EirWorkflowController } from './eir-workflow.controller';
import { EirWorkflowService } from './eir-workflow.service';

@Module({
  imports: [EirUploadModule, EirPersistenceModule],
  controllers: [EirWorkflowController],
  providers: [EirWorkflowAdmission, EirWorkflowAccessGuard, EirWorkflowService],
})
export class EirWorkflowModule {}
