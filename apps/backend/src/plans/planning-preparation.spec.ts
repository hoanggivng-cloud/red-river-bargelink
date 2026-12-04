import {
  comparePlanningRequestFingerprints,
  PlanningPreparationError,
  preparePlanningInput,
  PlanningPreparationService,
} from './planning-preparation';
import {
  pinnedF5Input,
  planningPreparationInput,
} from './planning-preparation.test-fixture';

const fixture = pinnedF5Input();
const preparationInput = planningPreparationInput;
const uuid = (index: number): string =>
  `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`;
const clone = <T>(value: T): T => structuredClone(value);

function expectIssue(
  operation: () => unknown,
  code: PlanningPreparationError['issues'][number]['code'],
) {
  try {
    operation();
    throw new Error('Expected planning preparation to fail.');
  } catch (error) {
    expect(error).toBeInstanceOf(PlanningPreparationError);
    expect(
      (error as PlanningPreparationError).issues.map((issue) => issue.code),
    ).toContain(code);
  }
}

describe('Planning preparation foundation', () => {
  it('prepares the pinned approved synthetic BASE input without dispatch or persistence', () => {
    const prepared = new PlanningPreparationService().prepare(
      preparationInput(),
    );
    expect(prepared.snapshot.snapshotVersion).toBe(
      'planning-input-snapshot.v1',
    );
    expect(prepared.snapshot.f5InputSchemaVersion).toBe('f5-offline.1');
    expect(prepared.snapshot.f5Input).toEqual(fixture);
    expect(Object.keys(prepared.snapshot.uuidBindings.shipments)).toHaveLength(
      16,
    );
    expect(Object.keys(prepared.snapshot.uuidBindings.trips)).toHaveLength(2);
    expect(Object.keys(prepared.snapshot.containerLoads)).toHaveLength(16);
    expect(
      Object.values(prepared.snapshot.containerLoads).reduce(
        (total, load) => total + load.containerCount,
        0,
      ),
    ).toBe(25);
    expect(
      Object.values(prepared.snapshot.containerLoads).reduce(
        (total, load) => total + load.totalTeu,
        0,
      ),
    ).toBe(38);
    expect(prepared.snapshotSha256).toMatch(/^[a-f0-9]{64}$/);
    expect(prepared.requestFingerprint).toBe(
      prepared.snapshot.requestFingerprint,
    );
  });

  it('rejects missing, duplicate, malformed, or unbound shipment/trip references', () => {
    const missing = preparationInput();
    missing.request.shipmentIds.pop();
    expectIssue(() => preparePlanningInput(missing), 'REFERENCE_INVALID');
    const duplicate = preparationInput();
    duplicate.request.shipmentIds[1] = duplicate.request.shipmentIds[0];
    expectIssue(() => preparePlanningInput(duplicate), 'REFERENCE_INVALID');
    const malformed = preparationInput();
    malformed.request.bargeTripIds[0] = 'not-a-uuid';
    expectIssue(() => preparePlanningInput(malformed), 'REFERENCE_INVALID');
    const roadOnly = preparationInput();
    roadOnly.request.bargeTripIds = [];
    expectIssue(() => preparePlanningInput(roadOnly), 'REQUEST_INVALID');
  });

  it('rejects unsupported objectives and unresolved based-on-plan references', () => {
    const objective = preparationInput();
    objective.request.objectiveMode = 'green';
    expectIssue(() => preparePlanningInput(objective), 'OBJECTIVE_UNSUPPORTED');
    const basedOn = preparationInput();
    basedOn.request.basedOnPlanId = uuid(900);
    expectIssue(() => preparePlanningInput(basedOn), 'REFERENCE_INVALID');
  });

  it('rejects provenance mismatch and maps invalid source bindings', () => {
    const provenance = preparationInput();
    provenance.mapperRequest.boundaryContext.researchApproval!.scenarioId =
      'OTHER';
    expectIssue(() => preparePlanningInput(provenance), 'PROVENANCE_INVALID');
    const source = preparationInput();
    const bindings = source.mapperRequest.boundaryContext.sourceLineage!
      .sourceBindings as Array<Record<string, unknown>>;
    bindings[1].target = bindings[0].target;
    expectIssue(() => preparePlanningInput(source), 'SOURCE_BINDING_INVALID');
  });

  it('maps missing costs/pairs and failed prechecks to specific preparation issues', () => {
    const costs = preparationInput();
    costs.mapperRequest.roadCosts.pop();
    expectIssue(() => preparePlanningInput(costs), 'F5_INPUT_INVALID');
    const pairs = preparationInput();
    pairs.mapperRequest.pairs.pop();
    expectIssue(() => preparePlanningInput(pairs), 'F5_INPUT_INVALID');
    const precheck = preparationInput();
    delete precheck.mapperRequest.boundaryContext.prechecks;
    expectIssue(() => preparePlanningInput(precheck), 'PRECHECK_FAILED');
  });

  it('rejects mixed-size ambiguity and invalid container/TEU values', () => {
    const mixed = preparationInput();
    mixed.mapperRequest.shipments[0].n40 = 1;
    expectIssue(() => preparePlanningInput(mixed), 'F5_INPUT_INVALID');
    const negative = preparationInput();
    negative.mapperRequest.shipments[0].n20 = -1;
    expectIssue(() => preparePlanningInput(negative), 'F5_INPUT_INVALID');
    const empty = preparationInput();
    empty.mapperRequest.shipments[0].n20 = 0;
    empty.mapperRequest.shipments[0].n40 = 0;
    expectIssue(() => preparePlanningInput(empty), 'F5_INPUT_INVALID');
  });

  it('keeps numeric semantics exact and rejects mapper/request constraint drift', () => {
    const fractionalEmission = preparationInput();
    fractionalEmission.request.emissionLimitKg = '3024.001';
    expectIssue(
      () => preparePlanningInput(fractionalEmission),
      'NUMERIC_INVALID',
    );
    const emissionOutsideDb = preparationInput();
    emissionOutsideDb.request.emissionLimitKg = '1000000000000000';
    expectIssue(
      () => preparePlanningInput(emissionOutsideDb),
      'NUMERIC_INVALID',
    );
    const riskMismatch = preparationInput();
    riskMismatch.mapperRequest.model.betaBps = 1001;
    expectIssue(() => preparePlanningInput(riskMismatch), 'NUMERIC_INVALID');
    const seedMismatch = preparationInput();
    seedMismatch.request.randomSeed = '9007199254740993';
    expectIssue(() => preparePlanningInput(seedMismatch), 'NUMERIC_INVALID');
    const fractionalCost = preparationInput();
    fractionalCost.mapperRequest.shipments[0].truckVndPerContainer = '1/3';
    expectIssue(() => preparePlanningInput(fractionalCost), 'NUMERIC_INVALID');
  });

  it('returns a deeply immutable versioned snapshot and does not mutate supplied records', () => {
    const input = preparationInput();
    const before = clone(input);
    const prepared = preparePlanningInput(input);
    expect(input).toEqual(before);
    expect(Object.isFrozen(prepared.snapshot)).toBe(true);
    expect(Object.isFrozen(prepared.snapshot.f5Input.model.shipments)).toBe(
      true,
    );
    expect(() => {
      (prepared.snapshot.f5Input as { seed: number }).seed = 7;
    }).toThrow();
  });

  it('fingerprints normalized request values and distinguishes replay from conflict', () => {
    const first = preparationInput();
    const second = preparationInput();
    second.request.shipmentIds.reverse();
    second.request.bargeTripIds.reverse();
    second.request.riskBeta = '0.1000';
    second.capturedAt = '2026-11-25T00:00:00.000Z';
    second.mapperRequest.shipments.reverse();
    second.mapperRequest.trips.reverse();
    const firstFingerprint = preparePlanningInput(first).requestFingerprint;
    const secondFingerprint = preparePlanningInput(second).requestFingerprint;
    expect(secondFingerprint).toBe(firstFingerprint);
    expect(preparePlanningInput(second).snapshotSha256).not.toBe(
      preparePlanningInput(first).snapshotSha256,
    );
    expect(
      comparePlanningRequestFingerprints(firstFingerprint, secondFingerprint),
    ).toBe('REPLAY_EXISTING');
    const changedWindow = preparationInput();
    changedWindow.request.windowEnd = '2026-11-27T05:00:00Z';
    expect(preparePlanningInput(changedWindow).requestFingerprint).not.toBe(
      firstFingerprint,
    );
    expect(
      comparePlanningRequestFingerprints(firstFingerprint, 'a'.repeat(64)),
    ).toBe('CONFLICT');
    expectIssue(
      () => comparePlanningRequestFingerprints('bad', firstFingerprint),
      'REQUEST_INVALID',
    );
  });
});
