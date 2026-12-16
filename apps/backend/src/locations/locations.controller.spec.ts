import type { BusinessWriteAuditService } from '../auth/business-write-audit.service';
import type { AuthRequest } from '../auth/auth.types';
import { DataLabel, NodeType } from '../generated/prisma/enums';
import { CreateLocationDto } from './dto/create-location.dto';
import { ListLocationsQueryDto } from './dto/list-locations-query.dto';
import { UpdateLocationDto } from './dto/update-location.dto';
import { LocationsController } from './locations.controller';
import { LocationsService } from './locations.service';

describe('LocationsController', () => {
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
  let controller: LocationsController;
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
    controller = new LocationsController(
      service as unknown as LocationsService,
      audit as unknown as BusinessWriteAuditService,
    );
  });

  it('delegates list filters and pagination', async () => {
    const query = Object.assign(new ListLocationsQueryDto(), {
      page: 2,
      limit: 5,
      q: 'icd',
      nodeType: NodeType.icd,
    });
    await controller.findAll(query);
    expect(service.findAll).toHaveBeenCalledWith(query);
  });

  it('delegates detail reads', async () => {
    await controller.findOne('location-id');
    expect(service.findOne).toHaveBeenCalledWith('location-id');
  });

  it('delegates create with the validated payload', async () => {
    const input = {
      code: 'ICD-1',
      name: 'ICD 1',
      nodeType: NodeType.icd,
      longitude: 106,
      latitude: 21,
      dataLabel: DataLabel.synthetic,
      sourceName: 'test',
    } as CreateLocationDto;
    await controller.create(request, input);
    expect(service.create).toHaveBeenCalledWith(input, tx);
  });

  it('delegates partial updates', async () => {
    const input = { name: 'Updated' } as UpdateLocationDto;
    await controller.update(request, 'location-id', input);
    expect(service.update).toHaveBeenCalledWith('location-id', input, tx);
  });

  it('delegates hard deletion', async () => {
    await controller.remove(request, 'location-id');
    expect(service.remove).toHaveBeenCalledWith('location-id', tx);
  });

  it('runs every write through the audited transaction with catalog:write', async () => {
    audit.run.mockClear();
    service.create.mockResolvedValue({ id: 'created-id' });
    await controller.create(request, {} as never);
    await controller.update(request, 'id-1', { code: 'X' });
    await controller.remove(request, 'id-1');
    expect(audit.run.mock.calls.map((c) => [c[0], c[1]])).toEqual([
      [
        request.auth,
        {
          permission: 'catalog:write',
          action: 'location.create',
          resourceType: 'location',
        },
      ],
      [
        request.auth,
        {
          permission: 'catalog:write',
          action: 'location.update',
          resourceType: 'location',
        },
      ],
      [
        request.auth,
        {
          permission: 'catalog:write',
          action: 'location.delete',
          resourceType: 'location',
        },
      ],
    ]);
  });
});
