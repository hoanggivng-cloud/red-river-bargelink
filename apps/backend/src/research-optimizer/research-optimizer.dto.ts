import { IsIn, IsInt, IsOptional, Min } from 'class-validator';
import type { F5V2Mode } from '../integrations/f5-v2-optimizer.client';

export class ResearchF5SolveDto {
  @IsIn(['cheapest', 'balanced', 'green'])
  optimization_mode!: F5V2Mode;

  @IsOptional()
  @IsInt()
  @Min(0)
  epsilon_kgco2e?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  delta_vnd?: number;
}

export class ResearchF4RequestDto {}
