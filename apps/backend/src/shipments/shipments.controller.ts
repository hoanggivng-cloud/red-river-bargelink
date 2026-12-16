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
  constructor(
    private readonly shipments: ShipmentsService,
    private readonly audit: BusinessWriteAuditService,
  ) {}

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

  @CatalogWrite('shipment:write')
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
  create(@Req() request: AuthRequest, @Body() input: CreateShipmentDto) {
    return this.audit.run(
      request.auth,
      {
        permission: 'shipment:write',
        action: 'shipment.create',
        resourceType: 'shipment',
      },
      (db) => this.shipments.create(input, db),
      (created) => ({ resourceId: created.id }),
    );
  }

  @CatalogWrite('shipment:write')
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
    @Req() request: AuthRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: UpdateShipmentDto,
  ) {
    return this.audit.run(
      request.auth,
      {
        permission: 'shipment:write',
        action: 'shipment.update',
        resourceType: 'shipment',
      },
      (db) => this.shipments.update(id, input, db),
      () => ({
        resourceId: id,
        context: { fields: Object.keys(input).sort() },
      }),
    );
  }

  @CatalogWrite('shipment:write')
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
  remove(@Req() request: AuthRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.audit.run(
      request.auth,
      {
        permission: 'shipment:write',
        action: 'shipment.delete',
        resourceType: 'shipment',
      },
      (db) => this.shipments.remove(id, db),
      () => ({ resourceId: id }),
    );
  }
}
