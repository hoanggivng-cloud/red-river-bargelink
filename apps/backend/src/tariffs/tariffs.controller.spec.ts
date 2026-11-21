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
    controller = new TariffsController(service as unknown as TariffsService);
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
    await controller.create(input);
    await controller.update('tariff-id', patch);
    await controller.remove('tariff-id');
    expect(service.findOne).toHaveBeenCalledWith('tariff-id');
    expect(service.create).toHaveBeenCalledWith(input);
    expect(service.update).toHaveBeenCalledWith('tariff-id', patch);
    expect(service.remove).toHaveBeenCalledWith('tariff-id');
  });
});
