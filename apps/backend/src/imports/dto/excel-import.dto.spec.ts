import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ExcelImportOptionsDto } from './excel-import.dto';

describe('ExcelImportOptionsDto', () => {
  it('defaults to a real import and accepts only explicit boolean values', async () => {
    expect(plainToInstance(ExcelImportOptionsDto, {}).dryRun).toBe(false);
    expect(
      plainToInstance(ExcelImportOptionsDto, { dryRun: 'true' }).dryRun,
    ).toBe(true);
    expect(
      plainToInstance(ExcelImportOptionsDto, { dryRun: 'false' }).dryRun,
    ).toBe(false);
    const invalid = plainToInstance(ExcelImportOptionsDto, { dryRun: 'yes' });
    expect(await validate(invalid)).toEqual(
      expect.arrayContaining([expect.objectContaining({ property: 'dryRun' })]),
    );
  });
});
