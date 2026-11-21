import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  AssignmentMode,
  ObjectiveMode,
  PlanStatus,
} from '../../generated/prisma/enums';

export class PlanSummaryDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  basedOnPlanId!: string | null;

  @ApiProperty({ enum: PlanStatus })
  status!: PlanStatus;

  @ApiProperty({ enum: ObjectiveMode })
  objectiveMode!: ObjectiveMode;

  @ApiProperty({ type: String, example: '0.8' })
  riskBeta!: string;

  @ApiPropertyOptional({ type: String, nullable: true, example: '2500.125' })
  emissionLimitKg!: string | null;

  @ApiProperty({ type: String, format: 'date-time' })
  windowStart!: string;

  @ApiProperty({ type: String, format: 'date-time' })
  windowEnd!: string;

  @ApiPropertyOptional({ type: String, nullable: true, example: '42' })
  randomSeed!: string | null;

  @ApiPropertyOptional({ nullable: true })
  solverVersion!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, example: '1250000' })
  totalCostVnd!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, example: '25.125' })
  totalCo2eKg!: string | null;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt!: string;

  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt!: string;
}

export class PlanAssignmentDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  shipmentId!: string;

  @ApiProperty({ enum: AssignmentMode })
  mode!: AssignmentMode;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  bargeTripId!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, example: '1250000' })
  costVnd!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, example: '25.125' })
  co2eKg!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, example: '0.1250' })
  missProbability!: string | null;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt!: string;
}

export class PlanDetailDto extends PlanSummaryDto {
  @ApiProperty({ type: 'object', additionalProperties: true })
  inputSnapshot!: object;

  @ApiPropertyOptional({
    type: 'object',
    additionalProperties: true,
    nullable: true,
  })
  outputSnapshot!: object | null;

  @ApiProperty({ type: [PlanAssignmentDto] })
  assignments!: PlanAssignmentDto[];
}

export class PlanListResponseDto {
  @ApiProperty({ type: [PlanSummaryDto] })
  data!: PlanSummaryDto[];

  @ApiProperty({
    type: 'object',
    properties: {
      page: { type: 'integer' },
      limit: { type: 'integer' },
      total: { type: 'integer' },
      totalPages: { type: 'integer' },
    },
  })
  meta!: { page: number; limit: number; total: number; totalPages: number };
}

export class PlanAssignmentListResponseDto {
  @ApiProperty({ type: [PlanAssignmentDto] })
  data!: PlanAssignmentDto[];

  @ApiProperty({
    type: 'object',
    properties: {
      page: { type: 'integer' },
      limit: { type: 'integer' },
      total: { type: 'integer' },
      totalPages: { type: 'integer' },
    },
  })
  meta!: { page: number; limit: number; total: number; totalPages: number };
}
