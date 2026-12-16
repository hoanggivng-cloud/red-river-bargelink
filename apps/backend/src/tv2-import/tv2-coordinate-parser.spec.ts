import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { parseTv2CoordinateCsv } from './tv2-coordinate-parser';

const CSV_PATH = path.resolve(
  __dirname,
  '../../../../data/research/node-coordinate-review-v1-2026-12-10/coordinate_decisions.csv',
);

describe('TV2 coordinate source parser', () => {
  it('parses the pinned source records without promoting research status', async () => {
    const csv = await readFile(CSV_PATH, 'utf8');
    const result = await parseTv2CoordinateCsv(csv);

    expect(result.rejected).toEqual([]);
    expect(result.records).toHaveLength(12);
    expect(result.records.map((record) => record.sourceId)).toContain(
      'PORT001_BERTH',
    );
    expect(
      result.records.every((record) => record.verificationStatus === 'PENDING'),
    ).toBe(true);
    expect(
      result.records.every(
        (record) => !record.fieldVerified && !record.logisticsReady,
      ),
    ).toBe(true);
  });

  it('rejects a coordinate outside WGS84 and reports its source row', async () => {
    const csv = (await readFile(CSV_PATH, 'utf8')).replace(
      '21.154216',
      '91.154216',
    );
    const result = await parseTv2CoordinateCsv(csv);

    expect(result.records).toHaveLength(11);
    expect(result.rejected).toEqual([
      expect.objectContaining({
        rowNumber: 2,
        sourceId: 'KCN001',
        reason: 'Latitude is outside WGS84 bounds',
      }),
    ]);
  });

  it('refuses a source row that attempts to promote verification', async () => {
    const csv = (await readFile(CSV_PATH, 'utf8')).replace(
      'PENDING,false,false,NOT_APPLIED',
      'VERIFIED,true,true,NOT_APPLIED',
    );
    const result = await parseTv2CoordinateCsv(csv);

    expect(result.records).toHaveLength(11);
    expect(result.rejected[0]).toMatchObject({
      sourceId: 'KCN001',
      reason:
        'TV2 candidate verification state cannot be promoted during import',
    });
  });
});
