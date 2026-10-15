import { HealthService } from './health.service';
import { PrismaService } from '../prisma/prisma.service';
import { PythonHealthClient } from '../integrations/python-health.client';

describe('HealthService', () => {
  it.each([true, false])(
    'reports availability without throwing: %s',
    async (up) => {
      const db = { ping: jest.fn().mockResolvedValue(up) };
      const python = { ping: jest.fn().mockResolvedValue(up) };
      const result = await new HealthService(
        db as unknown as PrismaService,
        python as unknown as PythonHealthClient,
      ).check();
      expect(result).toEqual({
        status: up ? 'ok' : 'degraded',
        db: up ? 'up' : 'down',
        optimizer: up ? 'up' : 'down',
        ocr: up ? 'up' : 'down',
      });
      expect(python.ping.mock.calls).toEqual([['optimizer'], ['ocr']]);
    },
  );
});
