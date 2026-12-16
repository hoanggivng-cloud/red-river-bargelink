import { ConfigService } from '@nestjs/config';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  BreakEvenOptimizerClient,
  NodeF4HttpTransport,
} from './breakeven-optimizer.client';
import type { F4Request } from './f4-wire';

const enabled = process.env.F4_OPTIMIZER_INTEGRATION_TEST === '1';
const integrationIt = enabled ? it : it.skip;

describe('BreakEvenOptimizerClient real Python HTTP integration', () => {
  integrationIt(
    'sends the TV1 synthetic f4.1 example to POST /v1/breakeven',
    async () => {
      const timeoutMs = Number(
        process.env.OPTIMIZER_BREAKEVEN_TIMEOUT_MS ?? 10_000,
      );
      const client = new BreakEvenOptimizerClient(
        new ConfigService({
          OPTIMIZER_URL: process.env.OPTIMIZER_URL ?? 'http://127.0.0.1:8001',
          OPTIMIZER_ALLOW_INSECURE_LOOPBACK: true,
          OPTIMIZER_BREAKEVEN_TIMEOUT_MS: timeoutMs,
        }),
        new NodeF4HttpTransport(),
      );
      const request = JSON.parse(
        readFileSync(
          join(__dirname, 'fixtures', 'f4', 'multimodal.request.json'),
          'utf8',
        ),
      ) as F4Request;

      const result = await client.calculate(request);

      expect(result.contract_version).toBe('f4.1');
      expect(result.request_id).toBe(request.request_id);
      expect(result.status).toBe('OK');
      expect(result.data_status).toBe('synthetic');
      expect(result.road_cost_vnd).toBe(160_000_000n);
      expect(result.multimodal_cost_vnd).toBe(154_000_000n);
      expect(result.breakeven_containers_continuous?.ratio).toBe('50/3');
    },
    Number(process.env.OPTIMIZER_BREAKEVEN_TIMEOUT_MS ?? 10_000) + 5_000,
  );
});
