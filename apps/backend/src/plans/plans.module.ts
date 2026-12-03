import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { PlansController } from './plans.controller';
import { PlansService } from './plans.service';
import { PlanningPreparationService } from './planning-preparation';
import { PlanningExecutionRepository } from './planning-execution.repository';

@Module({
  imports: [PrismaModule],
  controllers: [PlansController],
  providers: [
    PlansService,
    PlanningPreparationService,
    PlanningExecutionRepository,
  ],
  exports: [PlanningPreparationService, PlanningExecutionRepository],
})
export class PlansModule {}
