import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { DataLabel, TransportMode } from '../../generated/prisma/enums';
import { CreateRouteDto } from './create-route.dto';
import { ListRoutesQueryDto } from './list-routes-query.dto';

const validRoute = {
  code: '  ROAD-TEST  ',
  originNodeId: '10000000-0000-4000-8000-000000000001',
  destinationNodeId: '10000000-0000-4000-8000-000000000002',
  mode: TransportMode.road,
  distanceKm: 12.5,
  durationHours: 0.25,
  dataLabel: DataLabel.synthetic,
  sourceName: '  routes-test  ',
};

describe('Routes DTO validation', () => {
  it('accepts valid fields and trims text values', async () => {
    const dto = plainToInstance(CreateRouteDto, validRoute);
    expect(await validate(dto)).toHaveLength(0);
    expect(dto.code).toBe('ROAD-TEST');
    expect(dto.sourceName).toBe('routes-test');
  });

  it.each([
    ['distanceKm', -0.01],
    ['distanceKm', 100_000_000],
    ['distanceKm', 1.234],
    ['durationHours', 0],
    ['durationHours', -1],
    ['durationHours', 1_000_000],
    ['durationHours', 1.234],
  ])('rejects invalid %s value (%s)', async (field, value) => {
    const errors = await validate(
      plainToInstance(CreateRouteDto, { ...validRoute, [field]: value }),
    );
    expect(errors.some((error) => error.property === field)).toBe(true);
  });

  it('rejects malformed endpoint UUIDs and unsupported enum values', async () => {
    const errors = await validate(
      plainToInstance(CreateRouteDto, {
        ...validRoute,
        originNodeId: 'not-a-uuid',
        mode: 'rail',
      }),
    );
    expect(errors.map((error) => error.property)).toEqual(
      expect.arrayContaining(['originNodeId', 'mode']),
    );
  });

  it('transforms and validates route list query filters', async () => {
    const dto = plainToInstance(ListRoutesQueryDto, {
      page: '2',
      limit: '25',
      mode: TransportMode.waterway,
      dataLabel: DataLabel.estimated,
      originNodeId: validRoute.originNodeId,
    });
    expect(await validate(dto)).toHaveLength(0);
    expect(dto.page).toBe(2);
    expect(dto.limit).toBe(25);
  });

  it('rejects invalid route list filters and pagination', async () => {
    const dto = plainToInstance(ListRoutesQueryDto, {
      page: '0',
      limit: '101',
      mode: 'rail',
      destinationNodeId: 'bad-id',
    });
    const errors = await validate(dto);
    expect(errors.map((error) => error.property)).toEqual(
      expect.arrayContaining(['page', 'limit', 'mode', 'destinationNodeId']),
    );
  });
});
