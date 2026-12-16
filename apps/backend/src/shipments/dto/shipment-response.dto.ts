import { ApiProperty } from '@nestjs/swagger';
import { DataLabel, NodeType } from '../../generated/prisma/enums';

export class ShipmentLocationSummaryDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  code!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ enum: NodeType, enumName: 'NodeType' })
  nodeType!: NodeType;

  @ApiProperty({ nullable: true })
  province!: string | null;
}

export class ShipmentResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ nullable: true, maxLength: 100 })
  referenceCode!: string | null;

  @ApiProperty({ format: 'uuid' })
  originNodeId!: string;

  @ApiProperty({ format: 'uuid' })
  destinationNodeId!: string;

  @ApiProperty({ type: ShipmentLocationSummaryDto })
  originNode!: ShipmentLocationSummaryDto;

  @ApiProperty({ type: ShipmentLocationSummaryDto })
  destinationNode!: ShipmentLocationSummaryDto;

  @ApiProperty({ description: 'Number of physical 20 ft containers.' })
  containers20ft!: number;

  @ApiProperty({ description: 'Number of physical 40 ft containers.' })
  containers40ft!: number;

  @ApiProperty({ description: 'Physical container count, 20 ft + 40 ft.' })
  containerCount!: number;

  @ApiProperty({ description: 'Derived TEU, 20 ft + 2 × 40 ft.' })
  teuTotal!: number;

  @ApiProperty({ type: String, format: 'date-time' })
  readyAt!: Date;

  @ApiProperty({ type: String, format: 'date-time' })
  cutoffAt!: Date;

  @ApiProperty({ enum: DataLabel, enumName: 'DataLabel' })
  dataLabel!: DataLabel;

  @ApiProperty()
  sourceName!: string;

  @ApiProperty({ nullable: true })
  sourceUrl!: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  sourceRetrievedAt!: Date | null;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt!: Date;

  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt!: Date;
}

export class ShipmentFilteredTotalsDto {
  @ApiProperty() containers20ft!: number;
  @ApiProperty() containers40ft!: number;
  @ApiProperty() containerCount!: number;
  @ApiProperty({ description: '20 ft = 1 TEU, 40 ft = 2 TEU' })
  teuTotal!: number;
}

export class ShipmentListMetaDto {
  @ApiProperty({
    type: ShipmentFilteredTotalsDto,
    description: 'Sums over all rows matching the filter, across every page.',
  })
  filteredTotals!: ShipmentFilteredTotalsDto;

  @ApiProperty()
  page!: number;

  @ApiProperty()
  limit!: number;

  @ApiProperty()
  total!: number;

  @ApiProperty()
  totalPages!: number;
}

export class ShipmentListResponseDto {
  @ApiProperty({ type: [ShipmentResponseDto] })
  data!: ShipmentResponseDto[];

  @ApiProperty({ type: ShipmentListMetaDto })
  meta!: ShipmentListMetaDto;
}
