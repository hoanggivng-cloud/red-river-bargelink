import type { BusinessWriteAuditService } from '../auth/business-write-audit.service';
import type { AuthRequest } from '../auth/auth.types';
import { DataLabel, TransportMode } from '../generated/prisma/enums';
import { CreateRouteDto } from './dto/create-route.dto';
import { ListRoutesQueryDto } from './dto/list-routes-query.dto';
import { UpdateRouteDto } from './dto/update-route.dto';
import { RoutesController } from './routes.controller';
import { RoutesService } from './routes.service';

describe('RoutesController', () => {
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
  let controller: RoutesController;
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
    controller = new RoutesController(
      service as unknown as RoutesService,
      audit as unknown as BusinessWriteAuditService,
    );
  });

  it('delegates list query filters', async () => {
    const query = Object.assign(new ListRoutesQueryDto(), {
      page: 2,
      limit: 5,
      mode: TransportMode.waterway,
      dataLabel: DataLabel.synthetic,
    });
    await controller.findAll(query);
    expect(service.findAll).toHaveBeenCalledWith(query);
  });

  it('delegates get by id', async () => {
    await controller.findOne('route-id');
    expect(service.findOne).toHaveBeenCalledWith('route-id');
  });

  it('delegates create', async () => {
    const input = { code: 'R1' } as CreateRouteDto;
    await controller.create(request, input);
    expect(service.create).toHaveBeenCalledWith(input, tx);
  });

  it('delegates partial update', async () => {
    const input = { mode: TransportMode.road } as UpdateRouteDto;
    await controller.update(request, 'route-id', input);
    expect(service.update).toHaveBeenCalledWith('route-id', input, tx);
  });

  it('delegates deletion', async () => {
    await controller.remove(request, 'route-id');
    expect(service.remove).toHaveBeenCalledWith('route-id', tx);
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
          action: 'route.create',
          resourceType: 'route',
        },
      ],
      [
        request.auth,
        {
          permission: 'catalog:write',
          action: 'route.update',
          resourceType: 'route',
        },
      ],
      [
        request.auth,
        {
          permission: 'catalog:write',
          action: 'route.delete',
          resourceType: 'route',
        },
      ],
    ]);
  });
});
