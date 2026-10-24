const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { readFileSync, readdirSync } = require('node:fs');
const path = require('node:path');
const backend = path.resolve(__dirname, '../../apps/backend');
require(path.join(backend, 'node_modules/dotenv')).config({ path: path.join(backend, '.env'), quiet: true });
const { PrismaClient } = require(path.join(backend, 'dist/generated/prisma/client.js'));
const { PrismaPg } = require(path.join(backend, 'node_modules/@prisma/adapter-pg'));
assert.ok(process.env.DATABASE_URL, 'Set DATABASE_URL or copy apps/backend/.env.example to .env');
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 3000, statement_timeout: 3000 }) });
const api = (process.env.TEST_API_URL ?? 'http://localhost:3000/api/v1').replace(/\/$/, '');
const frontend = process.env.TEST_FRONTEND_URL ?? 'http://localhost:5173';
const get = (url, options) => fetch(url, { ...options, signal: AbortSignal.timeout(10000) });
after(async () => { await prisma.$disconnect(); });

test('Prisma connects to PostgreSQL 16 and executes a read-only PostGIS calculation', async () => {
  const rows = await prisma.$queryRaw`SELECT current_database() AS database, current_setting('server_version_num')::int AS version, PostGIS_Version() AS postgis, ST_AsText(ST_SetSRID(ST_MakePoint(106.0, 21.0), 4326)) AS point`;
  assert.equal(rows[0].database, new URL(process.env.DATABASE_URL).pathname.slice(1));
  assert.ok(rows[0].version >= 160000 && rows[0].version < 170000);
  assert.match(rows[0].postgis, /^3\./);
  assert.equal(rows[0].point, 'POINT(106 21)');
});

test('all repository migrations are applied once with matching checksums', async () => {
  const migrations = await prisma.$queryRaw`SELECT migration_name, checksum, finished_at, rolled_back_at FROM "_prisma_migrations" ORDER BY started_at`;
  const directory = path.join(backend, 'prisma/migrations');
  const names = readdirSync(directory, { withFileTypes: true }).filter(entry => entry.isDirectory()).map(entry => entry.name);
  assert.ok(names.length > 0);
  for (const name of names) {
    const applied = migrations.filter(row => row.migration_name === name && row.finished_at !== null && row.rolled_back_at === null);
    assert.equal(applied.length, 1, `Migration not successfully applied exactly once: ${name}`);
    const checksum = createHash('sha256').update(readFileSync(path.join(directory, name, 'migration.sql'))).digest('hex');
    assert.equal(applied[0].checksum, checksum, `Changed applied migration: ${name}`);
  }
  assert.ok(migrations.every(row => row.finished_at !== null || row.rolled_back_at !== null), 'Unresolved migration failure');
});

test('live NestJS reports real database and both internal Python services up', async () => {
  const response = await get(`${api}/health`);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: 'ok', db: 'up', optimizer: 'up', ocr: 'up' });
});

test('CORS permits the configured frontend origin', async () => {
  const response = await get(`${api}/health`, { method: 'OPTIONS', headers: { Origin: frontend, 'Access-Control-Request-Method': 'GET' } });
  assert.equal(response.status, 204);
  assert.equal(response.headers.get('access-control-allow-origin'), frontend);
});

test('unknown API route returns the unified error envelope without internal details', async () => {
  const response = await get(`${api}/foundation-route-does-not-exist`);
  assert.equal(response.status, 404);
  const body = await response.json();
  assert.deepEqual(Object.keys(body).sort(), ['error', 'message', 'path', 'statusCode', 'timestamp']);
  assert.equal(body.statusCode, 404);
  assert.equal(body.path, '/api/v1/foundation-route-does-not-exist');
  assert.ok(Number.isFinite(Date.parse(body.timestamp)));
});

test('Swagger publishes the versioned health endpoint', async () => {
  const url = new URL(api);
  const response = await get(`${url.origin}/api/docs-json`);
  assert.equal(response.status, 200);
  assert.ok((await response.json()).paths['/api/v1/health'].get);
});
