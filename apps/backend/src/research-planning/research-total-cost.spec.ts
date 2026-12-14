import { loadResearchPackage } from './research-package';
import { buildTotalCost, loadTotalCostProfile } from './research-total-cost';
import { validateF4Request } from '../integrations/f4-wire';

const files = loadResearchPackage().readScenario('HYB_MEDIUM_WET_R3');
const profile = loadTotalCostProfile();
const twenty = files.input.model.shipments.find(
  (s) => s.park === 'KCN007' && s.n20 > 0,
)!;
const forty = files.input.model.shipments.find(
  (s) => s.park === 'KCN007' && s.n40 > 0,
)!;
const scheduled = files.input.model.trips.find((t) => !t.chartered)!;
const charter = files.input.model.trips.find((t) => t.chartered)!;

describe('Hybrid F4 total logistics cost research overlay', () => {
  it('maps every applied fee once, with source/assumption trace and the unchanged f4.1 contract', () => {
    const built = buildTotalCost(files, [twenty.id], scheduled.id, 1000);
    expect(() => validateF4Request(built.request)).not.toThrow();
    expect(built.request.contract_version).toBe('f4.1');
    expect(built.missing).toEqual([]);
    for (const line of built.lines) {
      for (const id of [...line.sourceIds, ...line.assumptionIds])
        expect(profile.sources[id]).toBeDefined();
      expect(line.conditions || line.assumptionIds.length).toBeTruthy();
    }
    expect(
      built.request.cost_items.find((i) => i.item_id === 'R_TOLL_20'),
    ).toMatchObject({
      amount_vnd: null,
      applicability: 'INCLUDED_IN',
      included_in: 'R_BUNDLE_20',
    });
    expect(built.request.cost_items.some((i) => i.basis === 'PER_TRIP')).toBe(
      false,
    );
  });
  it('uses a cohort total charter fee once, with no slot fee or per-lot allocation', () => {
    const ids = files.input.model.shipments
      .filter((s) => s.park === twenty.park && s.n20 > 0)
      .map((s) => s.id);
    expect(ids.length).toBeGreaterThan(1);
    const built = buildTotalCost(files, ids, charter.id, 1000);
    expect(() => validateF4Request(built.request)).not.toThrow();
    const fixed = built.request.cost_items.filter(
      (i) => i.basis === 'PER_TRIP',
    );
    expect(fixed).toHaveLength(1);
    expect(fixed[0].amount_vnd).toBe(charter.fixed_vnd);
    expect(
      built.request.cost_items.some((i) => i.item_id.startsWith('M_SLOT')),
    ).toBe(false);
    expect(built.request.containers['20FT']).toBe(
      files.input.model.shipments
        .filter((s) => ids.includes(s.id))
        .reduce((n, s) => n + s.n20, 0),
    );
  });
  it('keeps 20ft/40ft units distinct and gives no scalar n_min itself', () => {
    const built = buildTotalCost(
      files,
      [twenty.id, forty.id],
      charter.id,
      1000,
    );
    expect(() => validateF4Request(built.request)).not.toThrow();
    expect(
      built.request.cost_items.find((i) => i.item_id === 'M_ICD_20')
        ?.amount_vnd,
    ).toBe(1344600);
    expect(
      built.request.cost_items.find((i) => i.item_id === 'M_ICD_40')
        ?.amount_vnd,
    ).toBe(1981800);
  });
  it('bundled lift sensitivity removes the same charges instead of summing them twice', () => {
    const separate = buildTotalCost(files, [twenty.id], scheduled.id, 1000);
    const bundled = buildTotalCost(
      files,
      [twenty.id],
      scheduled.id,
      1000,
      'BUNDLED_LIFTS',
    );
    expect(
      bundled.request.cost_items.find((i) => i.item_id === 'M_DISCHARGE_20'),
    ).toMatchObject({ applicability: 'INCLUDED_IN', amount_vnd: null });
    expect(
      bundled.request.cost_items.find((i) => i.item_id === 'M_ICD_20')!
        .amount_vnd,
    ).toBe(
      separate.request.cost_items.find((i) => i.item_id === 'M_ICD_20')!
        .amount_vnd! - 507600,
    );
  });
  it('does not replace a missing mandatory tariff with zero', () => {
    const incomplete = structuredClone(profile);
    delete incomplete.fees['H_BARGE.20.8'];
    const built = buildTotalCost(
      files,
      [twenty.id],
      scheduled.id,
      1000,
      'BASE',
      incomplete,
    );
    expect(
      built.request.cost_items.find((i) => i.item_id === 'M_DISCHARGE_20')
        ?.amount_vnd,
    ).toBeNull();
    expect(built.missing).toContain('M_DISCHARGE_20');
  });
  it('rejects a foreign scenario lot and a cohort with different tariff lanes', () => {
    expect(() =>
      buildTotalCost(files, ['HYB_LOW_DRY_R1_L001'], scheduled.id, 1000),
    ).toThrow();
    const other = files.input.model.shipments.find(
      (s) => s.park !== twenty.park,
    )!;
    expect(() =>
      buildTotalCost(files, [twenty.id, other.id], scheduled.id, 1000),
    ).toThrow(/one KCN/);
  });
});
