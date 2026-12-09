import { Module } from '@nestjs/common';
import { IntegrationsModule } from '../integrations/integrations.module';
import { PrismaModule } from '../prisma/prisma.module';
import { EirReviewValidationService } from './eir-review-validation.service';
import { EirPersistenceRepository } from './eir-persistence.repository';
import { EirPersistenceService } from './eir-persistence.service';

@Module({
  imports: [PrismaModule, IntegrationsModule],
  providers: [
    EirPersistenceRepository,
    EirPersistenceService,
    EirReviewValidationService,
  ],
  exports: [EirPersistenceService, EirReviewValidationService],
})
export class EirPersistenceModule {}
