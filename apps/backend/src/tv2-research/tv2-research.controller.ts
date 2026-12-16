import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Tv2ResearchService } from './tv2-research.service';

@ApiTags('tv2-research')
@Controller('tv2')
export class Tv2ResearchController {
  constructor(private readonly research: Tv2ResearchService) {}

  @Get('source-inventory')
  @ApiOperation({
    summary: 'List pinned TV2 source artifacts and import readiness',
  })
  @ApiOkResponse({ description: 'Read-only TV2 source inventory.' })
  listSourceInventory() {
    return this.research.listSourceInventory();
  }

  @Get('research/routes')
  @ApiOperation({
    summary:
      'List unverified TV2 route candidates, separate from operational routes',
  })
  @ApiOkResponse({
    description:
      'Read-only route research records with original source payloads.',
  })
  listResearchRoutes() {
    return this.research.listResearchRoutes();
  }
}
