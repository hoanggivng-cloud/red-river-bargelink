import { F5Input, ResearchFiles } from './research-package';
import { addF5V2ExactVndAmounts } from '../integrations/f5-v2-optimizer.client';
import { parseExactVnd, toDatabaseVnd } from '../plans/planning-primitives';

export type ResearchAssignment = {
  shipment_id: string;
  option: 'ROAD' | 'MULTIMODAL';
  trip_id: string | null;
  assignment_cost_vnd: string;
  co2e_kg: string;
  miss_probability: string | null;
};
export type ResearchReply = {
  cost_comparison?: {
    cost_model_id: string;
    status: string;
    all_road: NonNullable<ResearchReply['result']['plan']>;
    delta: null | {
      vnd: string;
      percent: string | null;
      co2e_kg: string;
      co2e_percent: string | null;
    };
    heuristic_status: string;
    co2_scope: string;
  };
  contract_version: string;
  scenario_id: string;
  input_sha256: string;
  data_status: string;
  logistics_ready: boolean;
  result: {
    status: 'OPTIMAL' | 'INFEASIBLE' | 'TIMEOUT';
    mode: string;
    parameters: { epsilon_kgco2e: number | null; delta_vnd: string | null };
    reference: { cost_cap_vnd?: string; c_min_vnd?: string };
    plan: null | {
      assignments: ResearchAssignment[];
      opened_trip_costs: { trip_id: string; cost_vnd: string }[];
      metrics: { total_cost_vnd: string; total_co2e_kg: string };
      verification: { violations: string[] };
    };
  };
};

const requireCheck = (holds: boolean, message: string) => {
  if (!holds) throw new Error(`Invalid research response: ${message}`);
};
function eq(value: string, numerator: bigint, denominator = 1n) {
  // Prices remain nonnegative; signed differences may be negative when ROAD is cheaper.
  const negative = typeof value === 'string' && value.startsWith('-');
  const parsed = parseExactVnd(negative ? value.slice(1) : value);
  return (
    (negative ? -parsed.numerator : parsed.numerator) * denominator ===
    numerator * parsed.denominator
  );
}

export function validateResearchReply(
  value: unknown,
  input: F5Input,
  files: ResearchFiles,
  expectedHash: string,
  mode: string,
  epsilon?: number,
  delta?: number,
): ResearchReply {
  // Every field used below is checked before persistence; malformed shapes fail closed.
  const reply = value as ResearchReply;
  requireCheck(
    reply?.contract_version === 'research-planning.v1' &&
      reply.scenario_id === input.scenario_id &&
      reply.input_sha256 === expectedHash &&
      reply.data_status === 'synthetic' &&
      reply.logistics_ready === false,
    'echo/provenance',
  );
  const result = reply.result;
  requireCheck(
    !!result &&
      ['OPTIMAL', 'INFEASIBLE', 'TIMEOUT'].includes(result.status) &&
      result.mode === mode &&
      result.parameters.epsilon_kgco2e === (epsilon ?? null) &&
      result.parameters.delta_vnd ===
        (delta === undefined ? null : String(delta)),
    'mode/status',
  );
  if (result.status !== 'OPTIMAL') {
    requireCheck(result.plan === null, 'non-optimal result must carry no plan');
    return reply;
  }
  const plan = result.plan;
  requireCheck(
    !!plan &&
      Array.isArray(plan.assignments) &&
      Array.isArray(plan.opened_trip_costs) &&
      Array.isArray(plan.verification.violations) &&
      plan.verification.violations.length === 0,
    'verification',
  );
  if (!plan) throw new Error('Missing optimal plan');
  const seen = new Set<string>();
  const used = new Set<string>();
  const loads = new Map<string, { teu: number; n40: number; gross: number }>();
  const external = files.prechecks.external_checks as {
    shipment_gross: Record<string, { kg_per_lot: number }>;
    trip_weight_budgets: Record<
      string,
      { available_container_gross_kg: number }
    >;
  };
  let total = '0';
  let co2 = 0n;
  for (const a of plan.assignments) {
    const s = input.model.shipments.find((s) => s.id === a.shipment_id);
    requireCheck(!!s && !seen.has(a.shipment_id), 'R1 shipment coverage');
    if (!s) throw new Error('Unknown shipment');
    seen.add(s.id);
    const count = BigInt(s.n20 + s.n40);
    if (a.option === 'ROAD') {
      requireCheck(
        a.trip_id === null &&
          a.miss_probability === null &&
          eq(
            a.assignment_cost_vnd,
            count * BigInt(s.truck_vnd_per_container),
          ) &&
          eq(a.co2e_kg, BigInt(s.truck_kgco2e)),
        'ROAD coefficients',
      );
    } else {
      const trip = input.model.trips.find((t) => t.id === a.trip_id);
      const p = input.model.pairs.find(
        (p) => p.shipment === s.id && p.trip === a.trip_id,
      );
      requireCheck(
        a.option === 'MULTIMODAL' && !!trip && !!p,
        'unknown trip/pair',
      );
      if (!trip || !p) throw new Error('Unknown pair');
      requireCheck(
        s.terminal === trip.terminal &&
          p.p_bps <= input.model.beta_bps &&
          Date.parse(s.ready_at) + p.drayage_h * 3600000 <=
            Date.parse(trip.departure_at) &&
          Date.parse(trip.arrival_at) + p.terminal_buffer_h * 3600000 <=
            Date.parse(s.cutoff_at),
        'R3/R4',
      );
      requireCheck(
        eq(
          a.assignment_cost_vnd,
          count *
            (BigInt(p.multimodal_vnd_per_container) * 10000n +
              BigInt(s.penalty_vnd_per_container) * BigInt(p.p_bps)),
          10000n,
        ) &&
          eq(a.co2e_kg, BigInt(p.kgco2e)) &&
          a.miss_probability ===
            `${Math.floor(p.p_bps / 10000)}.${String(p.p_bps % 10000).padStart(4, '0')}`,
        'barge coefficients',
      );
      used.add(trip.id);
      const load = loads.get(trip.id) ?? { teu: 0, n40: 0, gross: 0 };
      load.teu += s.n20 + 2 * s.n40;
      load.n40 += s.n40;
      load.gross += external.shipment_gross[s.id].kg_per_lot;
      requireCheck(
        load.teu <= trip.capacity_teu &&
          load.n40 <= Math.floor(trip.capacity_teu / 2) &&
          load.gross <=
            external.trip_weight_budgets[trip.id].available_container_gross_kg,
        'R2 capacity',
      );
      loads.set(trip.id, load);
    }
    const lock = input.model.locks.find((l) => l.shipment === s.id);
    requireCheck(
      !lock || lock.option === (a.option === 'ROAD' ? 'ROAD' : a.trip_id),
      'R6',
    );
    total = addF5V2ExactVndAmounts(total, a.assignment_cost_vnd);
    const emission = parseExactVnd(a.co2e_kg);
    requireCheck(emission.denominator === 1n, 'integer emissions');
    co2 += emission.numerator;
  }
  requireCheck(
    seen.size === input.model.shipments.length,
    'R1 missing shipment',
  );
  const fixed = new Set<string>();
  for (const f of plan.opened_trip_costs) {
    const t = input.model.trips.find((t) => t.id === f.trip_id);
    requireCheck(
      !!t &&
        used.has(f.trip_id) &&
        !fixed.has(f.trip_id) &&
        eq(f.cost_vnd, BigInt(t?.fixed_vnd ?? 0)),
      'fixed-trip costs',
    );
    fixed.add(f.trip_id);
    total = addF5V2ExactVndAmounts(total, f.cost_vnd);
  }
  requireCheck(
    fixed.size === used.size &&
      input.model.trips.filter((t) => used.has(t.id) && t.chartered).length <=
        input.model.max_chartered_trips,
    'fixed coverage/R5',
  );
  requireCheck(
    toDatabaseVnd(parseExactVnd(total)) ===
      toDatabaseVnd(parseExactVnd(plan.metrics.total_cost_vnd)) &&
      eq(plan.metrics.total_co2e_kg, co2),
    'plan totals',
  );
  if (epsilon !== undefined) requireCheck(co2 <= BigInt(epsilon), 'R7');
  if (delta !== undefined) {
    const cap = result.reference.cost_cap_vnd;
    const min = result.reference.c_min_vnd;
    requireCheck(
      typeof cap === 'string' &&
        typeof min === 'string' &&
        addF5V2ExactVndAmounts(min, String(delta)) === cap,
      'green bound',
    );
    const c = parseExactVnd(cap!);
    const v = parseExactVnd(total);
    requireCheck(
      v.numerator * c.denominator <= c.numerator * v.denominator,
      'green cost cap',
    );
  }
  return reply;
}

export function validateAlignmentComparison(
  reply: ResearchReply,
  input: F5Input,
  epsilon?: number,
  delta?: number,
  costModelId = 'tlc-alignment-experimental-v1-2026-12-14',
  comparisonStatus = 'EXPERIMENTAL_RESEARCH_ONLY',
) {
  const c = reply.cost_comparison;
  requireCheck(
    c?.cost_model_id === costModelId && c.status === comparisonStatus,
    'experimental comparison provenance',
  );
  if (!c) throw new Error('Missing comparison');
  const roadCost = input.model.shipments.reduce(
    (n, s) => n + BigInt(s.n20 + s.n40) * BigInt(s.truck_vnd_per_container),
    0n,
  );
  const roadCo2 = input.model.shipments.reduce(
    (n, s) => n + BigInt(s.truck_kgco2e),
    0n,
  );
  requireCheck(
    eq(c.all_road.metrics.total_cost_vnd, roadCost) &&
      eq(c.all_road.metrics.total_co2e_kg, roadCo2),
    'ALL_ROAD totals',
  );
  requireCheck(
    c.all_road.assignments.length === input.model.shipments.length &&
      c.all_road.opened_trip_costs.length === 0,
    'ALL_ROAD coverage',
  );
  const seen = new Set<string>();
  for (const a of c.all_road.assignments) {
    const s = input.model.shipments.find((s) => s.id === a.shipment_id);
    requireCheck(
      !!s &&
        !seen.has(a.shipment_id) &&
        a.option === 'ROAD' &&
        a.trip_id === null &&
        a.miss_probability === null &&
        eq(
          a.assignment_cost_vnd,
          BigInt(s.n20 + s.n40) * BigInt(s.truck_vnd_per_container),
        ) &&
        eq(a.co2e_kg, BigInt(s.truck_kgco2e)),
      'ALL_ROAD assignment',
    );
    seen.add(a.shipment_id);
  }
  const violations: string[] = [];
  if (epsilon !== undefined && roadCo2 > BigInt(epsilon))
    violations.push('R7: emissions exceeded');
  // Lock and time feasibility are independently reported by the unchanged Python validator.
  requireCheck(
    Array.isArray(c.all_road.verification.violations) &&
      violations.every((v) => c.all_road.verification.violations.includes(v)),
    'ALL_ROAD cap validation',
  );
  const plan = reply.result.plan;
  if (!plan) {
    requireCheck(c.delta === null, 'No delta without MILP');
    return;
  }
  const cost = parseExactVnd(plan.metrics.total_cost_vnd);
  const expected = roadCost * cost.denominator - cost.numerator;
  requireCheck(
    !!c.delta &&
      eq(c.delta.vnd, expected, cost.denominator) &&
      eq(c.delta.co2e_kg, roadCo2 - BigInt(plan.metrics.total_co2e_kg)),
    'comparison deltas',
  );
  requireCheck(
    (roadCost === 0n && c.delta!.percent === null) ||
      (typeof c.delta!.percent === 'string' &&
        (c.delta!.percent ===
          (roadCost
            ? String(
                (Number(expected) * 100) / Number(cost.denominator * roadCost),
              )
            : null) ||
          (roadCost !== 0n &&
            Math.abs(
              Number(c.delta!.percent) -
                (Number(expected) * 100) / Number(cost.denominator * roadCost),
            ) < 1e-10))),
    'comparison percent',
  );
  const expectedCo2Percent = roadCo2
    ? (Number(roadCo2 - BigInt(plan.metrics.total_co2e_kg)) * 100) /
      Number(roadCo2)
    : null;
  requireCheck(
    expectedCo2Percent === null
      ? c.delta!.co2e_percent === null
      : typeof c.delta!.co2e_percent === 'string' &&
          Math.abs(Number(c.delta!.co2e_percent) - expectedCo2Percent) < 1e-10,
    'comparison CO2 percent',
  );
  if (delta !== undefined)
    requireCheck(
      typeof reply.result.reference.cost_cap_vnd === 'string',
      'green comparison cap',
    );
}
