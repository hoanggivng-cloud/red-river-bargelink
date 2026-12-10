import { PrismaService } from '../prisma/prisma.service';
import { Tv2ResearchService } from './tv2-research.service';

describe('Tv2ResearchService', () => {
  const prisma = {
    tv2SourceInventory: { findMany: jest.fn() },
    tv2ResearchRoute: { findMany: jest.fn() },
  };
  let service: Tv2ResearchService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new Tv2ResearchService(prisma as unknown as PrismaService);
  });

  it('lists source inventory in stable category and key order', async () => {
    prisma.tv2SourceInventory.findMany.mockResolvedValueOnce([
      { datasetKey: 'locations.data18c' },
    ]);
    await expect(service.listSourceInventory()).resolves.toEqual([
      { datasetKey: 'locations.data18c' },
    ]);
    expect(prisma.tv2SourceInventory.findMany).toHaveBeenCalledWith({
      orderBy: [{ category: 'asc' }, { datasetKey: 'asc' }],
    });
  });

  it('lists route research records separately from the operational route model', async () => {
    prisma.tv2ResearchRoute.findMany.mockResolvedValueOnce([
      { recordId: 'ROAD_KCN001_PORT001_GATE', verificationStatus: 'PENDING' },
    ]);
    await expect(service.listResearchRoutes()).resolves.toEqual([
      { recordId: 'ROAD_KCN001_PORT001_GATE', verificationStatus: 'PENDING' },
    ]);
    expect(prisma.tv2ResearchRoute.findMany).toHaveBeenCalledWith({
      orderBy: [{ datasetKey: 'asc' }, { recordId: 'asc' }],
    });
  });

  it('propagates repository errors to NestJS error handling', async () => {
    prisma.tv2ResearchRoute.findMany.mockRejectedValueOnce(
      new Error('database unavailable'),
    );
    await expect(service.listResearchRoutes()).rejects.toThrow(
      'database unavailable',
    );
  });
});
