import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { Prisma } from '../generated/prisma/client';
import { F5Input, SourceShipment, jsonHash } from './research-package';
import { AllRoadReply, SavedPlan } from './saved-all-road';

const enabled = process.env.RUN_SAVED_ALL_ROAD_INTEGRATION === '1';
const suite = enabled ? describe : describe.skip;
type Envelope = {
  status: string;
  planId: string;
  reasons: string[];
  responseSha256?: string;
  result?: AllRoadReply;
};
type Snapshot = {
  f5Input: F5Input & { generation_method: string };
  inputHash: string;
  request: { mode: string; deltaVnd?: number; epsilonKgco2e?: number };
  [key: string]: unknown;
};

suite('saved ALL_ROAD real HTTP / isolated PostgreSQL', () => {
  let db: PrismaService;
  let originals: SavedPlan[];
  let before: string;
  let cookie: string;
  let csrf: string;
  const api =
    process.env.ALL_ROAD_TEST_API_URL ?? 'http://127.0.0.1:3394/api/v1';
  const origin = 'http://127.0.0.1:5199';
  function fingerprint(rows: SavedPlan[]) {
    return jsonHash(
      rows
        .sort((a, b) => a.id.localeCompare(b.id))
        .map((p) => ({
          id: p.id,
          input: p.inputSnapshot,
          output: p.outputSnapshot,
          updated: p.updatedAt.toISOString(),
          cost: p.totalCostVnd?.toString() ?? null,
          co2: p.totalCo2eKg?.toString() ?? null,
          assignments: p.assignments
            .sort((a, b) => a.id.localeCompare(b.id))
            .map((a) => ({
              id: a.id,
              shipment: a.shipmentId,
              trip: a.bargeTripId,
              mode: a.mode,
              cost: a.costVnd?.toString() ?? null,
              co2: a.co2eKg?.toString() ?? null,
              risk: a.missProbability?.toString() ?? null,
            })),
        })),
    );
  }
  async function call(id: string, post = false) {
    const response = await fetch(
      `${api}/research-planning/plans/${id}/all-road`,
      {
        method: post ? 'POST' : 'GET',
        headers: {
          Origin: origin,
          'Content-Type': 'application/json',
          Cookie: cookie,
          'X-CSRF-Token': csrf,
        },
        ...(post ? { body: '{}' } : {}),
      },
    );
    const body = (await response.json()) as Envelope;
    expect(response.status).toBe(post ? 201 : 200);
    return body;
  }
  async function clone(kind: 'normal' | 'cheaper' | 'missing') {
    const source = originals.find(
      (p) =>
        p.status === 'succeeded' &&
        !(p.inputSnapshot as Prisma.JsonObject).costAlignment &&
        p.assignments.some((a) => a.mode === 'barge'),
    )!;
    const snapshot = JSON.parse(
      JSON.stringify(source.inputSnapshot),
    ) as Snapshot;
    const output = JSON.parse(JSON.stringify(source.outputSnapshot)) as {
      plan_id: string;
      input_sha256: string;
      result: {
        mode: string;
        parameters: { epsilon_kgco2e: number | null; delta_vnd: string | null };
        reference: { c_min_vnd?: string; cost_cap_vnd?: string };
        plan: { assignments: { shipment_id: string; option: string }[] };
      };
    };
    if (kind === 'cheaper') {
      const roadIds = new Set(
        output.result.plan.assignments
          .filter((a) => a.option !== 'ROAD')
          .map((a) => a.shipment_id),
      );
      for (const s of snapshot.f5Input.model.shipments)
        if (roadIds.has(s.id)) s.truck_vnd_per_container = 0;
      for (const row of snapshot.f5Input.road_costs)
        if (roadIds.has(row.shipment))
          row.components = [
            { code: 'SYNTHETIC_TEST_ONLY_ZERO_ROAD', amount_vnd: 0 },
          ];
      const budget = Number(source.totalCostVnd!.toString());
      snapshot.request.mode = 'green';
      snapshot.request.deltaVnd = budget;
      output.result.mode = 'green';
      output.result.parameters = {
        epsilon_kgco2e: null,
        delta_vnd: String(budget),
      };
      output.result.reference = {
        c_min_vnd: '0',
        cost_cap_vnd: String(budget),
      };
    }
    if (kind === 'missing')
      delete (snapshot.f5Input.model.shipments[0] as Partial<SourceShipment>)
        .truck_vnd_per_container;
    snapshot.f5Input.generation_method =
      'SYNTHETIC SAVED-PLAN BOUNDARY TEST ONLY; copied feasible allocations, not a new operational optimizer result.';
    snapshot.inputHash = jsonHash(snapshot.f5Input);
    output.input_sha256 = snapshot.inputHash;
    const id = randomUUID();
    output.plan_id = id;
    return db.keHoach.create({
      data: {
        id,
        status: source.status,
        objectiveMode: kind === 'cheaper' ? 'green' : source.objectiveMode,
        riskBeta: source.riskBeta,
        emissionLimitKg: source.emissionLimitKg,
        windowStart: source.windowStart,
        windowEnd: source.windowEnd,
        solverVersion: 'SYNTHETIC_SAVED_ALL_ROAD_TEST_ONLY',
        totalCostVnd: source.totalCostVnd,
        totalCo2eKg: source.totalCo2eKg,
        inputSnapshot: snapshot as unknown as Prisma.InputJsonObject,
        inputSnapshotSha256: jsonHash(snapshot),
        outputSnapshot: output,
        assignments: {
          create: source.assignments.map((a) => ({
            shipmentId: a.shipmentId,
            mode: a.mode,
            bargeTripId: a.bargeTripId,
            costVnd: a.costVnd,
            co2eKg: a.co2eKg,
            missProbability: a.missProbability,
          })),
        },
      },
    });
  }
  beforeAll(async () => {
    const url = new URL(process.env.BARGELINK_TEST_DATABASE_URL!);
    if (
      !['127.0.0.1', 'localhost'].includes(url.hostname) ||
      !url.pathname.endsWith('_test') ||
      new URL(api).port === '3000'
    )
      throw Error('Separate test DB and API required');
    db = new PrismaService(new ConfigService({ DATABASE_URL: url.toString() }));
    originals = (
      await db.keHoach.findMany({ include: { assignments: true } })
    ).filter((p) => p.solverVersion !== 'SYNTHETIC_SAVED_ALL_ROAD_TEST_ONLY');
    before = fingerprint(originals);
    const login = await fetch(`${api}/auth/login`, {
      method: 'POST',
      headers: {
        Origin: origin,
        'X-F14-Client': 'browser-v1',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        username: process.env.ALL_ROAD_TEST_USERNAME,
        password: process.env.ALL_ROAD_TEST_PASSWORD,
      }),
    });
    expect(login.status).toBe(200);
    cookie = login.headers.get('set-cookie')!.split(';')[0];
    csrf = ((await login.json()) as { csrfToken: string }).csrfToken;
  }, 30000);
  afterAll(async () => {
    await db?.$disconnect();
  });

  it('rejects anonymous writes and bad CSRF before calculation', async () => {
    const id = originals[0].id;
    const anonymous = await fetch(
      `${api}/research-planning/plans/${id}/all-road`,
      {
        method: 'POST',
        headers: { Origin: origin, 'Content-Type': 'application/json' },
        body: '{}',
      },
    );
    expect(anonymous.status).toBe(401);
    const bad = await fetch(`${api}/research-planning/plans/${id}/all-road`, {
      method: 'POST',
      headers: {
        Origin: origin,
        Cookie: cookie,
        'Content-Type': 'application/json',
        'X-CSRF-Token': 'bad',
      },
      body: '{}',
    });
    expect(bad.status).toBe(403);
  });
  it('persists every cloned LEGACY/TLC reference, reconciles per-lot sums and survives repeated GET/POST', async () => {
    let legacy = 0,
      tlc = 0,
      invalidR7 = 0;
    for (const plan of originals) {
      const response = await call(plan.id, true);
      expect(response.status).toBe('AVAILABLE');
      const result = response.result!;
      const road = result.comparison.all_road;
      expect(
        road.assignments
          .reduce((n, a) => n + BigInt(a.assignment_cost_vnd), 0n)
          .toString(),
      ).toBe(road.metrics.total_cost_vnd);
      expect(
        road.assignments.reduce((n, a) => n + BigInt(a.co2e_kg), 0n).toString(),
      ).toBe(road.metrics.total_co2e_kg);
      if (result.comparison.cost_model_id === 'LEGACY') legacy++;
      else tlc++;
      if (road.verification.violations.includes('R7: emissions exceeded'))
        invalidR7++;
      const reloaded = await call(plan.id);
      expect(reloaded).toEqual(response);
      expect(await call(plan.id, true)).toEqual(response);
      expect(
        await db.planAllRoadComparison.count({ where: { planId: plan.id } }),
      ).toBe(1);
    }
    expect(legacy).toBeGreaterThan(0);
    expect(tlc).toBeGreaterThan(0);
    expect(invalidR7).toBeGreaterThan(0);
  }, 120000);
  it('persists an explicitly synthetic negative delta (ALL_ROAD cheaper) without changing MILP', async () => {
    const plan = await clone('cheaper');
    const response = await call(plan.id, true);
    expect(response.status).toBe('AVAILABLE');
    expect(BigInt(response.result!.comparison.delta!.vnd)).toBeLessThan(0n);
    expect(
      (
        await db.keHoach.findUniqueOrThrow({ where: { id: plan.id } })
      ).totalCostVnd!.toString(),
    ).toBe(plan.totalCostVnd!.toString());
  });
  it('does not invent a tariff or persist a result for incomplete snapshots', async () => {
    const plan = await clone('missing');
    const response = await call(plan.id, true);
    expect(response.status).toBe('MISSING_DATA');
    expect(response.reasons.join(' ')).toContain('Thiếu đơn giá');
    expect(
      await db.planAllRoadComparison.count({ where: { planId: plan.id } }),
    ).toBe(0);
  });
  it('concurrent identical requests produce one immutable result', async () => {
    const plan = await clone('normal');
    const responses = await Promise.all([
      call(plan.id, true),
      call(plan.id, true),
      call(plan.id, true),
    ]);
    expect(responses.every((r) => r.status === 'AVAILABLE')).toBe(true);
    expect(new Set(responses.map((r) => r.responseSha256)).size).toBe(1);
    expect(
      await db.planAllRoadComparison.count({ where: { planId: plan.id } }),
    ).toBe(1);
  });
  it('preserves every original input/output snapshot, MILP allocation and total exactly', async () => {
    const after = await db.keHoach.findMany({
      where: { id: { in: originals.map((p) => p.id) } },
      include: { assignments: true },
    });
    expect(fingerprint(after)).toBe(before);
  });
  it('refuses a tampered cached calculator digest instead of displaying stale evidence', async () => {
    const plan = await clone('normal');
    expect((await call(plan.id, true)).status).toBe('AVAILABLE');
    const cache = await db.planAllRoadComparison.findFirstOrThrow({
      where: { planId: plan.id },
    });
    await db.planAllRoadComparison.update({
      where: { id: cache.id },
      data: { implementationSha256: '0'.repeat(64) },
    });
    const response = await fetch(
      `${api}/research-planning/plans/${plan.id}/all-road`,
    );
    expect(response.status).toBe(409);
  });
});
