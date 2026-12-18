import { validateEnvironment } from '../config/environment';
import { localResearchAuthDatabase } from './local-research-auth';

/** Only this explicit local command prefers .env over stale terminal settings. */
export function localResearchStartEnvironment(
  inherited: NodeJS.ProcessEnv,
  local: Record<string, string>,
): NodeJS.ProcessEnv {
  const environment = { ...inherited, ...local };
  const config = validateEnvironment(environment);
  if (
    local.AUTH_ENABLED !== 'true' ||
    config.AUTH_COOKIE_PROFILE !== 'loopback_http' ||
    !localResearchAuthDatabase(
      environment,
      new URL(config.DATABASE_URL as string),
    )
  )
    throw new Error('Explicit local research authentication is not configured');
  return environment;
}
