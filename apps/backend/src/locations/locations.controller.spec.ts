import { DataLabel, NodeType } from '../generated/prisma/enums';
import { CreateLocationDto } from './dto/create-location.dto';
import { ListLocationsQueryDto } from './dto/list-locations-query.dto';
import { UpdateLocationDto } from './dto/update-location.dto';
import { LocationsController } from './locations.controller';
import { LocationsService } from './locations.service';

describe('LocationsController', () => {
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
    await controller.create(input);
    expect(service.create).toHaveBeenCalledWith(input);
  });

  it('delegates partial updates', async () => {
    const input = { name: 'Updated' } as UpdateLocationDto;
    await controller.update('location-id', input);
    expect(service.update).toHaveBeenCalledWith('location-id', input);
  });

  it('delegates hard deletion', async () => {
    await controller.remove('location-id');
    expect(service.remove).toHaveBeenCalledWith('location-id');
  });
});
