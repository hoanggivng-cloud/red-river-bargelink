import { BadRequestException } from '@nestjs/common';
import ExcelJS from 'exceljs';

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
export const MAX_SHEET_ROWS = 5_000;
export const MAX_TOTAL_ROWS = 20_000;
export const MAX_SHEETS = 4;
const MAX_COLUMNS = 14;
const MAX_UNCOMPRESSED_BYTES = 32 * 1024 * 1024;
const MAX_ZIP_ENTRIES = 2_000;

export type SheetName = 'Locations' | 'Routes' | 'Tariffs' | 'Shipments';
export type ImportedRow = {
  sheet: SheetName;
  row: number;
  values: Record<string, unknown>;
};

export const HEADERS: Record<SheetName, string[]> = {
  Locations: [
    'code',
    'name',
    'nodeType',
    'province',
    'address',
    'longitude',
    'latitude',
    'isActive',
    'dataLabel',
    'sourceName',
    'sourceUrl',
    'sourceRetrievedAt',
  ],
  Routes: [
    'code',
    'originCode',
    'destinationCode',
    'mode',
    'distanceKm',
    'durationHours',
    'dataLabel',
    'sourceName',
    'sourceUrl',
    'sourceRetrievedAt',
  ],
  Tariffs: [
    'code',
    'name',
    'mode',
    'feeKind',
    'basis',
    'amountVnd',
    'routeCode',
    'validFrom',
    'validTo',
    'dataLabel',
    'sourceName',
    'sourceUrl',
    'sourceRetrievedAt',
  ],
  Shipments: [
    'referenceCode',
    'originCode',
    'destinationCode',
    'containers20ft',
    'containers40ft',
    'readyAt',
    'cutoffAt',
    'dataLabel',
    'sourceName',
    'sourceUrl',
    'sourceRetrievedAt',
  ],
};

function fail(message: string): never {
  throw new BadRequestException(message);
}

export function inspectXlsxArchive(buffer: Buffer): void {
  if (buffer.length < 22 || buffer.length > MAX_UPLOAD_BYTES)
    fail('XLSX file is empty, invalid, or exceeds 5 MiB.');
  let eocd = -1;
  const lower = Math.max(0, buffer.length - 65_557);
  for (let i = buffer.length - 22; i >= lower; i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) fail('Invalid XLSX archive.');
  const disk = buffer.readUInt16LE(eocd + 4);
  const centralDisk = buffer.readUInt16LE(eocd + 6);
  const entryCount = buffer.readUInt16LE(eocd + 10);
  const centralSize = buffer.readUInt32LE(eocd + 12);
  let offset = buffer.readUInt32LE(eocd + 16);
  if (
    disk ||
    centralDisk ||
    entryCount === 0xffff ||
    centralSize === 0xffffffff ||
    offset === 0xffffffff
  )
    fail('Unsupported XLSX archive structure.');
  if (entryCount > MAX_ZIP_ENTRIES || offset + centralSize > eocd)
    fail('XLSX archive has too many entries or is malformed.');
  let total = 0;
  let hasContentTypes = false;
  let hasWorkbook = false;
  for (let i = 0; i < entryCount; i++) {
    if (
      offset + 46 > buffer.length ||
      buffer.readUInt32LE(offset) !== 0x02014b50
    )
      fail('Malformed XLSX archive directory.');
    const compressed = buffer.readUInt32LE(offset + 20);
    const uncompressed = buffer.readUInt32LE(offset + 24);
    const nameLength = buffer.readUInt16LE(offset + 28);
    const extraLength = buffer.readUInt16LE(offset + 30);
    const commentLength = buffer.readUInt16LE(offset + 32);
    const name = buffer.toString('utf8', offset + 46, offset + 46 + nameLength);
    if (name.includes('..') || name.startsWith('/') || name.includes('\\'))
      fail('Unsafe path in XLSX archive.');
    if (/^(xl\/(externalLinks|vbaProject|activeX)|customXml\/)/i.test(name))
      fail(
        'XLSX files with macros, external links, or embedded active content are not accepted.',
      );
    if (name === '[Content_Types].xml') hasContentTypes = true;
    if (name === 'xl/workbook.xml') hasWorkbook = true;
    total += uncompressed;
    if (
      total > MAX_UNCOMPRESSED_BYTES ||
      (compressed > 0 && uncompressed / compressed > 200)
    )
      fail('XLSX archive expands beyond the permitted size.');
    offset += 46 + nameLength + extraLength + commentLength;
  }
  if (!hasContentTypes || !hasWorkbook)
    fail('Uploaded file is not a valid XLSX workbook.');
}

function scalar(cell: ExcelJS.Cell): unknown {
  const value = cell.value;
  if (value === null || value === undefined) return null;
  if (typeof value === 'object') {
    if ('formula' in value || 'sharedFormula' in value)
      fail('Formula cells are not accepted.');
    if ('hyperlink' in value) fail('Hyperlink cells are not accepted.');
    fail('Only plain text, numeric, and boolean cells are accepted.');
  }
  if (typeof value === 'string')
    return value.trim() === '' ? null : value.trim();
  return value;
}

export async function readWorkbook(buffer: Buffer): Promise<ImportedRow[]> {
  inspectXlsxArchive(buffer);
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(
      buffer as unknown as Parameters<typeof workbook.xlsx.load>[0],
      { ignoreNodes: ['extLst'] },
    );
  } catch {
    fail('Unable to read XLSX workbook.');
  }
  if (workbook.worksheets.length > MAX_SHEETS)
    fail('Workbook cannot contain more than four sheets.');
  const allowed = Object.keys(HEADERS);
  const seen = new Set<string>();
  const output: ImportedRow[] = [];
  let total = 0;
  for (const worksheet of workbook.worksheets) {
    if (!allowed.includes(worksheet.name))
      fail(`Unknown sheet "${worksheet.name}".`);
    if (seen.has(worksheet.name)) fail(`Duplicate sheet "${worksheet.name}".`);
    seen.add(worksheet.name);
    const sheet = worksheet.name as SheetName;
    if (worksheet.state !== 'visible')
      fail(`Hidden sheet ${sheet} is not accepted.`);
    if (worksheet.columnCount > MAX_COLUMNS)
      fail(`Sheet ${sheet} has too many columns.`);
    const headers: string[] = [];
    worksheet.getRow(1).eachCell({ includeEmpty: true }, (cell, col) => {
      headers[col - 1] = ((value) =>
        typeof value === 'string'
          ? value.trim()
          : typeof value === 'number'
            ? String(value)
            : '')(scalar(cell));
    });
    const expected = HEADERS[sheet];
    if (
      headers.length !== expected.length ||
      new Set(headers).size !== headers.length ||
      expected.some((name, i) => headers[i] !== name)
    ) {
      fail(
        `Sheet ${sheet} headers must exactly match: ${expected.join(', ')}.`,
      );
    }
    let sheetDataRows = 0;
    worksheet.eachRow((row, rowNumber) => {
      if (rowNumber === 1) return;
      const values: Record<string, unknown> = {};
      let nonEmpty = false;
      for (let col = 1; col <= expected.length; col++) {
        const value = scalar(row.getCell(col));
        values[expected[col - 1]] = value;
        if (value !== null) nonEmpty = true;
      }
      if (nonEmpty) {
        sheetDataRows++;
        if (sheetDataRows > MAX_SHEET_ROWS)
          fail(`Sheet ${sheet} exceeds 5,000 data rows.`);
        output.push({ sheet, row: rowNumber, values });
      }
    });
    total += sheetDataRows;
  }
  if (total > MAX_TOTAL_ROWS) fail('Workbook exceeds 20,000 data rows.');
  if (output.length === 0) fail('Workbook must contain at least one data row.');
  return output;
}
