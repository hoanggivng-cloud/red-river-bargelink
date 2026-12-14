import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ResearchReply, validateResearchReply } from './research-result';
import {
  jsonHash,
  loadResearchPackage,
  selectResearchInput,
} from './research-package';

const registry = loadResearchPackage();
const files = registry.readScenario('HYB_MEDIUM_WET_R3');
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
        assignments: NonNullable<
          ResearchReply['result']['plan']
        >['assignments'];
        opened_trip_costs: { trip_id: string; cost_vnd: string }[];
        total_cost_vnd: string;
        total_co2e_kg: string;
      };
    };
  }[];
};
const evidence = source.scenarios.find(
  (s) => s.scenario_id === files.input.scenario_id,
)!.modes.cheapest;
function valid(): ResearchReply {
  return {
    contract_version: 'research-planning.v1',
    scenario_id: files.input.scenario_id,
    input_sha256: jsonHash(files.input),
    data_status: 'synthetic',
    logistics_ready: false,
    result: {
      status: 'OPTIMAL',
      mode: 'cheapest',
      parameters: { epsilon_kgco2e: null, delta_vnd: null },
      reference: {},
      plan: {
        assignments: structuredClone(evidence.assignments),
        opened_trip_costs: structuredClone(evidence.opened_trip_costs),
        metrics: {
          total_cost_vnd: evidence.total_cost_vnd,
          total_co2e_kg: evidence.total_co2e_kg,
        },
        verification: { violations: [] },
      },
    },
  };
}
const check = (value: unknown) =>
  validateResearchReply(
    value,
    files.input,
    files,
    jsonHash(files.input),
    'cheapest',
  );

describe('research result independent reconciliation', () => {
  it('accepts the actual pinned TV1 allocation, exact costs and emissions', () => {
    expect(check(valid()).result.plan?.assignments).toHaveLength(26);
  });
  it.each([
    'hash',
    'coverage',
    'total',
    'coefficient',
    'probability',
    'fixed',
    'status',
    'scope',
  ])('rejects corrupted %s before persistence', (fault) => {
    const reply = valid();
    const plan = reply.result.plan!;
    if (fault === 'hash') reply.input_sha256 = '0'.repeat(64);
    if (fault === 'coverage') plan.assignments.pop();
    if (fault === 'total') plan.metrics.total_cost_vnd = '1';
    if (fault === 'coefficient') plan.assignments[0].assignment_cost_vnd = '0';
    if (fault === 'probability')
      plan.assignments.find(
        (a) => a.option === 'MULTIMODAL',
      )!.miss_probability = '1.0000';
    if (fault === 'fixed')
      plan.opened_trip_costs.push({ trip_id: 'FOREIGN', cost_vnd: '0' });
    if (fault === 'status') reply.result.status = 'INFEASIBLE';
    if (fault === 'scope') reply.logistics_ready = true;
    expect(() => check(reply)).toThrow();
  });
  it('projects selection without changing coefficients or retaining foreign costs', () => {
    const subset = selectResearchInput(
      files.input,
      [files.input.model.shipments[0].id],
      500,
    );
    expect(subset.model.shipments).toHaveLength(1);
    expect(subset.model.pairs).toHaveLength(3);
    expect(subset.road_costs).toHaveLength(1);
    expect(subset.multimodal_costs).toHaveLength(3);
    expect(subset.model.beta_bps).toBe(500);
    expect(files.input.model.shipments).toHaveLength(26);
    expect(() => selectResearchInput(files.input, ['FOREIGN'], 500)).toThrow();
  });
});
