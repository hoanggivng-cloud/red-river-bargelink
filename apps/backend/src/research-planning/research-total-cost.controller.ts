import { Body, Controller, HttpCode, Post, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  TotalCostCalculationDto,
  TotalCostSelectionDto,
} from './research-total-cost.dto';
import { ResearchTotalCostService } from './research-total-cost.service';
import { ResearchPlanningWriteGuard } from './research-access.guard';

@ApiTags('research-total-logistics-cost')
@Controller('research-planning/total-cost')
@UseGuards(ResearchPlanningWriteGuard)
export class ResearchTotalCostController {
  constructor(private readonly service: ResearchTotalCostService) {}
  @Post('options')
  @HttpCode(200)
  options(@Body() dto: TotalCostSelectionDto) {
    return this.service.options(dto);
  }
  @Post()
  @HttpCode(200)
  calculate(@Body() dto: TotalCostCalculationDto) {
    return this.service.calculate(dto);
  }
}
