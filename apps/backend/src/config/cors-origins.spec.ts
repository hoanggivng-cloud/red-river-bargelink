import { parseFrontendOrigins } from './cors-origins';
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
});
