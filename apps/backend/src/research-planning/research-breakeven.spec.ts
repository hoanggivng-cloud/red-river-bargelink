import { loadResearchPackage } from './research-package';
import { buildResearchBreakeven } from './research-breakeven';
import { validateF4Request } from '../integrations/f4-wire';
import { researchTripEligibility } from './research-breakeven-eligibility';

const files = loadResearchPackage().readScenario('HYB_MEDIUM_WET_R3');
const lot = files.input.model.shipments[0];

describe('F4 scoped research mapping', () => {
  it('uses only the chosen lot and trip and keeps unresolved fees missing', () => {
    const { request, comparison, components } = buildResearchBreakeven(
      files,
      lot.id,
      `${files.input.scenario_id}_J1`,
      1000,
    );
    expect(() => validateF4Request(request)).not.toThrow();
    expect(request.lot_id).toBe(lot.id);
    expect(request.containers).toEqual({ '20FT': lot.n20, '40FT': lot.n40 });
    expect(request.cost_items.every((c) => c.applicability === 'APPLIES')).toBe(
      true,
    );
    expect(
      request.cost_items
        .filter((c) => c.amount_vnd === null)
        .map((c) => c.item_id),
    ).toEqual([
      'R_TOLL_UNKNOWN',
      'R_INFRA_UNKNOWN',
      'M_LIFT_UNKNOWN',
      'M_DISCHARGE_UNKNOWN',
      'M_INFRA_UNKNOWN',
    ]);
    expect(comparison.roadCostVnd).toBe('6860700');
    expect(comparison.multimodalCostVnd).toBe('5009600');
    expect(comparison.fixedTripCostVnd).toBe('0');
    expect(components.road.map((c) => c.code)).toContain('HICT_TRUCK_RECEIPT');
  });
  it('never attributes the shared charter vessel fee to one lot', () => {
    const trip = files.input.model.trips.find((t) => t.chartered)!;
    const built = buildResearchBreakeven(files, lot.id, trip.id, 1000);
    expect(
      built.request.cost_items.find((c) => c.item_id === 'M_FREIGHT'),
    ).toMatchObject({
      basis: 'PER_TRIP',
      amount_vnd: null,
    });
    expect(built.comparison.fixedTripCostVnd).toBe(String(trip.fixed_vnd));
    expect(built.comparison.allocatedFixedCostVnd).toBeNull();
    expect(built.comparison.multimodalCostVnd).toBeNull();
    expect(built.blockers.join(' ')).toContain('CHARTER_ALLOCATION_UNDEFINED');
    expect(() => validateF4Request(built.request)).not.toThrow();
  });
  it('rejects foreign lots and trips instead of picking a default', () => {
    expect(() =>
      buildResearchBreakeven(
        files,
        'FOREIGN',
        files.input.model.trips[0].id,
        1000,
      ),
    ).toThrow();
    expect(() =>
      buildResearchBreakeven(files, lot.id, 'FOREIGN', 1000),
    ).toThrow();
  });
  it('keeps scheduled slots per container without charter fees and preserves 20/40 units', () => {
    for (const s of [
      lot,
      files.input.model.shipments.find((s) => s.n20 > 0)!,
    ]) {
      const built = buildResearchBreakeven(
        files,
        s.id,
        files.input.model.trips[0].id,
        1000,
      );
      expect(built.request.barge_capacity_teu).toBe(48);
      expect(built.request.containers).toEqual({
        '20FT': s.n20,
        '40FT': s.n40,
      });
      expect(
        built.request.cost_items.find((c) => c.item_id === 'M_FREIGHT'),
      ).toMatchObject({ basis: 'PER_CONTAINER' });
      expect(built.request.cost_items.some((c) => c.basis === 'PER_TRIP')).toBe(
        false,
      );
      expect(built.comparison.fixedTripCostVnd).toBe('0');
      expect(built.comparison.allocatedFixedCostVnd).toBe('0');
    }
  });
  it('rejects stale, incompatible or missing eligibility evidence rather than allowing a booking', () => {
    const trip = files.input.model.trips[0];
    expect(
      researchTripEligibility(files, lot.id, trip.id, 1000).selectable,
    ).toBe(true);
    const copy = structuredClone(files);
    copy.input.model.pairs[0].p_bps = 1001;
    copy.input.model.trips[0].capacity_teu = 1;
    copy.input.model.trips[0].arrival_at = '2030-01-01T00:00:00Z';
    const check = researchTripEligibility(copy, lot.id, trip.id, 1000);
    expect(check.selectable).toBe(false);
    expect(check.checks).toMatchObject({
      withinBeta: false,
      fitsOneTrip: false,
      meetsCutoff: false,
    });
    copy.prechecks.icd_loading_checks = [];
    expect(
      researchTripEligibility(copy, lot.id, trip.id, 1000).checks.icdWindow,
    ).toBe(false);
  });
});
