import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { DataLabel } from '../../generated/prisma/enums';
import { CreateShipmentDto } from './create-shipment.dto';
import { ListShipmentsQueryDto } from './list-shipments-query.dto';

const validShipment = {
  referenceCode: '  EXPORT-001  ',
  originNodeId: '10000000-0000-4000-8000-000000000001',
  destinationNodeId: '10000000-0000-4000-8000-000000000002',
  containers20ft: 2,
  containers40ft: 3,
  readyAt: '2026-12-01T08:00:00+07:00',
  cutoffAt: '2026-12-02T18:00:00+07:00',
  dataLabel: DataLabel.synthetic,
  sourceName: '  shipments-test  ',
};

describe('Shipment DTO validation', () => {
  it('accepts valid integer quantities and zoned timestamps', async () => {
    const dto = plainToInstance(CreateShipmentDto, validShipment);
    expect(await validate(dto)).toHaveLength(0);
    expect(dto.referenceCode).toBe('EXPORT-001');
    expect(dto.sourceName).toBe('shipments-test');
  });

  it.each([
    ['containers20ft', -1],
    ['containers20ft', 1.5],
    ['containers20ft', 2_147_483_648],
    ['containers40ft', -1],
    ['containers40ft', 1.5],
    ['containers40ft', 2_147_483_648],
    ['originNodeId', 'bad-uuid'],
    ['destinationNodeId', 'bad-uuid'],
    ['dataLabel', 'demo'],
    ['readyAt', '2026-12-01T08:00:00'],
    ['cutoffAt', 'invalid-date'],
  ])('rejects invalid %s value (%s)', async (field, value) => {
    const errors = await validate(
      plainToInstance(CreateShipmentDto, {
        ...validShipment,
        [field]: value,
      }),
    );
    expect(errors.some((error) => error.property === field)).toBe(true);
  });

  it('allows a null optional reference code', async () => {
    const dto = plainToInstance(CreateShipmentDto, {
      ...validShipment,
      referenceCode: null,
      sourceUrl: null,
      sourceRetrievedAt: null,
    });
    expect(await validate(dto)).toHaveLength(0);
  });

  it('transforms and validates shipment list filters', async () => {
    const dto = plainToInstance(ListShipmentsQueryDto, {
      page: '3',
      limit: '50',
      originNodeId: validShipment.originNodeId,
      destinationNodeId: validShipment.destinationNodeId,
      dataLabel: DataLabel.synthetic,
    });
    expect(await validate(dto)).toHaveLength(0);
    expect(dto.page).toBe(3);
    expect(dto.limit).toBe(50);
  });
});
