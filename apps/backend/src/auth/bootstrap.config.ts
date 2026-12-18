import { isBusinessRole } from './auth.permissions';
import { AuthRole } from '../generated/prisma/client';
import { localResearchAuthDatabase } from './local-research-auth';
/** Explicit synthetic users in a test DB or separately confirmed local research DB. */
export function bootstrapSettings(env: NodeJS.ProcessEnv) {
  if (
    !['development', 'test'].includes(env.NODE_ENV ?? '') ||
    env.AUTH_BOOTSTRAP_CONFIRM !== 'CREATE_SYNTHETIC_AUTH_USER'
  )
    throw new Error(
      'Bootstrap requires explicit isolated development/test confirmation',
    );
  const url = new URL(env.DATABASE_URL ?? '');
  if (
    !['postgres:', 'postgresql:'].includes(url.protocol) ||
    !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) ||
    (!decodeURIComponent(url.pathname).endsWith('_test') &&
      !localResearchAuthDatabase(env, url)) ||
    ['55434', '55439'].includes(url.port)
  )
    throw new Error('Bootstrap requires a separate loopback *_test database');
  const username = env.AUTH_BOOTSTRAP_USERNAME?.trim().toLowerCase();
  const password = env.AUTH_BOOTSTRAP_PASSWORD;
  const displayName = env.AUTH_BOOTSTRAP_DISPLAY_NAME;
  const roleNames = env.AUTH_BOOTSTRAP_ROLES?.split(',').map((s) => s.trim());
  if (
    !username ||
    !/^[a-z0-9._-]{3,64}$/.test(username) ||
    !password ||
    [...password].length < 12 ||
    [...password].length > 128 ||
    Buffer.byteLength(password) > 1024 ||
    !displayName ||
    displayName.length > 100 ||
    !isBusinessRole(roleNames) ||
    new Set(roleNames).size !== roleNames.length ||
    roleNames.some((r) => !Object.values(AuthRole).includes(r))
  )
    throw new Error(
      'Explicit valid synthetic bootstrap identity, roles and secret required',
    );
  return { username, password, displayName, roles: roleNames as AuthRole[] };
}
