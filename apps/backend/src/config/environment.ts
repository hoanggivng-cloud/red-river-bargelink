import { validateAuthEnvironment } from '../auth/auth.config';
import { validateLocalStorePath } from '../eir-persistence/eir-local-file-store';
import { parseFrontendOrigins } from './cors-origins';
import { allRoadBoundary } from '../research-planning/saved-all-road.config';

export function validateEnvironment(env: Record<string, unknown>) {
  const result = { ...env };
  const booleanSetting = (key: string, fallback: boolean): boolean => {
    const value = env[key] ?? fallback;
    if (
      value !== true &&
      value !== false &&
      value !== 'true' &&
      value !== 'false'
    )
      throw new Error(`Invalid ${key}`);
    const parsed = value === true || value === 'true';
    result[key] = parsed;
    return parsed;
  };
  const researchPlanningEnabled = booleanSetting(
    'RESEARCH_PLANNING_ENABLED',
    false,
  );
  const allRoadTest = booleanSetting('ALL_ROAD_COMPARISON_TEST_ENABLED', false);
  const allRoadLocal = booleanSetting(
    'ALL_ROAD_COMPARISON_LOCAL_ENABLED',
    false,
  );
  if (
    allRoadLocal &&
    !allRoadBoundary({ ...env, ALL_ROAD_COMPARISON_TEST_ENABLED: false })
  )
    throw new Error(
      'Local ALL_ROAD requires the explicitly approved authenticated loopback research database.',
    );
  if (allRoadTest) {
    const url = new URL(String(env.DATABASE_URL));
    if (
      !['development', 'test'].includes(String(env.NODE_ENV)) ||
      !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ||
      !decodeURIComponent(url.pathname).endsWith('_test')
    )
      throw new Error(
        'ALL_ROAD comparison rollout requires an isolated loopback *_test database.',
      );
  }
  const researchScenarioReadEnabled = booleanSetting(
    'RESEARCH_SCENARIO_READ_ENABLED',
    false,
  );
  if (
    (researchPlanningEnabled || researchScenarioReadEnabled) &&
    !['development', 'test'].includes(String(env.NODE_ENV))
  )
    throw new Error(
      'Research scenario reads and planning are allowed only in development or test.',
    );
  const integerSetting = (
    key: string,
    fallback: number,
    minimum: number,
    maximum: number,
  ): number => {
    const value = Number(env[key] ?? fallback);
    if (!Number.isSafeInteger(value) || value < minimum || value > maximum)
      throw new Error(`Invalid ${key}`);
    result[key] = value;
    return value;
  };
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
  const optimizerBreakevenTimeoutMs = Number(
    env.OPTIMIZER_BREAKEVEN_TIMEOUT_MS ?? 10_000,
  );
  if (
    !Number.isSafeInteger(optimizerBreakevenTimeoutMs) ||
    optimizerBreakevenTimeoutMs < 1
  )
    throw new Error('Invalid OPTIMIZER_BREAKEVEN_TIMEOUT_MS');
  result.OPTIMIZER_BREAKEVEN_TIMEOUT_MS = optimizerBreakevenTimeoutMs;
  const eirUploadEnabled = booleanSetting('EIR_UPLOAD_ENABLED', false);
  const eirBrowserReadEnabled = booleanSetting(
    'EIR_BROWSER_READ_ENABLED',
    false,
  );
  if (
    eirBrowserReadEnabled &&
    env.NODE_ENV !== 'development' &&
    env.NODE_ENV !== 'test'
  )
    throw new Error(
      'EIR_BROWSER_READ_ENABLED is allowed only in development or test.',
    );
  const optimizerResearchDemoEnabled = booleanSetting(
    'OPTIMIZER_RESEARCH_DEMO_ENABLED',
    false,
  );
  if (
    optimizerResearchDemoEnabled &&
    env.NODE_ENV !== 'development' &&
    env.NODE_ENV !== 'test'
  )
    throw new Error(
      'OPTIMIZER_RESEARCH_DEMO_ENABLED is allowed only in development or test.',
    );
  result.OPTIMIZER_RESEARCH_DEMO_ENABLED = optimizerResearchDemoEnabled;
  const eirReviewMutationsEnabled = booleanSetting(
    'EIR_REVIEW_MUTATIONS_ENABLED',
    false,
  );
  if (
    eirReviewMutationsEnabled &&
    env.NODE_ENV !== 'development' &&
    env.NODE_ENV !== 'test'
  )
    throw new Error(
      'EIR_REVIEW_MUTATIONS_ENABLED is allowed only in development or test.',
    );
  const catalogWritesEnabled = booleanSetting('CATALOG_WRITES_ENABLED', false);
  if (
    catalogWritesEnabled &&
    env.NODE_ENV !== 'development' &&
    env.NODE_ENV !== 'test'
  )
    throw new Error(
      'CATALOG_WRITES_ENABLED is allowed only in development or test.',
    );
  const eirUploadDevToken = env.EIR_UPLOAD_DEV_TOKEN ?? '';
  if (typeof eirUploadDevToken !== 'string')
    throw new Error('Invalid EIR_UPLOAD_DEV_TOKEN');
  result.EIR_UPLOAD_DEV_TOKEN = eirUploadDevToken;
  result.EIR_REVIEW_MUTATIONS_ENABLED = eirReviewMutationsEnabled;
  result.EIR_BROWSER_READ_ENABLED = eirBrowserReadEnabled;
  const eirLocalDemoEnabled = booleanSetting('EIR_LOCAL_DEMO_ENABLED', false);
  if (
    eirLocalDemoEnabled &&
    env.NODE_ENV !== 'development' &&
    env.NODE_ENV !== 'test'
  )
    throw new Error(
      'EIR_LOCAL_DEMO_ENABLED is allowed only in development or test.',
    );
  result.EIR_LOCAL_DEMO_ENABLED = eirLocalDemoEnabled;
  const eirLocalStorePath = env.EIR_LOCAL_STORE_PATH ?? '';
  if (typeof eirLocalStorePath !== 'string')
    throw new Error('Invalid EIR_LOCAL_STORE_PATH');
  if (
    eirLocalStorePath.trim().length > 0 &&
    env.NODE_ENV !== 'development' &&
    env.NODE_ENV !== 'test'
  )
    throw new Error(
      'EIR_LOCAL_STORE_PATH is allowed only in development or test.',
    );
  if (eirLocalDemoEnabled && !eirLocalStorePath.trim())
    throw new Error(
      'EIR_LOCAL_STORE_PATH is required when EIR_LOCAL_DEMO_ENABLED=true.',
    );
  if (eirLocalStorePath.trim())
    validateLocalStorePath(eirLocalStorePath.trim());
  result.EIR_LOCAL_STORE_PATH = eirLocalStorePath.trim();
  if (eirUploadEnabled) {
    if (env.NODE_ENV !== 'development' && env.NODE_ENV !== 'test')
      throw new Error(
        'EIR_UPLOAD_ENABLED is allowed only in development or test.',
      );
    if (Buffer.byteLength(eirUploadDevToken, 'utf8') < 32)
      throw new Error(
        'EIR_UPLOAD_DEV_TOKEN must contain at least 32 bytes when EIR_UPLOAD_ENABLED=true.',
      );
  }
  const ocrExtractTimeoutMs = Number(env.OCR_EXTRACT_TIMEOUT_MS ?? 30_000);
  if (
    !Number.isSafeInteger(ocrExtractTimeoutMs) ||
    ocrExtractTimeoutMs < 1 ||
    ocrExtractTimeoutMs > 300_000
  )
    throw new Error('Invalid OCR_EXTRACT_TIMEOUT_MS');
  result.OCR_EXTRACT_TIMEOUT_MS = ocrExtractTimeoutMs;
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
  const planningWorkerEnabled = booleanSetting(
    'PLANNING_WORKER_ENABLED',
    false,
  );
  const optimizerIntegrationVerified = booleanSetting(
    'OPTIMIZER_INTEGRATION_VERIFIED',
    false,
  );
  const solverBudgetSeconds = integerSetting(
    'PLANNING_SOLVER_TIME_BUDGET_S',
    45,
    1,
    60,
  );
  const workerLeaseMs = integerSetting(
    'PLANNING_WORKER_LEASE_MS',
    90_000,
    1,
    300_000,
  );
  integerSetting('PLANNING_WORKER_POLL_INTERVAL_MS', 1_000, 100, 60_000);
  const workerId = env.PLANNING_WORKER_ID ?? '';
  if (typeof workerId !== 'string' || workerId.length > 128)
    throw new Error('Invalid PLANNING_WORKER_ID');
  if (
    planningWorkerEnabled &&
    (workerId.trim().length === 0 || workerId.trim() !== workerId)
  )
    throw new Error(
      'PLANNING_WORKER_ID is required when PLANNING_WORKER_ENABLED=true',
    );
  result.PLANNING_WORKER_ID = workerId;
  if (planningWorkerEnabled && !optimizerIntegrationVerified)
    throw new Error(
      'PLANNING_WORKER_ENABLED requires OPTIMIZER_INTEGRATION_VERIFIED=true',
    );
  if (workerLeaseMs < solverBudgetSeconds * 1000 + 20_000)
    throw new Error(
      'PLANNING_WORKER_LEASE_MS must cover the F5 HTTP deadline with safety margin',
    );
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
  result.FRONTEND_ORIGINS = parseFrontendOrigins(env);
  const database =
    env.DATABASE_URL ??
    'postgresql://bargelink:change_me@localhost:5433/bargelink';
  if (typeof database !== 'string') throw new Error('Invalid DATABASE_URL');
  if (!['postgres:', 'postgresql:'].includes(new URL(database).protocol))
    throw new Error('Invalid DATABASE_URL');
  result.DATABASE_URL = database;
  const sessionEir = booleanSetting('EIR_SESSION_WORKFLOW_ENABLED', false);
  Object.assign(result, validateAuthEnvironment(env));
  if (
    sessionEir &&
    (result.AUTH_ENABLED !== true ||
      result.AUTH_COOKIE_PROFILE !== 'loopback_http' ||
      !['development', 'test'].includes(String(env.NODE_ENV)) ||
      eirUploadEnabled ||
      eirReviewMutationsEnabled ||
      eirLocalDemoEnabled ||
      eirLocalStorePath.trim())
  )
    throw new Error(
      'EIR session workflow requires isolated loopback auth without legacy EIR gates/storage.',
    );
  return result;
}
