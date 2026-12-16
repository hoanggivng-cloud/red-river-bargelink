import { randomBytes } from 'node:crypto';
export function testAuthConfig(
  database = 'postgresql://test:test@127.0.0.1:55442/auth_test',
) {
  return {
    NODE_ENV: 'test',
    DATABASE_URL: database,
    AUTH_ENABLED: 'true',
    AUTH_COOKIE_PROFILE: 'loopback_http',
    AUTH_PUBLIC_ORIGIN: 'http://127.0.0.1:5199',
    FRONTEND_ORIGINS: 'http://127.0.0.1:5199',
    AUTH_CSRF_KEY_ID: 'test-key',
    AUTH_CSRF_KEY: randomBytes(32).toString('base64'),
    AUTH_THROTTLE_KEY: randomBytes(32).toString('base64'),
  };
}
