import { validateEnvironment } from '../config/environment';
import { testAuthConfig } from '../auth/auth.test-fixture';
describe('M5.1 isolated session workflow configuration', () => {
  const settings = () => ({
    ...testAuthConfig(),
    EIR_SESSION_WORKFLOW_ENABLED: 'true',
  });
  it('defaults closed independently of legacy writes', () => {
    expect(
      validateEnvironment(testAuthConfig()).EIR_SESSION_WORKFLOW_ENABLED,
    ).toBe(false);
  });
  it('accepts explicit isolated authenticated PostgreSQL profile', () => {
    expect(validateEnvironment(settings()).EIR_SESSION_WORKFLOW_ENABLED).toBe(
      true,
    );
  });
  it.each([
    { AUTH_ENABLED: 'false' },
    { NODE_ENV: 'production' },
    { AUTH_COOKIE_PROFILE: 'https' },
    { EIR_UPLOAD_ENABLED: 'true' },
    { EIR_REVIEW_MUTATIONS_ENABLED: 'true' },
    { EIR_LOCAL_DEMO_ENABLED: 'true' },
    { EIR_LOCAL_STORE_PATH: '/private/tmp/eir-local-demo/store.json' },
    { DATABASE_URL: 'postgresql://test:test@127.0.0.1:55434/accepted_test' },
    { DATABASE_URL: 'postgresql://test:test@127.0.0.1:55439/research_test' },
  ])('rejects unsafe configuration %j', (override) => {
    expect(() => validateEnvironment({ ...settings(), ...override })).toThrow();
  });
});
