import { localResearchAuthDatabase } from '../auth/local-research-auth';

/** Separate, explicit rollouts for disposable tests and the approved local demo. */
export function allRoadBoundary(env: Record<string, unknown>): boolean {
  try {
    const url = new URL(String(env.DATABASE_URL));
    const on = (key: string) => env[key] === true || env[key] === 'true';
    const test =
      on('ALL_ROAD_COMPARISON_TEST_ENABLED') &&
      ['development', 'test'].includes(String(env.NODE_ENV)) &&
      ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) &&
      decodeURIComponent(url.pathname).endsWith('_test');
    const local =
      on('ALL_ROAD_COMPARISON_LOCAL_ENABLED') &&
      on('AUTH_ENABLED') &&
      localResearchAuthDatabase(env, url);
    return test || local;
  } catch {
    return false;
  }
}
