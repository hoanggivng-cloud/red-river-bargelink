import { randomBytes } from 'node:crypto';
// This process uses an explicitly identified disposable DB. Each business
// mutation still needs a real role-specific session, exact Origin and CSRF.
process.env.NODE_ENV = 'test';
process.env.CATALOG_WRITES_ENABLED = 'true';
process.env.AUTH_ENABLED = 'true';
process.env.AUTH_COOKIE_PROFILE = 'loopback_http';
process.env.AUTH_PUBLIC_ORIGIN = 'http://127.0.0.1:5299';
process.env.FRONTEND_ORIGINS = 'http://127.0.0.1:5299';
process.env.AUTH_CSRF_KEY_ID = 'http-e2e';
process.env.AUTH_CSRF_KEY = randomBytes(48).toString('base64');
process.env.AUTH_THROTTLE_KEY = randomBytes(48).toString('base64');
