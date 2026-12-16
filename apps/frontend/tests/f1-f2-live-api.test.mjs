import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { createRequire } from 'node:module'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { access } from 'node:fs/promises'
import { createServer as createNetServer } from 'node:net'
import { fileURLToPath } from 'node:url'
import { after, before, test } from 'node:test'
import { createServer } from 'vite'

const enabled = process.env.RUN_LIVE_F1_F2_API_TESTS === '1'
const prefix = `F1F2-LIVE-${randomUUID()}`
const sourceName = 'f1-f2-live-api-test'
const backendRequire = createRequire(new URL('../../backend/package.json', import.meta.url))
const { Client } = backendRequire('pg')
const ExcelJS = backendRequire('exceljs')
const backendEntry = fileURLToPath(new URL('../../backend/dist/main.js', import.meta.url))
let database
let backend
let backendSpawnError
let vite
let api
let apiBaseUrl

function parseTestDatabaseUrl() {
  const value = process.env.BARGELINK_TEST_DATABASE_URL
  assert.ok(value, 'BARGELINK_TEST_DATABASE_URL must point to a disposable local test DB.')
  const url = new URL(value)
  assert.ok(
    new Set(['localhost', '127.0.0.1', '[::1]', '::1']).has(url.hostname),
    'The live API test only accepts a loopback PostgreSQL host.',
  )
  assert.ok(url.port, 'BARGELINK_TEST_DATABASE_URL must specify its port.')
  const databaseName = decodeURIComponent(url.pathname.slice(1))
  assert.match(databaseName, /_test$/, 'The PostgreSQL database name must end in _test.')
  return { value, databaseName }
}

async function assertPortIsFree(port) {
  const server = createNetServer()
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, '127.0.0.1', resolve)
  })
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))
}

async function startBackend(databaseUrl) {
  const port = Number(process.env.BARGELINK_TEST_API_PORT ?? 3101)
  assert.ok(Number.isSafeInteger(port) && port >= 1024 && port <= 65535, 'BARGELINK_TEST_API_PORT is invalid.')
  await assertPortIsFree(port)
  apiBaseUrl = `http://127.0.0.1:${port}/api/v1`
  backend = spawn(process.execPath, [backendEntry], {
    cwd: fileURLToPath(new URL('../../backend/', import.meta.url)),
    env: {
      ...process.env,
      DATABASE_URL: databaseUrl,
      PORT: String(port),
      NODE_ENV: 'development',
      // Writes are default-deny server-side; this disposable *_test database is
      // the only place the suite enables them (loopback-only, dev/test-only).
      CATALOG_WRITES_ENABLED: 'true',
      PLANNING_WORKER_ENABLED: 'false',
      OPTIMIZER_INTEGRATION_VERIFIED: 'false',
      FRONTEND_ORIGIN: 'http://127.0.0.1:5173',
    },
    stdio: 'ignore',
  })
  backend.once('error', (error) => { backendSpawnError = error })

  const deadline = Date.now() + 20_000
  while (Date.now() < deadline) {
    if (backendSpawnError) throw backendSpawnError
    if (backend.exitCode !== null || backend.signalCode !== null) {
      throw new Error(`NestJS exited before startup (code ${backend.exitCode}, signal ${backend.signalCode}).`)
    }
    try {
      const response = await fetch(`${apiBaseUrl}/locations?limit=1`)
      if (response.ok) return
    } catch {
      // The process is still starting; retry until the bounded startup deadline.
    }
    await new Promise((resolve) => setTimeout(resolve, 200))
  }
  throw new Error('NestJS did not become ready before the startup deadline.')
}

async function stopBackend() {
  if (!backend || backend.exitCode !== null || backend.signalCode !== null) return
  const exited = once(backend, 'exit')
  backend.kill('SIGTERM')
  let timeoutId
  await Promise.race([exited, new Promise((resolve) => { timeoutId = setTimeout(resolve, 5_000) })])
  clearTimeout(timeoutId)
  if (backend.exitCode === null && backend.signalCode === null) {
    const forceExit = once(backend, 'exit')
    backend.kill('SIGKILL')
    await forceExit
  }
}

async function makeWorkbook() {
  const workbook = new ExcelJS.Workbook()
  const locations = workbook.addWorksheet('Locations')
  locations.addRow(['code', 'name', 'nodeType', 'province', 'address', 'longitude', 'latitude', 'isActive', 'dataLabel', 'sourceName', 'sourceUrl', 'sourceRetrievedAt'])
  locations.addRow([`${prefix}-XLS-A`, 'Imported origin', 'icd', 'Bac Ninh', null, 106.1, 21.1, true, 'synthetic', sourceName, null, null])
  locations.addRow([`${prefix}-XLS-B`, 'Imported destination', 'seaport', 'Hai Phong', null, 106.7, 20.9, true, 'synthetic', sourceName, null, null])

  const routes = workbook.addWorksheet('Routes')
  routes.addRow(['code', 'originCode', 'destinationCode', 'mode', 'distanceKm', 'durationHours', 'dataLabel', 'sourceName', 'sourceUrl', 'sourceRetrievedAt'])
  routes.addRow([`${prefix}-XLS-R`, `${prefix}-XLS-A`, `${prefix}-XLS-B`, 'road', 50, 2, 'synthetic', sourceName, null, null])

  const tariffs = workbook.addWorksheet('Tariffs')
  tariffs.addRow(['code', 'name', 'mode', 'feeKind', 'basis', 'amountVnd', 'routeCode', 'validFrom', 'validTo', 'dataLabel', 'sourceName', 'sourceUrl', 'sourceRetrievedAt'])
  tariffs.addRow([`${prefix}-XLS-T`, 'Imported tariff', 'road', 'linehaul', 'per_teu', '1250000', `${prefix}-XLS-R`, '2026-01-01T00:00:00Z', null, 'synthetic', sourceName, null, null])

  const shipments = workbook.addWorksheet('Shipments')
  shipments.addRow(['referenceCode', 'originCode', 'destinationCode', 'containers20ft', 'containers40ft', 'readyAt', 'cutoffAt', 'dataLabel', 'sourceName', 'sourceUrl', 'sourceRetrievedAt'])
  shipments.addRow([`${prefix}-XLS-S`, `${prefix}-XLS-A`, `${prefix}-XLS-B`, 2, 3, '2026-12-07T01:00:00Z', '2026-12-07T07:00:00Z', 'synthetic', sourceName, null, null])
  return Buffer.from(await workbook.xlsx.writeBuffer())
}

async function cleanupTestRows() {
  await database.query('BEGIN')
  try {
    await database.query('DELETE FROM "lo_hang" WHERE "ten_nguon" = $1 AND "ma_tham_chieu" LIKE $2', [sourceName, `${prefix}%`])
    await database.query('DELETE FROM "bieu_phi" WHERE "ten_nguon" = $1 AND "ma" LIKE $2', [sourceName, `${prefix}%`])
    await database.query('DELETE FROM "tuyen" WHERE "ten_nguon" = $1 AND "ma" LIKE $2', [sourceName, `${prefix}%`])
    await database.query('DELETE FROM "diem_nut" WHERE "ten_nguon" = $1 AND "ma" LIKE $2', [sourceName, `${prefix}%`])
    await database.query('COMMIT')
  } catch (error) {
    await database.query('ROLLBACK')
    throw error
  }
  const remaining = await database.query(`
    SELECT
      (SELECT count(*) FROM "lo_hang" WHERE "ten_nguon" = $1 AND "ma_tham_chieu" LIKE $2) AS shipments,
      (SELECT count(*) FROM "bieu_phi" WHERE "ten_nguon" = $1 AND "ma" LIKE $2) AS tariffs,
      (SELECT count(*) FROM "tuyen" WHERE "ten_nguon" = $1 AND "ma" LIKE $2) AS routes,
      (SELECT count(*) FROM "diem_nut" WHERE "ten_nguon" = $1 AND "ma" LIKE $2) AS locations
  `, [sourceName, `${prefix}%`])
  assert.deepEqual(remaining.rows[0], { shipments: '0', tariffs: '0', routes: '0', locations: '0' })
}

before(async () => {
  if (!enabled) return
  const { value: databaseUrl, databaseName } = parseTestDatabaseUrl()
  await access(backendEntry)
  database = new Client({ connectionString: databaseUrl, connectionTimeoutMillis: 2_000 })
  await database.connect()
  const identity = await database.query('SELECT current_database() AS name, postgis_full_version() AS postgis_version')
  assert.equal(identity.rows[0]?.name, databaseName)
  assert.ok(identity.rows[0]?.postgis_version, 'The selected database must have PostGIS installed.')
  await startBackend(databaseUrl)

  globalThis.window = { setTimeout, clearTimeout }
  vite = await createServer({
    configFile: false,
    envDir: false,
    appType: 'custom',
    define: { 'import.meta.env.VITE_API_BASE_URL': JSON.stringify(apiBaseUrl) },
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  })
  api = await vite.ssrLoadModule('/src/api/catalog.ts')
  api = { ...api, ...(await vite.ssrLoadModule('/src/api/shipments.ts')) }
})

after(async () => {
  await vite?.close()
  await stopBackend()
  if (database) await database.end()
  delete globalThis.window
})

test('F1/F2 frontend API clients match live NestJS and isolated PostgreSQL/PostGIS', { skip: !enabled }, async () => {
  const locationIds = []
  const routeIds = []
  const tariffIds = []
  const shipmentIds = []
  const locationInput = (code, name) => ({
    code, name, nodeType: 'icd', province: 'Bac Ninh', longitude: 106.1,
    latitude: 21.1, dataLabel: 'synthetic', sourceName,
  })
  let primaryError

  try {
    const origin = await api.createLocation(locationInput(`${prefix}-A`, 'API origin'))
    locationIds.push(origin.id)
    const destination = await api.createLocation({ ...locationInput(`${prefix}-B`, 'API destination'), nodeType: 'seaport', longitude: 106.7, latitude: 20.9 })
    locationIds.push(destination.id)
    assert.equal(typeof origin.longitude, 'number')
    assert.equal((await api.getLocation(origin.id)).id, origin.id)
    assert.ok((await api.listLocations({ q: prefix, nodeType: 'icd' })).data.some(({ id }) => id === origin.id))
    assert.equal((await api.updateLocation(origin.id, { name: 'Updated API origin' })).name, 'Updated API origin')

    const route = await api.createRoute({
      code: `${prefix}-R`, originNodeId: origin.id, destinationNodeId: destination.id,
      mode: 'road', distanceKm: 42.5, durationHours: 1.25,
      dataLabel: 'synthetic', sourceName,
    })
    routeIds.push(route.id)
    assert.equal(route.originNode.id, origin.id)
    assert.equal((await api.getRoute(route.id)).distanceKm, 42.5)
    assert.ok((await api.listRoutes({ q: prefix, mode: 'road' })).data.some(({ id }) => id === route.id))
    assert.equal((await api.updateRoute(route.id, { distanceKm: 43 })).distanceKm, 43)

    const tariff = await api.createTariff({
      code: `${prefix}-T`, name: 'API tariff', mode: 'road', feeKind: 'linehaul',
      basis: 'per_teu', amountVnd: '1250000', routeId: route.id,
      validFrom: '2026-01-01T00:00:00.000Z', dataLabel: 'synthetic', sourceName,
    })
    tariffIds.push(tariff.id)
    assert.equal(tariff.amountVnd, '1250000')
    assert.equal((await api.getTariff(tariff.id)).route.id, route.id)
    assert.ok((await api.listTariffs({ q: prefix, basis: 'per_teu' })).data.some(({ id }) => id === tariff.id))
    assert.equal((await api.updateTariff(tariff.id, { amountVnd: '1300000' })).amountVnd, '1300000')

    const shipment = await api.createShipment({
      referenceCode: `${prefix}-SHIPMENT`, originNodeId: origin.id, destinationNodeId: destination.id,
      containers20ft: 2, containers40ft: 3,
      readyAt: '2026-12-07T01:00:00.000Z', cutoffAt: '2026-12-07T07:00:00.000Z',
      dataLabel: 'synthetic', sourceName,
    })
    shipmentIds.push(shipment.id)
    assert.equal(shipment.containerCount, 5)
    assert.equal(shipment.teuTotal, 8)
    assert.equal((await api.getShipment(shipment.id)).teuTotal, 8)
    assert.ok((await api.listShipments({ q: prefix })).data.some(({ id }) => id === shipment.id))
    assert.equal((await api.updateShipment(shipment.id, { containers40ft: 0 })).teuTotal, 2)

    const workbook = await makeWorkbook()
    const file = new File([workbook], 'f1-f2-live.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    })
    const dryRun = await api.importExcelWorkbook(file, true)
    assert.deepEqual(dryRun, {
      dryRun: true,
      status: 'validated',
      rowCounts: { Locations: 2, Routes: 1, Tariffs: 1, Shipments: 1 },
      totalRows: 5,
      errors: [],
    })
    assert.equal((await api.listLocations({ q: `${prefix}-XLS-A` })).meta.total, 0)

    const imported = await api.importExcelWorkbook(file, false)
    assert.equal(imported.status, 'imported')
    const importedLocations = await api.listLocations({ q: `${prefix}-XLS-` })
    locationIds.push(...importedLocations.data.map(({ id }) => id))
    const importedRoutes = await api.listRoutes({ q: `${prefix}-XLS-` })
    routeIds.push(...importedRoutes.data.map(({ id }) => id))
    const importedTariffs = await api.listTariffs({ q: `${prefix}-XLS-` })
    tariffIds.push(...importedTariffs.data.map(({ id }) => id))
    const importedShipments = await api.listShipments({ q: `${prefix}-XLS-` })
    shipmentIds.push(...importedShipments.data.map(({ id }) => id))
    assert.equal(importedLocations.meta.total, 2)
    assert.equal(importedRoutes.meta.total, 1)
    assert.equal(importedTariffs.meta.total, 1)
    assert.equal(importedShipments.meta.total, 1)
    assert.equal(importedShipments.data[0].teuTotal, 8)
  } catch (error) {
    primaryError = error
  }

  const cleanupErrors = []
  for (const id of shipmentIds) await api.deleteShipment(id).catch((error) => cleanupErrors.push(error))
  for (const id of tariffIds) await api.deleteTariff(id).catch((error) => cleanupErrors.push(error))
  for (const id of routeIds) await api.deleteRoute(id).catch((error) => cleanupErrors.push(error))
  for (const id of locationIds) await api.deleteLocation(id).catch((error) => cleanupErrors.push(error))
  try {
    await cleanupTestRows()
  } catch (error) {
    cleanupErrors.push(error)
  }

  if (primaryError || cleanupErrors.length) {
    throw new AggregateError(
      [primaryError, ...cleanupErrors].filter(Boolean),
      `F1/F2 live API test failed; cleanup errors: ${cleanupErrors.length}.`,
    )
  }
})
