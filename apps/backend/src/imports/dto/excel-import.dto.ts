import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional } from 'class-validator';

const normalizeDryRun = (value: unknown): unknown => {
  if (value === undefined || value === false || value === 'false') return false;
  if (value === true || value === 'true') return true;
  return value;
};

export class ExcelImportOptionsDto {
  @ApiPropertyOptional({
    default: false,
    description: 'Validate without writing to the database.',
  })
  @IsOptional()
  @Transform(({ value }) => normalizeDryRun(value))
  @IsBoolean()
  dryRun = false;
}
