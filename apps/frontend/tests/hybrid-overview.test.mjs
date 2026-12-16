import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

let vite
let preview
let overview
let load

before(async () => {
  vite = await createServer({
    configFile: false,
    envDir: false,
    appType: 'custom',
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  })
  load = (path) => vite.ssrLoadModule(`/src/${path}`)
  preview = (await load('data/hybridResearchPreview.ts')).getHybridResearchPreview()
  overview = await load('utils/hybridOverview.ts')
})

after(async () => {
  await vite?.close()
})

const MODES = ['cheapest', 'balanced', 'green']

function withWindow(hash, run) {
  const calls = []
  const originalFetch = globalThis.fetch
  globalThis.window = { location: { hash }, addEventListener() {}, removeEventListener() {} }
  globalThis.fetch = (...args) => {
    calls.push(args)
    throw new Error('Hybrid overview must not call the network')
  }
  try {
    return run(calls)
  } finally {
    delete globalThis.window
    globalThis.fetch = originalFetch
  }
}

test('design matrix places all 30 scenarios once in 3 tiers × 2 seasons × 5 replicates', () => {
  const rows = overview.buildHybridDesignMatrix(preview)
  assert.deepEqual(rows.map((r) => r.tier), ['LOW', 'MEDIUM', 'HIGH'])
  const cells = rows.flatMap((r) =>
    r.seasons.flatMap((s) =>
      s.cells.map((cell, i) => {
        assert.ok(cell, `missing ${r.tier} ${s.season} R${i + 1}`)
        assert.equal(cell.scenarioId, `HYB_${r.tier}_${s.season.toUpperCase()}_R${i + 1}`)
        return cell
      }),
    ),
  )
  assert.equal(cells.length, 30)
  assert.equal(new Set(cells.map((c) => c.scenarioId)).size, 30)
  assert.equal(cells.filter((c) => c.admission.status === 'ADMITTED').length, 19)
  const rejected = cells.filter((c) => c.admission.status === 'REJECTED').map((c) => c.scenarioId).sort()
  assert.equal(rejected.length, 11)
  assert.deepEqual(rejected, [
    ...['DRY', 'WET'].flatMap((s) => [1, 2, 3, 4, 5].map((r) => `HYB_HIGH_${s}_R${r}`)),
    'HYB_MEDIUM_DRY_R4',
  ].sort())
})

test('allocation bars use evidence lot counts only, once per ADMITTED scenario, for every mode', () => {
  for (const mode of MODES) {
    const groups = overview.buildHybridAllocationGroups(preview, mode)
    assert.equal(groups.length, 6)
    const bars = groups.flatMap((g) => g.bars)
    assert.equal(bars.length, 19, mode)
    assert.equal(new Set(bars.map((b) => b.scenario.scenarioId)).size, 19, `${mode}: no duplicate scenario`)
    for (const bar of bars) {
      assert.equal(bar.status, 'OK', `${mode} ${bar.scenario.scenarioId}`)
      const e = bar.scenario.evidence[mode]
      assert.equal(bar.roadLots, e.roadLots)
      assert.equal(bar.multimodalLots, e.bargeLots)
      assert.equal(bar.roadLots + bar.multimodalLots, bar.scenario.shipmentCount)
      assert.equal(bar.totalLots, bar.scenario.shipmentCount)
    }
    for (const g of groups.filter((g) => g.tier === 'HIGH')) {
      assert.equal(g.bars.length, 0)
      assert.equal(g.rejected, 5)
    }
    const mediumDry = groups.find((g) => g.tier === 'MEDIUM' && g.season === 'dry')
    assert.equal(mediumDry.rejected, 1)
    assert.deepEqual(mediumDry.rejectedScenarios.map((s) => s.scenarioId), ['HYB_MEDIUM_DRY_R4'])
  }
})

test('a scenario whose evidence does not add up is reported missing, not drawn', () => {
  const broken = structuredClone(preview)
  const target = broken.scenarios.find((s) => s.scenarioId === 'HYB_LOW_DRY_R1')
  target.evidence.cheapest = { ...target.evidence.cheapest, roadLots: target.evidence.cheapest.roadLots + 1 }
  const removed = broken.scenarios.find((s) => s.scenarioId === 'HYB_LOW_WET_R2')
  delete removed.evidence.cheapest
  const bars = overview.buildHybridAllocationGroups(broken, 'cheapest').flatMap((g) => g.bars)
  const byId = Object.fromEntries(bars.map((b) => [b.scenario.scenarioId, b]))
  assert.equal(byId.HYB_LOW_DRY_R1.status, 'MISSING')
  assert.match(byId.HYB_LOW_DRY_R1.reason, /không khớp số lô/)
  assert.equal(byId.HYB_LOW_WET_R2.status, 'MISSING')
  assert.equal(bars.filter((b) => b.status === 'OK').length, 17)
})

test('flow counts come from pinned admission and evidence', () => {
  const flow = overview.buildHybridResearchFlow(preview)
  assert.equal(flow.total, 30)
  assert.equal(flow.admitted, 19)
  assert.equal(flow.rejected, 11)
  assert.equal(flow.modeRunsExpected, 57)
  assert.equal(flow.modeRunsWithEvidence, 57)
  assert.equal(flow.modeRunsOptimal, 57)
  assert.equal(flow.violationsTotal, 0)
  assert.deepEqual(flow.rejectionReasons, [{ reason: 'conservative gross precheck failed', count: 11 }])
  assert.equal(flow.evidenceTv1Ref, preview.evidenceTv1Ref)
})

test('explorer renders the three charts above the unchanged 30-row table without network calls', async () => {
  const { HybridScenarioExplorer } = await load('components/research/HybridScenarioExplorer.tsx')
  withWindow('#/planning?tab=hybrid&scenario=HYB_MEDIUM_WET_R3', (calls) => {
    const html = renderToStaticMarkup(createElement(HybridScenarioExplorer))
    const order = ['Ma trận 30 kịch bản', 'Phân bổ lô: xe tải và sà lan', 'Luồng xử lý và xác minh nghiên cứu', 'Danh sách 30 kịch bản', 'Kịch bản HYB_MEDIUM_WET_R3', 'Báo cáo nghiên cứu']
    const positions = order.map((t) => html.indexOf(t))
    assert.ok(positions.every((p) => p >= 0), JSON.stringify(positions))
    assert.deepEqual([...positions].sort((a, b) => a - b), positions)
    const cellIds = [...html.matchAll(/data-scenario="([^"]+)"[^>]*class="hybrid-cell hybrid-cell--(admitted|rejected)/g)].map((m) => m[1])
    assert.equal(cellIds.length, 30)
    assert.equal(new Set(cellIds).size, 30)
    const barIds = [...html.matchAll(/class="hybrid-alloc__row"[^>]*data-scenario="([^"]+)"/g)].map((m) => m[1])
    assert.equal(barIds.length, 19)
    assert.equal(new Set(barIds).size, 19)
    const md = ['R3', 'R4', 'R5'].map((r) => html.indexOf(r === 'R4' ? 'data-rejected="HYB_MEDIUM_DRY_R4"' : `data-scenario="HYB_MEDIUM_DRY_${r}"`, html.indexOf('Phân bổ lô: xe tải và sà lan')))
    assert.ok(md[0] > 0 && md[0] < md[1] && md[1] < md[2], `MEDIUM dry rows out of order ${md}`)
    assert.equal((html.match(/data-rejected="/g) ?? []).length, 1)
    assert.match(html, /hybrid-cell--selected[^>]*aria-pressed="true"|aria-pressed="true"[^>]*hybrid-cell--selected/)
    assert.match(html, /57\/57/)
    assert.match(html, /0 vi phạm/)
    assert.match(html, /không phải trạng thái solver đang chạy trực tiếp/)
    assert.match(html, /không phải trường hợp MILP đã giải rồi kết luận vô nghiệm/)
    assert.equal((html.match(/>Xem</g) ?? []).length, 30)
    assert.match(html, /Đang hiển thị 30\/30 kịch bản/)
    assert.doesNotMatch(html, /Gantt<\/h3>/)
    assert.deepEqual(calls, [])
  })
})
