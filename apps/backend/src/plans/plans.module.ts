import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { PlansController } from './plans.controller';
import { PlansService } from './plans.service';
import { PlanningPreparationService } from './planning-preparation';

@Module({
  imports: [PrismaModule],
  controllers: [PlansController],
  providers: [PlansService, PlanningPreparationService],
  exports: [PlanningPreparationService],
})
export class PlansModule {}
