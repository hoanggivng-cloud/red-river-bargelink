import { localResearchStartEnvironment } from './local-research-start.config';
import { testAuthConfig } from './auth.test-fixture';

describe('local research startup environment', () => {
  const settings = () => ({
    ...testAuthConfig(
      'postgresql://fixture:fixture@127.0.0.1:55440/bargelink_tv2_live_research_20261214',
    ),
    NODE_ENV: 'development',
    AUTH_LOCAL_RESEARCH_DATABASE: 'bargelink_tv2_live_research_20261214',
    AUTH_LOCAL_RESEARCH_CONFIRM: 'ENABLE_LOCAL_RESEARCH_AUTH',
  });

  it('uses explicit local settings instead of stale shell auth/database/origin', () => {
    const local = settings();
    const result = localResearchStartEnvironment(
      {
        AUTH_ENABLED: 'false',
        DATABASE_URL: 'postgresql://fixture:fixture@127.0.0.1/wrong',
        FRONTEND_ORIGINS: 'http://localhost:5173',
      },
      local,
    );
    expect(result.AUTH_ENABLED).toBe('true');
    expect(result.DATABASE_URL).toBe(local.DATABASE_URL);
    expect(result.FRONTEND_ORIGINS).toBe(local.FRONTEND_ORIGINS);
  });

  it('does not mutate the caller environment', () => {
    const inherited = { AUTH_ENABLED: 'false', PATH: 'fixture-path' };
    const result = localResearchStartEnvironment(inherited, settings());
    expect(inherited.AUTH_ENABLED).toBe('false');
    expect(result.PATH).toBe('fixture-path');
  });

  it('refuses disabled local auth even if the shell enables it', () => {
    expect(() =>
      localResearchStartEnvironment(
        { AUTH_ENABLED: 'true' },
        { ...settings(), AUTH_ENABLED: 'false' },
      ),
    ).toThrow();
  });

  it('refuses an absent database confirmation', () => {
    expect(() =>
      localResearchStartEnvironment(
        {},
        { ...settings(), AUTH_LOCAL_RESEARCH_CONFIRM: '' },
      ),
    ).toThrow();
  });

  it('never enables this command in production', () => {
    expect(() =>
      localResearchStartEnvironment(
        {},
        { ...settings(), NODE_ENV: 'production' },
      ),
    ).toThrow();
  });

  it('retains key validation instead of starting with incomplete secrets', () => {
    expect(() =>
      localResearchStartEnvironment({}, { ...settings(), AUTH_CSRF_KEY: '' }),
    ).toThrow();
  });
});
