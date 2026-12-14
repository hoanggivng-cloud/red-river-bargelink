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
  constructor(private readonly routes: RoutesService) {}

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

  @CatalogWrite()
  @Post()
  @ApiOperation({ summary: 'Create a transport route' })
  @ApiCreatedResponse({ type: RouteResponseDto })
  @ApiBadRequestResponse({ description: 'Invalid route fields or endpoints.' })
  @ApiNotFoundResponse({
    description: 'Origin or destination location not found.',
  })
  @ApiConflictResponse({ description: 'Route code already exists.' })
  create(@Body() input: CreateRouteDto) {
    return this.routes.create(input);
  }

  @CatalogWrite()
  @Patch(':id')
  @ApiOperation({ summary: 'Update a transport route' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ type: RouteResponseDto })
  @ApiBadRequestResponse({ description: 'Invalid UUID or route fields.' })
  @ApiNotFoundResponse({ description: 'Route or endpoint location not found.' })
  @ApiConflictResponse({ description: 'Route code already exists.' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: UpdateRouteDto,
  ) {
    return this.routes.update(id, input);
  }

  @CatalogWrite()
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete an unreferenced transport route' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiNoContentResponse()
  @ApiBadRequestResponse({ description: 'Invalid UUID.' })
  @ApiConflictResponse({ description: 'Route is referenced by other records.' })
  @ApiNotFoundResponse({ description: 'Route not found.' })
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.routes.remove(id);
  }
}
