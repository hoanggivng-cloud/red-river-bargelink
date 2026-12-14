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
import { CreateShipmentDto } from './dto/create-shipment.dto';
import { ListShipmentsQueryDto } from './dto/list-shipments-query.dto';
import {
  ShipmentListResponseDto,
  ShipmentResponseDto,
} from './dto/shipment-response.dto';
import { UpdateShipmentDto } from './dto/update-shipment.dto';
import { ShipmentsService } from './shipments.service';

@ApiTags('shipments')
@Controller('shipments')
export class ShipmentsController {
  constructor(private readonly shipments: ShipmentsService) {}

  @Get()
  @ApiOperation({ summary: 'List export shipments' })
  @ApiOkResponse({ type: ShipmentListResponseDto })
  @ApiBadRequestResponse({ description: 'Invalid query parameters.' })
  findAll(@Query() query: ListShipmentsQueryDto) {
    return this.shipments.findAll(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get an export shipment with endpoint locations' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ type: ShipmentResponseDto })
  @ApiBadRequestResponse({ description: 'Invalid UUID.' })
  @ApiNotFoundResponse({ description: 'Shipment not found.' })
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.shipments.findOne(id);
  }

  @CatalogWrite()
  @Post()
  @ApiOperation({ summary: 'Create an export shipment' })
  @ApiCreatedResponse({ type: ShipmentResponseDto })
  @ApiBadRequestResponse({
    description:
      'Invalid fields, quantities, endpoint pair, or time window; or an origin/destination with TV2 provenance that is not field-verified and logistics-ready (all TV2 PENDING research locations).',
  })
  @ApiNotFoundResponse({
    description: 'Origin or destination location not found.',
  })
  create(@Body() input: CreateShipmentDto) {
    return this.shipments.create(input);
  }

  @CatalogWrite()
  @Patch(':id')
  @ApiOperation({ summary: 'Partially update an export shipment' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ type: ShipmentResponseDto })
  @ApiBadRequestResponse({
    description:
      'Invalid UUID or shipment fields; or a changed origin/destination with TV2 provenance that is not field-verified and logistics-ready.',
  })
  @ApiNotFoundResponse({
    description: 'Shipment or endpoint location not found.',
  })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: UpdateShipmentDto,
  ) {
    return this.shipments.update(id, input);
  }

  @CatalogWrite()
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete an unreferenced shipment' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiNoContentResponse()
  @ApiBadRequestResponse({ description: 'Invalid UUID.' })
  @ApiNotFoundResponse({ description: 'Shipment not found.' })
  @ApiConflictResponse({
    description: 'Shipment is referenced by a plan or EIR.',
  })
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.shipments.remove(id);
  }
}
