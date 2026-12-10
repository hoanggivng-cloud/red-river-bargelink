import { readFile } from 'node:fs/promises';
import path from 'node:path';
import {
  parseResearchRoutesCsv,
  parseSourceInventoryCsv,
} from './tv2-research-parser';

const ROOT = path.resolve(__dirname, '../../../../');
const INVENTORY_PATH = path.join(
  ROOT,
  'data/research/tv2-source-inventory-v1-2026-12-11/source_inventory.csv',
);

describe('TV2 source inventory and research route parser', () => {
  it('parses the eight pinned inventory datasets and both route snapshots', async () => {
    const inventoryCsv = await readFile(INVENTORY_PATH, 'utf8');
    const inventory = await parseSourceInventoryCsv(inventoryCsv);
    expect(inventory.rejected).toEqual([]);
    expect(inventory.records).toHaveLength(8);

    for (const [key, expectedCount] of [
      ['routes.road-final', 16],
      ['routes.road-legal-hict', 8],
    ] as const) {
      const item = inventory.records.find(
        (record) => record.datasetKey === key,
      );
      expect(item).toBeDefined();
      const csv = await readFile(path.join(ROOT, item!.artifactPath), 'utf8');
      const parsed = await parseResearchRoutesCsv(csv, item!);
      expect(parsed.rejected).toEqual([]);
      expect(parsed.records).toHaveLength(expectedCount);
      expect(
        parsed.records.every((route) => route.verificationStatus === 'PENDING'),
      ).toBe(true);
      expect(parsed.records.every((route) => !route.logisticsReady)).toBe(true);
    }
  });

  it('rejects inventory rows with malformed hashes', async () => {
    const inventoryCsv = (await readFile(INVENTORY_PATH, 'utf8')).replace(
      '35a0321d17cef2c372959737909d05e77c4fd283365cb042ae8f314336c8c1aa',
      'bad-hash',
    );
    const parsed = await parseSourceInventoryCsv(inventoryCsv);
    expect(parsed.records).toHaveLength(7);
    expect(parsed.rejected[0]).toMatchObject({
      rowNumber: 2,
      recordId: 'locations.data18c',
      reason: 'Artifact and manifest hashes must be full SHA-256 values',
    });
  });

  it('rejects a route candidate promoted to verified in the source payload', async () => {
    const inventory = await parseSourceInventoryCsv(
      await readFile(INVENTORY_PATH, 'utf8'),
    );
    const routeDataset = inventory.records.find(
      (item) => item.datasetKey === 'routes.road-final',
    )!;
    const source = await readFile(
      path.join(ROOT, routeDataset.artifactPath),
      'utf8',
    );
    const parsed = await parseResearchRoutesCsv(
      source.replace(
        'PENDING,NEEDS_VERIFICATION,false',
        'VERIFIED,NEEDS_VERIFICATION,false',
      ),
      routeDataset,
    );
    expect(parsed.records).toHaveLength(15);
    expect(parsed.rejected[0]).toMatchObject({
      recordId: 'ROAD_KCN001_ICD001_GATE',
      reason:
        'TV2 route candidate is not in the expected unverified research state',
    });
  });
});
