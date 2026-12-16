import { BusinessMutation } from '../auth/business-policy';
import {
  Body,
  Controller,
  Get,
  Post,
  Query,
  Param,
  ParseUUIDPipe,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  CreateResearchPlanDto,
  ResearchBreakevenDto,
  ResearchBreakevenOptionsDto,
} from './research-plan.dto';
import { ResearchPlanningService } from './research-planning.service';
import {
  ResearchScenarioReadGuard,
  ResearchPlanningWriteGuard,
} from './research-access.guard';

@ApiTags('research-planning')
@Controller('research-planning')
export class ResearchPlanningController {
  constructor(private readonly service: ResearchPlanningService) {}
  @Get('scenarios')
  @UseGuards(ResearchScenarioReadGuard)
  @ApiOperation({
    summary: 'List imported synthetic research scenarios and DB lots',
  })
  scenarios() {
    return this.service.listScenarios();
  }
  @Get('plans/:id/cost-comparison')
  @UseGuards(ResearchScenarioReadGuard)
  comparison(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.service.costComparison(id);
  }
  @Post('plans')
  @BusinessMutation('research:plan:create', {
    flag: 'RESEARCH_PLANNING_ENABLED',
  })
  @UseGuards(ResearchPlanningWriteGuard)
  @ApiOperation({
    summary:
      'Solve selected imported research lots and persist a validated plan',
  })
  create(@Body() dto: CreateResearchPlanDto) {
    return this.service.create(dto);
  }
  @Post('breakeven')
  @BusinessMutation('research:calculate', { flag: 'RESEARCH_PLANNING_ENABLED' })
  @UseGuards(ResearchPlanningWriteGuard)
  @ApiOperation({
    summary:
      'Compare one research lot/trip and compute dynamic F4 when required data is complete',
  })
  breakeven(@Body() dto: ResearchBreakevenDto) {
    return this.service.breakeven(dto);
  }
  @Get('breakeven/options')
  @UseGuards(ResearchScenarioReadGuard)
  @ApiOperation({
    summary: 'F4 applicable trips and research conditions for one imported lot',
  })
  breakevenOptions(@Query() dto: ResearchBreakevenOptionsDto) {
    return this.service.breakevenOptions(dto);
  }
}
