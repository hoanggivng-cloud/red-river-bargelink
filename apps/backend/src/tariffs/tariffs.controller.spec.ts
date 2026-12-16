import type { BusinessWriteAuditService } from '../auth/business-write-audit.service';
import type { AuthRequest } from '../auth/auth.types';
import {
  DataLabel,
  FeeBasis,
  FeeKind,
  TransportMode,
} from '../generated/prisma/enums';
import { CreateTariffDto } from './dto/create-tariff.dto';
import { ListTariffsQueryDto } from './dto/list-tariffs-query.dto';
import { UpdateTariffDto } from './dto/update-tariff.dto';
import { TariffsController } from './tariffs.controller';
import { TariffsService } from './tariffs.service';

describe('TariffsController', () => {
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
  let controller: TariffsController;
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
    controller = new TariffsController(
      service as unknown as TariffsService,
      audit as unknown as BusinessWriteAuditService,
    );
  });

  it('delegates list filters and valid-at date', async () => {
    const query = Object.assign(new ListTariffsQueryDto(), {
      page: 2,
      limit: 5,
      mode: TransportMode.waterway,
      feeKind: FeeKind.linehaul,
      basis: FeeBasis.per_teu,
      dataLabel: DataLabel.synthetic,
      validAt: '2026-01-01T00:00:00.000Z',
    });
    await controller.findAll(query);
    expect(service.findAll).toHaveBeenCalledWith(query);
  });

  it('delegates get, create, update and delete', async () => {
    const input = { amountVnd: '1000' } as CreateTariffDto;
    const patch = { amountVnd: '1500' } as UpdateTariffDto;
    await controller.findOne('tariff-id');
    await controller.create(request, input);
    await controller.update(request, 'tariff-id', patch);
    await controller.remove(request, 'tariff-id');
    expect(service.findOne).toHaveBeenCalledWith('tariff-id');
    expect(service.create).toHaveBeenCalledWith(input, tx);
    expect(service.update).toHaveBeenCalledWith('tariff-id', patch, tx);
    expect(service.remove).toHaveBeenCalledWith('tariff-id', tx);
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
          action: 'tariff.create',
          resourceType: 'tariff',
        },
      ],
      [
        request.auth,
        {
          permission: 'catalog:write',
          action: 'tariff.update',
          resourceType: 'tariff',
        },
      ],
      [
        request.auth,
        {
          permission: 'catalog:write',
          action: 'tariff.delete',
          resourceType: 'tariff',
        },
      ],
    ]);
  });
});
