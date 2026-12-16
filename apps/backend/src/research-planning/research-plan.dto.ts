import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
} from 'class-validator';
import { Type } from 'class-transformer';

export class CreateResearchPlanDto {
  @IsOptional()
  @IsIn(['tlc-alignment-experimental-v1-2026-12-14'])
  costModelId?: string;
  @IsOptional()
  @IsIn([
    'BASE',
    'BUNDLED_LIFTS',
    'ROAD_TERMINAL_BUNDLED',
    'STORAGE_DOUBLE',
    'TOLLS_SEPARATE',
    'FX_LOW',
    'FX_HIGH',
    'CHARTER_LOW',
    'CHARTER_HIGH',
  ])
  costVariant?:
    | 'BASE'
    | 'BUNDLED_LIFTS'
    | 'ROAD_TERMINAL_BUNDLED'
    | 'STORAGE_DOUBLE'
    | 'TOLLS_SEPARATE'
    | 'FX_LOW'
    | 'FX_HIGH'
    | 'CHARTER_LOW'
    | 'CHARTER_HIGH';
  @IsString() scenarioId!: string;
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(120)
  @ArrayUnique()
  @IsUUID('all', { each: true })
  shipmentIds!: string[];
  @IsIn(['cheapest', 'balanced', 'green']) mode!:
    'cheapest' | 'balanced' | 'green';
  @IsInt() @Min(0) @Max(10000) betaBps!: number;
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(Number.MAX_SAFE_INTEGER)
  epsilonKgco2e?: number;
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(Number.MAX_SAFE_INTEGER)
  deltaVnd?: number;
  @IsUUID() idempotencyKey!: string;
}

export class ResearchBreakevenDto {
  @IsString() scenarioId!: string;
  @IsUUID() shipmentId!: string;
  @IsUUID() tripId!: string;
  @IsInt() @Min(0) @Max(10000) betaBps!: number;
}

export class ResearchBreakevenOptionsDto {
  @IsString() scenarioId!: string;
  @IsUUID() shipmentId!: string;
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(10000)
  betaBps!: number;
}
