import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsDateString,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { DataLabel } from '../../generated/prisma/enums';

const trimString = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

const POSTGRES_INTEGER_MAX = 2_147_483_647;

export class CreateShipmentDto {
  @ApiPropertyOptional({ maxLength: 100, nullable: true })
  @Transform(trimString)
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  referenceCode?: string | null;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  originNodeId!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  destinationNodeId!: string;

  @ApiProperty({ minimum: 0, maximum: POSTGRES_INTEGER_MAX })
  @IsInt()
  @Min(0)
  @Max(POSTGRES_INTEGER_MAX)
  containers20ft!: number;

  @ApiProperty({ minimum: 0, maximum: POSTGRES_INTEGER_MAX })
  @IsInt()
  @Min(0)
  @Max(POSTGRES_INTEGER_MAX)
  containers40ft!: number;

  @ApiProperty({
    type: String,
    format: 'date-time',
    description: 'ISO 8601 timestamp with timezone; stored as UTC.',
  })
  @IsString()
  @IsDateString({ strict: true })
  @Matches(/T.*(?:Z|[+-]\d{2}:\d{2})$/)
  readyAt!: string;

  @ApiProperty({
    type: String,
    format: 'date-time',
    description: 'Must be later than readyAt.',
  })
  @IsString()
  @IsDateString({ strict: true })
  @Matches(/T.*(?:Z|[+-]\d{2}:\d{2})$/)
  cutoffAt!: string;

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
