import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { BusinessMutation } from '../auth/business-policy';
import {
  ResearchPlanningWriteGuard,
  ResearchScenarioReadGuard,
} from './research-access.guard';
import { SavedAllRoadService } from './saved-all-road.service';

@Controller('research-planning/plans')
export class SavedAllRoadController {
  constructor(private readonly service: SavedAllRoadService) {}
  @Get(':id/all-road')
  @UseGuards(ResearchScenarioReadGuard)
  read(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.service.read(id);
  }

  @Post(':id/all-road')
  @BusinessMutation('research:calculate', { flag: 'RESEARCH_PLANNING_ENABLED' })
  @UseGuards(ResearchPlanningWriteGuard)
  compute(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.service.compute(id);
  }
}
