import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

let vite
let React
let overview
let charts
let dashboardUtils
let apiClient

before(async () => {
  vite = await createServer({
    configFile: false,
    envDir: false,
    appType: 'custom',
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  })
  React = await import('react')
  overview = await vite.ssrLoadModule('/src/pages/OverviewPage.tsx')
  charts = await vite.ssrLoadModule('/src/components/overview/OverviewCharts.tsx')
  dashboardUtils = await vite.ssrLoadModule('/src/utils/overviewDashboard.ts')
  apiClient = await vite.ssrLoadModule('/src/api/client.ts')
})

after(async () => {
  await vite?.close()
})

function shipment(overrides = {}) {
  return {
    id: 'shipment-1',
    referenceCode: 'SYN-001',
    originNodeId: 'origin-1',
    destinationNodeId: 'destination-1',
    originNode: { id: 'origin-1', code: 'KCN001', name: 'KCN Quế Võ', nodeType: 'industrial_park', province: 'Bắc Ninh' },
    destinationNode: { id: 'destination-1', code: 'ICD001', name: 'ICD Quế Võ', nodeType: 'icd', province: 'Bắc Ninh' },
    containers20ft: 2,
    containers40ft: 1,
    containerCount: 3,
    teuTotal: 4,
    readyAt: '2026-12-12T01:00:00.000Z',
    cutoffAt: '2026-12-13T01:00:00.000Z',
    dataLabel: 'synthetic',
    sourceName: 'Synthetic test fixture',
    sourceUrl: null,
    sourceRetrievedAt: null,
    createdAt: '2026-12-11T00:00:00.000Z',
    updatedAt: '2026-12-11T00:00:00.000Z',
    ...overrides,
  }
}

test('shipment pagination loads every page and keeps Backend total separate', async () => {
  const requested = []
  const result = await dashboardUtils.loadAllPages(async (page) => {
    requested.push(page)
    return {
      data: page < 3 ? [shipment({ id: `shipment-${page}` })] : [],
      meta: { page, limit: 1, total: 2, totalPages: 2 },
    }
  }, new AbortController().signal)
  assert.deepEqual(requested, [1, 2])
  assert.equal(result.total, 2)
  assert.equal(result.records.length, 2)
})

test('shipment metrics use Backend totals and expose synthetic provenance', () => {
  const summary = dashboardUtils.shipmentSummary([
    shipment(),
    shipment({ id: 'shipment-2', containers20ft: 0, containers40ft: 2, containerCount: 2, teuTotal: 4, dataLabel: 'real' }),
  ], 2)
  assert.equal(summary.total, 2)
  assert.equal(summary.containers, 5)
  assert.equal(summary.teu, 8)
  assert.equal(summary.containers20ft, 2)
  assert.equal(summary.containers40ft, 3)
  assert.equal(summary.containsSynthetic, true)
})

test('container mix chart shows readable sizes and source quantities', () => {
  const data = dashboardUtils.shipmentSummary([shipment()], 1)
  const markup = renderToStaticMarkup(createElement(charts.ContainerMix, { data }))
  assert.match(markup, /20 ft/)
  assert.match(markup, /40 ft/)
  assert.match(markup, /aria-label="20 ft: 2; 40 ft: 1"/)
})

test('origin chart uses location names and cutoff timeline handles invalid dates', () => {
  const row = shipment()
  const originMarkup = renderToStaticMarkup(createElement(charts.LocationBars, { records: [row] }))
  assert.match(originMarkup, /KCN Quế Võ/)
  assert.doesNotMatch(originMarkup, /origin-1/)
  const cutoffMarkup = renderToStaticMarkup(createElement(charts.CutoffTimeline, {
    records: [shipment({ cutoffAt: 'not-a-date' })],
    referenceTime: '2026-12-11T00:00:00.000Z',
  }))
  assert.match(cutoffMarkup, /Ngày cut-off.*chưa hợp lệ/)
})

test('dashboard uses friendly labels for exact synthetic F2 test location codes', () => {
  const row = shipment({
    originNode: { id: 'test-origin', code: 'F2_TEST_ORIGIN_V1', name: 'F2_TEST_ORIGIN_V1', nodeType: 'industrial_park', province: 'Bắc Ninh' },
    destinationNode: { id: 'test-destination', code: 'F2_TEST_DESTINATION_V1', name: 'F2_TEST_DESTINATION_V1', nodeType: 'icd', province: 'Bắc Ninh' },
  })
  const originMarkup = renderToStaticMarkup(createElement(charts.LocationBars, { records: [row] }))
  const timelineMarkup = renderToStaticMarkup(createElement(charts.CutoffTimeline, {
    records: [row],
    referenceTime: '2026-12-11T00:00:00.000Z',
  }))
  assert.match(originMarkup, /Điểm xuất phát kiểm thử/)
  assert.match(timelineMarkup, /Điểm xuất phát kiểm thử → Điểm đến kiểm thử/)
  assert.doesNotMatch(`${originMarkup}${timelineMarkup}`, /F2_TEST_(ORIGIN|DESTINATION)_V1/)
})

test('EIR overview counts visible records without claiming global coverage', () => {
  const summary = dashboardUtils.summarizeEir([
    { status: 'pending', dataLabel: 'synthetic' },
    { status: 'confirmed', dataLabel: 'synthetic' },
    { status: 'rejected', dataLabel: 'synthetic' },
  ], 3)
  assert.deepEqual(
    [summary.visibleCount, summary.pending, summary.confirmed, summary.rejected],
    [3, 1, 1, 1],
  )
  const mockSummary = dashboardUtils.summarizeMockEirDocuments([{
    dataLabel: 'synthetic',
    extract: { records: [{ status: 'pending' }, { status: 'confirmed' }] },
  }])
  assert.deepEqual(
    [mockSummary.visibleCount, mockSummary.pending, mockSummary.confirmed],
    [2, 1, 1],
  )
})

test('EIR 404 is shown as unavailable with technical detail kept separate', async () => {
  const error = new apiClient.ApiClientError({ kind: 'http', statusCode: 404, message: 'Not Found' })
  const result = dashboardUtils.describeEirReadError(error)
  assert.equal(result.message, 'Danh sách EIR nghiên cứu hiện chưa khả dụng.')
  assert.doesNotMatch(result.message, /404|Not Found/)
  assert.match(result.diagnostics[0], /HTTP 404/)
})

test('Overview first render has business KPIs and no service-health/navigation duplicate panels', async () => {
  const { DataModeProvider } = await vite.ssrLoadModule('/src/context/DataModeContext.tsx')
  const markup = renderToStaticMarkup(createElement(DataModeProvider, { initialMode: 'api' }, createElement(overview.OverviewPage)))
  for (const label of ['Lô hàng', 'Container', 'Kế hoạch đã lưu', 'Tới hạn chốt trong 48 giờ']) {
    assert.ok(markup.includes(`<dt>${label}</dt>`), `missing KPI ${label}`)
  }
  assert.doesNotMatch(markup, /overview-stat__icon/)
  for (const step of ['Nhập lô hàng', 'Lập kế hoạch', 'Xem kết quả']) {
    assert.ok(markup.includes(step), `missing step ${step}`)
  }
  assert.match(markup, /Cơ cấu container/)
  assert.match(markup, /Lô hàng theo điểm xuất phát/)
  assert.match(markup, /Hạn chốt sắp tới/)
  assert.match(markup, /Kế hoạch gần nhất/)
  assert.match(markup, /Việc cần làm/)
  assert.doesNotMatch(markup, /PostgreSQL \/ PostGIS|Python Optimizer|Python OCR|Các màn hình chức năng/)
})

test('sidebar lists visible business routes without right-side badges and links health to system status', async () => {
  const [{ AppShell }, { DataModeProvider }, { NAV_PAGES }] = await Promise.all([
    vite.ssrLoadModule('/src/components/layout/AppShell.tsx'),
    vite.ssrLoadModule('/src/context/DataModeContext.tsx'),
    vite.ssrLoadModule('/src/config/navigation.ts'),
  ])
  const healthState = {
    kind: 'ready',
    health: { status: 'ok', db: 'up', optimizer: 'up', ocr: 'up' },
    checkedAt: '2026-12-11T00:00:00.000Z',
  }
  const markup = renderToStaticMarkup(createElement(DataModeProvider, { initialMode: 'api' }, createElement(AppShell, {
    activePage: 'overview',
    currentPage: NAV_PAGES[0],
    healthState,
    children: null,
  })))
  const sidebar = markup.match(/<nav class="sidebar__nav"[\s\S]*?<\/nav>/)?.[0]
  assert.ok(sidebar)
  assert.deepEqual([...sidebar.matchAll(/href="#\/(overview|shipments|eir|planning|results|comparison|what-if|catalog)"/g)].map((match) => match[1]), NAV_PAGES.filter(page => !page.hidden).map(({ id }) => id))
  assert.doesNotMatch(sidebar, /nav-item__code/)
  assert.match(markup, /href="#\/system-status"/)
})
