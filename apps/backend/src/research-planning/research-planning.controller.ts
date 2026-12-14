import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Post,
  Query,
  Param,
  ParseUUIDPipe,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  CreateResearchPlanDto,
  ResearchBreakevenDto,
  ResearchBreakevenOptionsDto,
} from './research-plan.dto';
import { ResearchPlanningService } from './research-planning.service';

@ApiTags('research-planning')
@Controller('research-planning')
export class ResearchPlanningController {
  constructor(
    private readonly config: ConfigService,
    private readonly service: ResearchPlanningService,
  ) {}
  private enabled() {
    if (
      !this.config.get<boolean>('RESEARCH_PLANNING_ENABLED', false) ||
      !['development', 'test'].includes(this.config.get<string>('NODE_ENV', ''))
    )
      throw new ForbiddenException('Research planning is disabled.');
  }
  @Get('scenarios')
  @ApiOperation({
    summary: 'List imported synthetic research scenarios and DB lots',
  })
  scenarios() {
    this.enabled();
    return this.service.listScenarios();
  }
  @Get('plans/:id/cost-comparison')
  comparison(@Param('id', new ParseUUIDPipe()) id: string) {
    this.enabled();
    return this.service.costComparison(id);
  }
  @Post('plans')
  @ApiOperation({
    summary:
      'Solve selected imported research lots and persist a validated plan',
  })
  create(@Body() dto: CreateResearchPlanDto) {
    this.enabled();
    return this.service.create(dto);
  }
  @Post('breakeven')
  @ApiOperation({
    summary:
      'Compare one research lot/trip and compute dynamic F4 when required data is complete',
  })
  breakeven(@Body() dto: ResearchBreakevenDto) {
    this.enabled();
    return this.service.breakeven(dto);
  }
  @Get('breakeven/options')
  @ApiOperation({
    summary: 'F4 applicable trips and research conditions for one imported lot',
  })
  breakevenOptions(@Query() dto: ResearchBreakevenOptionsDto) {
    this.enabled();
    return this.service.breakevenOptions(dto);
  }
}
