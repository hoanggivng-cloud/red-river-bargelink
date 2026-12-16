import { ConfigService } from '@nestjs/config';
import { testAuthConfig } from './auth.test-fixture';
import { validateAuthEnvironment } from './auth.config';
import { bootstrapSettings } from './bootstrap.config';
import { AuthRole } from '../generated/prisma/client';
import { permissionsFor } from './auth.permissions';
import {
  canonicalToken,
  csrfToken,
  randomToken,
  sha256,
  validCsrf,
  sessionCookie,
  readSessionToken,
} from './auth.security';
import { PasswordHasher } from './password-hasher';
import type { Request } from 'express';
describe('F14 configuration and cryptographic boundary', () => {
  it('defaults disabled without keys and preserves explicit opt-in', () => {
    expect(validateAuthEnvironment({})).toEqual({ AUTH_ENABLED: false });
    expect(validateAuthEnvironment(testAuthConfig()).AUTH_ENABLED).toBe(true);
  });
  it.each([
    'AUTH_CSRF_KEY',
    'AUTH_THROTTLE_KEY',
    'AUTH_CSRF_KEY_ID',
    'AUTH_PUBLIC_ORIGIN',
    'AUTH_COOKIE_PROFILE',
    'DATABASE_URL',
  ])('rejects missing %s', (key) => {
    const env: Record<string, unknown> = testAuthConfig();
    delete env[key];
    expect(() => validateAuthEnvironment(env)).toThrow();
  });
  it.each([
    'EIR_LOCAL_DEMO_ENABLED',
    'EIR_UPLOAD_ENABLED',
    'EIR_REVIEW_MUTATIONS_ENABLED',
    'PLANNING_WORKER_ENABLED',
  ])('does not enable legacy %s with auth', (flag) => {
    expect(() =>
      validateAuthEnvironment({ ...testAuthConfig(), [flag]: 'true' }),
    ).toThrow();
  });
  it.each([
    'RESEARCH_PLANNING_ENABLED',
    'OPTIMIZER_RESEARCH_DEMO_ENABLED',
    'CATALOG_WRITES_ENABLED',
  ])(
    'allows explicit isolated M3 %s but never shared/production writes',
    (flag) => {
      expect(
        validateAuthEnvironment({ ...testAuthConfig(), [flag]: 'true' })
          .AUTH_ENABLED,
      ).toBe(true);
      expect(() =>
        validateAuthEnvironment({
          ...testAuthConfig(),
          AUTH_COOKIE_PROFILE: 'https',
          AUTH_PUBLIC_ORIGIN: 'https://demo.example',
          FRONTEND_ORIGINS: 'https://demo.example',
          [flag]: 'true',
        }),
      ).toThrow();
    },
  );
  it('rejects noncanonical/shared keys, local store, insecure production and foreign origins', () => {
    const env = testAuthConfig();
    for (const override of [
      { AUTH_CSRF_KEY: 'not-a-key' },
      { AUTH_THROTTLE_KEY: env.AUTH_CSRF_KEY },
      { EIR_LOCAL_STORE_PATH: '/tmp/store.json' },
      { NODE_ENV: 'production' },
      { DATABASE_URL: 'postgresql://x:x@127.0.0.1:55434/accepted_test' },
      { DATABASE_URL: 'postgresql://x:x@127.0.0.1:55439/research_test' },
      { AUTH_PUBLIC_ORIGIN: 'http://example.com' },
      { FRONTEND_ORIGINS: 'http://localhost:5199' },
    ])
      expect(() => validateAuthEnvironment({ ...env, ...override })).toThrow();
  });
  it('has a separate strict production cookie and clears the same cookie path', () => {
    const env = {
      ...testAuthConfig(),
      NODE_ENV: 'production',
      AUTH_COOKIE_PROFILE: 'https',
      AUTH_PUBLIC_ORIGIN: 'https://demo.example',
      FRONTEND_ORIGINS: 'https://demo.example',
    };
    const c = new ConfigService(validateAuthEnvironment(env));
    const cookie = sessionCookie(c, randomToken());
    expect(cookie).toMatch(/^__Host-bl_session=/);
    expect(cookie).toContain('Secure');
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Strict');
    expect(cookie).toContain('Path=/');
    expect(cookie).not.toContain('Domain');
    expect(sessionCookie(c, '', true)).toContain('Max-Age=0');
  });
  it('uses stable session-scoped CSRF; a different session or token is rejected', () => {
    const c = new ConfigService(validateAuthEnvironment(testAuthConfig()));
    const nonce = randomToken();
    const token = csrfToken(c, 'id1', nonce);
    expect(csrfToken(c, 'id1', nonce)).toBe(token);
    expect(validCsrf(token, sha256(token))).toBe(true);
    expect(validCsrf(csrfToken(c, 'id2', nonce), sha256(token))).toBe(false);
    expect(validCsrf(undefined, sha256(token))).toBe(false);
    expect(canonicalToken(token)).toBe(true);
    expect(canonicalToken(token + '=')).toBe(false);
  });
  it('denies ambiguous duplicate session cookies', () => {
    const c = new ConfigService({ AUTH_COOKIE_PROFILE: 'loopback_http' });
    const token = randomToken();
    const req = (cookie: string) => ({ headers: { cookie } }) as Request;
    expect(readSessionToken(c, req('bl_session_dev=' + token))).toBe(token);
    expect(
      readSessionToken(
        c,
        req('bl_session_dev=' + token + '; bl_session_dev=' + token),
      ),
    ).toBeUndefined();
  });
  it('verifies Argon2id and PHC policy without exposing plaintext', async () => {
    const h = new PasswordHasher();
    const hash = await h.hash('Synthetic-test-password');
    expect(hash).toMatch(/^\$argon2id\$v=19\$m=65536,t=3,p=1\$/);
    expect(await h.verify('Synthetic-test-password', hash)).toBe(true);
    expect(await h.verify('wrong', hash)).toBe(false);
    expect(await h.verify('unknown', undefined)).toBe(false);
  });
});
describe('F14 least-privilege permissions', () => {
  it('has the exact role matrix without admin business wildcard', () => {
    expect(permissionsFor([AuthRole.ADMIN])).toContain('auth:sessions:revoke');
    expect(permissionsFor([AuthRole.ADMIN])).not.toContain('eir:review');
    expect(permissionsFor([AuthRole.OCR_UPLOADER])).not.toContain('eir:review');
    expect(permissionsFor([AuthRole.EIR_REVIEWER])).not.toContain('eir:upload');
    expect(permissionsFor([AuthRole.PLANNER])).toContain(
      'research:plan:create',
    );
    // D10: business writes exist only on dedicated, explicitly assigned roles.
    const writers: Record<string, string[]> = {
      'catalog:write': [AuthRole.CATALOG_EDITOR],
      'shipment:write': [AuthRole.SHIPMENT_EDITOR],
      'shipment:import': [AuthRole.SHIPMENT_EDITOR],
      'plan:create': [],
      'admin:users': [],
    };
    for (const role of Object.values(AuthRole)) {
      for (const [action, allowed] of Object.entries(writers))
        if (allowed.includes(role))
          expect(permissionsFor([role])).toContain(action);
        else expect(permissionsFor([role])).not.toContain(action);
    }
    expect(permissionsFor([AuthRole.CATALOG_EDITOR])).not.toContain(
      'shipment:write',
    );
    expect(permissionsFor([AuthRole.SHIPMENT_EDITOR])).not.toContain(
      'catalog:write',
    );
  });
});
describe('explicit synthetic bootstrap', () => {
  const env = () => ({
    NODE_ENV: 'test',
    DATABASE_URL: 'postgresql://x:x@127.0.0.1:55442/auth_test',
    AUTH_BOOTSTRAP_CONFIRM: 'CREATE_SYNTHETIC_AUTH_USER',
    AUTH_BOOTSTRAP_USERNAME: 'synthetic-admin',
    AUTH_BOOTSTRAP_DISPLAY_NAME: 'Synthetic Admin',
    AUTH_BOOTSTRAP_PASSWORD: 'explicit-test-secret',
    AUTH_BOOTSTRAP_ROLES: 'ADMIN',
  });
  it('requires an explicit valid secret, role and isolated database', () => {
    expect(bootstrapSettings(env()).roles).toEqual(['ADMIN']);
  });
  it('accepts the explicit D10 write roles for synthetic bootstrap', () => {
    expect(
      bootstrapSettings({
        ...env(),
        AUTH_BOOTSTRAP_ROLES: 'CATALOG_EDITOR,SHIPMENT_EDITOR',
      }).roles,
    ).toEqual(['CATALOG_EDITOR', 'SHIPMENT_EDITOR']);
  });
  it.each([
    { AUTH_BOOTSTRAP_PASSWORD: '' },
    { AUTH_BOOTSTRAP_CONFIRM: '' },
    { AUTH_BOOTSTRAP_ROLES: 'ADMIN,ADMIN' },
    { AUTH_BOOTSTRAP_ROLES: 'ROOT' },
    { NODE_ENV: 'production' },
    { DATABASE_URL: 'postgresql://x:x@127.0.0.1:55434/accepted_test' },
    { DATABASE_URL: 'postgresql://x:x@127.0.0.1:55439/research_test' },
    { DATABASE_URL: 'postgresql://x:x@127.0.0.1:55434/accepted_test' },
    { DATABASE_URL: 'postgresql://x:x@127.0.0.1:55439/research_test' },
    { DATABASE_URL: 'postgresql://x:x@192.168.1.1:5432/auth_test' },
    { DATABASE_URL: 'postgresql://x:x@127.0.0.1/demo' },
  ])('rejects unsafe bootstrap configuration %j', (override) => {
    expect(() => bootstrapSettings({ ...env(), ...override })).toThrow();
  });
});
