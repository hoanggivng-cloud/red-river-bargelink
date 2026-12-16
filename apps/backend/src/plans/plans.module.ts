import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { PlansController } from './plans.controller';
import { PlansService } from './plans.service';
import { PlanningPreparationService } from './planning-preparation';
import { PlanningExecutionRepository } from './planning-execution.repository';
import { PlanningWorker } from './planning.worker';
import { IntegrationsModule } from '../integrations/integrations.module';

@Module({
  imports: [PrismaModule, IntegrationsModule],
  controllers: [PlansController],
  providers: [
    PlansService,
    PlanningPreparationService,
    PlanningExecutionRepository,
    PlanningWorker,
  ],
  exports: [
    PlanningPreparationService,
    PlanningExecutionRepository,
    PlansService,
  ],
})
export class PlansModule {}
