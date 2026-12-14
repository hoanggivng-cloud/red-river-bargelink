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
  constructor(private readonly locations: LocationsService) {}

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

  @CatalogWrite()
  @Post()
  @ApiOperation({ summary: 'Create a logistics location' })
  @ApiCreatedResponse({ type: LocationResponseDto })
  @ApiBadRequestResponse({ description: 'Invalid location fields.' })
  @ApiConflictResponse({ description: 'Location code already exists.' })
  create(@Body() input: CreateLocationDto) {
    return this.locations.create(input);
  }

  @CatalogWrite()
  @Patch(':id')
  @ApiOperation({ summary: 'Update a logistics location' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ type: LocationResponseDto })
  @ApiBadRequestResponse({ description: 'Invalid UUID or location fields.' })
  @ApiConflictResponse({ description: 'Location code already exists.' })
  @ApiNotFoundResponse({ description: 'Location not found.' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: UpdateLocationDto,
  ) {
    return this.locations.update(id, input);
  }

  @CatalogWrite()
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
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.locations.remove(id);
  }
}
