/* eslint-disable @typescript-eslint/unbound-method -- Dependencies are replaced by Jest mocks in this spec. */
import { ConfigService } from '@nestjs/config';
import canonicalize from 'canonicalize';
import { createHash } from 'node:crypto';
import {
  F5HttpAdapter,
  F5HttpTimeoutError,
  F5InvalidResponseError,
  F5NetworkUnavailableError,
  type F5SolveResult,
} from '../integrations/f5-http.adapter';
import { preparedPlanningSnapshot } from './planning-preparation.test-fixture';
import {
  PlanningExecutionRepository,
  type PlanningLease,
} from './planning-execution.repository';
import { PlanningWorker } from './planning.worker';

const digest = (value: unknown): string =>
  createHash('sha256').update(canonicalize(value)!, 'utf8').digest('hex');

const lease: PlanningLease = {
  planId: '10000000-0000-4000-8000-000000000001',
  workerId: 'worker-test-1',
  requestId: '10000000-0000-4000-8000-000000000002',
  idempotencyKey: 'plan-test-attempt-1',
  attemptNumber: 1,
  expiresAt: new Date(Date.now() + 90_000),
};

const prepared = preparedPlanningSnapshot();
const snapshotJson = canonicalize(prepared.snapshot)!;
const snapshotSha256 = createHash('sha256')
  .update(snapshotJson, 'utf8')
  .digest('hex');

function result(): F5SolveResult {
  return {
    requestId: lease.requestId,
    planId: lease.planId,
    idempotencyKey: lease.idempotencyKey,
    inputSha256: digest(prepared.snapshot.f5Input),
    contractVersion: 'planning-optimizer-http.v1',
    inputSchemaVersion: 'f5-offline.1',
    solverVersion: 'MOCK_TEST_ONLY',
    solveStatus: 'INFEASIBLE',
    planStatus: 'infeasible',
    assignments: [],
    openedTripCosts: [],
    metrics: null,
    diagnostics: [],
  };
}

function setup(options?: {
  enabled?: boolean;
  verified?: boolean;
  leaseMs?: number;
  claim?: jest.Mock;
  mark?: jest.Mock;
  load?: jest.Mock;
  renew?: jest.Mock;
  finalize?: jest.Mock;
  fail?: jest.Mock;
  solve?: jest.Mock;
}) {
  const values: Record<string, unknown> = {
    PLANNING_WORKER_ENABLED: options?.enabled ?? true,
    OPTIMIZER_INTEGRATION_VERIFIED: options?.verified ?? true,
    PLANNING_WORKER_ID: 'worker-test-1',
    PLANNING_WORKER_LEASE_MS: options?.leaseMs ?? 90_000,
    PLANNING_WORKER_POLL_INTERVAL_MS: 1_000,
    PLANNING_SOLVER_TIME_BUDGET_S: 45,
  };
  const config = {
    get: jest.fn((key: string, fallback?: unknown) => values[key] ?? fallback),
  } as unknown as ConfigService;
  const repository = {
    claimNext: options?.claim ?? jest.fn().mockResolvedValue(lease),
    markDispatchStarted: options?.mark ?? jest.fn().mockResolvedValue(true),
    loadSnapshotForLease:
      options?.load ??
      jest.fn().mockResolvedValue({
        inputSnapshot: prepared.snapshot,
        inputSnapshotSha256: snapshotSha256,
      }),
    renewLease: options?.renew ?? jest.fn().mockResolvedValue(true),
    finalizeSolverResult:
      options?.finalize ?? jest.fn().mockResolvedValue(true),
    finalizeTransportFailure:
      options?.fail ?? jest.fn().mockResolvedValue(true),
  } as unknown as jest.Mocked<PlanningExecutionRepository>;
  const optimizer = {
    solve: options?.solve ?? jest.fn().mockResolvedValue(result()),
  } as unknown as jest.Mocked<F5HttpAdapter>;
  return {
    worker: new PlanningWorker(config, repository, optimizer),
    config,
    repository,
    optimizer,
  };
}

describe('PlanningWorker', () => {
  afterEach(() => jest.useRealTimers());

  it('does not poll or dispatch when disabled', async () => {
    const { worker, repository, optimizer } = setup({ enabled: false });
    worker.onModuleInit();
    await expect(worker.runOnce()).resolves.toBe(false);
    expect(repository.claimNext).not.toHaveBeenCalled();
    expect(optimizer.solve).not.toHaveBeenCalled();
    await worker.stop();
  });

  it('requires verified Optimizer interoperability before starting', () => {
    const { worker } = setup({ verified: false });
    expect(() => worker.onModuleInit()).toThrow(
      /OPTIMIZER_INTEGRATION_VERIFIED/,
    );
  });

  it('claims one queued plan, verifies its snapshot, dispatches and finalizes once', async () => {
    const { worker, repository, optimizer } = setup();
    await expect(worker.runOnce()).resolves.toBe(true);
    expect(repository.claimNext).toHaveBeenCalledWith(lease.workerId, 90_000);
    expect(repository.markDispatchStarted).toHaveBeenCalledTimes(1);
    expect(optimizer.solve).toHaveBeenCalledTimes(1);
    expect(
      (repository.markDispatchStarted as jest.Mock).mock.invocationCallOrder[0],
    ).toBeLessThan((optimizer.solve as jest.Mock).mock.invocationCallOrder[0]);
    expect(optimizer.solve).toHaveBeenCalledWith(
      expect.objectContaining({
        request_id: lease.requestId,
        plan_id: lease.planId,
        idempotency_key: lease.idempotencyKey,
        time_budget_s: 45,
        objective_mode: 'cheapest',
        f5_input: prepared.snapshot.f5Input,
        uuid_bindings: prepared.snapshot.uuidBindings,
      }),
    );
    expect(repository.finalizeSolverResult).toHaveBeenCalledTimes(1);
    expect(repository.finalizeTransportFailure).not.toHaveBeenCalled();
  });

  it('does not claim a second copy of a plan after another worker owns it', async () => {
    const claim = jest
      .fn()
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null);
    const { worker, optimizer } = setup({ claim });
    await expect(worker.runOnce()).resolves.toBe(false);
    await expect(worker.runOnce()).resolves.toBe(false);
    expect(claim).toHaveBeenCalledTimes(2);
    expect(optimizer.solve).not.toHaveBeenCalled();
  });

  it('renews an active lease while the optimizer call is pending', async () => {
    jest.useFakeTimers();
    let completeSolve!: (value: F5SolveResult) => void;
    const solve = jest.fn(
      () =>
        new Promise<F5SolveResult>((resolve) => {
          completeSolve = resolve;
        }),
    );
    const renew = jest.fn().mockResolvedValue(true);
    const { worker } = setup({ leaseMs: 150, renew, solve });
    const execution = worker.runOnce();
    await jest.advanceTimersByTimeAsync(55);
    expect(renew).toHaveBeenCalledWith(lease, 150);
    completeSolve(result());
    await execution;
  });

  it('does not finalize after lease renewal reports ownership loss', async () => {
    jest.useFakeTimers();
    let completeSolve!: (value: F5SolveResult) => void;
    const solve = jest.fn(
      () =>
        new Promise<F5SolveResult>((resolve) => {
          completeSolve = resolve;
        }),
    );
    const renew = jest.fn().mockResolvedValue(false);
    const { worker, repository } = setup({ leaseMs: 150, renew, solve });
    const execution = worker.runOnce();
    await jest.advanceTimersByTimeAsync(55);
    completeSolve(result());
    await execution;
    expect(repository.finalizeSolverResult).not.toHaveBeenCalled();
    expect(repository.finalizeTransportFailure).not.toHaveBeenCalled();
  });

  it('does not call Optimizer when dispatch marker loses the lease race', async () => {
    const markDispatchStarted = jest.fn().mockResolvedValue(false);
    const { worker, optimizer, repository } = setup({
      mark: markDispatchStarted,
    });
    await worker.runOnce();
    expect(markDispatchStarted).toHaveBeenCalledTimes(1);
    expect(optimizer.solve).not.toHaveBeenCalled();
    expect(repository.finalizeSolverResult).not.toHaveBeenCalled();
  });

  it('finalizes Optimizer unavailability as failed, never infeasible', async () => {
    const solve = jest
      .fn()
      .mockRejectedValue(new F5NetworkUnavailableError('test outage'));
    const { worker, repository } = setup({ solve });
    await worker.runOnce();
    expect(repository.finalizeTransportFailure).toHaveBeenCalledWith(
      lease,
      'failed',
      'OPTIMIZER_NETWORK_UNAVAILABLE',
      { code: 'OPTIMIZER_NETWORK_UNAVAILABLE' },
    );
    expect(repository.finalizeSolverResult).not.toHaveBeenCalled();
  });

  it('treats HTTP timeout as ambiguous failure and does not redispatch', async () => {
    const solve = jest
      .fn()
      .mockRejectedValue(new F5HttpTimeoutError('test timeout'));
    const { worker, repository } = setup({ solve });
    await worker.runOnce();
    expect(solve).toHaveBeenCalledTimes(1);
    expect(repository.finalizeTransportFailure).toHaveBeenCalledWith(
      lease,
      'failed',
      'OPTIMIZER_HTTP_TIMEOUT',
      { code: 'OPTIMIZER_HTTP_TIMEOUT' },
    );
  });

  it('finalizes malformed Optimizer responses as failed', async () => {
    const solve = jest
      .fn()
      .mockRejectedValue(new F5InvalidResponseError('test invalid response'));
    const { worker, repository } = setup({ solve });
    await worker.runOnce();
    expect(repository.finalizeTransportFailure).toHaveBeenCalledWith(
      lease,
      'failed',
      'OPTIMIZER_INVALID_RESPONSE',
      { code: 'OPTIMIZER_INVALID_RESPONSE' },
    );
  });

  it('fails closed when the stored snapshot hash is invalid', async () => {
    const load = jest.fn().mockResolvedValue({
      inputSnapshot: prepared.snapshot,
      inputSnapshotSha256: '0'.repeat(64),
    });
    const { worker, optimizer, repository } = setup({ load });
    await worker.runOnce();
    expect(optimizer.solve).not.toHaveBeenCalled();
    expect(repository.finalizeTransportFailure).toHaveBeenCalledWith(
      lease,
      'failed',
      'PLANNING_SNAPSHOT_INVALID',
      { code: 'PLANNING_SNAPSHOT_INVALID' },
    );
    expect(repository.markDispatchStarted).not.toHaveBeenCalled();
  });

  it('does not finalize a result after the repository fences the worker', async () => {
    const finalize = jest.fn().mockResolvedValue(false);
    const { worker, repository } = setup({ finalize });
    await worker.runOnce();
    expect(finalize).toHaveBeenCalledTimes(1);
    expect(repository.finalizeTransportFailure).not.toHaveBeenCalled();
  });

  it('waits for the active solve and finalization during graceful shutdown', async () => {
    let completeSolve!: (value: F5SolveResult) => void;
    let markStarted!: () => void;
    const started = new Promise<void>((resolve) => {
      markStarted = resolve;
    });
    const solve = jest.fn(
      () =>
        new Promise<F5SolveResult>((resolve) => {
          completeSolve = resolve;
          markStarted();
        }),
    );
    const { worker, repository } = setup({ solve });
    worker.onModuleInit();
    await started;
    const shutdown = worker.onApplicationShutdown();
    expect(repository.finalizeSolverResult).not.toHaveBeenCalled();
    completeSolve(result());
    await shutdown;
    expect(repository.finalizeSolverResult).toHaveBeenCalledTimes(1);
  });

  it('can resume queued work after a worker instance restarts', async () => {
    const first = setup({ claim: jest.fn().mockResolvedValue(null) });
    await expect(first.worker.runOnce()).resolves.toBe(false);
    const second = setup({ claim: jest.fn().mockResolvedValue(lease) });
    await expect(second.worker.runOnce()).resolves.toBe(true);
    expect(first.optimizer.solve).not.toHaveBeenCalled();
    expect(second.optimizer.solve).toHaveBeenCalledTimes(1);
  });
});
