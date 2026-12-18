import { parseFrontendOrigins } from '../config/cors-origins';
import { localResearchAuthDatabase } from './local-research-auth';

export function validateAuthEnvironment(env: Record<string, unknown>) {
  const raw = env.AUTH_ENABLED ?? false;
  if (![true, false, 'true', 'false'].includes(raw as boolean | string))
    throw new Error('Invalid AUTH_ENABLED');
  const enabled = raw === true || raw === 'true';
  if (!enabled) return { AUTH_ENABLED: false };
  const database = env.DATABASE_URL;
  if (typeof database !== 'string' || !database.trim())
    throw new Error('F14 requires explicit DATABASE_URL');
  const db = new URL(database);
  if (
    !['postgres:', 'postgresql:'].includes(db.protocol) ||
    ['55434', '55439'].includes(db.port)
  )
    throw new Error('F14 M2 requires a separate auth database');
  const key = (name: string) => {
    const value = env[name];
    if (typeof value !== 'string') throw new Error(`Invalid ${name}`);
    const bytes = Buffer.from(value, 'base64');
    if (bytes.length < 32 || bytes.toString('base64') !== value)
      throw new Error(`Invalid ${name}`);
    return value;
  };
  const csrf = key('AUTH_CSRF_KEY');
  const throttle = key('AUTH_THROTTLE_KEY');
  if (csrf === throttle) throw new Error('F14 keys must be independent');
  const keyId = env.AUTH_CSRF_KEY_ID;
  if (typeof keyId !== 'string' || !/^[a-zA-Z0-9_-]{1,32}$/.test(keyId))
    throw new Error('Invalid AUTH_CSRF_KEY_ID');
  const origin = env.AUTH_PUBLIC_ORIGIN;
  if (typeof origin !== 'string' || new URL(origin).origin !== origin)
    throw new Error('Invalid AUTH_PUBLIC_ORIGIN');
  const profile = env.AUTH_COOKIE_PROFILE;
  if (profile === 'loopback_http') {
    if (
      !['development', 'test'].includes(String(env.NODE_ENV)) ||
      new URL(origin).protocol !== 'http:' ||
      new URL(origin).hostname !== '127.0.0.1' ||
      !['127.0.0.1', 'localhost', '[::1]'].includes(db.hostname) ||
      (!decodeURIComponent(db.pathname).endsWith('_test') &&
        !localResearchAuthDatabase(env, db)) ||
      parseFrontendOrigins(env).some((o) => new URL(o).hostname !== '127.0.0.1')
    )
      throw new Error(
        'F14 HTTP profile requires same-host IPv4 loopback development/test',
      );
  } else if (profile !== 'https' || new URL(origin).protocol !== 'https:') {
    throw new Error('F14 HTTPS profile required');
  }
  const origins = parseFrontendOrigins(env);
  if (
    !origins.includes(origin) ||
    (profile === 'https' && origins.some((o) => o !== origin))
  )
    throw new Error('F14 public origin must match the explicit allowlist');
  for (const flag of [
    'RESEARCH_PLANNING_ENABLED',
    'OPTIMIZER_RESEARCH_DEMO_ENABLED',
    // D10: authenticated synthetic F1/F2 writes, isolated loopback only.
    'CATALOG_WRITES_ENABLED',
  ])
    if (
      (env[flag] === true || env[flag] === 'true') &&
      (profile !== 'loopback_http' ||
        !['development', 'test'].includes(String(env.NODE_ENV)))
    )
      throw new Error(`F14 M3 requires isolated loopback research for ${flag}`);
  for (const flag of [
    'EIR_UPLOAD_ENABLED',
    'EIR_REVIEW_MUTATIONS_ENABLED',
    'EIR_LOCAL_DEMO_ENABLED',
    'PLANNING_WORKER_ENABLED',
  ])
    if (env[flag] === true || env[flag] === 'true')
      throw new Error(`F14 M2 does not allow ${flag}`);
  if (
    typeof env.EIR_LOCAL_STORE_PATH === 'string' &&
    env.EIR_LOCAL_STORE_PATH.trim()
  )
    throw new Error('F14 M2 forbids local EIR storage');
  return {
    AUTH_ENABLED: true,
    AUTH_CSRF_KEY: csrf,
    AUTH_THROTTLE_KEY: throttle,
    AUTH_CSRF_KEY_ID: keyId,
    AUTH_COOKIE_PROFILE: profile,
    AUTH_PUBLIC_ORIGIN: origin,
  };
}
