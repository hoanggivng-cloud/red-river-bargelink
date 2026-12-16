import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { CatalogWrite } from '../common/catalog-write.guard';
import { BusinessWriteAuditService } from '../auth/business-write-audit.service';
import type { AuthRequest } from '../auth/auth.types';
import { CreateRouteDto } from './dto/create-route.dto';
import { ListRoutesQueryDto } from './dto/list-routes-query.dto';
import {
  RouteListResponseDto,
  RouteResponseDto,
} from './dto/route-response.dto';
import { UpdateRouteDto } from './dto/update-route.dto';
import { RoutesService } from './routes.service';

@ApiTags('routes')
@Controller('routes')
export class RoutesController {
  constructor(
    private readonly routes: RoutesService,
    private readonly audit: BusinessWriteAuditService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'List transport routes' })
  @ApiOkResponse({ type: RouteListResponseDto })
  @ApiBadRequestResponse({ description: 'Invalid query parameters.' })
  findAll(@Query() query: ListRoutesQueryDto) {
    return this.routes.findAll(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a transport route with endpoint locations' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ type: RouteResponseDto })
  @ApiBadRequestResponse({ description: 'Invalid UUID.' })
  @ApiNotFoundResponse({ description: 'Route not found.' })
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.routes.findOne(id);
  }

  @CatalogWrite('catalog:write')
  @Post()
  @ApiOperation({ summary: 'Create a transport route' })
  @ApiCreatedResponse({ type: RouteResponseDto })
  @ApiBadRequestResponse({ description: 'Invalid route fields or endpoints.' })
  @ApiNotFoundResponse({
    description: 'Origin or destination location not found.',
  })
  @ApiConflictResponse({ description: 'Route code already exists.' })
  create(@Req() request: AuthRequest, @Body() input: CreateRouteDto) {
    return this.audit.run(
      request.auth,
      {
        permission: 'catalog:write',
        action: 'route.create',
        resourceType: 'route',
      },
      (db) => this.routes.create(input, db),
      (created) => ({ resourceId: created.id }),
    );
  }

  @CatalogWrite('catalog:write')
  @Patch(':id')
  @ApiOperation({ summary: 'Update a transport route' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ type: RouteResponseDto })
  @ApiBadRequestResponse({ description: 'Invalid UUID or route fields.' })
  @ApiNotFoundResponse({ description: 'Route or endpoint location not found.' })
  @ApiConflictResponse({ description: 'Route code already exists.' })
  update(
    @Req() request: AuthRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: UpdateRouteDto,
  ) {
    return this.audit.run(
      request.auth,
      {
        permission: 'catalog:write',
        action: 'route.update',
        resourceType: 'route',
      },
      (db) => this.routes.update(id, input, db),
      () => ({
        resourceId: id,
        context: { fields: Object.keys(input).sort() },
      }),
    );
  }

  @CatalogWrite('catalog:write')
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete an unreferenced transport route' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiNoContentResponse()
  @ApiBadRequestResponse({ description: 'Invalid UUID.' })
  @ApiConflictResponse({ description: 'Route is referenced by other records.' })
  @ApiNotFoundResponse({ description: 'Route not found.' })
  remove(@Req() request: AuthRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.audit.run(
      request.auth,
      {
        permission: 'catalog:write',
        action: 'route.delete',
        resourceType: 'route',
      },
      (db) => this.routes.remove(id, db),
      () => ({ resourceId: id }),
    );
  }
}
