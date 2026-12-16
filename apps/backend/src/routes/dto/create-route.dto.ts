import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsDate,
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  IsUrl,
  IsUUID,
  Length,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { DataLabel, TransportMode } from '../../generated/prisma/enums';

const trimString = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class CreateRouteDto {
  @ApiProperty({ maxLength: 64 })
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @Length(1, 64)
  code!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  originNodeId!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  destinationNodeId!: string;

  @ApiProperty({ enum: TransportMode, enumName: 'TransportMode' })
  @IsEnum(TransportMode)
  mode!: TransportMode;

  @ApiPropertyOptional({ minimum: 0, maximum: 99_999_999.99, nullable: true })
  @IsOptional()
  @IsNumber({ allowInfinity: false, allowNaN: false, maxDecimalPlaces: 2 })
  @Min(0)
  @Max(99_999_999.99)
  distanceKm?: number | null;

  @ApiPropertyOptional({
    minimum: 0.01,
    maximum: 999_999.99,
    nullable: true,
  })
  @IsOptional()
  @IsNumber({ allowInfinity: false, allowNaN: false, maxDecimalPlaces: 2 })
  @IsPositive()
  @Max(999_999.99)
  durationHours?: number | null;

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

  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  sourceRetrievedAt?: Date | null;
}
