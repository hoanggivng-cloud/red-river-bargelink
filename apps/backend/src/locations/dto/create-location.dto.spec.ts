import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { DataLabel, NodeType } from '../../generated/prisma/enums';
import { CreateLocationDto } from './create-location.dto';
import { ListLocationsQueryDto } from './list-locations-query.dto';

const validLocation = {
  code: '  ICD-TEST  ',
  name: '  Test ICD  ',
  nodeType: NodeType.icd,
  longitude: 106.1,
  latitude: 21.1,
  dataLabel: DataLabel.synthetic,
  sourceName: '  locations-test  ',
};

describe('Locations DTO validation', () => {
  it('accepts a valid location and trims text fields', async () => {
    const dto = plainToInstance(CreateLocationDto, validLocation);
    const errors = await validate(dto, {
      whitelist: true,
      forbidNonWhitelisted: true,
    });
    expect(errors).toHaveLength(0);
    expect(dto.code).toBe('ICD-TEST');
    expect(dto.name).toBe('Test ICD');
  });

  it.each([
    ['longitude', 180.01],
    ['longitude', -180.01],
    ['latitude', 90.01],
    ['latitude', -90.01],
  ])('rejects invalid %s coordinate (%s)', async (field, value) => {
    const errors = await validate(
      plainToInstance(CreateLocationDto, { ...validLocation, [field]: value }),
    );
    expect(errors.some((error) => error.property === field)).toBe(true);
  });

  it('rejects a non-finite or non-numeric coordinate', async () => {
    const errors = await validate(
      plainToInstance(CreateLocationDto, {
        ...validLocation,
        longitude: 'not-a-number',
      }),
    );
    expect(errors.some((error) => error.property === 'longitude')).toBe(true);
  });

  it('rejects an unsupported location type and unknown properties', async () => {
    const errors = await validate(
      plainToInstance(CreateLocationDto, {
        ...validLocation,
        nodeType: 'warehouse',
        unexpected: true,
      }),
      { whitelist: true, forbidNonWhitelisted: true },
    );
    expect(errors.some((error) => error.property === 'nodeType')).toBe(true);
    expect(errors.some((error) => error.property === 'unexpected')).toBe(true);
  });

  it('transforms and validates pagination query values', async () => {
    const dto = plainToInstance(ListLocationsQueryDto, {
      page: '3',
      limit: '25',
      nodeType: NodeType.seaport,
    });
    expect(await validate(dto)).toHaveLength(0);
    expect(dto.page).toBe(3);
    expect(dto.limit).toBe(25);
  });

  it('rejects invalid pagination and node type query values', async () => {
    const dto = plainToInstance(ListLocationsQueryDto, {
      page: '0',
      limit: '101',
      nodeType: 'warehouse',
    });
    const errors = await validate(dto);
    expect(errors.map((error) => error.property)).toEqual(
      expect.arrayContaining(['page', 'limit', 'nodeType']),
    );
  });
});
