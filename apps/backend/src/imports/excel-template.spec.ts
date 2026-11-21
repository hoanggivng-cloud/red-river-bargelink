import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import ExcelJS from 'exceljs';
import { HEADERS, SheetName } from './excel-reader';

describe('versioned Excel import template', () => {
  it('uses the importer sheet names and exact headers without sample records', async () => {
    const templatePath = resolve(
      __dirname,
      '../../../../docs/templates/excel-import-v1.xlsx',
    );
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(
      (await readFile(templatePath)) as unknown as Parameters<
        typeof workbook.xlsx.load
      >[0],
    );

    expect(workbook.worksheets.map((sheet) => sheet.name).sort()).toEqual(
      Object.keys(HEADERS).sort(),
    );
    for (const worksheet of workbook.worksheets) {
      const sheet = worksheet.name as SheetName;
      const actualHeaders: unknown[] = [];
      worksheet
        .getRow(1)
        .eachCell({ includeEmpty: true }, (cell, columnNumber) => {
          actualHeaders[columnNumber - 1] = cell.value;
        });
      expect(actualHeaders).toEqual(HEADERS[sheet]);

      let containsSampleData = false;
      worksheet.eachRow({ includeEmpty: true }, (row, rowNumber) => {
        if (rowNumber === 1) return;
        row.eachCell({ includeEmpty: true }, (cell) => {
          if (cell.value !== null && cell.value !== undefined)
            containsSampleData = true;
        });
      });
      expect(containsSampleData).toBe(false);
    }
  });
});
