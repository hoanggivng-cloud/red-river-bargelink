export function validateEnvironment(env: Record<string, unknown>) {
  const result = { ...env };
  for (const [key, fallback] of Object.entries({
    PORT: 3000,
    OPTIMIZER_TIMEOUT_MS: 3000,
    OCR_TIMEOUT_MS: 3000,
  })) {
    const value = Number(env[key] ?? fallback);
    if (
      !Number.isInteger(value) ||
      value <= 0 ||
      (key === 'PORT' && value > 65535)
    )
      throw new Error(`Invalid ${key}`);
    result[key] = value;
  }
  const insecureLoopback = env.OPTIMIZER_ALLOW_INSECURE_LOOPBACK ?? false;
  if (
    insecureLoopback !== true &&
    insecureLoopback !== false &&
    insecureLoopback !== 'true' &&
    insecureLoopback !== 'false'
  )
    throw new Error('Invalid OPTIMIZER_ALLOW_INSECURE_LOOPBACK');
  result.OPTIMIZER_ALLOW_INSECURE_LOOPBACK =
    insecureLoopback === true || insecureLoopback === 'true';
  if (
    env.NODE_ENV === 'production' &&
    result.OPTIMIZER_ALLOW_INSECURE_LOOPBACK === true
  )
    throw new Error(
      'OPTIMIZER_ALLOW_INSECURE_LOOPBACK must be false in production',
    );
  for (const [key, fallback] of Object.entries({
    OPTIMIZER_URL: 'http://localhost:8001',
    OCR_URL: 'http://localhost:8002',
    FRONTEND_ORIGIN: 'http://localhost:5173',
  })) {
    const value = env[key] ?? fallback;
    if (typeof value !== 'string') throw new Error(`Invalid ${key}`);
    if (!['http:', 'https:'].includes(new URL(value).protocol))
      throw new Error(`Invalid ${key}`);
    result[key] = value;
  }
  if (
    env.NODE_ENV === 'production' &&
    new URL(result.OPTIMIZER_URL as string).protocol !== 'https:'
  )
    throw new Error('OPTIMIZER_URL must use HTTPS in production');
  const database =
    env.DATABASE_URL ??
    'postgresql://bargelink:change_me@localhost:5433/bargelink';
  if (typeof database !== 'string') throw new Error('Invalid DATABASE_URL');
  if (!['postgres:', 'postgresql:'].includes(new URL(database).protocol))
    throw new Error('Invalid DATABASE_URL');
  result.DATABASE_URL = database;
  return result;
}
