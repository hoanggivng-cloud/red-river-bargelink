import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ListPlansQueryDto } from './list-plans-query.dto';
import { ListAllocationsQueryDto } from './list-allocations-query.dto';

describe('planning query DTOs', () => {
  it('transforms valid pagination and status values', async () => {
    const query = plainToInstance(ListPlansQueryDto, {
      page: '2',
      limit: '25',
      status: 'succeeded',
    });
    expect(await validate(query)).toHaveLength(0);
    expect(query).toMatchObject({ page: 2, limit: 25, status: 'succeeded' });
  });

  it('rejects invalid page, limit and plan status', async () => {
    const query = plainToInstance(ListPlansQueryDto, {
      page: '0',
      limit: '101',
      status: 'not-a-plan-status',
    });
    expect(await validate(query)).toHaveLength(3);
  });

  it('rejects invalid allocation pagination', async () => {
    const query = plainToInstance(ListAllocationsQueryDto, {
      page: '-1',
      limit: 'nope',
    });
    expect(await validate(query)).toHaveLength(2);
  });
});
