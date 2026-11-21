import { DataLabel } from '../generated/prisma/enums';
import { CreateShipmentDto } from './dto/create-shipment.dto';
import { ListShipmentsQueryDto } from './dto/list-shipments-query.dto';
import { UpdateShipmentDto } from './dto/update-shipment.dto';
import { ShipmentsController } from './shipments.controller';
import { ShipmentsService } from './shipments.service';

describe('ShipmentsController', () => {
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
    await controller.create(input);
    await controller.update('shipment-id', patch);
    await controller.remove('shipment-id');
    expect(service.findOne).toHaveBeenCalledWith('shipment-id');
    expect(service.create).toHaveBeenCalledWith(input);
    expect(service.update).toHaveBeenCalledWith('shipment-id', patch);
    expect(service.remove).toHaveBeenCalledWith('shipment-id');
  });
});
