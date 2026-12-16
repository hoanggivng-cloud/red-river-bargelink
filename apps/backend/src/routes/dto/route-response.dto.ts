import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  DataLabel,
  NodeType,
  TransportMode,
} from '../../generated/prisma/enums';

export class RouteLocationSummaryDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  code!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ enum: NodeType, enumName: 'NodeType' })
  nodeType!: NodeType;

  @ApiPropertyOptional({ nullable: true })
  province!: string | null;
}

export class RouteResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  code!: string;

  @ApiProperty({ format: 'uuid' })
  originNodeId!: string;

  @ApiProperty({ format: 'uuid' })
  destinationNodeId!: string;

  @ApiProperty({ type: RouteLocationSummaryDto })
  originNode!: RouteLocationSummaryDto;

  @ApiProperty({ type: RouteLocationSummaryDto })
  destinationNode!: RouteLocationSummaryDto;

  @ApiProperty({ enum: TransportMode, enumName: 'TransportMode' })
  mode!: TransportMode;

  @ApiPropertyOptional({ type: Number, nullable: true })
  distanceKm!: number | null;

  @ApiPropertyOptional({ type: Number, nullable: true })
  durationHours!: number | null;

  @ApiProperty({ enum: DataLabel, enumName: 'DataLabel' })
  dataLabel!: DataLabel;

  @ApiProperty()
  sourceName!: string;

  @ApiPropertyOptional({ nullable: true })
  sourceUrl!: string | null;

  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  sourceRetrievedAt!: Date | null;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt!: Date;

  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt!: Date;
}

export class RouteListMetaDto {
  @ApiProperty()
  page!: number;

  @ApiProperty()
  limit!: number;

  @ApiProperty()
  total!: number;

  @ApiProperty()
  totalPages!: number;
}

export class RouteListResponseDto {
  @ApiProperty({ type: [RouteResponseDto] })
  data!: RouteResponseDto[];

  @ApiProperty({ type: RouteListMetaDto })
  meta!: RouteListMetaDto;
}
