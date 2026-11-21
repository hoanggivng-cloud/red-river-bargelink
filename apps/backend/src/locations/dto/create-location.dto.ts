import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsDate,
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUrl,
  Length,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { DataLabel, NodeType } from '../../generated/prisma/enums';

const trimString = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class CreateLocationDto {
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

  @ApiProperty({ enum: NodeType, enumName: 'NodeType' })
  @IsEnum(NodeType)
  nodeType!: NodeType;

  @ApiPropertyOptional({ maxLength: 100, nullable: true })
  @Transform(trimString)
  @IsOptional()
  @IsString()
  @MaxLength(100)
  province?: string | null;

  @ApiPropertyOptional({ maxLength: 500, nullable: true })
  @Transform(trimString)
  @IsOptional()
  @IsString()
  @MaxLength(500)
  address?: string | null;

  @ApiProperty({ minimum: -180, maximum: 180, description: 'Longitude, WGS84' })
  @IsNumber({ allowInfinity: false, allowNaN: false })
  @Min(-180)
  @Max(180)
  longitude!: number;

  @ApiProperty({ minimum: -90, maximum: 90, description: 'Latitude, WGS84' })
  @IsNumber({ allowInfinity: false, allowNaN: false })
  @Min(-90)
  @Max(90)
  latitude!: number;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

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
