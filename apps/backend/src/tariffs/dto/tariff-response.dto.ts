import { ApiProperty } from '@nestjs/swagger';
import {
  DataLabel,
  FeeBasis,
  FeeKind,
  TransportMode,
} from '../../generated/prisma/enums';

export class TariffRouteSummaryDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  code!: string;

  @ApiProperty({ enum: TransportMode, enumName: 'TransportMode' })
  mode!: TransportMode;
}

export class TariffResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  code!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ enum: TransportMode, enumName: 'TransportMode' })
  mode!: TransportMode;

  @ApiProperty({ enum: FeeKind, enumName: 'FeeKind' })
  feeKind!: FeeKind;

  @ApiProperty({ enum: FeeBasis, enumName: 'FeeBasis' })
  basis!: FeeBasis;

  @ApiProperty({
    type: String,
    pattern: '^\\d{1,18}$',
    description: 'Whole VND amount as a decimal string.',
  })
  amountVnd!: string;

  @ApiProperty({ format: 'uuid', nullable: true })
  routeId!: string | null;

  @ApiProperty({ type: TariffRouteSummaryDto, nullable: true })
  route!: TariffRouteSummaryDto | null;

  @ApiProperty({ type: String, format: 'date-time' })
  validFrom!: Date;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  validTo!: Date | null;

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

export class TariffListMetaDto {
  @ApiProperty()
  page!: number;

  @ApiProperty()
  limit!: number;

  @ApiProperty()
  total!: number;

  @ApiProperty()
  totalPages!: number;
}

export class TariffListResponseDto {
  @ApiProperty({ type: [TariffResponseDto] })
  data!: TariffResponseDto[];

  @ApiProperty({ type: TariffListMetaDto })
  meta!: TariffListMetaDto;
}
