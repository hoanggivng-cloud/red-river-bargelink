import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '../generated/prisma/client';
import { jsonHash, loadResearchPackage } from './research-package';
import {
  prepareSavedAllRoad,
  type SavedPlan,
  ALL_ROAD_VERSION,
} from './saved-all-road';
import { SavedAllRoadService } from './saved-all-road.service';
import { PrismaService } from '../prisma/prisma.service';
import { validateEnvironment } from '../config/environment';

const files = loadResearchPackage().readScenario('HYB_MEDIUM_WET_R3');
const source = JSON.parse(
  readFileSync(
    resolve(
      __dirname,
      '../../../../apps/frontend/src/data/research/hybrid/hybrid-allocation-evidence.v1.json',
    ),
    'utf8',
  ),
) as {
  scenarios: {
    scenario_id: string;
    modes: {
      cheapest: {
        assignments: {
          shipment_id: string;
          trip_id: string | null;
          option: string;
          assignment_cost_vnd: string;
          co2e_kg: string;
          miss_probability: string | null;
        }[];
        opened_trip_costs: unknown[];
        total_cost_vnd: string;
        total_co2e_kg: string;
      };
    };
  }[];
};
const pinned = source.scenarios.find(
  (s) => s.scenario_id === files.input.scenario_id,
)!.modes.cheapest;
function fixture(): SavedPlan {
  const id = randomUUID();
  const shipments = Object.fromEntries(
    files.input.model.shipments.map((s) => [s.id, randomUUID()]),
  );
  const trips = Object.fromEntries(
    files.input.model.trips.map((t) => [t.id, randomUUID()]),
  );
  const snapshot = {
    snapshotVersion: 'research-planning.v1',
    scenarioId: files.input.scenario_id,
    inputHash: jsonHash(files.input),
    f5Input: structuredClone(files.input),
    sourceSnapshot: structuredClone(files),
    costAlignment: null,
    request: { mode: 'cheapest', betaBps: files.input.model.beta_bps },
    uuidBindings: { shipments, trips },
  };
  const output = {
    contract_version: 'research-planning.v1',
    plan_id: id,
    scenario_id: snapshot.scenarioId,
    input_sha256: snapshot.inputHash,
    data_status: 'synthetic',
    logistics_ready: false,
    result: {
      status: 'OPTIMAL',
      mode: 'cheapest',
      parameters: { epsilon_kgco2e: null, delta_vnd: null },
      reference: {},
      plan: {
        assignments: structuredClone(pinned.assignments),
        opened_trip_costs: structuredClone(pinned.opened_trip_costs),
        metrics: {
          total_cost_vnd: pinned.total_cost_vnd,
          total_co2e_kg: pinned.total_co2e_kg,
        },
        verification: { violations: [] },
      },
    },
  };
  return {
    id,
    status: 'succeeded',
    objectiveMode: 'cheapest',
    riskBeta: new Prisma.Decimal('0.1'),
    emissionLimitKg: null,
    windowStart: new Date(files.scenario.week_start_utc),
    windowEnd: new Date(
      Date.parse(files.scenario.week_start_utc) + 7 * 86400000,
    ),
    inputSnapshot: snapshot,
    inputSnapshotSha256: jsonHash(snapshot),
    outputSnapshot: output,
    totalCostVnd: new Prisma.Decimal(pinned.total_cost_vnd),
    totalCo2eKg: new Prisma.Decimal(pinned.total_co2e_kg),
    assignments: pinned.assignments.map((a) => ({
      shipmentId: shipments[a.shipment_id],
      mode: a.option === 'ROAD' ? 'truck' : 'barge',
      bargeTripId: a.trip_id ? trips[a.trip_id] : null,
      costVnd: new Prisma.Decimal(a.assignment_cost_vnd),
      co2eKg: new Prisma.Decimal(a.co2e_kg),
      missProbability:
        a.miss_probability === null
          ? null
          : new Prisma.Decimal(a.miss_probability),
    })),
  } as unknown as SavedPlan;
}

describe('saved ALL_ROAD snapshot boundary', () => {
  it('uses the exact saved LEGACY model, decimal beta and selected evidence without changing the plan', () => {
    const plan = fixture(),
      before = JSON.stringify(plan);
    const request = prepareSavedAllRoad(plan);
    expect(request.calculator_version).toBe(ALL_ROAD_VERSION);
    expect(request.evidence.cost_model_id).toBe('LEGACY');
    expect(request.evidence.f5_input).toEqual(files.input);
    expect(JSON.stringify(plan)).toBe(before);
    expect(prepareSavedAllRoad(plan).context_sha256).toBe(
      request.context_sha256,
    );
  });
  it.each(['snapshot', 'input', 'beta', 'window', 'assignment', 'total'])(
    'rejects mismatched %s',
    (field) => {
      const p = fixture();
      if (field === 'snapshot') p.inputSnapshotSha256 = '0'.repeat(64);
      if (field === 'input')
        (p.inputSnapshot as Prisma.JsonObject).inputHash = '0'.repeat(64);
      if (field === 'beta') p.riskBeta = new Prisma.Decimal('0.2');
      if (field === 'window') p.windowStart = new Date(0);
      if (field === 'assignment')
        p.assignments[0].mode =
          p.assignments[0].mode === 'truck' ? 'barge' : 'truck';
      if (field === 'total') p.totalCostVnd = new Prisma.Decimal(1);
      expect(() => prepareSavedAllRoad(p)).toThrow();
    },
  );
  it('reports missing prices even with a freshly matching snapshot hash', () => {
    const p = fixture();
    const snap = p.inputSnapshot as unknown as {
      f5Input: { model: { shipments: Record<string, unknown>[] } };
      inputHash: string;
    };
    delete snap.f5Input.model.shipments[0].truck_vnd_per_container;
    snap.inputHash = jsonHash(snap.f5Input);
    p.inputSnapshotSha256 = jsonHash(snap);
    expect(() => prepareSavedAllRoad(p)).toThrow('Thiếu đơn giá');
  });
  it('never queries the new table or writes on a group DB / disabled rollout', async () => {
    const p = fixture();
    const writes = jest.fn();
    const db = {
      keHoach: { findUnique: jest.fn().mockResolvedValue(p) },
      planAllRoadComparison: { findUnique: writes },
      $transaction: writes,
    } as unknown as PrismaService;
    const service = new SavedAllRoadService(
      db,
      new ConfigService({
        NODE_ENV: 'test',
        ALL_ROAD_COMPARISON_TEST_ENABLED: true,
        DATABASE_URL: 'postgresql://x:x@127.0.0.1:55440/group_research',
      }),
    );
    expect((await service.read(p.id)).status).toBe('DISABLED');
    await expect(service.compute(p.id)).rejects.toThrow('isolated test DB');
    expect(writes).not.toHaveBeenCalled();
  });
  it('rejects enabling persistence outside the test database boundary at startup', () => {
    expect(() =>
      validateEnvironment({
        NODE_ENV: 'test',
        DATABASE_URL: 'postgresql://x:x@127.0.0.1:55440/group',
        ALL_ROAD_COMPARISON_TEST_ENABLED: true,
      }),
    ).toThrow('isolated loopback');
  });
});
