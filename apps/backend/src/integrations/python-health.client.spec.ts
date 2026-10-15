import { ConfigService } from '@nestjs/config';
import { PythonHealthClient } from './python-health.client';

describe('PythonHealthClient', () => {
  const originalFetch = global.fetch;
  const config = new ConfigService({
    OPTIMIZER_URL: 'http://optimizer:8000/',
    OPTIMIZER_TIMEOUT_MS: 100,
  });
  afterEach(() => {
    global.fetch = originalFetch;
  });
  it('uses the internal health endpoint and accepts only a healthy response', async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ status: 'ok' }),
    });
    global.fetch = fetchMock;
    await expect(
      new PythonHealthClient(config).ping('optimizer'),
    ).resolves.toBe(true);
    expect(fetchMock).toHaveBeenCalledWith('http://optimizer:8000/health', {
      signal: expect.any(AbortSignal) as AbortSignal,
    });
  });
  it('reports a timeout or unreachable dependency as down', async () => {
    global.fetch = jest.fn().mockRejectedValue(new Error('timeout'));
    await expect(
      new PythonHealthClient(config).ping('optimizer'),
    ).resolves.toBe(false);
  });
  it('reports an unsuccessful HTTP response as down', async () => {
    global.fetch = jest.fn().mockResolvedValue({ ok: false });
    await expect(
      new PythonHealthClient(config).ping('optimizer'),
    ).resolves.toBe(false);
  });
});
