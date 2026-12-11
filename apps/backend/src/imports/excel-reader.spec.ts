import ExcelJS from 'exceljs';
import { HEADERS, readWorkbook } from './excel-reader';

async function workbookBuffer(
  sheetName: keyof typeof HEADERS,
  rows: unknown[][] = [],
) {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet(sheetName);
  sheet.addRow(HEADERS[sheetName]);
  rows.forEach((row) => sheet.addRow(row));
  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}

describe('readWorkbook', () => {
  it('reads supported sheets and retains source row positions', async () => {
    const buffer = await workbookBuffer('Tariffs', [
      [
        'RATE-X',
        'Sample',
        'road',
        'linehaul',
        'per_teu',
        '125000000000000000',
        null,
        '2026-01-01T00:00:00Z',
        null,
        'synthetic',
        'fixture',
        null,
        null,
      ],
    ]);
    const rows = await readWorkbook(buffer);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ sheet: 'Tariffs', row: 2 });
    expect(rows[0].values.amountVnd).toBe('125000000000000000');
  });

  it('does not count formatted blank template rows against the data-row limit', async () => {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Shipments');
    sheet.addRow(HEADERS.Shipments);
    sheet.addRow([
      'REF-1',
      'ORIGIN',
      'DESTINATION',
      1,
      0,
      '2026-01-01T00:00:00Z',
      '2026-01-02T00:00:00Z',
      'synthetic',
      'fixture',
    ]);
    sheet.getRow(5_001).getCell(1).style = { numFmt: '@' };

    expect(sheet.rowCount).toBe(5_001);
    const rows = await readWorkbook(
      Buffer.from(await workbook.xlsx.writeBuffer()),
    );

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ sheet: 'Shipments', row: 2 });
  });

  it('still rejects more than 5,000 populated data rows', async () => {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Shipments');
    sheet.addRow(HEADERS.Shipments);
    for (let row = 1; row <= 5_001; row++) {
      sheet.addRow([`REF-${row}`]);
    }

    await expect(
      readWorkbook(Buffer.from(await workbook.xlsx.writeBuffer())),
    ).rejects.toThrow('Sheet Shipments exceeds 5,000 data rows.');
  });

  it('rejects header mismatches and unsupported sheets', async () => {
    const badHeader = await workbookBuffer('Locations');
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(badHeader as never);
    workbook.getWorksheet('Locations')!.getCell(1, 1).value = 'wrong';
    await expect(
      readWorkbook(Buffer.from(await workbook.xlsx.writeBuffer())),
    ).rejects.toThrow('headers must exactly match');

    const unknown = new ExcelJS.Workbook();
    unknown.addWorksheet('Other').addRow(['id']);
    await expect(
      readWorkbook(Buffer.from(await unknown.xlsx.writeBuffer())),
    ).rejects.toThrow('Unknown sheet');
  });

  it('rejects formula cells and malformed archives', async () => {
    const formula = new ExcelJS.Workbook();
    const sheet = formula.addWorksheet('Locations');
    sheet.addRow(HEADERS.Locations);
    sheet.addRow([
      'LOC',
      'Name',
      'icd',
      null,
      null,
      { formula: '1+1' },
      21,
      true,
      'synthetic',
      'fixture',
      null,
      null,
    ]);
    await expect(
      readWorkbook(Buffer.from(await formula.xlsx.writeBuffer())),
    ).rejects.toThrow('Formula cells');
    await expect(readWorkbook(Buffer.from('not a zip'))).rejects.toThrow(
      'XLSX file is empty, invalid, or exceeds 5 MiB',
    );
  });
});
