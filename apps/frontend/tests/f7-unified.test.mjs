import assert from 'node:assert/strict'
import { before, after, test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

let vite, UnifiedComparison, comparisonBundleView, tlcComparisonView, bundle
before(async () => {
  vite = await createServer({ configFile: false, envDir: false, appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } })
  const load = p => vite.ssrLoadModule('/src/' + p)
  ;({ UnifiedComparison } = await load('components/comparison/UnifiedComparison.tsx'))
  ;({ comparisonBundleView } = await load('components/comparison/comparisonPresentation.ts'))
  ;({ tlcComparisonView } = await load('components/comparison/tlcComparisonView.ts'))
  const { MOCK_PLAN_DETAIL_RESPONSES } = await load('data/mockPlanningFixtures.ts')
  const { MOCK_F7_COMPARISONS } = await load('data/mockComparisonFixtures.ts')
  const { buildF6PlanBundle } = await load('utils/planningHelpers.ts')
  const { buildF7ComparisonBundle } = await load('utils/comparisonHelpers.ts')
  const plan = MOCK_PLAN_DETAIL_RESPONSES.succeeded_shape
  bundle = buildF7ComparisonBundle({ f6Bundle: buildF6PlanBundle(plan, [], 'mock_ui_shape_only'), baselineResponse: MOCK_F7_COMPARISONS[plan.id] })
})
after(async () => { await vite?.close() })
const html = view => renderToStaticMarkup(createElement(UnifiedComparison, { view }))

// Explicit synthetic unit fixture, no tariff/optimizer/operational result claim.
function fixture() {
  const assignments = [{ shipment_id: 'TEST_L1', option: 'ROAD', trip_id: null }, { shipment_id: 'TEST_L2', option: 'MULTIMODAL', trip_id: 'TEST_J1' }]
  const plan = { assignments, metrics: { total_cost_vnd: '800', total_co2e_kg: '40' }, verification: { violations: [] } }
  const data = { planId: 'TEST_PLAN', scenarioId: 'TEST_SCENARIO', inputHash: 'TEST_HASH', counts: { lots: 2, containers: 5, teu: 8 }, milp: { status: 'OPTIMAL', plan }, comparison: { all_road: { ...plan, assignments: assignments.map(a => ({ ...a, option: 'ROAD', trip_id: null })), metrics: { total_cost_vnd: '1000', total_co2e_kg: '100' }, verification: { violations: ['R7: emissions exceeded'] } }, delta: { vnd: '200', percent: '20' }, heuristic_status: 'NOT_IMPLEMENTED' } }
  const detail = { id: data.planId, objectiveMode: 'cheapest', inputSnapshot: { scenarioId: data.scenarioId, inputHash: data.inputHash, f5Input: { model: { shipments: [{ id: 'TEST_L1', n20: 2, n40: 0 }, { id: 'TEST_L2', n20: 0, n40: 3 }], trips: [{ id: 'TEST_J1', chartered: false }] } } } }
  return { data, detail }
}
test('Demo shares layout, labels synthetic provenance, retains supplied values', () => {
  const view = comparisonBundleView(bundle), output = html(view)
  for (const text of ['DEMO / MÔ PHỎNG', 'Thông tin kế hoạch', 'Chỉ số tổng quan', 'Cơ cấu vận tải', 'Bảng đối chiếu', 'Chi tiết mở rộng']) assert.ok(output.includes(text), text)
  assert.equal(view.rows.find(r => r.key === 'milp').cost, bundle.optimal.totalCostVnd)
  assert.equal(view.rows.length, 3)
  assert.match(output, /không phải kết quả tính toán thực/)
})
test('Backend R7 baseline remains plotted, dimmed, and delta is preserved', () => {
  const { data, detail } = fixture(), view = tlcComparisonView(data, detail), output = html(view)
  assert.equal(view.rows[0].referenceInvalid, true)
  assert.deepEqual(view.delta, { vnd: '200', percent: '20' })
  assert.match(output, /Không đáp ứng giới hạn phát thải/)
  assert.match(output, /không phải so sánh hai phương án đều hợp lệ/)
  assert.match(output, /opacity="0.35"/)
  assert.match(output, /R7: emissions exceeded/)
  assert.equal(view.rows.length, 2)
  assert.ok(!output.includes('>Heuristic</text>'))
})
test('ROAD/MULTIMODAL totals use each selected unit and unique trip identity', () => {
  const { data, detail } = fixture(), milp = tlcComparisonView(data, detail).rows[1]
  assert.deepEqual(milp.splits, { shipments: { road: 1, multimodal: 1 }, containers: { road: 2, multimodal: 3 }, teu: { road: 2, multimodal: 6 } })
  assert.equal(milp.scheduled, 1)
  assert.equal(milp.charter, 0)
})
test('missing or foreign scenario allocation metadata never becomes zero', () => {
  const { data, detail } = fixture()
  for (const other of [null, { ...detail, inputSnapshot: { ...detail.inputSnapshot, scenarioId: 'OTHER' } }, { ...detail, inputSnapshot: { ...detail.inputSnapshot, inputHash: 'OTHER' } }]) {
    const view = tlcComparisonView(data, other)
    assert.deepEqual(view.rows[1].splits.teu, { road: null, multimodal: null })
    assert.equal(view.rows[1].scheduled, null)
    assert.match(html(view), /Chưa có dữ liệu theo TEU/)
  }
})
test('missing MILP and heuristic produce no fabricated values or columns', () => {
  const { data, detail } = fixture()
  data.milp.plan = null
  data.comparison.delta = null
  const view = tlcComparisonView(data, detail)
  assert.equal(view.rows[1].cost, null)
  assert.equal(view.delta.vnd, null)
  assert.match(html(view), /Chưa có dữ liệu/)
  const demo = comparisonBundleView({ ...bundle, heuristic: { ...bundle.heuristic, availability: 'missing_baseline' } })
  assert.equal(demo.rows.length, 2)
})
