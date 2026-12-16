import { ConflictException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { PlansService } from '../plans/plans.service';
import {
  loadResearchPackage,
  MANIFEST_SHA256,
  PACKAGE_ID,
} from './research-package';
import { ResearchPlanningService } from './research-planning.service';

function fixture(id = 'HYB_MEDIUM_WET_R3') {
  const files = loadResearchPackage().readScenario(id);
  const sourceName = `${PACKAGE_ID}/${id}; SYNTHETIC; NOT_VERIFIED_RESEARCH_ONLY`;
  const bindings = {
    shipments: Object.fromEntries(
      files.input.model.shipments.map((s) => [s.id, randomUUID()]),
    ),
    trips: Object.fromEntries(
      files.input.model.trips.map((t) => [t.id, randomUUID()]),
    ),
  };
  const record = {
    id,
    packageId: PACKAGE_ID,
    manifestSha256: MANIFEST_SHA256,
    sourceSnapshot: structuredClone(files),
    uuidBindings: bindings,
  };
  const lots = files.input.model.shipments.map((s) => ({
    id: bindings.shipments[s.id],
    referenceCode: s.id,
    dataLabel: 'synthetic',
    sourceName,
    containers20ft: s.n20,
    containers40ft: s.n40,
    originNode: { code: s.park },
    destinationNode: { code: 'PORT001_GATE' },
    readyAt: new Date(s.ready_at),
    cutoffAt: new Date(s.cutoff_at),
  }));
  const trips = files.input.model.trips.map((t) => ({
    id: bindings.trips[t.id],
    code: t.id,
    dataLabel: 'synthetic',
    sourceName,
    capacityTeu: t.capacity_teu,
    fullCharter: t.chartered,
    season: files.scenario.season,
    departsAt: new Date(t.departure_at),
    arrivesAt: new Date(t.arrival_at),
    route: {
      code: 'HYBRID_RESEARCH_ICD001_PORT001_BERTH',
      dataLabel: 'synthetic',
      originNode: { code: 'ICD001_BERTH' },
      destinationNode: { code: 'PORT001_BERTH' },
    },
  }));
  // No mutation methods are supplied: a read must use only these SELECT methods.
  const prisma = {
    researchScenario: { findMany: jest.fn().mockResolvedValue([record]) },
    loHang: { findMany: jest.fn().mockResolvedValue(lots) },
    chuyenSaLan: { findMany: jest.fn().mockResolvedValue(trips) },
  };
  const service = new ResearchPlanningService(
    prisma as unknown as PrismaService,
    new ConfigService(),
    {} as PlansService,
  );
  return { record, lots, trips, prisma, service };
}

describe('synthetic-only imported research reads', () => {
  it('preserves source order, counts, admission and research labels using SELECTs only', async () => {
    const f = fixture();
    const rows = await f.service.listScenarios();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      id: 'HYB_MEDIUM_WET_R3',
      demandTier: 'MEDIUM',
      dataLabel: 'synthetic',
      logisticsReady: false,
      verificationStatus: 'NOT_VERIFIED_RESEARCH_ONLY',
      admission: { status: 'ADMITTED', policyVersion: 'gross-candidates.v1' },
    });
    expect(rows[0].shipments).toHaveLength(26);
    expect(rows[0].shipments.map((s) => s.referenceCode)).toEqual(
      f.lots.map((s) => s.referenceCode),
    );
    expect(f.prisma.researchScenario.findMany).toHaveBeenCalledWith({
      where: { packageId: PACKAGE_ID },
      orderBy: { id: 'asc' },
    });
    expect(f.prisma.loHang.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ dataLabel: 'synthetic' }) as unknown,
      }),
    );
  });

  it('keeps rejected source inputs visible with their real admission reason', async () => {
    const rows = await fixture('HYB_MEDIUM_DRY_R4').service.listScenarios();
    expect(rows[0].admission).toMatchObject({
      status: 'REJECTED',
      reason: 'conservative gross precheck failed',
    });
    expect(rows[0].shipments).toHaveLength(21);
  });

  it('returns the existing empty-array contract when nothing has been imported', async () => {
    const f = fixture();
    f.prisma.researchScenario.findMany.mockResolvedValue([]);
    expect(await f.service.listScenarios()).toEqual([]);
  });

  it.each([
    'manifest',
    'snapshot',
    'bindings',
    'duplicate',
    'missingLot',
    'realLot',
    'changedLot',
    'realTrip',
    'changedTrip',
    'unknownId',
  ])(
    'rejects %s without relabeling invalid data as synthetic',
    async (kind) => {
      const f = fixture();
      const firstId = f.lots[0].referenceCode;
      switch (kind) {
        case 'manifest':
          f.record.manifestSha256 = '0'.repeat(64);
          break;
        case 'snapshot':
          f.record.sourceSnapshot.input.data_status = 'real';
          break;
        case 'bindings':
          delete f.record.uuidBindings.shipments[firstId];
          break;
        case 'duplicate':
          f.record.uuidBindings.shipments[f.lots[1].referenceCode] =
            f.lots[0].id;
          break;
        case 'missingLot':
          f.lots.pop();
          break;
        case 'realLot':
          f.lots[0].dataLabel = 'real';
          break;
        case 'changedLot':
          f.lots[0].containers20ft++;
          break;
        case 'realTrip':
          f.trips[0].dataLabel = 'real';
          break;
        case 'changedTrip':
          f.trips[0].capacityTeu++;
          break;
        case 'unknownId':
          f.record.id = 'UNAPPROVED_SCENARIO';
          break;
      }
      await expect(f.service.listScenarios()).rejects.toBeInstanceOf(
        ConflictException,
      );
    },
  );
});
