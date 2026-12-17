import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { createServer } from 'vite'

let vite
const load = (path) => vite.ssrLoadModule(`/src/${path}`)

before(async () => {
  vite = await createServer({
    configFile: false,
    envDir: false,
    appType: 'custom',
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  })
})

after(async () => {
  await vite?.close()
})

// AUD-01 — the browser only enables Backend writes when the server says so.
test('AUD-01: capability parsing fails closed on anything but explicit true', async () => {
  const { parseServerCapabilities, CLOSED_CAPABILITIES } = await load('api/capabilities.ts')
  assert.deepEqual(parseServerCapabilities(null), CLOSED_CAPABILITIES)
  assert.deepEqual(parseServerCapabilities('yes'), CLOSED_CAPABILITIES)
  const parsed = parseServerCapabilities({
    catalogWrites: 'true',
    planCreate: 1,
    eirResearchRead: true,
    authentication: 'none',
  })
  assert.equal(parsed.catalogWrites, false)
  assert.equal(parsed.planCreate, false)
  assert.equal(parsed.eirResearchRead, true)
  assert.equal(parseServerCapabilities({ catalogWrites: true }).catalogWrites, true)
})

test('AUD-01: Backend write access is closed while loading, on error and when the server is read-only', async () => {
  const { resolveCatalogWriteAccess } = await load('context/writeAccess.ts')
  const { CLOSED_CAPABILITIES } = await load('api/capabilities.ts')
  for (const state of [
    { kind: 'loading' },
    { kind: 'error' },
    { kind: 'ready', capabilities: CLOSED_CAPABILITIES },
  ]) {
    const access = resolveCatalogWriteAccess('api', state)
    assert.equal(access.canWrite, false)
    assert.match(access.reason, /khóa|chỉ đọc|Đang kiểm tra|phiên đăng nhập/)
  }
  assert.equal(resolveCatalogWriteAccess('api', {
    kind:'ready',capabilities:{...CLOSED_CAPABILITIES,catalogWrites:true}
  }).canWrite,false) // Capability alone cannot grant M3-unassigned permissions.

  // Mock mode only touches the in-browser simulation store.
  assert.equal(resolveCatalogWriteAccess('mock', { kind: 'error' }).canWrite, true)
})

test('AUD-01: a server 403 write refusal is explained in Vietnamese without leaking internals', async () => {
  const { ApiClientError, formatApiError } = await load('api/client.ts')
  const original = globalThis.fetch
  const hadWindow = 'window' in globalThis
  if (!hadWindow) globalThis.window = globalThis
  globalThis.fetch = async () =>
    new Response(
      JSON.stringify({ statusCode: 403, code: 'CATALOG_WRITES_DISABLED', message: 'Catalogue and shipment writes are disabled' }),
      { status: 403, headers: { 'Content-Type': 'application/json' } },
    )
  try {
    const { apiPost } = await load('api/client.ts')
    await assert.rejects(apiPost('/shipments', {}), (error) => {
      assert.ok(error instanceof ApiClientError)
      assert.equal(error.statusCode, 403)
      assert.equal(error.code, 'CATALOG_WRITES_DISABLED')
      const formatted = formatApiError(error)
      assert.match(formatted.message, /chế độ chỉ đọc/)
      assert.doesNotMatch(formatted.message, /Catalogue|disabled/)
      return true
    })
  } finally {
    globalThis.fetch = original
    if (!hadWindow) delete globalThis.window
  }
})

// AUD-02 — exact vi-VN number formatting at display boundaries.
test('AUD-02: decimal strings never read 1000× too large', async () => {
  const f = await load('utils/numberFormat.ts')
  assert.equal(f.formatKgCo2eValue('360.000'), '360 kgCO₂e')
  assert.equal(f.formatKgCo2eValue('120.000'), '120 kgCO₂e')
  assert.equal(f.formatKgCo2eValue('1000.000'), '1.000 kgCO₂e')
  assert.equal(f.formatKgCo2eValue('12.125'), '12,125 kgCO₂e')
  assert.equal(f.formatKgCo2eValue('360000'), '360.000 kgCO₂e')
  assert.equal(f.formatKgCo2eValue(360), '360 kgCO₂e')
  assert.equal(f.formatVnd('18350000'), '18.350.000 VND')
  assert.equal(f.formatVnd(18350000), '18.350.000 VND')
  assert.equal(f.formatVnd('-4200000'), '-4.200.000 VND')
})

test('AUD-02: per-TEU values are exact quotients in vi-VN notation', async () => {
  const f = await load('utils/numberFormat.ts')
  // 125.034.200 VND over 39 TEU = 3.206.005,128… → whole đồng.
  assert.equal(f.formatVndPerTeu('125034200', 39), '3.206.005 VND/TEU')
  assert.equal(f.formatKgCo2ePerTeu('3248', 39), '83,28 kgCO₂e/TEU')
  assert.equal(f.formatKgCo2ePerTeu('360.000', 6), '60,00 kgCO₂e/TEU')
  assert.equal(f.formatVndPerTeu('100', 0), 'Chưa có dữ liệu')
  assert.equal(f.formatKgCo2ePerTeuValue(83.28), '83,28 kgCO₂e/TEU')
  // The raw calculation helper stays a machine decimal; only display changes.
  const { perTeu } = await load('utils/whatIfResearchComparison.ts')
  assert.equal(perTeu('125034200', 39), '3206005.13')
})

test('AUD-02: missing values are distinct from zero', async () => {
  const f = await load('utils/numberFormat.ts')
  for (const missing of [null, undefined, '', 'abc', Number.NaN, Number.POSITIVE_INFINITY]) {
    assert.equal(f.formatDecimalVi(missing), null)
    assert.equal(f.formatKgCo2eValue(missing), 'Chưa có dữ liệu')
    assert.equal(f.formatVnd(missing), 'Chưa có dữ liệu')
    assert.equal(f.formatPercentVi(missing), 'Chưa có dữ liệu')
  }
  assert.equal(f.formatKgCo2eValue('0.000'), '0 kgCO₂e')
  assert.equal(f.formatVnd('0'), '0 VND')
  assert.equal(f.formatPercentVi(0), '0,0%')
  assert.equal(f.formatDecimalVi('-0.000'), '0')
})

test('AUD-02: large values and decimal precision are exact', async () => {
  const f = await load('utils/numberFormat.ts')
  assert.equal(f.formatVnd('123456789012345678901'), '123.456.789.012.345.678.901 VND')
  assert.equal(f.formatDecimalVi('0.0005', { maxFractionDigits: 3 }), '0,001')
  assert.equal(f.formatDecimalVi('2.0045', { maxFractionDigits: 3 }), '2,005')
  assert.equal(f.formatDecimalVi('9999.9996', { maxFractionDigits: 3 }), '10.000')
  assert.equal(f.formatPercentVi(33.3333), '33,3%')
  assert.equal(f.formatPercentVi(12.08, 2), '12,08%')
  assert.equal(f.formatProbabilityPercent('0.0320'), '3,20%')
  assert.equal(f.formatProbabilityPercent('1'), '100,00%')
  assert.equal(f.formatCompactNumber(22_550_000), '22,6 tr')
  assert.equal(f.formatCompactNumber(0), '0')
})

test('AUD-02: printable/PDF report cells use vi-VN notation; Excel keeps machine numbers', async () => {
  const { reportCellText } = await load('utils/reportCellText.ts')
  assert.equal(reportCellText({ decimal: '360.000' }), '360')
  assert.equal(reportCellText({ decimal: '18350000' }), '18.350.000')
  assert.equal(reportCellText({ decimal: '0.0320' }), '0,032')
  assert.equal(reportCellText(33.33), '33,33')
  assert.equal(reportCellText(2026121118), '2026121118')
  assert.equal(reportCellText('Đa phương thức'), 'Đa phương thức')
  assert.equal(reportCellText(null), '')

  const { MOCK_PLAN_DETAIL_RESPONSES } = await load('data/mockPlanningFixtures.ts')
  const { MOCK_F7_COMPARISONS } = await load('data/mockComparisonFixtures.ts')
  const { buildF6PlanBundle } = await load('utils/planningHelpers.ts')
  const { createPlanReport } = await load('utils/planReport.ts')
  const { createPlanReportXlsx } = await load('utils/planReportXlsx.ts')
  const mock = buildF6PlanBundle(MOCK_PLAN_DETAIL_RESPONSES.succeeded_shape, [], 'mock_ui_shape_only')
  const report = createPlanReport(mock, ['overview', 'allocations'], MOCK_F7_COMPARISONS[mock.planId] ?? null, new Date('2026-12-14T00:00:00Z'))
  const text = report.tables.flatMap((table) => table.rows.flat().map(reportCellText)).join(' | ')
  assert.match(text, /Tổng phát thải \(kgCO₂e\) \| 360 \|/, 'total CO₂e "360.000" prints as 360')
  assert.match(text, /Tổng chi phí kế hoạch \(VND\) \| 18\.350\.000 \|/)
  assert.doesNotMatch(text, /\| (?:120|240|360)\.000 \|/)
  assert.match(text, /\b120\b/, 'allocation CO₂e "120.000" prints as 120')
  // Excel stores the exact machine value as a numeric cell, independent of locale.
  const archive = Buffer.from(createPlanReportXlsx(report)).toString('latin1')
  assert.match(archive, /t="n"><v>120<\/v>/)
  assert.doesNotMatch(archive, /<t xml:space="preserve">120\.000<\/t>/)
})

// AUD-04 — the data-source choice survives a reload but stores nothing privileged.
test('AUD-04: data-mode preference stores only the UI source and rejects other values', async () => {
  const store = new Map()
  const previousWindow = globalThis.window
  globalThis.window = {
    sessionStorage: {
      getItem: (key) => (store.has(key) ? store.get(key) : null),
      setItem: (key, value) => store.set(key, String(value)),
      removeItem: (key) => store.delete(key),
    },
  }
  try {
    const { readStoredDataMode, storeDataMode, clearStoredDataMode } = await load(
      'context/dataModePreference.ts',
    )
    assert.equal(readStoredDataMode(), null)
    storeDataMode('api')
    assert.equal(readStoredDataMode(), 'api')
    assert.deepEqual([...store.values()], ['api'])
    for (const [key] of store) assert.doesNotMatch(key, /token|auth|session_id|password/i)
    store.set([...store.keys()][0], 'admin')
    assert.equal(readStoredDataMode(), null, 'unknown stored values are ignored')
    clearStoredDataMode()
    assert.equal(store.size, 0)
  } finally {
    globalThis.window = previousWindow
  }
})

// AUD-09 — Backend opens the saved records tab; an explicit ?tab= always wins.
test('AUD-09: EIR default tab follows the data source', async () => {
  const { resolveEirTab } = await load('utils/eirTab.ts')
  assert.equal(resolveEirTab(null, 'api'), 'live')
  assert.equal(resolveEirTab(null, 'mock'), 'digitize')
  assert.equal(resolveEirTab('digitize', 'api'), 'digitize')
  assert.equal(resolveEirTab('statistics', 'mock'), 'statistics')
  assert.equal(resolveEirTab('unknown', 'api'), 'live')
})

// AUD-03/AUD-11 — planning dependencies are explained in business Vietnamese.
test('AUD-03/AUD-11: planning blockers carry no file names or developer jargon', async () => {
  const { validateF5Configuration } = await load('utils/planningHelpers.ts')
  const { OBJECTIVE_MODE_META } = await load('types/planning.ts')
  const result = validateF5Configuration({
    selectedShipments: [],
    objectiveMode: 'green',
    riskBetaText: '',
    emissionLimitText: '',
    maxCharteredText: '',
    randomSeedText: '',
  })
  assert.ok(result.missingGroupDependencies.length > 0)
  const text = JSON.stringify([result, OBJECTIVE_MODE_META])
  for (const jargon of [/\.ts\b/, /\.md\b/, /Decimal\(/, /bản ZIP/, /PlansController/, /f5-input-mapper/, /Chờ TV1/]) {
    assert.doesNotMatch(text, jargon)
  }
})

// Connected research workflow — the scenario/mode a reader was looking at is kept.
test('research workflow: What-if research comparison keeps scenario and mode from the URL', async () => {
  const { getWhatIfResearchHash } = await load('utils/hybridResearch.ts')
  assert.equal(getWhatIfResearchHash(), '#/what-if')
  assert.equal(getWhatIfResearchHash('HYB_MEDIUM_WET_R3', 'green'), '#/what-if?a=HYB_MEDIUM_WET_R3&modeA=green')
  assert.equal(getWhatIfResearchHash('HYB_MEDIUM_WET_R3'), '#/what-if?a=HYB_MEDIUM_WET_R3')

  const { createElement } = await import('react')
  const { renderToStaticMarkup } = await import('react-dom/server')
  const { WhatIfResearchComparison } = await load('components/research/WhatIfResearchComparison.tsx')
  const previousWindow = globalThis.window
  globalThis.window = { location: { hash: '#/what-if?a=HYB_MEDIUM_WET_R3&modeA=green&b=..%2Fbogus&modeB=fastest' } }
  try {
    const html = renderToStaticMarkup(
      createElement(WhatIfResearchComparison, { loadEvidence: () => new Promise(() => {}) }),
    )
    const [sideA, sideB] = html.split('Kịch bản B')
    assert.match(sideA, /value="HYB_MEDIUM_WET_R3" selected=""/)
    assert.match(sideA, /value="green" selected=""/)
    assert.doesNotMatch(html, /bogus/, 'unknown scenario ids are never rendered')
    assert.match(sideB, /value="cheapest" selected=""/, 'unknown modes fall back to the default')
    assert.doesNotMatch(sideB, /value="HYB_MEDIUM_WET_R3" selected=""/, 'B defaults to a different scenario than A')
  } finally {
    globalThis.window = previousWindow
  }
})

// Excel export: signed values (a lower-CO₂e delta) stay numeric cells.
test('Excel export keeps negative deltas as numeric cells', async () => {
  const { createPlanReportXlsx } = await load('utils/planReportXlsx.ts')
  const { buildHybridResearchReport } = await load('utils/hybridResearch.ts')
  const { getHybridResearchPreview } = await load('data/hybridResearchPreview.ts')
  const preview = getHybridResearchPreview()
  const scenario = preview.scenarios.find((row) => row.scenarioId === 'HYB_MEDIUM_WET_R3')
  const report = buildHybridResearchReport(preview, scenario, new Date('2026-12-14T00:00:00Z'))
  const archive = Buffer.from(createPlanReportXlsx(report)).toString('latin1')
  // Green vs cheapest: 290093500 − 287041000 VND and 8031 − 8184 kgCO₂e.
  assert.match(archive, /t="n"><v>3052500<\/v>/)
  assert.match(archive, /t="n"><v>-153<\/v>/)
  assert.doesNotMatch(archive, /<t xml:space="preserve">-153<\/t>/)

  const table = (cells) => ({ tables: [{ id: 't', name: 'T', headings: ['v'], rows: cells.map((cell) => [cell]) }], filename: 't', warning: '' })
  const cells = Buffer.from(createPlanReportXlsx(table([{ decimal: '-0.50' }, { decimal: '-0' }, -12.5, { decimal: '-12a' }]))).toString('latin1')
  assert.match(cells, /t="n"><v>-0\.5<\/v>/)
  assert.match(cells, /t="n"><v>0<\/v>/)
  assert.match(cells, /t="n"><v>-12\.5<\/v>/)
  assert.match(cells, /<t xml:space="preserve">-12a<\/t>/, 'non-numeric text is never coerced')
})

// EIR upload: the browser never gets an upload path from an operator token.
test('EIR browser upload stays locked and explains why for every server state', async () => {
  const { resolveEirBrowserUpload } = await load('utils/eirUploadAvailability.ts')
  const { CLOSED_CAPABILITIES } = await load('api/capabilities.ts')
  const states = [
    { kind: 'loading' },
    { kind: 'error' },
    { kind: 'ready', capabilities: CLOSED_CAPABILITIES },
    { kind: 'ready', capabilities: { ...CLOSED_CAPABILITIES, eirBrowserMutations: true } },
  ]
  for (const state of states) {
    const result = resolveEirBrowserUpload(state)
    assert.equal(result.available, false, state.kind)
    assert.ok(result.reason.length > 20, state.kind)
    assert.doesNotMatch(result.reason, /token|X-EIR|EIR_UPLOAD_DEV_TOKEN/i, 'no secret names in UI text')
  }
  assert.match(resolveEirBrowserUpload(states[2]).reason, /đăng nhập người vận hành/)
  assert.equal(resolveEirBrowserUpload(undefined).available, false, 'missing capability state stays closed')
})

test('Saved EIR history follows ?document= links, including ones opened while the tab is mounted', async () => {
  const source = (await import('node:fs')).readFileSync(
    new URL('../src/components/eir/LiveEirHistory.tsx', import.meta.url),
    'utf8',
  )
  assert.match(source, /getHashQueryParam\(window\.location\.hash, 'document'\)/)
  assert.match(source, /addEventListener\('hashchange'/)
  assert.match(source, /removeEventListener\('hashchange'/)
  assert.match(source, /<fieldset className="eir-readonly-controls" disabled>/, 'operator-only controls stay disabled')
  assert.doesNotMatch(source, /apiPost|method: 'POST'|x-eir-upload-token/i, 'saved history never writes')
})

test('EIR Backend digitize tab has no fake upload button and no edit/confirm instruction', async () => {
  const source = (await import('node:fs')).readFileSync(
    new URL('../src/components/eir/EirWorkspace.tsx', import.meta.url),
    'utf8',
  )
  assert.doesNotMatch(source, /Gửi chứng từ · chưa khả dụng/)
  assert.doesNotMatch(source, /handleUploadInApiMode/)
  assert.doesNotMatch(source, /x-eir-upload-token|EIR_UPLOAD_DEV_TOKEN|VITE_EIR/i)
})
