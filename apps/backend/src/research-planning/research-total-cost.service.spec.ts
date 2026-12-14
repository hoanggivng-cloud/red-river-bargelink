import { BadGatewayException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { loadResearchPackage } from './research-package';
import { ResearchPlanningService } from './research-planning.service';
import { ResearchTotalCostService } from './research-total-cost.service';
import { F4Request } from '../integrations/f4-wire';

// Recorded SYNTHETIC RESEARCH HTTP response, test only. Runtime never imports it.
const fixture = JSON.parse(
  readFileSync(
    resolve(__dirname, 'fixtures/tlc-hybrid-scheduled.response.json'),
    'utf8',
  ),
) as Record<string, unknown>;
const files = loadResearchPackage().readScenario('HYB_MEDIUM_WET_R3');
const sourceLot = 'HYB_MEDIUM_WET_R3_L002',
  sourceTrip = 'HYB_MEDIUM_WET_R3_J1';
const lotId = 'f4f4f4f4-0000-4000-8000-000000000001',
  tripId = 'f4f4f4f4-0000-4000-8000-000000000002';

describe('TLC verifies the upstream economic result against its ledger', () => {
  afterEach(() => jest.restoreAllMocks());
  function service(corruptTotal: boolean) {
    const planning = {
      totalCostContext: jest.fn().mockResolvedValue({
        files,
        ids: [sourceLot],
        bindings: {
          shipments: { [sourceLot]: lotId },
          trips: { [sourceTrip]: tripId },
        },
      }),
    };
    jest.spyOn(globalThis, 'fetch').mockImplementation((_url, init) => {
      const request = JSON.parse(init!.body as string) as F4Request;
      const response = {
        ...fixture,
        request_id: request.request_id,
        lot_id: request.lot_id,
        road_cost_vnd: corruptTotal ? 12880401 : fixture.road_cost_vnd,
      };
      return Promise.resolve(
        new Response(JSON.stringify(response), { status: 200 }),
      );
    });
    return new ResearchTotalCostService(
      planning as unknown as ResearchPlanningService,
      new ConfigService({ OPTIMIZER_URL: 'http://127.0.0.1:8000' }),
    );
  }
  const dto = {
    scenarioId: files.input.scenario_id,
    shipmentIds: [lotId],
    tripId,
    betaBps: 1000,
    profileId: 'TLC_RESEARCH_SEPARATE_V1' as const,
  };
  it('accepts the recorded full baseline whose source ledger reconciles exactly', async () => {
    await expect(service(false).calculate(dto)).resolves.toEqual(
      expect.objectContaining({
        verificationStatus: 'ASSUMED_NOT_VERIFIED',
        assessment: expect.objectContaining({
          roadCostVnd: '12880400',
          multimodalCostVnd: '11703920',
          deltaVnd: '1176480',
        }) as unknown,
      }),
    );
  });
  it('rejects a schema-valid upstream total that differs by one VND', async () => {
    await expect(service(true).calculate(dto)).rejects.toBeInstanceOf(
      BadGatewayException,
    );
  });
});
