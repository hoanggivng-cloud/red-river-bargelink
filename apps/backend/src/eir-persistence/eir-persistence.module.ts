import { AuthModule } from '../auth/auth.module';
import { Module } from '@nestjs/common';
import { IntegrationsModule } from '../integrations/integrations.module';
import { PrismaModule } from '../prisma/prisma.module';
import { EirReviewValidationService } from './eir-review-validation.service';
import { EirPersistenceRepository } from './eir-persistence.repository';
import { EirPersistenceService } from './eir-persistence.service';
import { EirLifecycleService } from './eir-lifecycle.service';

@Module({
  imports: [PrismaModule, IntegrationsModule, AuthModule],
  providers: [
    EirPersistenceRepository,
    EirPersistenceService,
    EirReviewValidationService,
    EirLifecycleService,
  ],
  exports: [
    EirPersistenceService,
    EirReviewValidationService,
    EirLifecycleService,
  ],
})
export class EirPersistenceModule {}
