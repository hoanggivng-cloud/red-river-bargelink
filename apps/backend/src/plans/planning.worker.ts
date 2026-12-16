import {
  Injectable,
  Logger,
  OnApplicationShutdown,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import canonicalize from 'canonicalize';
import { createHash } from 'node:crypto';
import {
  F5AdapterError,
  F5HttpAdapter,
  F5HttpNonRetryableError,
  F5HttpTimeoutError,
  F5NetworkUnavailableError,
  F5RetryableNotAcceptedError,
  type F5SolveInput,
} from '../integrations/f5-http.adapter';
import type { PlanningInputSnapshotV1 } from './planning-preparation';
import { PlanningExecutionRepository } from './planning-execution.repository';
import type { PlanningLease } from './planning-execution.repository';

const DEFAULT_SOLVER_BUDGET_SECONDS = 45;
const DEFAULT_LEASE_DURATION_MS = 90_000;
const DEFAULT_POLL_INTERVAL_MS = 1_000;

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function sha256(value: unknown): string {
  const canonical = canonicalize(value);
  if (canonical === undefined)
    throw new TypeError('Planning evidence must be canonical JSON.');
  return createHash('sha256').update(canonical, 'utf8').digest('hex');
}

function solveInput(
  lease: PlanningLease,
  snapshot: PlanningInputSnapshotV1,
  snapshotSha256: string,
  timeBudgetSeconds: number,
): F5SolveInput {
  return {
    request_id: lease.requestId,
    plan_id: lease.planId,
    idempotency_key: lease.idempotencyKey,
    time_budget_s: timeBudgetSeconds,
    objective_mode: snapshot.request.objectiveMode,
    provenance: {
      data_status: 'synthetic',
      approval_status: snapshot.researchApproval.status,
      scenario_id: snapshot.researchApproval.scenarioId,
      decision_id: snapshot.researchApproval.decisionId,
      input_snapshot_sha256: snapshotSha256,
      source_lock_sha256: sha256(snapshot.sourceLineage.sourceLock),
      precheck_evidence_sha256: sha256(snapshot.prechecks),
    },
    f5_input: snapshot.f5Input,
    boundary_context: {
      usage: 'research',
      inputSource: 'planning-request',
      researchApproval: snapshot.researchApproval,
      sourceLineage: snapshot.sourceLineage,
      prechecks: snapshot.prechecks,
      uuidBindings: snapshot.uuidBindings,
    },
    uuid_bindings: snapshot.uuidBindings,
  };
}

function validatedSnapshot(value: unknown): PlanningInputSnapshotV1 {
  if (
    !record(value) ||
    value.snapshotVersion !== 'planning-input-snapshot.v1' ||
    value.f5InputSchemaVersion !== 'f5-offline.1' ||
    !record(value.request) ||
    value.request.objectiveMode !== 'cheapest' ||
    !record(value.f5Input) ||
    value.f5Input.contract_version !== 'f5-offline.1' ||
    !record(value.uuidBindings) ||
    !record(value.uuidBindings.shipments) ||
    !record(value.uuidBindings.trips) ||
    !record(value.researchApproval) ||
    value.researchApproval.status !== 'APPROVED_RESEARCH_ONLY' ||
    typeof value.researchApproval.scenarioId !== 'string' ||
    typeof value.researchApproval.decisionId !== 'string' ||
    !record(value.sourceLineage) ||
    !record(value.sourceLineage.sourceLock) ||
    !Array.isArray(value.sourceLineage.sourceBindings) ||
    !record(value.sourceLineage.scenarioBindings) ||
    !record(value.prechecks)
  )
    throw new TypeError(
      'Stored planning snapshot is incomplete or unsupported.',
    );
  return value as unknown as PlanningInputSnapshotV1;
}

function failureCode(error: unknown): string {
  if (error instanceof F5HttpTimeoutError) return 'OPTIMIZER_HTTP_TIMEOUT';
  if (error instanceof F5NetworkUnavailableError)
    return 'OPTIMIZER_NETWORK_UNAVAILABLE';
  if (error instanceof F5RetryableNotAcceptedError)
    return 'OPTIMIZER_RETRY_EXHAUSTED';
  if (error instanceof F5HttpNonRetryableError)
    return `OPTIMIZER_HTTP_${error.statusCode}`;
  if (error instanceof F5AdapterError) return 'OPTIMIZER_INVALID_RESPONSE';
  if (error instanceof TypeError) return 'PLANNING_SNAPSHOT_INVALID';
  return 'WORKER_EXECUTION_FAILED';
}

@Injectable()
export class PlanningWorker implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger(PlanningWorker.name);
  private readonly enabled: boolean;
  private readonly integrationVerified: boolean;
  private readonly workerId: string;
  private readonly pollIntervalMs: number;
  private readonly leaseDurationMs: number;
  private readonly solverBudgetSeconds: number;
  private stopping = true;
  private loopPromise: Promise<void> | null = null;
  private pollTimer: NodeJS.Timeout | undefined;
  private resolvePollWait: (() => void) | null = null;

  constructor(
    private readonly config: ConfigService,
    private readonly repository: PlanningExecutionRepository,
    private readonly optimizer: F5HttpAdapter,
  ) {
    this.enabled = this.config.get<boolean>('PLANNING_WORKER_ENABLED', false);
    this.integrationVerified = this.config.get<boolean>(
      'OPTIMIZER_INTEGRATION_VERIFIED',
      false,
    );
    this.workerId = this.config.get<string>(
      'PLANNING_WORKER_ID',
      'planning-worker-unconfigured',
    );
    this.pollIntervalMs = this.config.get<number>(
      'PLANNING_WORKER_POLL_INTERVAL_MS',
      DEFAULT_POLL_INTERVAL_MS,
    );
    this.leaseDurationMs = this.config.get<number>(
      'PLANNING_WORKER_LEASE_MS',
      DEFAULT_LEASE_DURATION_MS,
    );
    this.solverBudgetSeconds = this.config.get<number>(
      'PLANNING_SOLVER_TIME_BUDGET_S',
      DEFAULT_SOLVER_BUDGET_SECONDS,
    );
  }

  onModuleInit(): void {
    if (!this.enabled) return;
    if (!this.integrationVerified)
      throw new Error(
        'PLANNING_WORKER_ENABLED requires OPTIMIZER_INTEGRATION_VERIFIED=true.',
      );
    if (this.workerId === 'planning-worker-unconfigured')
      throw new Error(
        'PLANNING_WORKER_ID must be explicitly configured when the worker is enabled.',
      );
    this.stopping = false;
    this.loopPromise = this.pollLoop();
    this.logger.log('Planning worker started.');
  }

  async onApplicationShutdown(): Promise<void> {
    await this.stop();
  }

  async stop(): Promise<void> {
    this.stopping = true;
    if (this.pollTimer) clearTimeout(this.pollTimer);
    const resolvePollWait = this.resolvePollWait;
    this.resolvePollWait = null;
    resolvePollWait?.();
    await this.loopPromise;
    this.loopPromise = null;
    this.logger.log('Planning worker stopped.');
  }

  async runOnce(): Promise<boolean> {
    if (!this.enabled) return false;
    if (!this.integrationVerified)
      throw new Error(
        'Planning worker requires verified Optimizer interoperability.',
      );
    const lease = await this.repository.claimNext(
      this.workerId,
      this.leaseDurationMs,
    );
    if (!lease) return false;
    await this.execute(lease);
    return true;
  }

  private async pollLoop(): Promise<void> {
    while (!this.stopping) {
      try {
        if (await this.runOnce()) continue;
      } catch {
        this.logger.error('Planning worker poll or execution failed.');
      }
      await this.waitForPollInterval();
    }
  }

  private waitForPollInterval(): Promise<void> {
    return new Promise((resolve) => {
      this.resolvePollWait = resolve;
      this.pollTimer = setTimeout(() => {
        this.pollTimer = undefined;
        this.resolvePollWait = null;
        resolve();
      }, this.pollIntervalMs);
    });
  }

  private async execute(lease: PlanningLease): Promise<void> {
    const renewal = this.startLeaseRenewal(lease);
    try {
      const stored = await this.repository.loadSnapshotForLease(lease);
      if (!stored) return;
      if (sha256(stored.inputSnapshot) !== stored.inputSnapshotSha256)
        throw new TypeError('Stored planning snapshot failed integrity check.');
      const snapshot = validatedSnapshot(stored.inputSnapshot);
      const request = solveInput(
        lease,
        snapshot,
        stored.inputSnapshotSha256,
        this.solverBudgetSeconds,
      );
      const dispatchStarted = await this.repository.markDispatchStarted(lease);
      if (!dispatchStarted) return;
      const result = await this.optimizer.solve(request);
      await renewal.stop();
      if (renewal.lost) return;
      const finalized = await this.repository.finalizeSolverResult(
        lease,
        result,
      );
      if (!finalized)
        this.logger.warn('Solver result was fenced by the durable repository.');
    } catch (error) {
      await renewal.stop();
      if (renewal.lost) return;
      const code = failureCode(error);
      try {
        const finalized = await this.repository.finalizeTransportFailure(
          lease,
          'failed',
          code,
          { code },
        );
        if (!finalized)
          this.logger.warn(
            'Failure finalization was fenced by the repository.',
          );
      } catch {
        this.logger.error('Planning failure finalization failed.');
      }
    } finally {
      await renewal.stop();
    }
  }

  private startLeaseRenewal(lease: PlanningLease): {
    stop: () => Promise<void>;
    readonly lost: boolean;
  } {
    let stopped = false;
    let leaseLost = false;
    let timer: NodeJS.Timeout | undefined;
    let pendingRenewal: Promise<void> | null = null;
    const intervalMs = Math.max(50, Math.floor(this.leaseDurationMs / 3));
    const schedule = () => {
      if (stopped || leaseLost) return;
      timer = setTimeout(() => {
        pendingRenewal = this.repository
          .renewLease(lease, this.leaseDurationMs)
          .then((renewed) => {
            if (!renewed) leaseLost = true;
          })
          .catch(() => {
            leaseLost = true;
          })
          .then(() => schedule());
      }, intervalMs);
    };
    schedule();
    return {
      get lost() {
        return leaseLost;
      },
      stop: async () => {
        stopped = true;
        if (timer) clearTimeout(timer);
        await pendingRenewal;
      },
    };
  }
}
