import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsEnum,
  IsDateString,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  IsUUID,
  Length,
  Matches,
  MaxLength,
} from 'class-validator';
import {
  DataLabel,
  FeeBasis,
  FeeKind,
  TransportMode,
} from '../../generated/prisma/enums';

const trimString = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class CreateTariffDto {
  @ApiProperty({ maxLength: 64 })
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @Length(1, 64)
  code!: string;

  @ApiProperty({ maxLength: 200 })
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @Length(1, 200)
  name!: string;

  @ApiProperty({ enum: TransportMode, enumName: 'TransportMode' })
  @IsEnum(TransportMode)
  mode!: TransportMode;

  @ApiProperty({ enum: FeeKind, enumName: 'FeeKind' })
  @IsEnum(FeeKind)
  feeKind!: FeeKind;

  @ApiProperty({ enum: FeeBasis, enumName: 'FeeBasis' })
  @IsEnum(FeeBasis)
  basis!: FeeBasis;

  @ApiProperty({
    type: String,
    pattern: '^\\d{1,18}$',
    description: 'Non-negative whole VND amount as a decimal string.',
    example: '1250000',
  })
  @IsString()
  @Matches(/^\d{1,18}$/)
  amountVnd!: string;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  @IsOptional()
  @IsUUID()
  routeId?: string | null;

  @ApiProperty({
    type: String,
    format: 'date-time',
    description:
      'Effective interval start; an ISO 8601 timestamp with timezone.',
  })
  @IsString()
  @IsDateString({ strict: true })
  @Matches(/T.*(?:Z|[+-]\d{2}:\d{2})$/)
  validFrom!: string;

  @ApiPropertyOptional({
    type: String,
    format: 'date-time',
    nullable: true,
    description: 'Exclusive interval end; null means no scheduled end.',
  })
  @IsOptional()
  @IsString()
  @IsDateString({ strict: true })
  @Matches(/T.*(?:Z|[+-]\d{2}:\d{2})$/)
  validTo?: string | null;

  @ApiProperty({ enum: DataLabel, enumName: 'DataLabel' })
  @IsEnum(DataLabel)
  dataLabel!: DataLabel;

  @ApiProperty({ maxLength: 200 })
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @Length(1, 200)
  sourceName!: string;

  @ApiPropertyOptional({ maxLength: 1000, nullable: true })
  @Transform(trimString)
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  @IsUrl({ require_protocol: true })
  sourceUrl?: string | null;

  @ApiPropertyOptional({
    type: String,
    format: 'date-time',
    nullable: true,
  })
  @IsOptional()
  @IsString()
  @IsDateString({ strict: true })
  @Matches(/T.*(?:Z|[+-]\d{2}:\d{2})$/)
  sourceRetrievedAt?: string | null;
}
