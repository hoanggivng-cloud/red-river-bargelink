import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { PlansModule } from '../plans/plans.module';
import { ResearchPlanningController } from './research-planning.controller';
import { ResearchPlanningService } from './research-planning.service';
import { ResearchTotalCostService } from './research-total-cost.service';
import { ResearchTotalCostController } from './research-total-cost.controller';

@Module({
  imports: [PrismaModule, PlansModule],
  controllers: [ResearchPlanningController, ResearchTotalCostController],
  providers: [ResearchPlanningService, ResearchTotalCostService],
})
export class ResearchPlanningModule {}
