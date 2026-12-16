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
import { CreateLocationDto } from './dto/create-location.dto';
import {
  LocationListResponseDto,
  LocationResponseDto,
} from './dto/location-response.dto';
import { ListLocationsQueryDto } from './dto/list-locations-query.dto';
import { UpdateLocationDto } from './dto/update-location.dto';
import { LocationsService } from './locations.service';

@ApiTags('locations')
@Controller('locations')
export class LocationsController {
  constructor(
    private readonly locations: LocationsService,
    private readonly audit: BusinessWriteAuditService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'List logistics locations' })
  @ApiOkResponse({ type: LocationListResponseDto })
  @ApiBadRequestResponse({ description: 'Invalid query parameters.' })
  findAll(@Query() query: ListLocationsQueryDto) {
    return this.locations.findAll(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a logistics location' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ type: LocationResponseDto })
  @ApiBadRequestResponse({ description: 'Invalid UUID.' })
  @ApiNotFoundResponse({ description: 'Location not found.' })
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.locations.findOne(id);
  }

  @CatalogWrite('catalog:write')
  @Post()
  @ApiOperation({ summary: 'Create a logistics location' })
  @ApiCreatedResponse({ type: LocationResponseDto })
  @ApiBadRequestResponse({ description: 'Invalid location fields.' })
  @ApiConflictResponse({ description: 'Location code already exists.' })
  create(@Req() request: AuthRequest, @Body() input: CreateLocationDto) {
    return this.audit.run(
      request.auth,
      {
        permission: 'catalog:write',
        action: 'location.create',
        resourceType: 'location',
      },
      (db) => this.locations.create(input, db),
      (created) => ({ resourceId: created.id }),
    );
  }

  @CatalogWrite('catalog:write')
  @Patch(':id')
  @ApiOperation({ summary: 'Update a logistics location' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ type: LocationResponseDto })
  @ApiBadRequestResponse({ description: 'Invalid UUID or location fields.' })
  @ApiConflictResponse({ description: 'Location code already exists.' })
  @ApiNotFoundResponse({ description: 'Location not found.' })
  update(
    @Req() request: AuthRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: UpdateLocationDto,
  ) {
    return this.audit.run(
      request.auth,
      {
        permission: 'catalog:write',
        action: 'location.update',
        resourceType: 'location',
      },
      (db) => this.locations.update(id, input, db),
      () => ({
        resourceId: id,
        context: { fields: Object.keys(input).sort() },
      }),
    );
  }

  @CatalogWrite('catalog:write')
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a logistics location' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiNoContentResponse()
  @ApiBadRequestResponse({ description: 'Invalid UUID.' })
  @ApiConflictResponse({
    description: 'Location is referenced by other records.',
  })
  @ApiNotFoundResponse({ description: 'Location not found.' })
  remove(@Req() request: AuthRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.audit.run(
      request.auth,
      {
        permission: 'catalog:write',
        action: 'location.delete',
        resourceType: 'location',
      },
      (db) => this.locations.remove(id, db),
      () => ({ resourceId: id }),
    );
  }
}
