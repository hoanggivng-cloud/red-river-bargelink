import {
  BadGatewayException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { jsonHash } from './research-package';
import { allRoadBoundary } from './saved-all-road.config';
import {
  ALL_ROAD_VERSION,
  allRoadImplementationHash,
  checkSavedAllRoad,
  prepareSavedAllRoad,
  type SavedPlan,
  type AllRoadReply,
} from './saved-all-road';

@Injectable()
export class SavedAllRoadService {
  private readonly logger = new Logger(SavedAllRoadService.name);
  private readonly running = new Map<
    string,
    Promise<Awaited<ReturnType<SavedAllRoadService['computeOnce']>>>
  >();
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  private enabled() {
    return allRoadBoundary(
      Object.fromEntries(
        [
          'NODE_ENV',
          'DATABASE_URL',
          'ALL_ROAD_COMPARISON_TEST_ENABLED',
          'ALL_ROAD_COMPARISON_LOCAL_ENABLED',
          'AUTH_ENABLED',
          'AUTH_LOCAL_RESEARCH_CONFIRM',
          'AUTH_LOCAL_RESEARCH_DATABASE',
        ].map((key) => [key, this.config.get(key)]),
      ),
    );
  }

  /** A comparison failure never changes the saved MILP result. Retry via POST. */
  async afterPlanSaved(id: string) {
    if (!this.enabled()) return;
    try {
      return await this.compute(id);
    } catch {
      this.logger.warn(
        `ALL_ROAD pending for saved plan ${id}; retry via its comparison endpoint.`,
      );
      return { planId: id, status: 'RETRY_REQUIRED' as const };
    }
  }

  private async plan(id: string) {
    const plan = await this.prisma.keHoach.findUnique({
      where: { id },
      include: { assignments: true },
    });
    if (!plan) throw new NotFoundException('Plan not found');
    return plan;
  }

  private prepare(plan: SavedPlan) {
    try {
      return { request: prepareSavedAllRoad(plan), reasons: [] as string[] };
    } catch (error) {
      return {
        request: null,
        reasons: [
          error instanceof Error ? error.message : 'Snapshot không đủ dữ liệu.',
        ],
      };
    }
  }

  async read(id: string) {
    const plan = await this.plan(id);
    const { request, reasons } = this.prepare(plan);
    const base = {
      planId: id,
      snapshotSha256: plan.inputSnapshotSha256,
      calculatorVersion: ALL_ROAD_VERSION,
    };
    if (!request)
      return {
        ...base,
        status: 'MISSING_DATA' as const,
        reasons,
        canCompute: false,
      };
    // No query against the additive table without an explicit rollout.
    if (!this.enabled())
      return {
        ...base,
        status: 'DISABLED' as const,
        reasons: ['Đối chứng ALL_ROAD chưa được bật cho môi trường này.'],
        canCompute: false,
      };
    const stored = await this.prisma.planAllRoadComparison.findUnique({
      where: {
        planId_snapshotSha256_calculatorVersion: {
          planId: id,
          snapshotSha256: request.snapshot_sha256,
          calculatorVersion: ALL_ROAD_VERSION,
        },
      },
    });
    if (!stored)
      return {
        ...base,
        status: 'NOT_COMPUTED' as const,
        reasons: [
          'Kế hoạch chưa có đối chứng ALL_ROAD được tính và lưu riêng.',
        ],
        canCompute: true,
      };
    if (
      stored.contextSha256 !== request.context_sha256 ||
      jsonHash(stored.response) !== stored.responseSha256 ||
      stored.implementationSha256 !== allRoadImplementationHash()
    )
      throw new ConflictException(
        'Stored ALL_ROAD context or response digest mismatch',
      );
    let reply: AllRoadReply;
    try {
      reply = checkSavedAllRoad(
        stored.response,
        request,
        allRoadImplementationHash(),
      );
    } catch (error) {
      throw new ConflictException(
        error instanceof Error ? error.message : 'Stored ALL_ROAD invalid',
      );
    }
    return {
      ...base,
      status: 'AVAILABLE' as const,
      canCompute: false,
      reasons: [],
      createdAt: stored.createdAt.toISOString(),
      responseSha256: stored.responseSha256,
      result: reply,
    };
  }

  async compute(id: string) {
    if (!this.enabled())
      throw new ForbiddenException(
        'ALL_ROAD requires an explicitly enabled isolated test DB or approved local research DB.',
      );
    const pending = this.running.get(id);
    if (pending) return pending;
    const work = this.computeOnce(id);
    this.running.set(id, work);
    try {
      return await work;
    } finally {
      if (this.running.get(id) === work) this.running.delete(id);
    }
  }

  private async computeOnce(id: string) {
    if (!this.enabled())
      throw new ForbiddenException(
        'ALL_ROAD requires an explicitly enabled isolated test DB or approved local research DB.',
      );
    const existing = await this.read(id);
    if (existing.status !== 'NOT_COMPUTED') return existing;
    const plan = await this.plan(id);
    const prepared = this.prepare(plan);
    if (!prepared.request)
      return {
        planId: id,
        status: 'MISSING_DATA',
        reasons: prepared.reasons,
        canCompute: false,
      };
    const request = prepared.request;
    let reply: AllRoadReply;
    try {
      const response = await fetch(
        new URL(
          '/internal/v1/research-planning/all-road',
          this.config.getOrThrow<string>('OPTIMIZER_URL'),
        ),
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(request),
          signal: AbortSignal.timeout(15000),
        },
      );
      if (response.status === 422)
        return {
          planId: id,
          status: 'MISSING_DATA',
          canCompute: false,
          reasons: [(await response.text()).slice(0, 2000)],
        };
      if (!response.ok) throw new Error(`Optimizer HTTP ${response.status}`);
      reply = checkSavedAllRoad(
        await response.json(),
        request,
        allRoadImplementationHash(),
      );
    } catch (error) {
      throw new BadGatewayException(
        error instanceof Error
          ? error.message
          : 'Optimizer ALL_ROAD unavailable',
      );
    }
    const responseSha256 = jsonHash(reply);
    try {
      await this.prisma.$transaction(
        async (tx) => {
          const current = await tx.keHoach.findUniqueOrThrow({
            where: { id },
            include: { assignments: true },
          });
          if (
            prepareSavedAllRoad(current).context_sha256 !==
              request.context_sha256 ||
            current.inputSnapshotSha256 !== request.snapshot_sha256
          )
            throw new ConflictException(
              'Saved plan changed while calculating ALL_ROAD',
            );
          await tx.planAllRoadComparison.create({
            data: {
              planId: id,
              snapshotSha256: request.snapshot_sha256,
              contextSha256: request.context_sha256,
              calculatorVersion: ALL_ROAD_VERSION,
              implementationSha256: reply.implementation_sha256,
              responseSha256,
              response: reply,
            },
          });
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
    } catch (error) {
      if (
        !(error instanceof Prisma.PrismaClientKnownRequestError) ||
        !['P2002', 'P2034'].includes(error.code)
      )
        throw error;
      // A concurrent identical request may win the unique immutable cache row.
      const winner = await this.read(id);
      if (
        winner.status !== 'AVAILABLE' ||
        winner.responseSha256 !== responseSha256
      )
        throw new ConflictException('Conflicting ALL_ROAD result');
      return winner;
    }
    return this.read(id);
  }
}
