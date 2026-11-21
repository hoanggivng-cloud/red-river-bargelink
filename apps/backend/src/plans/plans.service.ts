import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ListPlansQueryDto } from './dto/list-plans-query.dto';

const PLAN_SUMMARY_SELECT = {
  id: true,
  basedOnPlanId: true,
  status: true,
  objectiveMode: true,
  riskBeta: true,
  emissionLimitKg: true,
  windowStart: true,
  windowEnd: true,
  randomSeed: true,
  solverVersion: true,
  totalCostVnd: true,
  totalCo2eKg: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.KeHoachSelect;

const decimalString = (value: Prisma.Decimal | null): string | null =>
  value?.toString() ?? null;

function serializePlanSummary<
  T extends {
    id: string;
    basedOnPlanId: string | null;
    status: string;
    objectiveMode: string;
    riskBeta: Prisma.Decimal;
    emissionLimitKg: Prisma.Decimal | null;
    windowStart: Date;
    windowEnd: Date;
    randomSeed: bigint | null;
    solverVersion: string | null;
    totalCostVnd: Prisma.Decimal | null;
    totalCo2eKg: Prisma.Decimal | null;
    createdAt: Date;
    updatedAt: Date;
  },
>(plan: T) {
  return {
    id: plan.id,
    basedOnPlanId: plan.basedOnPlanId,
    status: plan.status,
    objectiveMode: plan.objectiveMode,
    riskBeta: plan.riskBeta.toString(),
    emissionLimitKg: decimalString(plan.emissionLimitKg),
    windowStart: plan.windowStart.toISOString(),
    windowEnd: plan.windowEnd.toISOString(),
    randomSeed: plan.randomSeed?.toString() ?? null,
    solverVersion: plan.solverVersion,
    totalCostVnd: decimalString(plan.totalCostVnd),
    totalCo2eKg: decimalString(plan.totalCo2eKg),
    createdAt: plan.createdAt.toISOString(),
    updatedAt: plan.updatedAt.toISOString(),
  };
}

@Injectable()
export class PlansService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(query: ListPlansQueryDto) {
    const skip = (query.page - 1) * query.limit;
    if (!Number.isSafeInteger(skip))
      throw new NotFoundException('Pagination offset is out of range.');

    const where: Prisma.KeHoachWhereInput = query.status
      ? { status: query.status }
      : {};
    const [plans, total] = await Promise.all([
      this.prisma.keHoach.findMany({
        where,
        select: PLAN_SUMMARY_SELECT,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take: query.limit,
      }),
      this.prisma.keHoach.count({ where }),
    ]);

    return {
      data: plans.map(serializePlanSummary),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / query.limit),
      },
    };
  }

  async findOne(id: string) {
    const plan = await this.prisma.keHoach.findUnique({
      where: { id },
      include: {
        assignments: {
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        },
      },
    });
    if (!plan) throw new NotFoundException('Plan not found.');

    return {
      ...serializePlanSummary(plan),
      inputSnapshot: plan.inputSnapshot,
      outputSnapshot: plan.outputSnapshot,
      assignments: plan.assignments.map((assignment) => ({
        id: assignment.id,
        shipmentId: assignment.shipmentId,
        mode: assignment.mode,
        bargeTripId: assignment.bargeTripId,
        costVnd: decimalString(assignment.costVnd),
        co2eKg: decimalString(assignment.co2eKg),
        missProbability: decimalString(assignment.missProbability),
        createdAt: assignment.createdAt.toISOString(),
      })),
    };
  }
}
