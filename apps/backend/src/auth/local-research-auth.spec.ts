import { validateAuthEnvironment } from './auth.config';
import { bootstrapSettings } from './bootstrap.config';
import { testAuthConfig } from './auth.test-fixture';

describe('explicit local research authentication', () => {
  const settings = () => ({
    ...testAuthConfig(
      'postgresql://fixture:fixture@127.0.0.1:55440/bargelink_tv2_live_research_20261214',
    ),
    NODE_ENV: 'development',
    AUTH_LOCAL_RESEARCH_DATABASE: 'bargelink_tv2_live_research_20261214',
    AUTH_LOCAL_RESEARCH_CONFIRM: 'ENABLE_LOCAL_RESEARCH_AUTH',
    AUTH_BOOTSTRAP_CONFIRM: 'CREATE_SYNTHETIC_AUTH_USER',
    AUTH_BOOTSTRAP_USERNAME: 'fixture-planner',
    AUTH_BOOTSTRAP_DISPLAY_NAME: 'Synthetic planner',
    AUTH_BOOTSTRAP_PASSWORD: 'Synthetic-fixture-password',
    AUTH_BOOTSTRAP_ROLES: 'PLANNER',
  });

  it('requires the exact database opt-in for both startup and bootstrap', () => {
    expect(validateAuthEnvironment(settings()).AUTH_ENABLED).toBe(true);
    expect(bootstrapSettings(settings()).roles).toEqual(['PLANNER']);
  });

  it.each([
    { AUTH_LOCAL_RESEARCH_CONFIRM: '' },
    { AUTH_LOCAL_RESEARCH_DATABASE: '' },
    { AUTH_LOCAL_RESEARCH_DATABASE: 'bargelink_tv2_live_research_20261215' },
    { NODE_ENV: 'production' },
    { NODE_ENV: 'test' },
    {
      DATABASE_URL:
        'postgresql://fixture:fixture@192.168.1.2:55440/bargelink_tv2_live_research_20261214',
    },
    {
      DATABASE_URL:
        'postgresql://fixture:fixture@localhost:55440/bargelink_tv2_live_research_20261214',
    },
    {
      DATABASE_URL:
        'postgresql://fixture:fixture@127.0.0.1:55434/bargelink_tv2_live_research_20261214',
    },
    {
      DATABASE_URL:
        'postgresql://fixture:fixture@127.0.0.1:55439/bargelink_tv2_live_research_20261214',
    },
    {
      DATABASE_URL:
        'postgresql://fixture:fixture@127.0.0.1/bargelink_tv2_live_research_20261214',
    },
    { DATABASE_URL: 'postgresql://fixture:fixture@127.0.0.1:55440/bargelink' },
    {
      DATABASE_URL:
        'postgresql://fixture:fixture@127.0.0.1:55440/bargelink_tv2_live_research_20261214?dbname=other',
    },
    {
      DATABASE_URL:
        'postgresql://fixture:fixture@127.0.0.1:55440/bargelink_tv2_live_research_20261214#other',
    },
  ])(
    'rejects an unapproved target in startup and bootstrap: %j',
    (override) => {
      expect(() =>
        validateAuthEnvironment({ ...settings(), ...override }),
      ).toThrow();
      expect(() => bootstrapSettings({ ...settings(), ...override })).toThrow();
    },
  );

  it('keeps the old test profile and disabled default unchanged', () => {
    expect(validateAuthEnvironment(testAuthConfig()).AUTH_ENABLED).toBe(true);
    expect(validateAuthEnvironment({})).toEqual({ AUTH_ENABLED: false });
  });

  it('still requires explicit bootstrap confirmation and valid assigned roles', () => {
    expect(() =>
      bootstrapSettings({ ...settings(), AUTH_BOOTSTRAP_CONFIRM: '' }),
    ).toThrow();
    expect(() =>
      bootstrapSettings({ ...settings(), AUTH_BOOTSTRAP_ROLES: 'ROOT' }),
    ).toThrow();
  });

  it('does not relax origin or legacy write guards', () => {
    expect(() =>
      validateAuthEnvironment({
        ...settings(),
        FRONTEND_ORIGINS: 'http://localhost:5199',
      }),
    ).toThrow();
    expect(() =>
      validateAuthEnvironment({
        ...settings(),
        EIR_LOCAL_DEMO_ENABLED: 'true',
      }),
    ).toThrow();
  });

  it.each(['OCR_UPLOADER', 'PLANNER,VIEWER'])(
    'preserves the current single business-role bootstrap policy: %s',
    (roles) => {
      expect(() =>
        bootstrapSettings({ ...settings(), AUTH_BOOTSTRAP_ROLES: roles }),
      ).toThrow();
    },
  );
});
