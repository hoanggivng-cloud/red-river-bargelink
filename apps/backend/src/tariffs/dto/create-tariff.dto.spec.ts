import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import {
  DataLabel,
  FeeBasis,
  FeeKind,
  TransportMode,
} from '../../generated/prisma/enums';
import { CreateTariffDto } from './create-tariff.dto';
import { ListTariffsQueryDto } from './list-tariffs-query.dto';

const validTariff = {
  code: '  LINEHAUL  ',
  name: '  Linehaul fee  ',
  mode: TransportMode.road,
  feeKind: FeeKind.linehaul,
  basis: FeeBasis.per_teu,
  amountVnd: '9007199254740993',
  routeId: '30000000-0000-4000-8000-000000000001',
  validFrom: '2026-01-01T00:00:00.000Z',
  validTo: '2026-02-01T00:00:00.000Z',
  dataLabel: DataLabel.synthetic,
  sourceName: '  tariff-test  ',
};

describe('Tariff DTO validation', () => {
  it('accepts valid fields and preserves the exact VND string', async () => {
    const dto = plainToInstance(CreateTariffDto, validTariff);
    expect(await validate(dto)).toHaveLength(0);
    expect(dto.amountVnd).toBe('9007199254740993');
    expect(dto.code).toBe('LINEHAUL');
    expect(dto.sourceName).toBe('tariff-test');
  });

  it.each([
    ['amountVnd', 1000],
    ['amountVnd', ''],
    ['amountVnd', '-1'],
    ['amountVnd', '12.5'],
    ['amountVnd', '1000000000000000000'],
    ['feeKind', 'misc'],
    ['basis', 'per_kilometer'],
    ['mode', 'rail'],
    ['dataLabel', 'demo'],
  ])('rejects invalid %s (%s)', async (field, value) => {
    const errors = await validate(
      plainToInstance(CreateTariffDto, { ...validTariff, [field]: value }),
    );
    expect(errors.some((error) => error.property === field)).toBe(true);
  });

  it('rejects malformed route UUIDs and timestamps without a timezone', async () => {
    const dto = plainToInstance(CreateTariffDto, {
      ...validTariff,
      routeId: 'invalid',
      validFrom: '2026-01-01T00:00:00',
    });
    const errors = await validate(dto);
    expect(errors.map((error) => error.property)).toEqual(
      expect.arrayContaining(['routeId', 'validFrom']),
    );
  });

  it('accepts null optional route and open-ended validTo', async () => {
    const dto = plainToInstance(CreateTariffDto, {
      ...validTariff,
      routeId: null,
      validTo: null,
    });
    expect(await validate(dto)).toHaveLength(0);
  });

  it('transforms and validates list pagination and filters', async () => {
    const dto = plainToInstance(ListTariffsQueryDto, {
      page: '2',
      limit: '25',
      mode: TransportMode.waterway,
      feeKind: FeeKind.fixed_trip,
      basis: FeeBasis.per_trip,
      routeId: validTariff.routeId,
      validAt: '2026-01-15T12:00:00+07:00',
    });
    expect(await validate(dto)).toHaveLength(0);
    expect(dto.page).toBe(2);
    expect(dto.limit).toBe(25);
  });
});
