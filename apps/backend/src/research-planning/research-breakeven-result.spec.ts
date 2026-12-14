import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  parseLosslessJson,
  validateF4Response,
  F4Request,
} from '../integrations/f4-wire';
import { researchBreakevenAssessment } from './research-breakeven-result';

// A complete, explicitly synthetic f4.1 contract example, never runtime data.
const dir = resolve(__dirname, '../integrations/fixtures/f4');
const request = JSON.parse(
  readFileSync(resolve(dir, 'multimodal.request.json'), 'utf8'),
) as F4Request;
const result = validateF4Response(
  parseLosslessJson(
    readFileSync(resolve(dir, 'multimodal.response.json'), 'utf8'),
  ),
  request,
);

describe('F4 Backend presentation of TV1 decisions', () => {
  it('exposes both full lot comparison and the TV1 dynamic threshold with units', () => {
    expect(researchBreakevenAssessment(result, [], 80, 20, 0)).toMatchObject({
      status: 'OK',
      roadCostVnd: '160000000',
      multimodalCostVnd: '154000000',
      deltaVnd: '6000000',
      savingsPercent: '3.75',
      breakevenMinContainers: 17,
      thresholdUnit: 'CONTAINER_40FT',
      thresholdWithinSelectedTrip: true,
    });
  });
  it('never issues a conclusion if fee boundaries or charter attribution are unresolved', () => {
    const a = researchBreakevenAssessment(
      result,
      ['CHARTER_ALLOCATION_UNDEFINED'],
      80,
      20,
      0,
    );
    expect(a).toMatchObject({
      status: 'INSUFFICIENT_DATA',
      recommendation: null,
      roadCostVnd: null,
      multimodalCostVnd: null,
      deltaVnd: null,
      savingsPercent: null,
      breakevenMinContainers: null,
    });
  });
  it('marks a threshold outside the selected trip, without inventing an admissible threshold', () => {
    expect(researchBreakevenAssessment(result, [], 30, 1, 0)).toMatchObject({
      breakevenMinContainers: 17,
      thresholdWithinSelectedTrip: false,
    });
  });
  it('shows mixed-type limitation and keeps zero-cost percentages undefined', () => {
    expect(
      researchBreakevenAssessment(
        { ...result, road_cost_vnd: 0n, breakeven_min_containers: null },
        [],
        80,
        1,
        1,
      ),
    ).toMatchObject({
      thresholdUnit: 'MIXED_NO_SCALAR',
      savingsPercent: null,
      breakevenMinContainers: null,
    });
  });
});
