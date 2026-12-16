import type { BusinessWriteAuditService } from '../auth/business-write-audit.service';
import type { AuthRequest } from '../auth/auth.types';
import { DataLabel } from '../generated/prisma/enums';
import { CreateShipmentDto } from './dto/create-shipment.dto';
import { ListShipmentsQueryDto } from './dto/list-shipments-query.dto';
import { UpdateShipmentDto } from './dto/update-shipment.dto';
import { ShipmentsController } from './shipments.controller';
import { ShipmentsService } from './shipments.service';

describe('ShipmentsController', () => {
  // Controller writes always go through the audited transaction runner.
  const tx = { marker: 'transaction-client' };
  const request = {
    auth: { userId: 'u', sessionId: 's', tokenHash: 'h' },
  } as unknown as AuthRequest;
  const audit = {
    run: jest.fn(
      (
        _context: unknown,
        _spec: unknown,
        work: (db: unknown) => Promise<unknown>,
        describe: (r: unknown) => unknown,
      ) =>
        Promise.resolve(work(tx)).then((r) => {
          describe(r ?? { id: 'created-id' });
          return r;
        }),
    ),
  };
  let controller: ShipmentsController;
  let service: {
    findAll: jest.Mock;
    findOne: jest.Mock;
    create: jest.Mock;
    update: jest.Mock;
    remove: jest.Mock;
  };

  beforeEach(() => {
    service = {
      findAll: jest.fn(),
      findOne: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      remove: jest.fn(),
    };
    controller = new ShipmentsController(
      service as unknown as ShipmentsService,
      audit as unknown as BusinessWriteAuditService,
    );
  });

  it('delegates list filters', async () => {
    const query = Object.assign(new ListShipmentsQueryDto(), {
      page: 2,
      limit: 5,
      dataLabel: DataLabel.synthetic,
    });
    await controller.findAll(query);
    expect(service.findAll).toHaveBeenCalledWith(query);
  });

  it('delegates get, create, update and delete', async () => {
    const input = { referenceCode: 'SHIP-1' } as CreateShipmentDto;
    const patch = { containers20ft: 3 } as UpdateShipmentDto;
    await controller.findOne('shipment-id');
    await controller.create(request, input);
    await controller.update(request, 'shipment-id', patch);
    await controller.remove(request, 'shipment-id');
    expect(service.findOne).toHaveBeenCalledWith('shipment-id');
    expect(service.create).toHaveBeenCalledWith(input, tx);
    expect(service.update).toHaveBeenCalledWith('shipment-id', patch, tx);
    expect(service.remove).toHaveBeenCalledWith('shipment-id', tx);
  });

  it('runs every write through the audited transaction with shipment:write', async () => {
    audit.run.mockClear();
    service.create.mockResolvedValue({ id: 'created-id' });
    await controller.create(request, {} as never);
    await controller.update(request, 'id-1', { code: 'X' } as never);
    await controller.remove(request, 'id-1');
    expect(audit.run.mock.calls.map((c) => [c[0], c[1]])).toEqual([
      [
        request.auth,
        {
          permission: 'shipment:write',
          action: 'shipment.create',
          resourceType: 'shipment',
        },
      ],
      [
        request.auth,
        {
          permission: 'shipment:write',
          action: 'shipment.update',
          resourceType: 'shipment',
        },
      ],
      [
        request.auth,
        {
          permission: 'shipment:write',
          action: 'shipment.delete',
          resourceType: 'shipment',
        },
      ],
    ]);
  });
});
