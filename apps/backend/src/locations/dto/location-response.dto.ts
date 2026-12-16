import { ApiProperty } from '@nestjs/swagger';
import { DataLabel, NodeType } from '../../generated/prisma/enums';

export class LocationResponseDto {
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

  @ApiProperty({ nullable: true })
  address!: string | null;

  @ApiProperty({ description: 'Longitude, WGS84' })
  longitude!: number;

  @ApiProperty({ description: 'Latitude, WGS84' })
  latitude!: number;

  @ApiProperty()
  isActive!: boolean;

  @ApiProperty({ enum: DataLabel, enumName: 'DataLabel' })
  dataLabel!: DataLabel;

  @ApiProperty()
  sourceName!: string;

  @ApiProperty({ nullable: true })
  sourceUrl!: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  sourceRetrievedAt!: Date | null;

  @ApiProperty({
    nullable: true,
    description: 'TV2 source record lineage and research verification state',
  })
  tv2Provenance!: Record<string, unknown> | null;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt!: Date;

  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt!: Date;
}

export class LocationListMetaDto {
  @ApiProperty()
  page!: number;

  @ApiProperty()
  limit!: number;

  @ApiProperty()
  total!: number;

  @ApiProperty()
  totalPages!: number;
}

export class LocationListResponseDto {
  @ApiProperty({ type: [LocationResponseDto] })
  data!: LocationResponseDto[];

  @ApiProperty({ type: LocationListMetaDto })
  meta!: LocationListMetaDto;
}
