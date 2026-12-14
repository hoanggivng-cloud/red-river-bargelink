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
import { CreateTariffDto } from './dto/create-tariff.dto';
import { ListTariffsQueryDto } from './dto/list-tariffs-query.dto';
import {
  TariffListResponseDto,
  TariffResponseDto,
} from './dto/tariff-response.dto';
import { UpdateTariffDto } from './dto/update-tariff.dto';
import { TariffsService } from './tariffs.service';

@ApiTags('tariffs')
@Controller('tariffs')
export class TariffsController {
  constructor(private readonly tariffs: TariffsService) {}

  @Get()
  @ApiOperation({ summary: 'List transport tariffs' })
  @ApiOkResponse({ type: TariffListResponseDto })
  @ApiBadRequestResponse({ description: 'Invalid query parameters.' })
  findAll(@Query() query: ListTariffsQueryDto) {
    return this.tariffs.findAll(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a tariff with its optional route' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ type: TariffResponseDto })
  @ApiBadRequestResponse({ description: 'Invalid UUID.' })
  @ApiNotFoundResponse({ description: 'Tariff not found.' })
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.tariffs.findOne(id);
  }

  @CatalogWrite()
  @Post()
  @ApiOperation({ summary: 'Create a transport tariff' })
  @ApiCreatedResponse({ type: TariffResponseDto })
  @ApiBadRequestResponse({ description: 'Invalid tariff fields or interval.' })
  @ApiConflictResponse({
    description: 'Duplicate version or overlapping effective interval.',
  })
  @ApiNotFoundResponse({ description: 'Route not found.' })
  create(@Body() input: CreateTariffDto) {
    return this.tariffs.create(input);
  }

  @CatalogWrite()
  @Patch(':id')
  @ApiOperation({ summary: 'Partially update a transport tariff' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ type: TariffResponseDto })
  @ApiBadRequestResponse({ description: 'Invalid UUID, fields, or interval.' })
  @ApiConflictResponse({ description: 'Overlapping effective interval.' })
  @ApiNotFoundResponse({ description: 'Tariff or route not found.' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: UpdateTariffDto,
  ) {
    return this.tariffs.update(id, input);
  }

  @CatalogWrite()
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a tariff' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiNoContentResponse()
  @ApiBadRequestResponse({ description: 'Invalid UUID.' })
  @ApiConflictResponse({
    description: 'Tariff is referenced by other records.',
  })
  @ApiNotFoundResponse({ description: 'Tariff not found.' })
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.tariffs.remove(id);
  }
}
