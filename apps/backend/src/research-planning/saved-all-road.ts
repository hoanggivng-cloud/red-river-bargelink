import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Prisma } from '../generated/prisma/client';
import {
  F5Input,
  ResearchFiles,
  digest,
  jsonHash,
  packageRoot,
} from './research-package';
import {
  ResearchReply,
  validateResearchReply,
  validateAlignmentComparison,
} from './research-result';
import { parseExactVnd } from '../plans/planning-primitives';

export const ALL_ROAD_VERSION = 'saved-all-road.v1';
export const TLC_MODEL = 'tlc-alignment-experimental-v1-2026-12-14';
export type SavedPlan = Prisma.KeHoachGetPayload<{
  include: { assignments: true };
}>;
export class MissingAllRoadData extends Error {}
const need = (ok: unknown, reason: string): void => {
  if (!ok) throw new MissingAllRoadData(reason);
};
const sameNumber = (a: string, b: string): boolean => {
  const x = parseExactVnd(a),
    y = parseExactVnd(b);
  return x.numerator * y.denominator === y.numerator * x.denominator;
};

export function allRoadImplementationHash() {
  const directory = resolve(
    packageRoot(),
    'services/optimizer/src/bargelink_optimizer',
  );
  return jsonHash(
    Object.fromEntries(
      [
        'saved_all_road.py',
        'research_cost_alignment.py',
        'f5_input.py',
        'validator.py',
        'gross_admission.py',
      ].map((name) => [name, digest(readFileSync(resolve(directory, name)))]),
    ),
  );
}

/** Only stored coefficients/evidence. Never load a current scenario or a current tariff. */
export function prepareSavedAllRoad(plan: SavedPlan) {
  const snapshot = plan.inputSnapshot as unknown as {
    snapshotVersion: string;
    scenarioId: string;
    inputHash: string;
    f5Input: F5Input;
    sourceSnapshot: ResearchFiles;
    costAlignment: { modelId: string } | null;
    request: {
      mode: string;
      betaBps: number;
      epsilonKgco2e?: number;
      deltaVnd?: number;
      costModelId?: string;
    };
    uuidBindings: {
      shipments: Record<string, string>;
      trips: Record<string, string>;
    };
    admissionPolicy?: { policy_version: string };
  };
  need(
    snapshot?.snapshotVersion === 'research-planning.v1',
    'Kế hoạch chưa có snapshot F5 nghiên cứu được hỗ trợ.',
  );
  need(
    !!plan.inputSnapshotSha256 &&
      jsonHash(snapshot) === plan.inputSnapshotSha256,
    'Thiếu hoặc sai hash snapshot đầu vào đã lưu.',
  );
  const input = snapshot.f5Input;
  need(
    input?.data_status === 'synthetic' &&
      jsonHash(input) === snapshot.inputHash &&
      input.scenario_id === snapshot.scenarioId,
    'Thiếu đầu vào F5 hoặc hash/kịch bản không khớp; không suy ra đơn giá.',
  );
  need(
    ['succeeded', 'feasible', 'infeasible', 'timed_out'].includes(plan.status),
    'Kế hoạch chưa có kết quả cuối cùng.',
  );
  const req = snapshot.request;
  need(
    req?.mode === plan.objectiveMode &&
      req.betaBps === input.model.beta_bps &&
      plan.riskBeta.mul(10000).equals(req.betaBps),
    'β hoặc chế độ không khớp snapshot.',
  );
  need(
    (req.epsilonKgco2e == null && plan.emissionLimitKg == null) ||
      (req.epsilonKgco2e != null &&
        plan.emissionLimitKg != null &&
        sameNumber(plan.emissionLimitKg.toString(), String(req.epsilonKgco2e))),
    'Giới hạn R7 không khớp snapshot.',
  );
  const files = snapshot.sourceSnapshot;
  need(
    !!files?.prechecks?.external_checks &&
      Array.isArray(files.prechecks.icd_loading_checks),
    'Thiếu bằng chứng thời gian/tải trọng/ICD đã lưu.',
  );
  need(
    files.scenario?.scenario_id === snapshot.scenarioId &&
      new Date(files.scenario.week_start_utc).getTime() ===
        plan.windowStart.getTime() &&
      plan.windowEnd.getTime() - plan.windowStart.getTime() === 7 * 86400000,
    'Cửa sổ thời gian không khớp snapshot.',
  );
  const ids = input.model.shipments.map((s) => s.id);
  need(
    Array.isArray(input.road_costs) &&
      input.model.shipments.every(
        (s) =>
          Number.isSafeInteger(s.truck_vnd_per_container) &&
          s.truck_vnd_per_container >= 0 &&
          Number.isSafeInteger(s.truck_kgco2e) &&
          s.truck_kgco2e >= 0 &&
          Number.isSafeInteger(s.n20) &&
          Number.isSafeInteger(s.n40) &&
          s.n20 >= 0 &&
          s.n40 >= 0 &&
          s.n20 + s.n40 > 0 &&
          Number.isFinite(Date.parse(s.ready_at)) &&
          Number.isFinite(Date.parse(s.cutoff_at)) &&
          input.road_costs.some(
            (row) => row.shipment === s.id && Array.isArray(row.components),
          ),
      ),
    'Thiếu đơn giá xe tải, hệ số CO₂e, số container, thời gian hoặc bảng thành phần chi phí đã lưu.',
  );
  need(
    ids.length > 0 && new Set(ids).size === ids.length,
    'Tập lô đầu vào thiếu hoặc trùng.',
  );
  const external = structuredClone(files.prechecks.external_checks);
  for (const field of ['road_times', 'shipment_gross']) {
    const all = external[field] as Record<string, unknown> | undefined;
    need(
      !!all && ids.every((id) => Object.hasOwn(all, id)),
      `Thiếu ${field} cho tập lô đã chọn.`,
    );
    external[field] = Object.fromEntries(ids.map((id) => [id, all![id]]));
  }
  const loading = files.prechecks.icd_loading_checks.filter((row) =>
    ids.includes((row as { shipment: string }).shipment),
  );
  const reply = validateResearchReply(
    plan.outputSnapshot,
    input,
    files,
    snapshot.inputHash,
    req.mode,
    req.epsilonKgco2e,
    req.deltaVnd,
  );
  const output = plan.outputSnapshot as unknown as { plan_id?: string };
  need(
    !output.plan_id || output.plan_id === plan.id,
    'Snapshot đầu ra thuộc kế hoạch khác.',
  );
  const saved = reply.result.plan;
  if (saved) {
    need(
      plan.totalCostVnd != null &&
        plan.totalCo2eKg != null &&
        sameNumber(
          plan.totalCostVnd.toString(),
          saved.metrics.total_cost_vnd,
        ) &&
        sameNumber(plan.totalCo2eKg.toString(), saved.metrics.total_co2e_kg),
      'Tổng MILP không khớp snapshot.',
    );
    need(
      plan.assignments.length === ids.length &&
        new Set(plan.assignments.map((a) => a.shipmentId)).size === ids.length,
      'Phân bổ MILP không khớp tập lô.',
    );
    for (const row of saved.assignments) {
      const assignment = plan.assignments.find(
        (a) =>
          a.shipmentId === snapshot.uuidBindings?.shipments?.[row.shipment_id],
      );
      need(
        !!assignment &&
          assignment.mode === (row.option === 'ROAD' ? 'truck' : 'barge') &&
          assignment.bargeTripId ===
            (row.trip_id === null
              ? null
              : snapshot.uuidBindings?.trips?.[row.trip_id]) &&
          assignment.costVnd != null &&
          sameNumber(assignment.costVnd.toString(), row.assignment_cost_vnd) &&
          assignment.co2eKg != null &&
          sameNumber(assignment.co2eKg.toString(), row.co2e_kg),
        'Chi phí/phương thức/phân bổ từng lô không khớp MILP.',
      );
    }
  } else
    need(
      plan.assignments.length === 0 &&
        plan.totalCostVnd === null &&
        plan.totalCo2eKg === null,
      'Kế hoạch không có nghiệm nhưng còn phân bổ hoặc tổng chi phí.',
    );
  const costModelId = snapshot.costAlignment?.modelId ?? 'LEGACY';
  need(
    ['LEGACY', TLC_MODEL].includes(costModelId) &&
      (req.costModelId ?? 'LEGACY') === costModelId,
    'Cost model không được hỗ trợ hoặc không khớp snapshot.',
  );
  const evidence = {
    f5_input: input,
    input_sha256: snapshot.inputHash,
    external_checks: external,
    icd_loading_checks: loading,
    milp_result: reply.result,
    cost_model_id: costModelId,
    admission_policy:
      snapshot.admissionPolicy?.policy_version ?? 'gross-candidates.v1',
    // Scope is included in the immutable context although the calculator uses no current DB fields.
    scope: {
      plan_id: plan.id,
      window_start: plan.windowStart.toISOString(),
      window_end: plan.windowEnd.toISOString(),
      assignments: [...plan.assignments]
        .sort((a, b) => a.shipmentId.localeCompare(b.shipmentId))
        .map((a) => ({
          shipment_id: a.shipmentId,
          mode: a.mode,
          trip_id: a.bargeTripId,
          cost: a.costVnd?.toString() ?? null,
          co2: a.co2eKg?.toString() ?? null,
          risk: a.missProbability?.toString() ?? null,
        })),
    },
  };
  return {
    plan_id: plan.id,
    snapshot_sha256: plan.inputSnapshotSha256!,
    context_sha256: jsonHash(evidence),
    calculator_version: ALL_ROAD_VERSION,
    evidence,
  };
}

export type AllRoadReply = {
  plan_id: string;
  snapshot_sha256: string;
  context_sha256: string;
  input_sha256: string;
  calculator_version: string;
  implementation_sha256: string;
  comparison: NonNullable<ResearchReply['cost_comparison']>;
};
export function checkSavedAllRoad(
  value: unknown,
  request: ReturnType<typeof prepareSavedAllRoad>,
  implementation: string,
): AllRoadReply {
  const reply = value as AllRoadReply;
  need(
    !!reply &&
      reply.plan_id === request.plan_id &&
      reply.snapshot_sha256 === request.snapshot_sha256 &&
      reply.context_sha256 === request.context_sha256 &&
      reply.calculator_version === ALL_ROAD_VERSION &&
      reply.implementation_sha256 === implementation &&
      reply.input_sha256 === request.evidence.input_sha256,
    'Đối chứng không khớp Plan ID, snapshot, đầu vào hoặc phiên bản bộ tính.',
  );
  const result = request.evidence.milp_result;
  validateAlignmentComparison(
    { result, cost_comparison: reply.comparison } as ResearchReply,
    request.evidence.f5_input,
    result.parameters.epsilon_kgco2e ?? undefined,
    undefined,
    request.evidence.cost_model_id,
    'SAVED_PLAN_REFERENCE',
  );
  const expected: string[] = [];
  const road = reply.comparison.all_road;
  if (
    result.parameters.epsilon_kgco2e !== null &&
    BigInt(road.metrics.total_co2e_kg) >
      BigInt(result.parameters.epsilon_kgco2e)
  )
    expected.push('R7: emissions exceeded');
  for (const lock of request.evidence.f5_input.model.locks)
    if (lock.option !== 'ROAD') expected.push('R6: lock violated');
  if (result.reference.cost_cap_vnd != null) {
    const cap = parseExactVnd(result.reference.cost_cap_vnd);
    if (BigInt(road.metrics.total_cost_vnd) * cap.denominator > cap.numerator)
      expected.push('epsilon cost cap exceeded');
  }
  need(
    JSON.stringify([...road.verification.violations].sort()) ===
      JSON.stringify(expected.sort()),
    'Kết quả validator ALL_ROAD không khớp các ràng buộc đã lưu.',
  );
  return reply;
}
