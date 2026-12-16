import { alignedResearchInput } from './research-cost-alignment';
import { jsonHash, loadResearchPackage } from './research-package';

const files = loadResearchPackage().readScenario('HYB_MEDIUM_WET_R3');
const ids = files.input.model.shipments.map((s) => s.id);
describe('Experimental TLC coefficient alignment', () => {
  it('reconciles pinned F4 ledger with compiled input and preserves the source', () => {
    const before = jsonHash(files);
    const baseline = alignedResearchInput(files, ids, 1000, 'BASE');
    expect(
      baseline.input.model.shipments.reduce(
        (n, s) => n + (s.n20 + s.n40) * s.truck_vnd_per_container,
        0,
      ),
    ).toBe(376798800);
    expect(jsonHash(files)).toBe(before);
    expect(baseline.metadata.status).toBe('EXPERIMENTAL_RESEARCH_ONLY');
    expect(baseline.input.model.pairs.map((p) => p.p_bps)).toEqual(
      files.input.model.pairs.map((p) => p.p_bps),
    );
    expect(baseline.input.model.trips.map((t) => t.capacity_teu)).toEqual(
      files.input.model.trips.map((t) => t.capacity_teu),
    );
  });
  it('changes the cost assumptions without changing physical input; scopes a subset', () => {
    const baseline = alignedResearchInput(files, [ids[1]], 1200, 'BASE');
    const bundled = alignedResearchInput(
      files,
      [ids[1]],
      1200,
      'ROAD_TERMINAL_BUNDLED',
    );
    expect(baseline.input.model.shipments).toHaveLength(1);
    expect(baseline.input.model.beta_bps).toBe(1200);
    expect(
      bundled.input.model.shipments[0].truck_vnd_per_container,
    ).toBeLessThan(baseline.input.model.shipments[0].truck_vnd_per_container);
    expect(baseline.metadata.ledger).toHaveLength(3);
  });
  it('rejects mixing scenarios and duplicate selections', () => {
    expect(() =>
      alignedResearchInput(
        loadResearchPackage().readScenario('HYB_LOW_WET_R1'),
        ids,
        1000,
        'BASE',
      ),
    ).toThrow('Unknown');
    expect(() =>
      alignedResearchInput(files, [ids[0], ids[0]], 1000, 'BASE'),
    ).toThrow('duplicate');
  });
});

describe('Multi-scenario TLC admission boundary', () => {
  const admitted = [
    ...['DRY', 'WET'].flatMap((season) =>
      [1, 2, 3, 4, 5].map((n) => `HYB_LOW_${season}_R${n}`),
    ),
    ...[1, 2, 3, 5].map((n) => `HYB_MEDIUM_DRY_R${n}`),
    ...[1, 2, 3, 4, 5].map((n) => `HYB_MEDIUM_WET_R${n}`),
  ];
  it.each(admitted)(
    'reconciles source/F4/compiled hash without mixing %s',
    (id) => {
      const source = loadResearchPackage().readScenario(id);
      const before = jsonHash(source);
      const selected = source.input.model.shipments.map((s) => s.id);
      const result = alignedResearchInput(
        source,
        selected,
        source.input.model.beta_bps,
        'BASE',
      );
      expect(result.input.scenario_id).toBe(id);
      expect(result.metadata.sourceInputHash).toBe(jsonHash(source.input));
      expect(result.metadata.datasetVersion).toBe('hybrid-v1');
      expect(result.metadata.registrySha256).toHaveLength(64);
      expect(result.input.model.pairs.map((p) => p.p_bps)).toEqual(
        source.input.model.pairs.map((p) => p.p_bps),
      );
      expect(jsonHash(source)).toBe(before);
    },
  );
  it('rejects source hash and dataset version drift', () => {
    const changed = structuredClone(files);
    changed.input.model.shipments[0].n20 += 1;
    expect(() => alignedResearchInput(changed, ids, 1000, 'BASE')).toThrow(
      'hash',
    );
    const wrongVersion = structuredClone(files);
    Object.assign(wrongVersion.scenario, { scenario_version: 'wrong-version' });
    expect(() => alignedResearchInput(wrongVersion, ids, 1000, 'BASE')).toThrow(
      'dataset',
    );
  });
  it.each([
    'HYB_MEDIUM_DRY_R4',
    ...['DRY', 'WET'].flatMap((s) =>
      [1, 2, 3, 4, 5].map((n) => `HYB_HIGH_${s}_R${n}`),
    ),
  ])('keeps original admission blocked for %s', (id) => {
    const source = loadResearchPackage().readScenario(id);
    expect(() =>
      alignedResearchInput(
        source,
        source.input.model.shipments.map((s) => s.id),
        1000,
        'BASE',
      ),
    ).toThrow('gross');
  });
});
