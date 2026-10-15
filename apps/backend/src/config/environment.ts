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
  const database =
    env.DATABASE_URL ??
    'postgresql://bargelink:change_me@localhost:5433/bargelink';
  if (typeof database !== 'string') throw new Error('Invalid DATABASE_URL');
  if (!['postgres:', 'postgresql:'].includes(new URL(database).protocol))
    throw new Error('Invalid DATABASE_URL');
  result.DATABASE_URL = database;
  return result;
}
