import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsIn,
  IsInt,
  IsString,
  IsUUID,
  IsOptional,
  Max,
  Min,
} from 'class-validator';

export class TotalCostSelectionDto {
  @IsString() scenarioId!: string;
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(120)
  @ArrayUnique()
  @IsUUID('all', { each: true })
  shipmentIds!: string[];
  @IsInt() @Min(0) @Max(10000) betaBps!: number;
}
export class TotalCostCalculationDto extends TotalCostSelectionDto {
  @IsOptional()
  @IsIn(['tlc-alignment-experimental-v1-2026-12-14'])
  costModelId?: string;
  @IsUUID() tripId!: string;
  @IsIn(['TLC_RESEARCH_SEPARATE_V1']) profileId!: 'TLC_RESEARCH_SEPARATE_V1';
}
