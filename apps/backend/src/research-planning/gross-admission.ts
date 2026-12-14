import { F5Input, jsonHash, ResearchFiles } from './research-package';
import type { ResearchReply } from './research-result';

export const CONSERVATIVE_GROSS = 'gross-candidates.v1';
export const ALLOCATION_GROSS = 'gross-allocation.v1';
export const TLC_GROSS_MODEL = 'tlc-alignment-experimental-v1-2026-12-14';
export const GROSS_TEST_REGISTRY_SHA =
  '5106ef7928eb7c8848547c9a71f6e88ac60605811734c1e72e52a58d0780df49';
export const GROSS_ENFORCEMENT = {
  'milp.py': '7fac2725919fac7821193ce9baf13e51a8ea79ffa90afdb1fadc68086e9467cb',
  'validator.py':
    '685ae512a2bf5b57f087fd351968bbb45b1df6a6f61a7b19336a335e78ae2107',
};

export function grossAllocationEnabled(costModelId = TLC_GROSS_MODEL): boolean {
  if (costModelId !== TLC_GROSS_MODEL) return false;
  const policy = process.env.GROSS_ADMISSION_TEST_POLICY ?? CONSERVATIVE_GROSS;
  if (![CONSERVATIVE_GROSS, ALLOCATION_GROSS].includes(policy))
    throw new Error('Unknown gross admission policy');
  if (policy === CONSERVATIVE_GROSS) return false;
  if (
    process.env.GROSS_POLICY_TEST_ENABLED !== 'true' ||
    !['development', 'test'].includes(process.env.NODE_ENV ?? '')
  )
    throw new Error('Gross allocation requires explicit research test opt-in');
  return true;
}

type WeightEvidence = { reason: string; source_ref: string } & Record<
  string,
  number | string
>;
type External = {
  shipment_gross: Record<string, WeightEvidence>;
  trip_weight_budgets: Record<string, WeightEvidence>;
};
type Warning = {
  code: string;
  trip_id: string;
  candidate_gross_kg: number | string;
  budget_kg: number;
};
export type AdmissionSnapshot = {
  policy_version: string;
  policy_status: string;
  registry_sha256: string;
  input_sha256: string;
  warning_scope: string;
  warnings: Warning[];
  individually_overweight_pairs: {
    shipment_id: string;
    trip_id: string;
    gross_kg: number;
    budget_kg: number;
  }[];
  expected_enforcement_sha256: typeof GROSS_ENFORCEMENT;
};

/** Opt-in producer check. Non-TLC/legacy callers receive no new validation or metadata. */
export function grossAdmissionSnapshot(
  input: F5Input,
  files: ResearchFiles,
  inputHash: string,
  costModelId?: string,
  registrySha?: string,
): AdmissionSnapshot | null {
  if (!costModelId || !grossAllocationEnabled(costModelId)) return null;
  if (registrySha !== GROSS_TEST_REGISTRY_SHA)
    throw new Error('Registry/admission policy mismatch');
  const external = files.prechecks.external_checks as unknown as External;
  for (const [rows, ids, field] of [
    [
      external.shipment_gross,
      input.model.shipments.map((s) => s.id),
      'kg_per_lot',
    ],
    [
      external.trip_weight_budgets,
      input.model.trips.map((t) => t.id),
      'available_container_gross_kg',
    ],
  ] as const) {
    for (const id of ids) {
      const r = rows?.[id],
        value = r?.[field];
      if (
        !r ||
        !Number.isSafeInteger(value) ||
        Number(value) < 0 ||
        typeof r.reason !== 'string' ||
        !r.reason.trim() ||
        typeof r.source_ref !== 'string' ||
        !r.source_ref.trim()
      )
        throw new Error('Missing/invalid gross evidence');
    }
  }
  for (const s of input.model.shipments) {
    if (s.n20 + s.n40 > 0 && external.shipment_gross[s.id].kg_per_lot === 0)
      throw new Error('TLC nonempty shipment requires strictly positive gross');
  }
  const warnings: Warning[] = [],
    oversized: AdmissionSnapshot['individually_overweight_pairs'] = [];
  for (const t of input.model.trips) {
    let total = 0n;
    const budget = Number(
      external.trip_weight_budgets[t.id].available_container_gross_kg,
    );
    for (const s of input.model.shipments) {
      const p = input.model.pairs.find(
        (p) => p.shipment === s.id && p.trip === t.id,
      );
      const eligible =
        p &&
        s.terminal === t.terminal &&
        t.icd === (input.model as F5Input['model'] & { icd: string }).icd &&
        Date.parse(s.ready_at) + p.drayage_h * 3600000 <=
          Date.parse(t.departure_at) &&
        Date.parse(t.arrival_at) + p.terminal_buffer_h * 3600000 <=
          Date.parse(s.cutoff_at) &&
        p.p_bps <= input.model.beta_bps;
      if (eligible) {
        const weight = Number(external.shipment_gross[s.id].kg_per_lot);
        total += BigInt(weight);
        if (weight > budget)
          oversized.push({
            shipment_id: s.id,
            trip_id: t.id,
            gross_kg: weight,
            budget_kg: budget,
          });
      }
    }
    if (total > BigInt(budget))
      warnings.push({
        code: 'CANDIDATE_GROSS_EXCEEDS_BUDGET',
        trip_id: t.id,
        candidate_gross_kg:
          total > BigInt(Number.MAX_SAFE_INTEGER)
            ? total.toString()
            : Number(total),
        budget_kg: budget,
      });
  }
  return {
    policy_version: ALLOCATION_GROSS,
    policy_status: 'PENDING_TV1_TEST_ONLY',
    registry_sha256: registrySha,
    input_sha256: inputHash,
    warning_scope: 'selected_input_candidates',
    warnings,
    individually_overweight_pairs: oversized,
    expected_enforcement_sha256: GROSS_ENFORCEMENT,
  };
}

export function admissionFingerprint(policy: AdmissionSnapshot | null) {
  return policy
    ? {
        admissionPolicyVersion: policy.policy_version,
        admissionRegistrySha256: policy.registry_sha256,
      }
    : {};
}

export function checkGrossAdmission(
  reply: ResearchReply,
  expected: AdmissionSnapshot | null,
  input: F5Input,
  files: ResearchFiles,
) {
  const admission = (
    reply as unknown as { admission?: Record<string, unknown> }
  ).admission;
  if (!expected) {
    if (admission)
      throw new Error('Unexpected admission metadata on conservative request');
    return;
  }
  if (
    !admission ||
    admission.policy_version !== expected.policy_version ||
    admission.policy_status !== expected.policy_status ||
    admission.input_sha256 !== expected.input_sha256 ||
    admission.registry_sha256 !== expected.registry_sha256 ||
    admission.warning_scope !== expected.warning_scope ||
    admission.decision !==
      (expected.warnings.length ? 'ACCEPTED_WITH_WARNINGS' : 'ACCEPTED')
  )
    throw new Error('Admission policy/registry/input echo mismatch');
  const warnings = admission.warnings as (Warning & { meaning?: string })[];
  if (
    !Array.isArray(warnings) ||
    jsonHash(
      warnings.map(({ code, trip_id, candidate_gross_kg, budget_kg }) => ({
        code,
        trip_id,
        candidate_gross_kg,
        budget_kg,
      })),
    ) !== jsonHash(expected.warnings) ||
    jsonHash(admission.individually_overweight_pairs) !==
      jsonHash(expected.individually_overweight_pairs) ||
    jsonHash(admission.implementation_sha256) !== jsonHash(GROSS_ENFORCEMENT)
  )
    throw new Error('Admission warnings/enforcement mismatch');
  const external = files.prechecks.external_checks as unknown as External;
  const loads = new Map<string, bigint>();
  for (const assignment of reply.result.plan?.assignments ?? []) {
    if (assignment.option !== 'MULTIMODAL' || !assignment.trip_id) continue;
    const mass = Number(
      external.shipment_gross[assignment.shipment_id]?.kg_per_lot,
    );
    if (!Number.isSafeInteger(mass) || mass <= 0)
      throw new Error('Invalid selected gross mass');
    loads.set(
      assignment.trip_id,
      (loads.get(assignment.trip_id) ?? 0n) + BigInt(mass),
    );
  }
  for (const [id, mass] of loads) {
    if (
      !input.model.trips.some((t) => t.id === id) ||
      mass >
        BigInt(external.trip_weight_budgets[id].available_container_gross_kg)
    )
      throw new Error('Selected gross budget exceeded');
  }
}

/** Historical records retain their original metadata; no policy is backfilled. */
export function checkStoredAdmission(
  snapshot: {
    admissionPolicy?: AdmissionSnapshot;
    f5Input: F5Input;
    sourceSnapshot?: ResearchFiles;
  },
  output: ResearchReply,
) {
  const raw = output as unknown as Record<string, unknown>;
  if (!snapshot.admissionPolicy) {
    if (raw.admission) throw new Error('Missing stored admission snapshot');
    return 'UNRECORDED_LEGACY';
  }
  if (!snapshot.sourceSnapshot)
    throw new Error('Missing stored source evidence');
  checkGrossAdmission(
    output,
    snapshot.admissionPolicy,
    snapshot.f5Input,
    snapshot.sourceSnapshot,
  );
  const reply = { ...raw };
  for (const key of [
    'solve_status',
    'plan_id',
    'termination_reason',
    'optimizerReplySha256',
  ])
    delete reply[key];
  if (jsonHash(reply) !== raw.optimizerReplySha256)
    throw new Error('Stored optimizer reply digest mismatch');
  return snapshot.admissionPolicy.policy_version;
}
