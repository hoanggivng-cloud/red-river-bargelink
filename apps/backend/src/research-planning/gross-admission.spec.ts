import { loadResearchPackage, jsonHash } from './research-package';
import {
  ALLOCATION_GROSS,
  GROSS_TEST_REGISTRY_SHA,
  GROSS_ENFORCEMENT,
  grossAdmissionSnapshot,
  admissionFingerprint,
  checkGrossAdmission,
} from './gross-admission';
import type { ResearchReply } from './research-result';

const original = loadResearchPackage().readScenario('HYB_MEDIUM_WET_R3');
const savedEnv = { ...process.env };
beforeEach(() => {
  process.env.GROSS_POLICY_TEST_ENABLED = 'true';
  process.env.GROSS_ADMISSION_TEST_POLICY = ALLOCATION_GROSS;
});
afterEach(() => {
  process.env = { ...savedEnv };
});
const fixture = () => structuredClone(original);
const snapshot = (f = fixture(), registry = GROSS_TEST_REGISTRY_SHA) =>
  grossAdmissionSnapshot(
    f.input,
    f,
    jsonHash(f.input),
    'tlc-alignment-experimental-v1-2026-12-14',
    registry,
  )!;
const external = (f: ReturnType<typeof fixture>) =>
  f.prechecks.external_checks as {
    shipment_gross: Record<string, { kg_per_lot: number }>;
    trip_weight_budgets: Record<
      string,
      { available_container_gross_kg: number }
    >;
  };

describe('test-only TLC gross admission', () => {
  it.each([0, -1, 1.5, NaN])(
    'rejects invalid nonempty lot gross %s',
    (mass) => {
      const f = fixture();
      external(f).shipment_gross[f.input.model.shipments[0].id].kg_per_lot =
        mass;
      expect(() => snapshot(f)).toThrow();
    },
  );
  it('rejects missing gross; positive gross and zero trip budget remain representable', () => {
    const f = fixture(),
      id = f.input.model.shipments[0].id;
    delete external(f).shipment_gross[id];
    expect(() => snapshot(f)).toThrow();
    const good = fixture();
    external(good).trip_weight_budgets[
      good.input.model.trips[0].id
    ].available_container_gross_kg = 0;
    expect(snapshot(good).individually_overweight_pairs.length).toBeGreaterThan(
      0,
    );
  });
  it('keeps legacy/default behavior and fingerprints untouched', () => {
    const f = fixture();
    external(f).shipment_gross[f.input.model.shipments[0].id].kg_per_lot = 0;
    expect(grossAdmissionSnapshot(f.input, f, jsonHash(f.input))).toBeNull();
    delete process.env.GROSS_ADMISSION_TEST_POLICY;
    expect(
      grossAdmissionSnapshot(
        f.input,
        f,
        jsonHash(f.input),
        'tlc-alignment-experimental-v1-2026-12-14',
      ),
    ).toBeNull();
    expect(admissionFingerprint(null)).toEqual({});
  });
  it('requires test opt-in and matching registry; binds fingerprint to policy and registry', () => {
    expect(() => snapshot(fixture(), 'a'.repeat(64))).toThrow(
      'Registry/admission',
    );
    const policy = snapshot();
    expect(admissionFingerprint(policy)).toEqual({
      admissionPolicyVersion: ALLOCATION_GROSS,
      admissionRegistrySha256: GROSS_TEST_REGISTRY_SHA,
    });
    delete process.env.GROSS_POLICY_TEST_ENABLED;
    expect(() => snapshot()).toThrow('opt-in');
  });
  it('independently rejects actual selected aggregate gross even with a matching envelope', () => {
    const f = fixture(),
      policy = snapshot(f),
      trip = f.input.model.trips[0];
    const reply = {
      admission: {
        ...policy,
        implementation_sha256: GROSS_ENFORCEMENT,
        decision: policy.warnings.length
          ? 'ACCEPTED_WITH_WARNINGS'
          : 'ACCEPTED',
      },
      result: {
        plan: {
          assignments: f.input.model.shipments.map((s) => ({
            shipment_id: s.id,
            option: 'MULTIMODAL',
            trip_id: trip.id,
          })),
        },
      },
    } as unknown as ResearchReply;
    external(f).trip_weight_budgets[trip.id].available_container_gross_kg = 0;
    expect(() => checkGrossAdmission(reply, policy, f.input, f)).toThrow(
      'Selected gross',
    );
  });
});
