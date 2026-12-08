import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { createServer } from 'vite'

const id = '7a327913-ea48-4ef4-ad22-3223f2872101'
const otherId = 'e469764e-199a-43ba-9428-c044f27ced8d'
const allocationId = '8532471e-b6a7-4880-bf32-c5b00eed6d56'
const workbook = new File(['fixture for mocked HTTP'], 'test.xlsx')
let server
let api
let mock
let resetMockStore
let fetchAllPaginated
let verifyPlanAllocations

before(async () => {
  globalThis.window = { setTimeout, clearTimeout }
  server = await createServer({
    configFile: false,
    envDir: false,
    appType: 'custom',
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  })
  const [apiModule, mockModule, helpers] = await Promise.all([
    server.ssrLoadModule('/src/services/apiDataService.ts'),
    server.ssrLoadModule('/src/services/mockDataService.ts'),
    server.ssrLoadModule('/src/utils/planningHelpers.ts'),
  ])
  api = apiModule.apiDataService
  mock = mockModule.mockDataService
  resetMockStore = mockModule.resetMockStore
  fetchAllPaginated = helpers.fetchAllPaginated
  verifyPlanAllocations = helpers.verifyPlanAllocations
})

after(async () => {
  await server?.close()
  delete globalThis.window
})

function stubRequests(t, expected) {
  let index = 0
  const fetch = t.mock.method(globalThis, 'fetch', async (input, request) => {
    const next = expected[index++]
    assert.ok(next, 'Unexpected extra request')
    const url = new URL(input)
    assert.equal(request.method, next.method)
    assert.equal(url.pathname + url.search, '/api/v1' + next.path)
    next.check?.(request)
    return next.status === 204
      ? new Response(null, { status: 204 })
      : Response.json(next.body, { status: next.status ?? 200 })
  })
  return () => assert.equal(fetch.mock.callCount(), expected.length)
}

function listPage(data, page = 1, limit = 20, total = data.length) {
  return { data, meta: { page, limit, total, totalPages: Math.ceil(total / limit) } }
}

test('F1 catalog list, detail, create, update, delete and Backend errors', async (t) => {
  for (const [resource, singular, plural] of [
    ['locations', 'Location', 'Locations'],
    ['routes', 'Route', 'Routes'],
    ['tariffs', 'Tariff', 'Tariffs'],
  ]) {
    await t.test(resource, async (subtest) => {
      const path = '/' + resource
      const locationFields = { code: 'TV6-TEST', name: 'Catalog test' }
      const original = { id, ...locationFields }
      const updated = { ...original, name: 'Updated' }
      const verifyCalls = stubRequests(subtest, [
        { method: 'GET', path: path + '?page=2&limit=20', body: listPage([original], 2, 20, 21) },
        { method: 'GET', path: path + '/' + id, body: original },
        {
          method: 'POST', path, status: 201, body: original,
          check: (request) => assert.deepEqual(JSON.parse(request.body), locationFields),
        },
        {
          method: 'PATCH', path: path + '/' + id, body: updated,
          check: (request) => assert.deepEqual(JSON.parse(request.body), { name: 'Updated' }),
        },
        { method: 'DELETE', path: path + '/' + id, status: 204 },
        { method: 'GET', path: path + '/' + id, status: 404, body: { message: 'Missing' } },
        { method: 'GET', path, body: listPage([]) },
        { method: 'POST', path, status: 400, body: { message: ['required', 'invalid'] } },
        { method: 'DELETE', path: path + '/' + otherId, status: 409, body: { message: 'Referenced' } },
      ])

      assert.equal((await api['list' + plural]({ page: 2, limit: 20 })).meta.total, 21)
      assert.deepEqual(await api['get' + singular](id), original)
      assert.deepEqual(await api['create' + singular](locationFields), original)
      assert.deepEqual(await api['update' + singular](id, { name: 'Updated' }), updated)
      assert.equal(await api['delete' + singular](id), undefined)
      await assert.rejects(api['get' + singular](id), { statusCode: 404 })
      assert.deepEqual((await api['list' + plural]({})).data, [])
      await assert.rejects(api['create' + singular]({}), {
        statusCode: 400, details: ['required', 'invalid'],
      })
      await assert.rejects(api['delete' + singular](otherId), {
        statusCode: 409, message: 'Referenced',
      })
      verifyCalls()
    })
  }
})

test('F1 catalog lookups include records after page 10 and Mock details remain isolated', async (t) => {
  const verifyCalls = stubRequests(t, ['locations', 'routes'].flatMap((path) =>
    Array.from({ length: 11 }, (_, index) => {
      const page = index + 1
      const size = page === 11 ? 1 : 100
      const rows = Array.from({ length: size }, (_, row) => ({ id: path + '-' + page + '-' + row }))
      return {
        method: 'GET', path: '/' + path + '?page=' + page + '&limit=100',
        body: listPage(rows, page, 100, 1001),
      }
    }),
  ))
  assert.equal((await api.listAllLocations()).at(-1).id, 'locations-11-0')
  assert.equal((await api.listAllRoutes()).at(-1).id, 'routes-11-0')
  resetMockStore()
  for (const [list, read] of [
    [mock.listLocations, mock.getLocation],
    [mock.listRoutes, mock.getRoute],
    [mock.listTariffs, mock.getTariff],
  ]) {
    const { data: [record] } = await list({ page: 1, limit: 1 })
    assert.deepEqual(await read(record.id), record)
    await assert.rejects(read(id), { statusCode: 404 })
  }
  verifyCalls()
})

test('F2 shipment CRUD preserves 20/40-ft counts, TEU, timestamps and validation', async (t) => {
  const input = {
    originNodeId: id,
    destinationNodeId: otherId,
    containers20ft: 2,
    containers40ft: 3,
    readyAt: '2026-12-07T01:00:00.000Z',
    cutoffAt: '2026-12-07T07:00:00.000Z',
    dataLabel: 'synthetic',
    sourceName: 'TV6 test fixture',
  }
  const shipment = { ...input, id, containerCount: 5, teuTotal: 8, referenceCode: null }
  const updated = { ...shipment, containers40ft: 0, containerCount: 2, teuTotal: 2 }
  const verifyCalls = stubRequests(t, [
    { method: 'GET', path: '/shipments?page=1&limit=20', body: listPage([shipment]) },
    {
      method: 'POST', path: '/shipments', status: 201, body: shipment,
      check: (request) => assert.deepEqual(JSON.parse(request.body), input),
    },
    { method: 'GET', path: '/shipments/' + id, body: shipment },
    {
      method: 'PATCH', path: '/shipments/' + id, body: updated,
      check: (request) => assert.deepEqual(JSON.parse(request.body), { containers40ft: 0 }),
    },
    {
      method: 'PATCH', path: '/shipments/' + id, status: 400,
      body: { message: 'cutoffAt must be later than readyAt.' },
    },
    { method: 'DELETE', path: '/shipments/' + id, status: 204 },
    { method: 'GET', path: '/shipments/' + id, status: 404, body: { message: 'Missing' } },
  ])
  assert.deepEqual((await api.listShipments({ page: 1, limit: 20 })).data, [shipment])
  assert.equal((await api.createShipment(input)).teuTotal, 8)
  assert.deepEqual(await api.getShipment(id), shipment)
  assert.deepEqual(await api.updateShipment(id, { containers40ft: 0 }), updated)
  await assert.rejects(api.updateShipment(id, { cutoffAt: input.readyAt }), {
    statusCode: 400, message: 'cutoffAt must be later than readyAt.',
  })
  assert.equal(await api.deleteShipment(id), undefined)
  await assert.rejects(api.getShipment(id), { statusCode: 404 })
  verifyCalls()
})

test('F2 Excel checks the reply for the requested mode and preserves row errors', async (t) => {
  const rowCounts = { Locations: 0, Routes: 0, Tariffs: 0, Shipments: 1 }
  const validated = { dryRun: true, status: 'validated', totalRows: 1, rowCounts, errors: [] }
  const imported = { ...validated, dryRun: false, status: 'imported' }
  const missingField = { sheet: 'Shipments', row: 2, field: 'cutoffAt', message: 'Required' }
  const duplicate = { sheet: 'Locations', row: 2, field: 'code', message: 'Code already exists' }
  function request(dryRun, body, status = 201) {
    return {
      method: 'POST', path: '/imports/excel', status, body,
      check: ({ body: form, headers }) => {
        assert.equal(form.get('file').name, 'test.xlsx')
        assert.equal(form.get('dryRun'), String(dryRun))
        assert.equal(headers['Content-Type'], undefined)
      },
    }
  }
  const verifyCalls = stubRequests(t, [
    request(true, validated),
    request(false, imported),
    request(true, { ...validated, status: 'failed', errors: [missingField] }, 400),
    request(false, { ...imported, status: 'failed', errors: [duplicate] }, 409),
    request(true, imported),
    request(false, { ...imported, totalRows: 0 }),
    request(false, { ...imported, errors: [duplicate] }),
  ])
  assert.deepEqual(await api.importExcelWorkbook(workbook, true), validated)
  assert.deepEqual(await api.importExcelWorkbook(workbook, false), imported)
  for (const [dryRun, issue, statusCode] of [[true, missingField, 400], [false, duplicate, 409]]) {
    await assert.rejects(api.importExcelWorkbook(workbook, dryRun), (error) => {
      assert.equal(error.statusCode, statusCode)
      assert.deepEqual(error.payload.errors, [issue])
      return true
    })
  }
  await assert.rejects(api.importExcelWorkbook(workbook, true), { kind: 'response' })
  await assert.rejects(api.importExcelWorkbook(workbook, false), { kind: 'response' })
  await assert.rejects(api.importExcelWorkbook(workbook, false), { kind: 'response' })
  verifyCalls()
})

test('F5/F6 read verifies the selected plan and each allocation across pages', async (t) => {
  const road = {
    id: allocationId, shipmentId: otherId, mode: 'truck', bargeTripId: null,
    costVnd: '9007199254740993', co2eKg: '10.125', missProbability: null,
    createdAt: '2026-12-07T00:00:00.000Z',
  }
  const barge = {
    ...road, id: otherId, shipmentId: allocationId, mode: 'barge',
    bargeTripId: id, costVnd: null, co2eKg: null, missProbability: '0.0000',
  }
  const summary = {
    id, status: 'succeeded', objectiveMode: 'cheapest',
    totalCostVnd: road.costVnd, totalCo2eKg: '10.125', riskBeta: '0.1000',
  }
  const detail = {
    ...summary, assignments: [road, barge], inputSnapshot: {},
    outputSnapshot: { solve_status: 'OPTIMAL' },
  }
  const path = '/plans/' + id
  const verifyCalls = stubRequests(t, [
    { method: 'GET', path: '/plans?page=1&limit=20&status=succeeded', body: listPage([summary]) },
    { method: 'GET', path, body: detail },
    { method: 'GET', path: path + '/allocations?page=1&limit=1', body: listPage([road], 1, 1, 2) },
    { method: 'GET', path: path + '/allocations?page=2&limit=1', body: listPage([barge], 2, 1, 2) },
    { method: 'GET', path, body: { ...detail, id: otherId } },
    { method: 'GET', path: '/plans/invalid', status: 400, body: { message: 'Invalid UUID' } },
    { method: 'GET', path: '/plans/' + otherId + '/allocations', status: 404, body: { message: 'Missing' } },
  ])
  const list = await api.listPlans({ page: 1, limit: 20, status: 'succeeded' })
  const plan = await api.getPlanDetail(list.data[0].id)
  assert.deepEqual(plan, detail)
  const page = await fetchAllPaginated((number) =>
    api.listPlanAllocations(plan.id, { page: number, limit: 1 }),
  )
  assert.deepEqual(page.items, [road, barge])
  verifyPlanAllocations(plan, page)
  assert.throws(() => verifyPlanAllocations(plan, { ...page, items: [road, road] }), { kind: 'response' })
  assert.throws(() => verifyPlanAllocations(plan, {
    ...page, items: [road, { ...barge, shipmentId: otherId }],
  }), { kind: 'response' })
  assert.throws(() => verifyPlanAllocations(plan, {
    ...page, items: [road, { ...barge, missProbability: null }],
  }), { kind: 'response' })
  await assert.rejects(api.getPlanDetail(id), { kind: 'response' })
  await assert.rejects(api.getPlanDetail('invalid'), { statusCode: 400 })
  await assert.rejects(api.listPlanAllocations(otherId), { statusCode: 404 })
  verifyCalls()
})

test('offline and non-JSON responses stay errors and aborted reads do not dispatch', async (t) => {
  let calls = 0
  const fetch = t.mock.method(globalThis, 'fetch', async () => {
    if (++calls === 1) throw new TypeError('Offline')
    return new Response('<html>Unexpected document</html>')
  })
  const controller = new AbortController()
  controller.abort()
  await assert.rejects(api.listLocations({}, controller.signal), { name: 'AbortError' })
  assert.equal(fetch.mock.callCount(), 0)
  await assert.rejects(api.listLocations({}), { kind: 'network' })
  await assert.rejects(api.listLocations({}), { kind: 'response' })
  assert.equal(fetch.mock.callCount(), 2)
})
