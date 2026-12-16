import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { after, before, test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

const ARTIFACT = new URL('../src/data/research/hybrid/hybrid-allocation-evidence.v1.json', import.meta.url)
const PYTHON_MODULE = new URL('../../../services/optimizer/src/bargelink_optimizer/hybrid_allocation.py', import.meta.url)

let vite
let load
let preview
let adapter
let helpers
let raw
let evidence

before(async () => {
  vite = await createServer({
    configFile: false,
    envDir: false,
    appType: 'custom',
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  })
  load = (path) => vite.ssrLoadModule(`/src/${path}`)
  preview = (await load('data/hybridResearchPreview.ts')).getHybridResearchPreview()
  adapter = await load('data/hybridAllocationEvidence.ts')
  helpers = await load('utils/hybridResearch.ts')
  raw = readFileSync(ARTIFACT, 'utf8')
  evidence = await adapter.verifyHybridAllocationEvidence(raw, preview)
})

after(async () => {
  await vite?.close()
})

const sha = (text) => createHash('sha256').update(text, 'utf8').digest('hex')
const scenario = (id) => evidence.scenarios.find((row) => row.scenarioId === id)

/** Re-verify an edited artifact, bypassing only the file pin so the deeper checks run. */
async function verifyEdited(edit) {
  const json = JSON.parse(raw)
  edit(json)
  const text = `${JSON.stringify(json, null, 1)}\n`
  return adapter.verifyHybridAllocationEvidence(text, preview, { expectedSha256: sha(text) })
}

async function rejects(promise, pattern) {
  await assert.rejects(promise, (error) => {
    assert.equal(error.name, 'HybridAllocationEvidenceError')
    assert.match(error.problems.join(' | '), pattern)
    return true
  })
}

function withWindow(hash, run) {
  const calls = []
  const originalFetch = globalThis.fetch
  globalThis.window = { location: { hash }, addEventListener() {}, removeEventListener() {} }
  globalThis.fetch = (...args) => {
    calls.push(args)
    throw new Error('Hybrid research views must not call the network')
  }
  try {
    return run(calls)
  } finally {
    delete globalThis.window
    globalThis.fetch = originalFetch
  }
}

test('the artifact SHA-256 is pinned identically in the frontend and the optimizer', () => {
  const pinned = /ALLOCATION_SHA256 = "([0-9a-f]{64})"/.exec(readFileSync(PYTHON_MODULE, 'utf8'))[1]
  assert.equal(adapter.HYBRID_ALLOCATION_SHA256, pinned)
  assert.equal(sha(raw), pinned)
  assert.equal(evidence.artifactSha256, pinned)
})

test('verified evidence covers the 19 admitted scenarios x 3 modes and lists the 11 rejected', () => {
  assert.equal(evidence.scenarios.length, 19)
  assert.equal(evidence.scenarios.reduce((sum, row) => sum + Object.keys(row.modes).length, 0), 57)
  const admitted = preview.scenarios.filter((row) => row.admission.status === 'ADMITTED').map((row) => row.scenarioId)
  assert.deepEqual(evidence.scenarios.map((row) => row.scenarioId), admitted)
  assert.equal(evidence.rejected.length, 11)
  assert.ok(evidence.rejected.every((row) => row.reason === 'conservative gross precheck failed'))
  assert.equal(evidence.isPlan, false)
  assert.equal(evidence.logisticsReady, false)
  assert.equal(evidence.timing.ganttEligible, false)
  assert.equal(evidence.timing.status, 'ASSUMED_NOT_APPROVED')
  assert.doesNotMatch(raw, /TV1_BASE_CONTROL|BASE_CONTROL/)
})

test('every mode reconciles with the pinned preview evidence', () => {
  for (const row of evidence.scenarios) {
    const pinned = preview.scenarios.find((item) => item.scenarioId === row.scenarioId)
    const shipmentIds = row.shipments.map((item) => item.shipmentId).sort()
    for (const [mode, result] of Object.entries(row.modes)) {
      const counts = pinned.evidence[mode]
      const road = result.assignments.filter((item) => item.option === 'ROAD').length
      assert.deepEqual(result.assignments.map((item) => item.shipmentId).sort(), shipmentIds)
      assert.equal(road, counts.roadLots)
      assert.equal(result.assignments.length - road, counts.bargeLots)
      assert.equal(result.openedTrips.length, counts.tripsOpened)
      assert.equal(result.totalCostVnd, counts.totalCostVnd)
      assert.equal(result.totalCo2eKg, counts.totalCo2eKg)
      assert.equal(result.checks.length, 15)
      const cost = result.assignments.reduce((sum, item) => sum + BigInt(item.assignmentCostVnd), 0n)
        + result.openedTrips.reduce((sum, item) => sum + BigInt(item.costVnd), 0n)
      assert.equal(cost.toString(), counts.totalCostVnd)
    }
  }
})

test('known allocation for HYB_MEDIUM_WET_R3 green matches the solver evidence', () => {
  const green = scenario('HYB_MEDIUM_WET_R3').modes.green
  assert.equal(green.totalCostVnd, '290093500')
  assert.equal(green.totalCo2eKg, '8031')
  assert.equal(green.assignments.filter((row) => row.option === 'ROAD').length, 7)
  assert.deepEqual(green.openedTrips.map((row) => row.tripId), ['HYB_MEDIUM_WET_R3_J1', 'HYB_MEDIUM_WET_R3_J2'])
  assert.deepEqual(green.tripLoads.map((row) => [row.tripId, row.teu, row.grossKg, row.kgco2e]), [
    ['HYB_MEDIUM_WET_R3_J1', 48, 575150, 3834],
    ['HYB_MEDIUM_WET_R3_J2', 1, 12300, 110],
  ])
  const cheapest = scenario('HYB_MEDIUM_WET_R3').modes.cheapest
  assert.equal(cheapest.assignments.filter((row) => row.option === 'ROAD').length, 8)
  assert.notEqual(cheapest.decisionSha256, green.decisionSha256)
})

test('corrupted, mismatched or incomplete evidence is rejected', async () => {
  await rejects(adapter.verifyHybridAllocationEvidence(raw.replace('"7"', '"8"'), preview), /SHA-256 của tệp/)
  await rejects(adapter.verifyHybridAllocationEvidence(`${raw} `, preview), /SHA-256 của tệp/)
  const first = (json) => json.scenarios.find((row) => row.scenario_id === 'HYB_MEDIUM_WET_R3').modes.green
  await rejects(verifyEdited((json) => first(json).assignments.push({ ...first(json).assignments[0] })), /bị gán hai lần|digest/)
  await rejects(verifyEdited((json) => first(json).assignments.pop()), /thiếu phân bổ|digest/)
  await rejects(
    verifyEdited((json) => {
      const row = first(json).assignments.find((item) => item.option === 'MULTIMODAL')
      row.trip_id = 'HYB_MEDIUM_WET_R3_C1'
    }),
    /chuyến mở không khớp|digest quyết định/,
  )
  await rejects(verifyEdited((json) => { first(json).total_cost_vnd = '290093501' }), /tổng chi phí/)
  await rejects(verifyEdited((json) => { first(json).trip_loads[0].teu = 47 }), /tải theo chuyến/)
  await rejects(verifyEdited((json) => { first(json).checks[0].holds = false }), /không đạt/)
  await rejects(verifyEdited((json) => { first(json).decision_sha256 = '0'.repeat(64) }), /digest quyết định không khớp/)
  await rejects(verifyEdited((json) => json.scenarios.pop()), /tập kịch bản có phân bổ/)
  await rejects(verifyEdited((json) => { json.rejected[0].reason = 'other' }), /REJECTED hoặc lý do/)
  await rejects(verifyEdited((json) => { json.manifest_sha256 = 'f'.repeat(64) }), /manifest/)
  await rejects(verifyEdited((json) => { json.timing.gantt_eligible = true }), /Gantt/)
  await rejects(
    verifyEdited((json) => {
      const trip = json.scenarios.find((row) => row.scenario_id === 'HYB_MEDIUM_WET_R3').trips.find((item) => item.trip_id === 'HYB_MEDIUM_WET_R3_J1')
      trip.capacity_teu = 40
    }),
    /vượt sức chở/,
  )
  await rejects(adapter.verifyHybridAllocationEvidence('{', preview, { expectedSha256: sha('{') }), /JSON/)
})

test('the F6 details view shows real assignments, ASSUMED schedule labels and no Gantt bars', async () => {
  const { HybridAllocationDetails } = await load('components/research/HybridAllocationView.tsx')
  const row = scenario('HYB_MEDIUM_WET_R3')
  const html = renderToStaticMarkup(createElement(HybridAllocationDetails, { evidence, scenario: row, mode: 'green' }))
  assert.equal((html.match(/>Chi tiết</g) ?? []).length, 26)
  assert.match(html, /HYB_MEDIUM_WET_R3_L001/)
  assert.match(html, /KCN002 → ICD001 → PORT001/)
  assert.match(html, /290\.093\.500 VND/)
  assert.match(html, /7 \/ 19/)
  assert.match(html, /Đối soát đạt 15\/15/)
  assert.match(html, /48 \/ 48/)
  assert.match(html, /575\.150 \/ 1\.250\.000/)
  assert.match(html, /ASSUMED \(H06\), chưa duyệt/)
  assert.match(html, /Chưa có dữ liệu lịch trình được xác minh/)
  assert.match(html, /c6b4d29b257d…/)
  assert.doesNotMatch(html, /gantt-bar|<svg[^>]*gantt/i)
})

test('the F6 route renders Hybrid only under view=hybrid and keeps the plan results view', async () => {
  const { ResultsPage } = await load('pages/ResultsPage.tsx')
  const { DataModeContext } = await load('context/dataModeStore.ts')
  const render = () => renderToStaticMarkup(createElement(
    DataModeContext.Provider, { value: { dataMode: 'mock', mockVersion: 0, mockSimulation: 'normal' } }, createElement(ResultsPage),
  ))
  withWindow(helpers.getHybridResultsHash('HYB_MEDIUM_WET_R3', 'green'), (calls) => {
    const html = render()
    assert.match(html, /Kết quả vận chuyển · Nghiên cứu Hybrid/)
    assert.match(html, /OFFLINE VERIFIED RESEARCH/)
    assert.match(html, /Đang kiểm tra bằng chứng phân bổ/)
    assert.match(html, /aria-pressed="true"[^>]*>Xanh nhất</)
    assert.doesNotMatch(html, /BASE CONTROL/)
    assert.deepEqual(calls, [])
  })
  withWindow(helpers.getHybridResultsHash('HYB_HIGH_DRY_R2'), (calls) => {
    const html = render()
    assert.match(html, /conservative gross precheck failed/)
    assert.doesNotMatch(html, /Đang kiểm tra bằng chứng|Phân bổ từng lô<\/h3>|Mode tối ưu/)
    assert.deepEqual(calls, [])
  })
  withWindow('#/results?view=hybrid&scenario=..%2FHYB_LOW_DRY_R1', () => {
    assert.match(render(), /Mã kịch bản không có trong bộ đã kiểm chứng/)
  })
  withWindow('#/results', () => {
    const html = render()
    assert.match(html, /Kết quả vận chuyển/)
    assert.match(html, />Nghiên cứu Hybrid</)
    assert.doesNotMatch(html, /Kết quả vận chuyển · Nghiên cứu Hybrid/)
  })
})

test('hash helpers keep scenario and mode explicit', () => {
  assert.equal(helpers.getHybridResultsHash(), '#/results?view=hybrid')
  assert.equal(helpers.getHybridResultsHash('HYB_LOW_DRY_R1', 'balanced'), '#/results?view=hybrid&scenario=HYB_LOW_DRY_R1&mode=balanced')
  assert.equal(helpers.parseHybridMode('green'), 'green')
  assert.equal(helpers.parseHybridMode('fastest'), null)
  assert.equal(helpers.parseHybridMode(null), null)
})
