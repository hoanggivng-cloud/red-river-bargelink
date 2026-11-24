import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsDateString,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Matches,
  Min,
} from 'class-validator';
import {
  DataLabel,
  FeeBasis,
  FeeKind,
  TransportMode,
} from '../../generated/prisma/enums';

const trimString = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class ListTariffsQueryDto {
  @ApiPropertyOptional({ minimum: 1, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(Number.MAX_SAFE_INTEGER)
  page = 1;

  @ApiPropertyOptional({ minimum: 1, maximum: 100, default: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 20;

  @ApiPropertyOptional({
    maxLength: 100,
    description: 'Search by tariff code or name.',
  })
  @Transform(trimString)
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;

  @ApiPropertyOptional({ enum: TransportMode, enumName: 'TransportMode' })
  @IsOptional()
  @IsEnum(TransportMode)
  mode?: TransportMode;

  @ApiPropertyOptional({ enum: FeeKind, enumName: 'FeeKind' })
  @IsOptional()
  @IsEnum(FeeKind)
  feeKind?: FeeKind;

  @ApiPropertyOptional({ enum: FeeBasis, enumName: 'FeeBasis' })
  @IsOptional()
  @IsEnum(FeeBasis)
  basis?: FeeBasis;

  @ApiPropertyOptional({ enum: DataLabel, enumName: 'DataLabel' })
  @IsOptional()
  @IsEnum(DataLabel)
  dataLabel?: DataLabel;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  routeId?: string;

  @ApiPropertyOptional({
    type: String,
    format: 'date-time',
    description: 'Return records effective at this instant.',
  })
  @IsOptional()
  @IsString()
  @IsDateString({ strict: true })
  @Matches(/T.*(?:Z|[+-]\d{2}:\d{2})$/)
  validAt?: string;
}
