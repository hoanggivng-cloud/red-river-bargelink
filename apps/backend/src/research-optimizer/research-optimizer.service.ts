import {
  BadGatewayException,
  BadRequestException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  BreakEvenConfigurationError,
  BreakEvenInvalidResponseError,
  BreakEvenNetworkError,
  BreakEvenOptimizerClient,
  BreakEvenRequestValidationError,
  BreakEvenTimeoutError,
  BreakEvenUpstreamError,
} from '../integrations/breakeven-optimizer.client';

/**
 * F4 failures keep their failure status but carry an actionable code instead of
 * a generic 500. Nothing is retried or substituted with a fallback result.
 */
export function mapF4Failure(error: unknown): unknown {
  if (error instanceof BreakEvenUpstreamError) {
    if (error.error.code === 'SYNTHETIC_NOT_ALLOWED')
      return new ServiceUnavailableException({
        code: 'OPTIMIZER_SYNTHETIC_NOT_ALLOWED',
        message:
          'The optimizer service refuses synthetic inputs. Start it with OPTIMIZER_ALLOW_SYNTHETIC=true for the isolated research demo.',
        upstreamCode: error.error.code,
      });
    return new BadGatewayException({
      code: 'OPTIMIZER_REJECTED',
      message: `The optimizer rejected the break-even request (${error.error.code}).`,
      upstreamCode: error.error.code,
      upstreamStatus: error.upstreamStatus,
    });
  }
  if (error instanceof BreakEvenTimeoutError)
    return new ServiceUnavailableException({
      code: 'OPTIMIZER_TIMEOUT',
      message: 'The optimizer did not answer within the time limit.',
    });
  if (error instanceof BreakEvenNetworkError)
    return new ServiceUnavailableException({
      code: 'OPTIMIZER_UNAVAILABLE',
      message: 'The optimizer service is not reachable.',
    });
  if (error instanceof BreakEvenConfigurationError)
    return new ServiceUnavailableException({
      code: 'OPTIMIZER_NOT_CONFIGURED',
      message: 'The optimizer client is not configured on the Backend.',
    });
  if (error instanceof BreakEvenInvalidResponseError)
    return new BadGatewayException({
      code: 'OPTIMIZER_INVALID_RESPONSE',
      message: 'The optimizer response did not match contract f4.1.',
    });
  if (error instanceof BreakEvenRequestValidationError)
    return new BadRequestException({
      code: 'OPTIMIZER_REQUEST_INVALID',
      message: error.message,
    });
  return error;
}
import type { F4Request } from '../integrations/f4-wire';
import {
  F5_V2_BASE_INPUT_SHA256,
  F5V2OptimizerClient,
  type F5V2ObjectiveParams,
  type F5V2SolveInput,
} from '../integrations/f5-v2-optimizer.client';
import type { ResearchF5SolveDto } from './research-optimizer.dto';

const RUN_RELATIVE =
  'data/research/research-dataset-v1-2026-11-24/runs/base-control-approved-v1-2026-11-24';
const EXPECTED_MANIFEST_SHA256 =
  'fc3e23a7981204816446db86a5fdba9edbfab9cc157a3c24616e2ccaa5a8f15a';
const APPROVED_SCENARIO = 'TV1_BASE_CONTROL_APPROVED_20261124';
const APPROVED_DECISION = 'USER_TV1_TV2_BASE_RESEARCH_SIGNOFF_20261124';

type ResearchManifest = {
  version: string;
  scenario_id: string;
  decision_id: string;
  research_approved: boolean;
  logistics_ready: boolean;
  milp_executed: boolean;
  sha256: Record<string, string>;
};

const digest = (bytes: Buffer | string) =>
  createHash('sha256').update(bytes).digest('hex');

function jsonBigIntSafe(value: unknown): unknown {
  if (typeof value === 'bigint') return value.toString();
  if (Array.isArray(value)) return value.map(jsonBigIntSafe);
  if (typeof value === 'object' && value !== null)
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, jsonBigIntSafe(item)]),
    );
  return value;
}

@Injectable()
export class ResearchOptimizerService {
  constructor(
    private readonly config: ConfigService,
    private readonly f4: BreakEvenOptimizerClient,
    private readonly f5: F5V2OptimizerClient,
  ) {}

  private assertEnabled() {
    if (!this.config.get<boolean>('OPTIMIZER_RESEARCH_DEMO_ENABLED', false))
      throw new ServiceUnavailableException(
        'Research optimizer demo is disabled. Enable OPTIMIZER_RESEARCH_DEMO_ENABLED for local development.',
      );
  }

  async solveF5(dto: ResearchF5SolveDto) {
    this.assertEnabled();
    let objectiveParams: F5V2ObjectiveParams;
    if (dto.optimization_mode === 'cheapest') {
      if (dto.epsilon_kgco2e !== undefined || dto.delta_vnd !== undefined)
        throw new BadRequestException(
          'cheapest does not accept epsilon_kgco2e or delta_vnd.',
        );
      objectiveParams = {};
    } else if (dto.optimization_mode === 'balanced') {
      if (dto.epsilon_kgco2e === undefined || dto.delta_vnd !== undefined)
        throw new BadRequestException(
          'balanced requires epsilon_kgco2e and does not accept delta_vnd.',
        );
      objectiveParams = { epsilon_kgco2e: dto.epsilon_kgco2e };
    } else {
      if (dto.delta_vnd === undefined || dto.epsilon_kgco2e !== undefined)
        throw new BadRequestException(
          'green requires delta_vnd and does not accept epsilon_kgco2e.',
        );
      objectiveParams = { delta_vnd: dto.delta_vnd };
    }

    const { f5Input, provenance } = this.loadPinnedBase();
    const input: F5V2SolveInput = {
      plan_id: randomUUID(),
      idempotency_key: `research-demo-${randomUUID()}`,
      optimization_mode: dto.optimization_mode,
      objective_params: objectiveParams,
      time_budget_s: 45,
      provenance,
      f5_input: f5Input,
    };
    return this.f5.solve(input);
  }

  async calculateF4() {
    this.assertEnabled();
    const fixturePath = resolve(
      __dirname,
      '../integrations/fixtures/f4/multimodal.request.json',
    );
    const request = JSON.parse(readFileSync(fixturePath, 'utf8')) as F4Request;
    try {
      const result = await this.f4.calculate(request);
      return jsonBigIntSafe(result);
    } catch (error) {
      throw mapF4Failure(error);
    }
  }

  private loadPinnedBase() {
    const runDirectory = resolve(__dirname, '../../../../', RUN_RELATIVE);
    const manifestBytes = readFileSync(resolve(runDirectory, 'manifest.json'));
    if (digest(manifestBytes) !== EXPECTED_MANIFEST_SHA256)
      throw new ServiceUnavailableException(
        'Pinned BASE CONTROL manifest failed its integrity check.',
      );
    const manifest = JSON.parse(
      manifestBytes.toString('utf8'),
    ) as ResearchManifest;
    if (
      manifest.version !== 'base-control-approved-v1-2026-11-24' ||
      manifest.scenario_id !== APPROVED_SCENARIO ||
      manifest.decision_id !== APPROVED_DECISION ||
      manifest.research_approved !== true ||
      manifest.logistics_ready !== false ||
      manifest.milp_executed !== false
    )
      throw new ServiceUnavailableException(
        'Pinned BASE CONTROL approval scope is invalid.',
      );

    const readPinned = (name: string) => {
      const relative = `${RUN_RELATIVE}/${name}`;
      const bytes = readFileSync(resolve(runDirectory, name));
      if (manifest.sha256[relative] !== digest(bytes))
        throw new ServiceUnavailableException(
          `Pinned BASE CONTROL artifact failed its integrity check: ${name}.`,
        );
      return bytes;
    };
    const f5Bytes = readPinned('f5_input.json');
    const f5Input = JSON.parse(f5Bytes.toString('utf8')) as Record<
      string,
      unknown
    >;
    const sourceLockBytes = readPinned('source_lock.json');
    const precheckBytes = readPinned('validation.json');
    readPinned('decision.json');

    return {
      f5Input,
      provenance: {
        data_status: 'synthetic',
        approval_status: 'APPROVED_RESEARCH_ONLY',
        scenario_id: APPROVED_SCENARIO,
        decision_id: APPROVED_DECISION,
        input_snapshot_sha256: F5_V2_BASE_INPUT_SHA256,
        source_lock_sha256: digest(sourceLockBytes),
        precheck_evidence_sha256: digest(precheckBytes),
      } as const,
    };
  }
}
