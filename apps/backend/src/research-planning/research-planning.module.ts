import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { PlansModule } from '../plans/plans.module';
import { ResearchPlanningController } from './research-planning.controller';
import { ResearchPlanningService } from './research-planning.service';
import { ResearchTotalCostService } from './research-total-cost.service';
import { ResearchTotalCostController } from './research-total-cost.controller';
import { SavedAllRoadController } from './saved-all-road.controller';
import { SavedAllRoadService } from './saved-all-road.service';
import {
  ResearchScenarioReadGuard,
  ResearchPlanningWriteGuard,
} from './research-access.guard';

@Module({
  imports: [PrismaModule, PlansModule],
  controllers: [
    ResearchPlanningController,
    ResearchTotalCostController,
    SavedAllRoadController,
  ],
  providers: [
    ResearchPlanningService,
    ResearchTotalCostService,
    SavedAllRoadService,
    ResearchScenarioReadGuard,
    ResearchPlanningWriteGuard,
  ],
})
export class ResearchPlanningModule {}
