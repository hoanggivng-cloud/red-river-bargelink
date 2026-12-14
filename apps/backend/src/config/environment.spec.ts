import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { mkdtempSync, rmSync } from 'node:fs';
import { validateEnvironment } from './environment';

describe('validateEnvironment planning worker gates', () => {
  it('keeps the research optimizer interface disabled and development-only', () => {
    expect(validateEnvironment({}).OPTIMIZER_RESEARCH_DEMO_ENABLED).toBe(false);
    expect(() =>
      validateEnvironment({
        NODE_ENV: 'production',
        OPTIMIZER_RESEARCH_DEMO_ENABLED: true,
      }),
    ).toThrow(/development or test/);
    expect(
      validateEnvironment({
        NODE_ENV: 'development',
        OPTIMIZER_RESEARCH_DEMO_ENABLED: true,
      }).OPTIMIZER_RESEARCH_DEMO_ENABLED,
    ).toBe(true);
  });
  it('disables EIR upload by default and requires a dev/test boundary and token to enable it', () => {
    expect(validateEnvironment({}).EIR_UPLOAD_ENABLED).toBe(false);
    expect(() =>
      validateEnvironment({
        NODE_ENV: 'production',
        EIR_UPLOAD_ENABLED: true,
        EIR_UPLOAD_DEV_TOKEN: 'a'.repeat(32),
      }),
    ).toThrow(/development or test/);
    expect(() =>
      validateEnvironment({
        NODE_ENV: 'development',
        EIR_UPLOAD_ENABLED: true,
        EIR_UPLOAD_DEV_TOKEN: 'short',
      }),
    ).toThrow(/at least 32 bytes/);
    expect(
      validateEnvironment({
        NODE_ENV: 'development',
        EIR_UPLOAD_ENABLED: true,
        EIR_UPLOAD_DEV_TOKEN: 'local-test-token-'.repeat(3),
      }).EIR_UPLOAD_ENABLED,
    ).toBe(true);
  });

  it('keeps internal EIR review mutations disabled by default and rejects production enablement', () => {
    expect(validateEnvironment({}).EIR_REVIEW_MUTATIONS_ENABLED).toBe(false);
    expect(() =>
      validateEnvironment({
        NODE_ENV: 'production',
        EIR_REVIEW_MUTATIONS_ENABLED: true,
      }),
    ).toThrow(/development or test/);
    expect(
      validateEnvironment({
        NODE_ENV: 'test',
        EIR_REVIEW_MUTATIONS_ENABLED: true,
      }).EIR_REVIEW_MUTATIONS_ENABLED,
    ).toBe(true);
  });

  it('keeps browser EIR reads disabled by default and development-only', () => {
    expect(validateEnvironment({}).EIR_BROWSER_READ_ENABLED).toBe(false);
    expect(() =>
      validateEnvironment({
        NODE_ENV: 'production',
        EIR_BROWSER_READ_ENABLED: true,
      }),
    ).toThrow(/development or test/);
    expect(
      validateEnvironment({
        NODE_ENV: 'development',
        EIR_BROWSER_READ_ENABLED: true,
      }).EIR_BROWSER_READ_ENABLED,
    ).toBe(true);
  });

  it('keeps local EIR demo and local store path disabled by default and development-only', () => {
    const defaults = validateEnvironment({});
    expect(defaults.EIR_LOCAL_DEMO_ENABLED).toBe(false);
    expect(defaults.EIR_LOCAL_STORE_PATH).toBe('');
    expect(() =>
      validateEnvironment({
        NODE_ENV: 'production',
        EIR_LOCAL_DEMO_ENABLED: true,
      }),
    ).toThrow(/development or test/);
    expect(() =>
      validateEnvironment({
        NODE_ENV: 'production',
        EIR_LOCAL_STORE_PATH: '/private/tmp/eir-local-demo/store.json',
      }),
    ).toThrow(/development or test/);
    const enabled = validateEnvironment({
      NODE_ENV: 'development',
      EIR_LOCAL_DEMO_ENABLED: true,
      EIR_LOCAL_STORE_PATH: '/private/tmp/eir-local-demo/store.json',
    });
    expect(enabled.EIR_LOCAL_DEMO_ENABLED).toBe(true);
    expect(enabled.EIR_LOCAL_STORE_PATH).toBe(
      '/private/tmp/eir-local-demo/store.json',
    );
  });

  it('uses a separate provisional OCR extraction timeout and validates its bounds', () => {
    expect(validateEnvironment({}).OCR_EXTRACT_TIMEOUT_MS).toBe(30_000);
    expect(
      validateEnvironment({ OCR_EXTRACT_TIMEOUT_MS: '45000' })
        .OCR_EXTRACT_TIMEOUT_MS,
    ).toBe(45_000);
    expect(() => validateEnvironment({ OCR_EXTRACT_TIMEOUT_MS: '0' })).toThrow(
      /OCR_EXTRACT_TIMEOUT_MS/,
    );
  });

  it('uses the f4.1 break-even timeout separately from the planning optimizer timeout', () => {
    expect(validateEnvironment({}).OPTIMIZER_BREAKEVEN_TIMEOUT_MS).toBe(10_000);
    expect(
      validateEnvironment({ OPTIMIZER_BREAKEVEN_TIMEOUT_MS: '12000' })
        .OPTIMIZER_BREAKEVEN_TIMEOUT_MS,
    ).toBe(12_000);
    expect(() =>
      validateEnvironment({ OPTIMIZER_BREAKEVEN_TIMEOUT_MS: '0' }),
    ).toThrow(/OPTIMIZER_BREAKEVEN_TIMEOUT_MS/);
  });

  it('keeps the worker disabled by default', () => {
    expect(validateEnvironment({}).PLANNING_WORKER_ENABLED).toBe(false);
    expect(validateEnvironment({}).OPTIMIZER_INTEGRATION_VERIFIED).toBe(false);
  });

  it('requires explicit Python interoperability verification before enabling', () => {
    expect(() =>
      validateEnvironment({
        PLANNING_WORKER_ENABLED: 'true',
        PLANNING_WORKER_ID: 'worker-a',
      }),
    ).toThrow(/OPTIMIZER_INTEGRATION_VERIFIED/);
  });

  it('requires an explicit worker identity and lease coverage', () => {
    expect(() =>
      validateEnvironment({
        PLANNING_WORKER_ENABLED: 'true',
        OPTIMIZER_INTEGRATION_VERIFIED: 'true',
      }),
    ).toThrow(/PLANNING_WORKER_ID/);
    expect(() =>
      validateEnvironment({
        PLANNING_WORKER_ENABLED: 'true',
        OPTIMIZER_INTEGRATION_VERIFIED: 'true',
        PLANNING_WORKER_ID: 'worker-a',
        PLANNING_WORKER_LEASE_MS: '60000',
      }),
    ).toThrow(/cover the F5 HTTP deadline/);
  });

  it('accepts a verified and bounded worker configuration', () => {
    const result = validateEnvironment({
      PLANNING_WORKER_ENABLED: 'true',
      OPTIMIZER_INTEGRATION_VERIFIED: 'true',
      PLANNING_WORKER_ID: 'backend-worker-1',
      PLANNING_WORKER_LEASE_MS: '90000',
      PLANNING_SOLVER_TIME_BUDGET_S: '45',
    });
    expect(result.PLANNING_WORKER_ENABLED).toBe(true);
    expect(result.PLANNING_WORKER_LEASE_MS).toBe(90_000);
  });
  it('preserves local-demo storage gates with multi-origin configuration', () => {
    const dir = mkdtempSync(join(tmpdir(), 'eir-origin-config-'));
    try {
      const base = {
        NODE_ENV: 'test',
        FRONTEND_ORIGINS: 'http://localhost:5173,http://127.0.0.1:5173',
      };
      expect(validateEnvironment(base).EIR_LOCAL_DEMO_ENABLED).toBe(false);
      expect(() =>
        validateEnvironment({ ...base, EIR_LOCAL_DEMO_ENABLED: true }),
      ).toThrow('EIR_LOCAL_STORE_PATH');
      const enabled = validateEnvironment({
        ...base,
        EIR_LOCAL_DEMO_ENABLED: true,
        EIR_LOCAL_STORE_PATH: join(dir, 'eir-local-demo', 'store.json'),
      });
      expect(enabled.FRONTEND_ORIGINS).toEqual([
        'http://localhost:5173',
        'http://127.0.0.1:5173',
      ]);
      expect(enabled.EIR_LOCAL_DEMO_ENABLED).toBe(true);
      expect(() =>
        validateEnvironment({
          ...base,
          NODE_ENV: 'production',
          EIR_LOCAL_DEMO_ENABLED: true,
        }),
      ).toThrow('development or test');
      expect(
        validateEnvironment({
          NODE_ENV: 'production',
          OPTIMIZER_URL: 'https://optimizer.example.com',
        }).EIR_LOCAL_DEMO_ENABLED,
      ).toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
