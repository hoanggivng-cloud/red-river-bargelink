import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { ListPlansQueryDto } from './dto/list-plans-query.dto';
import {
  PlanAssignmentListResponseDto,
  PlanDetailDto,
  PlanListResponseDto,
} from './dto/plan-response.dto';
import { ListAllocationsQueryDto } from './dto/list-allocations-query.dto';
import { PlansService } from './plans.service';

@ApiTags('plans')
@Controller('plans')
export class PlansController {
  constructor(private readonly plans: PlansService) {}

  @Get()
  @ApiOperation({ summary: 'List stored transport plans' })
  @ApiOkResponse({ type: PlanListResponseDto })
  @ApiBadRequestResponse({
    description: 'Invalid pagination or status filter.',
  })
  findAll(@Query() query: ListPlansQueryDto) {
    return this.plans.findAll(query);
  }

  @Get(':id/allocations')
  @ApiOperation({ summary: 'List allocations stored for a plan' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ type: PlanAssignmentListResponseDto })
  @ApiBadRequestResponse({ description: 'Invalid plan UUID or pagination.' })
  @ApiNotFoundResponse({ description: 'Plan not found.' })
  findAllocations(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: ListAllocationsQueryDto,
  ) {
    return this.plans.findAllocations(id, query);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Get a stored plan, its snapshots, and allocations',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ type: PlanDetailDto })
  @ApiBadRequestResponse({ description: 'Invalid plan UUID.' })
  @ApiNotFoundResponse({ description: 'Plan not found.' })
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.plans.findOne(id);
  }
}
