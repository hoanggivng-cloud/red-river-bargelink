import { DataLabel, TransportMode } from '../generated/prisma/enums';
import { CreateRouteDto } from './dto/create-route.dto';
import { ListRoutesQueryDto } from './dto/list-routes-query.dto';
import { UpdateRouteDto } from './dto/update-route.dto';
import { RoutesController } from './routes.controller';
import { RoutesService } from './routes.service';

describe('RoutesController', () => {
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
    controller = new RoutesController(service as unknown as RoutesService);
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
    await controller.create(input);
    expect(service.create).toHaveBeenCalledWith(input);
  });

  it('delegates partial update', async () => {
    const input = { mode: TransportMode.road } as UpdateRouteDto;
    await controller.update('route-id', input);
    expect(service.update).toHaveBeenCalledWith('route-id', input);
  });

  it('delegates deletion', async () => {
    await controller.remove('route-id');
    expect(service.remove).toHaveBeenCalledWith('route-id');
  });
});
