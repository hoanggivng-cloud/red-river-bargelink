import {
  parseFrontendOrigins,
  isApprovedLocalDemoOrigin,
} from './cors-origins';
import { validateEnvironment } from './environment';

describe('frontend origin configuration', () => {
  it('defaults to both local browser addresses', () => {
    expect(validateEnvironment({}).FRONTEND_ORIGINS).toEqual([
      'http://localhost:5173',
      'http://127.0.0.1:5173',
    ]);
  });

  it('accepts explicit LAN, staging and production origins, trims and deduplicates', () => {
    expect(
      parseFrontendOrigins({
        FRONTEND_ORIGINS:
          ' http://192.168.1.20:5173,https://staging.example.com,https://app.example.com,http://192.168.1.20:5173 ',
        FRONTEND_ORIGIN: 'http://legacy.example.com',
      }),
    ).toEqual([
      'http://192.168.1.20:5173',
      'https://staging.example.com',
      'https://app.example.com',
    ]);
  });

  it('preserves explicit legacy single-origin settings', () => {
    expect(
      parseFrontendOrigins({ FRONTEND_ORIGIN: 'http://localhost:5174' }),
    ).toEqual(['http://localhost:5174']);
  });

  it.each([
    '',
    '*',
    'null',
    'ftp://example.com',
    'https://example.com/path',
    'https://example.com/',
    'https://user:pass@example.com',
    'https://example.com?x=1',
    'https://example.com#fragment',
    'http://localhost:5173,',
    'https://*.example.com',
  ])('rejects invalid origin %s', (value) => {
    expect(() => parseFrontendOrigins({ FRONTEND_ORIGINS: value })).toThrow();
  });
  it('matches EIR mutations against the shared allowlist and explicit loopback scope', () => {
    const approved = parseFrontendOrigins({
      FRONTEND_ORIGINS:
        'http://localhost:5173,http://127.0.0.1:5173,http://192.168.1.20:5173,https://staging.example.com',
      FRONTEND_ORIGIN: 'http://legacy.example.com',
    });
    for (const origin of ['http://localhost:5173', 'http://127.0.0.1:5173'])
      expect(isApprovedLocalDemoOrigin(origin, approved)).toBe(true);
    for (const origin of [
      undefined,
      'null',
      'https://evil.example',
      'http://localhost:5174',
      'http://legacy.example.com',
      'http://192.168.1.20:5173',
      'https://staging.example.com',
    ])
      expect(isApprovedLocalDemoOrigin(origin, approved)).toBe(false);
  });
  it('preserves legacy origin and uses both default loopback aliases for EIR', () => {
    expect(
      isApprovedLocalDemoOrigin(
        'http://localhost:5174',
        parseFrontendOrigins({ FRONTEND_ORIGIN: 'http://localhost:5174' }),
      ),
    ).toBe(true);
    const defaults = parseFrontendOrigins({});
    expect(validateEnvironment({}).FRONTEND_ORIGINS).toEqual(defaults);
    expect(isApprovedLocalDemoOrigin('http://127.0.0.1:5173', defaults)).toBe(
      true,
    );
    expect(isApprovedLocalDemoOrigin('http://localhost:5173', defaults)).toBe(
      true,
    );
  });
});
