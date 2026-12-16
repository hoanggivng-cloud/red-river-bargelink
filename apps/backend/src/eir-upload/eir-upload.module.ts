import { Module } from '@nestjs/common';
import { IntegrationsModule } from '../integrations/integrations.module';
import {
  EirUploadAccessGuard,
  EirUploadAdmission,
} from './eir-upload.admission';
import { EirUploadController } from './eir-upload.controller';
import { EirUploadService } from './eir-upload.service';

@Module({
  imports: [IntegrationsModule],
  controllers: [EirUploadController],
  providers: [EirUploadAdmission, EirUploadAccessGuard, EirUploadService],
  exports: [EirUploadService],
})
export class EirUploadModule {}
