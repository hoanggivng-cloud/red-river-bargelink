import { HealthController } from './health.controller';
import { HealthService } from './health.service';

it('returns the health service response', async () => {
  const result = {
    status: 'degraded',
    db: 'down',
    optimizer: 'up',
    ocr: 'down',
  };
  const service = { check: jest.fn().mockResolvedValue(result) };
  await expect(
    new HealthController(service as unknown as HealthService).check(),
  ).resolves.toEqual(result);
});
