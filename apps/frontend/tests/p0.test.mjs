import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { PassThrough } from 'node:stream'
import { after, before, test } from 'node:test'
import { createElement } from 'react'
import { renderToPipeableStream, renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

let vite
let mock

before(async () => {
  globalThis.window = { location: { hash: '' }, setTimeout, clearTimeout }
  vite = await createServer({
    configFile: false,
    envDir: false,
    appType: 'custom',
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  })
  mock = await vite.ssrLoadModule('/src/services/mockDataService.ts')
})

after(async () => {
  await vite?.close()
  delete globalThis.window
})

function renderRoute(App, hash) {
  window.location.hash = hash
  return new Promise((resolve, reject) => {
    const output = new PassThrough()
    output.setEncoding('utf8')
    let markup = ''
    output.on('data', (chunk) => { markup += chunk })
    output.on('end', () => resolve(markup))
    output.on('error', reject)
    const stream = renderToPipeableStream(createElement(App), {
      onAllReady: () => stream.pipe(output),
      onError: reject,
    })
  })
}

test('P0 direct routes resolve through the App shell and lazy pages', async () => {
  const { default: App } = await vite.ssrLoadModule('/src/App.tsx')
  for (const [hash, expected] of [
    ['#/overview', /page-header__title">Tổng quan<\/h1>/],
    ['#/shipments', /Quản lý lô hàng/],
    ['#/eir?tab=digitize', /Số hóa và đối soát EIR/],
    ['#/eir', /Lịch sử EIR/],
    ['#/planning', /Chọn hàng cần giao, đặt mục tiêu/],
    ['#/planning?tab=f4', /1\. Chọn hàng cần vận chuyển/],
    ['#/planning?tab=f5', /Thiết lập kế hoạch vận tải/],
    ['#/results', /Kết quả vận chuyển/],
    ['#/comparison', /So sánh phương án/],
    ['#/what-if', /So sánh kịch bản nghiên cứu/],
    ['#/catalog', /page-header__title">Danh mục<\/h1>/],
    ['#/system-status', /Trạng thái hệ thống/],
  ]) {
    const markup = await renderRoute(App, hash)
    assert.match(markup, expected, hash)
    assert.doesNotMatch(markup, /class="feature-tag"|TV6-\d{2}/, hash)
  }
})

test('AUD-03: legacy F5 without server plan-create capability offers an input check, not a run', async () => {
  const { DataModeProvider } = await vite.ssrLoadModule('/src/context/DataModeContext.tsx')
  const { WeeklyPlanningPanel } = await vite.ssrLoadModule('/src/components/planning/WeeklyPlanningPanel.tsx')
  const markup = renderToStaticMarkup(createElement(DataModeProvider, { initialMode: 'api' }, createElement(WeeklyPlanningPanel)))
  assert.match(markup, /Kiểm tra dữ liệu đầu vào/)
  assert.doesNotMatch(markup, /Kiểm tra &amp; chạy lập kế hoạch tuần/)
  assert.doesNotMatch(markup, /Decimal\(|f5-input-mapper|Chờ TV1|Hỗ trợ v1/)
})

test('F1 Mock location CRUD, filtered pagination, empty, error and abort', async () => {
  const { mockDataService: service, resetMockStore, setMockSimulationBehavior } = mock
  const initial = await service.listLocations({ page: 1, limit: 1 })
  assert.equal(initial.data.length, 1)
  const second = await service.listLocations({ page: 2, limit: 1 })
  assert.equal(second.data.length, 1)
  assert.notEqual(initial.data[0].id, second.data[0].id)
  const { id: existingId, ...sample } = initial.data[0]
  const input = { ...sample, code: 'P0_QA', name: 'P0 QA fixture', sourceName: 'Frontend test' }
  try {
    const created = await service.createLocation(input)
    assert.notEqual(created.id, existingId)
    await assert.rejects(service.createLocation(input), { statusCode: 409 })
    await service.updateLocation(created.id, { name: 'P0 QA updated' })
    const filtered = await service.listLocations({ q: 'p0_qa', nodeType: sample.nodeType })
    assert.deepEqual(filtered.data.map(({ name }) => name), ['P0 QA updated'])
    await service.deleteLocation(created.id)
    await assert.rejects(service.getLocation(created.id), { statusCode: 404 })

    setMockSimulationBehavior('empty')
    assert.deepEqual((await service.listLocations({})).data, [])
    setMockSimulationBehavior('error')
    await assert.rejects(service.listLocations({}), { statusCode: 500 })
    setMockSimulationBehavior('slow')
    const controller = new AbortController()
    const pending = service.listLocations({}, controller.signal)
    controller.abort()
    await assert.rejects(pending, { name: 'AbortError' })
  } finally {
    setMockSimulationBehavior('normal')
    resetMockStore()
  }
})

test('F1 Mock route and tariff CRUD preserve filters and validate related inputs', async () => {
  const { mockDataService: service, resetMockStore } = mock
  const [routeSample] = (await service.listRoutes({ mode: 'road', limit: 1 })).data
  const [tariffSample] = (await service.listTariffs({ mode: 'road', limit: 1 })).data
  const routeInput = {
    code: 'P0_QA_ROUTE', mode: routeSample.mode, dataLabel: 'synthetic', sourceName: 'Frontend test',
    originNodeId: routeSample.originNodeId, destinationNodeId: routeSample.destinationNodeId,
  }
  try {
    await assert.rejects(service.createRoute({ ...routeInput, destinationNodeId: routeInput.originNodeId }), { statusCode: 400 })
    const route = await service.createRoute(routeInput)
    await service.updateRoute(route.id, { durationHours: 2 })
    const routes = await service.listRoutes({ q: routeInput.code, mode: routeInput.mode })
    assert.deepEqual(routes.data.map(({ id, durationHours }) => [id, durationHours]), [[route.id, 2]])

    const tariffInput = {
      code: 'P0_QA_TARIFF', name: 'P0 tariff', dataLabel: 'synthetic', sourceName: 'Frontend test',
      mode: route.mode, routeId: route.id, feeKind: tariffSample.feeKind, basis: tariffSample.basis,
      validFrom: tariffSample.validFrom, amountVnd: tariffSample.amountVnd,
    }
    await assert.rejects(service.createTariff({ ...tariffInput, amountVnd: '1.5' }), { statusCode: 400 })
    const tariff = await service.createTariff(tariffInput)
    await service.updateTariff(tariff.id, { name: 'Updated P0 tariff' })
    const tariffs = await service.listTariffs({ routeId: route.id, q: tariffInput.code })
    assert.deepEqual(tariffs.data.map(({ id, name }) => [id, name]), [[tariff.id, 'Updated P0 tariff']])
    await service.deleteTariff(tariff.id)
    await assert.rejects(service.getTariff(tariff.id), { statusCode: 404 })
    await service.deleteRoute(route.id)
    await assert.rejects(service.getRoute(route.id), { statusCode: 404 })
  } finally {
    resetMockStore()
  }
})

test('F2 Mock validates container counts and cutoff; CRUD and Excel dry-run preserve stored counts', async () => {
  const { mockDataService: service, resetMockStore } = mock
  const [sample] = (await service.listShipments({ page: 1, limit: 1 })).data
  const input = {
    referenceCode: 'P0_QA_SHIPMENT',
    originNodeId: sample.originNodeId,
    destinationNodeId: sample.destinationNodeId,
    containers20ft: 1,
    containers40ft: 1,
    readyAt: sample.readyAt,
    cutoffAt: sample.cutoffAt,
    dataLabel: 'synthetic',
    sourceName: 'Frontend test',
  }
  try {
    await assert.rejects(service.createShipment({ ...input, containers20ft: 0, containers40ft: 0 }), { statusCode: 400 })
    await assert.rejects(service.createShipment({ ...input, cutoffAt: input.readyAt }), { statusCode: 400 })
    const created = await service.createShipment(input)
    assert.deepEqual([created.containerCount, created.teuTotal], [2, 3])
    const updated = await service.updateShipment(created.id, { containers40ft: 2 })
    assert.deepEqual([updated.containerCount, updated.teuTotal], [3, 5])
    await service.deleteShipment(created.id)
    await assert.rejects(service.getShipment(created.id), { statusCode: 404 })

    const bytes = readFileSync(new URL('../public/templates/excel-import-v1.xlsx', import.meta.url))
    const beforeImport = await service.listShipments({ page: 1, limit: 100 })
    const validated = await service.importExcelWorkbook(new File([bytes], 'excel-import-v1.xlsx'), true)
    assert.deepEqual([validated.status, validated.dryRun, validated.errors.length], ['validated', true, 0])
    assert.deepEqual(await service.listShipments({ page: 1, limit: 100 }), beforeImport)
    await assert.rejects(service.importExcelWorkbook(new File([bytes], 'bad.csv'), true), { statusCode: 400 })
  } finally {
    resetMockStore()
  }
})

test('F2 filtered totals cover every page, while page totals stay separate', async () => {
  const service = mock.mockDataService
  const all = await service.listShipments({ page: 1, limit: 100 })
  const first = await service.listShipments({ page: 1, limit: 2 })
  const containers = all.data.reduce((n, s) => n + s.containers20ft + s.containers40ft, 0)
  const teu = all.data.reduce((n, s) => n + s.containers20ft + 2 * s.containers40ft, 0)
  assert.ok(all.meta.total > 2, 'mock needs more than one page')
  assert.deepEqual(
    [first.meta.filteredTotals.containerCount, first.meta.filteredTotals.teuTotal],
    [containers, teu],
  )
  const pageContainers = first.data.reduce((n, s) => n + s.containers20ft + s.containers40ft, 0)
  assert.ok(pageContainers < containers)
  const source = readFileSync(new URL('../src/pages/ShipmentsPage.tsx', import.meta.url), 'utf8')
  assert.match(source, /lô khớp bộ lọc/)
  assert.match(source, /tổng mọi trang: \$\{meta\.filteredTotals\.containerCount\} container/)
  assert.match(source, /trang \$\{meta\.page\}\/\$\{Math\.max\(1, meta\.totalPages\)\}: \$\{items\.length\} lô/)
})

test('F3 accepts a local PDF and reports empty, unsupported and unreadable files', async () => {
  const { validateClientEirUpload } = await vite.ssrLoadModule('/src/utils/eirValidation.ts')
  const bytes = readFileSync(new URL('../public/eir-fixtures/icd_valid_barge.pdf', import.meta.url))
  assert.equal((await validateClientEirUpload(new File([bytes], 'eir.pdf'))).detectedMimeType, 'application/pdf')
  assert.equal((await validateClientEirUpload(new File([], 'empty.pdf'))).code, 'UNREADABLE_DOCUMENT')
  assert.equal((await validateClientEirUpload(new File(['bad'], 'bad.png'))).code, 'UNSUPPORTED_MEDIA_TYPE')
  class UnreadableFile extends File {
    slice() {
      return { arrayBuffer: async () => { throw new DOMException('Read failed', 'NotReadableError') } }
    }
  }
  assert.equal((await validateClientEirUpload(new UnreadableFile([bytes], 'unreadable.pdf'))).code, 'UNREADABLE_DOCUMENT')
})

test('F3 Mock EIR requires a valid ISO 6346 check digit before confirmation', async () => {
  const { mockDataService: service, resetMockStore } = mock
  const { MOCK_EIR_DOCUMENTS } = await vite.ssrLoadModule('/src/data/mockEirFixtures.ts')
  try {
    const eir = await service.loadEirFixtureScenario('bad_check_digit')
    const [record] = eir.extract.records
    assert.equal(record.status, 'pending')
    assert.equal(record.can_confirm, false)
    assert.ok(record.validation_errors.some(({ code }) => code === 'ISO6346_CHECK_DIGIT'))
    await assert.rejects(service.decideEirRecord(eir.id, record.page, 'confirmed'), { code: 'EIR_BLOCKING_ERRORS' })
    const { container_number } = MOCK_EIR_DOCUMENTS.valid_icd_barge.extract.records[0].extracted_fields
    const fields = { ...record.extracted_fields, container_number }
    assert.equal((await service.validateEirRecord(eir.id, record.page, fields)).can_confirm, true)
    await service.decideEirRecord(eir.id, record.page, 'confirmed')
    const saved = (await service.listEirDocuments()).find(({ id }) => id === eir.id)
    assert.equal(saved.extract.records[0].status, 'confirmed')
    await assert.rejects(service.loadEirFixtureScenario('engine_unavailable'), { code: 'OCR_ENGINE_UNAVAILABLE' })
  } finally {
    resetMockStore()
  }
})

test('F4 identifies container profiles and preserves null results for incomplete input', async () => {
  const { buildInsufficientInputResponse, resolveContainerProfile } = await vite.ssrLoadModule('/src/utils/breakevenHelpers.ts')
  const { MOCK_BREAKEVEN_RESPONSES, isFixtureCompatibleWithProfile } = await vite.ssrLoadModule('/src/data/mockBreakevenFixtures.ts')
  assert.deepEqual([[0, 0], [1, 0], [0, 1], [1, 1]].map(([n20, n40]) => resolveContainerProfile(n20, n40)), [null, '20ft', '40ft', 'mixed'])
  const incomplete = buildInsufficientInputResponse({
    containerProfile: 'mixed', selectedTariffs: [], hasPenalty: false, isMockMode: true,
  })
  assert.equal(incomplete.status, 'INSUFFICIENT_DATA')
  assert.ok(incomplete.missing_items.some((item) => item.includes('D5')))
  assert.deepEqual([incomplete.road_total_vnd, incomplete.multimodal_total_vnd, incomplete.breakeven_point, incomplete.breakeven_p_star], [null, null, null, null])
  const fixture = MOCK_BREAKEVEN_RESPONSES.OK
  assert.deepEqual(
    [fixture.status, fixture.road_total_vnd, fixture.multimodal_total_vnd, fixture.breakeven_point, fixture.breakeven_p_star],
    ['OK', '5850000', '4640800', '50/3', null],
  )
  assert.equal(isFixtureCompatibleWithProfile(fixture.fixture_container_scope, '20ft'), true)
  assert.equal(isFixtureCompatibleWithProfile(fixture.fixture_container_scope, '40ft'), false)
})

test('F5 validates selected shipments and parameters; Mock and BASE CONTROL routes label their own source', async () => {
  const { evaluateShipmentF5Eligibility, summarizeSelectedShipments, validateF5Configuration } = await vite.ssrLoadModule('/src/utils/planningHelpers.ts')
  const { getResultsHash } = await vite.ssrLoadModule('/src/config/navigation.ts')
  const { BASE_CONTROL_PLAN_ID } = await vite.ssrLoadModule('/src/data/baseControlResearchAdapter.ts')
  const shipments = (await mock.mockDataService.listShipments({ page: 1, limit: 100 })).data
  const sample = shipments.find((shipment) => evaluateShipmentF5Eligibility(shipment).eligible)
  assert.ok(sample)
  const options = {
    selectedShipments: [sample], objectiveMode: 'cheapest', riskBetaText: '0.1',
    emissionLimitText: '', maxCharteredText: '', randomSeedText: '',
  }
  assert.deepEqual(validateF5Configuration(options).formErrors, [])
  assert.equal(validateF5Configuration(options).normalizedRiskBeta, '0.1')
  assert.equal(validateF5Configuration({ ...options, riskBetaText: '1.1' }).normalizedRiskBeta, null)
  assert.ok(validateF5Configuration({ ...options, selectedShipments: [] }).formErrors.length > 0)
  assert.ok(validateF5Configuration({ ...options, objectiveMode: 'greenest' }).formErrors.length > 0)
  const mixed = { ...sample, containers20ft: 1, containers40ft: 1, containerCount: 2, teuTotal: 3 }
  const aggregate = summarizeSelectedShipments([sample, mixed])
  assert.deepEqual([aggregate.eligibleCount, aggregate.mixedSizeCount, aggregate.totalTeu], [1, 1, sample.teuTotal + 3])
  const mockPlan = await mock.mockDataService.loadMockPlanScenario('succeeded_shape')
  assert.equal(getResultsHash(mockPlan.id, 'mock'), `#/results?source=mock&planId=${mockPlan.id}`)
  assert.equal(getResultsHash(BASE_CONTROL_PLAN_ID, 'research'), `#/results?source=research&planId=${BASE_CONTROL_PLAN_ID}`)
  assert.notEqual(mockPlan.id, BASE_CONTROL_PLAN_ID)
})

test('F6 renders a source mismatch instead of relabeling a foreign plan or selecting a default', async () => {
  const { ResultsPage } = await vite.ssrLoadModule('/src/pages/ResultsPage.tsx')
  const { DataModeContext } = await vite.ssrLoadModule('/src/context/dataModeStore.ts')
  const { apiDataService } = await vite.ssrLoadModule('/src/services/apiDataService.ts')
  const [plan] = (await mock.mockDataService.listPlans({ page: 1, limit: 1 })).data
  for (const [dataMode, query] of [
    ['mock', `source=api&planId=${plan.id}`],
    ['mock', `source=research&planId=${plan.id}`],
    ['api', `source=mock&planId=${plan.id}`],
    ['api', 'source=research'],
  ]) {
    window.location.hash = `#/results?${query}`
    const value = {
      dataMode,
      dataService: dataMode === 'api' ? apiDataService : mock.mockDataService,
      mockSimulation: 'normal',
      mockVersion: 0,
    }
    const markup = renderToStaticMarkup(createElement(DataModeContext.Provider, { value }, createElement(ResultsPage)))
    assert.match(markup, /Đường dẫn không khớp nguồn dữ liệu đang chọn/)
    assert.ok(!markup.includes(`value="${dataMode}:${plan.id}"`))
  }
})
