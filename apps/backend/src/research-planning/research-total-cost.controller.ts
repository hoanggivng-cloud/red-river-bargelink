import {
  Body,
  Controller,
  ForbiddenException,
  HttpCode,
  Post,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiTags } from '@nestjs/swagger';
import {
  TotalCostCalculationDto,
  TotalCostSelectionDto,
} from './research-total-cost.dto';
import { ResearchTotalCostService } from './research-total-cost.service';

@ApiTags('research-total-logistics-cost')
@Controller('research-planning/total-cost')
export class ResearchTotalCostController {
  constructor(
    private readonly service: ResearchTotalCostService,
    private readonly config: ConfigService,
  ) {}
  private enabled() {
    if (
      !this.config.get<boolean>('RESEARCH_PLANNING_ENABLED', false) ||
      !['development', 'test'].includes(this.config.get<string>('NODE_ENV', ''))
    )
      throw new ForbiddenException('Research TLC is disabled.');
  }
  @Post('options')
  @HttpCode(200)
  options(@Body() dto: TotalCostSelectionDto) {
    this.enabled();
    return this.service.options(dto);
  }
  @Post()
  @HttpCode(200)
  calculate(@Body() dto: TotalCostCalculationDto) {
    this.enabled();
    return this.service.calculate(dto);
  }
}
