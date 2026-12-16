import assert from 'node:assert/strict'
import { before, after, test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

let vite, ui, helpers, TotalCostResult
before(async () => {
  vite = await createServer({ configFile: false, envDir: false, appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } })
  ui = await vite.ssrLoadModule('/src/components/planning/F4Selection.tsx')
  helpers = await vite.ssrLoadModule('/src/components/planning/f4Presentation.ts')
  ;({ TotalCostResult } = await vite.ssrLoadModule('/src/components/planning/ResearchTotalCostPanel.tsx'))
})
after(async () => { await vite?.close() })
const render = (component, props) => renderToStaticMarkup(createElement(component, props))
// Synthetic unit fixtures only, never installed as runtime fallback data.
const lots = [
  { id: 'SYN_1', referenceCode: 'SYN_TEST_L001', origin: 'SYN_KCN', containers20ft: 2, containers40ft: 1, cutoffAt: '2027-01-01T00:00:00Z' },
  { id: 'SYN_2', referenceCode: 'SYN_TEST_L002', origin: 'SYN_KCN', containers20ft: 0, containers40ft: 3, cutoffAt: '2027-01-02T00:00:00Z' },
]
test('percent input preserves exact Backend bps without rounding or replacing a configured limit', () => {
  for (const [input, expected] of [['10',1000], ['7.25',725], ['0.01',1], ['100',10000], ['1,23',123], ['0',0]]) assert.equal(helpers.percentToBps(input), expected)
  for (const input of ['', '100.01', '-1', '1.001', 'NaN', '1e1']) assert.equal(helpers.percentToBps(input), null)
})
test('checkbox lots expose source quantities, deadlines, bulk selection and exact selected totals', () => {
  const scenario = { shipments: lots }
  const output = render(ui.F4ShipmentSelection, { scenario, ids: ['SYN_1','SYN_2'], onChange() {} })
  assert.equal((output.match(/type="checkbox"/g) ?? []).length, 2)
  assert.equal((output.match(/checked=""/g) ?? []).length, 2)
  for (const text of ['2 lô · 6 container · 10 TEU', 'Chọn tất cả lô cùng SYN_KCN', 'Xóa toàn bộ lựa chọn', 'Hạn giao', '20ft', '40ft']) assert.ok(output.includes(text), text)
  assert.ok(!output.includes('multiple'))
  assert.deepEqual(helpers.selectionTotals(helpers.selectedLots({ shipments: lots }, ['SYN_1','FOREIGN'])), { lots:1, containers:3, teu:4 })
  assert.deepEqual(helpers.selectedLots({ shipments: [] }, ['SYN_1']), [])
})
test('trip decisions and separate check statuses use Backend data, not proximity or matching KCN', () => {
  const trip = { id: 'SYN_J1', code: 'SYN_TEST_J1', departureAt: '2027-01-01T00:00:00Z', fullCharter: false, capacityTeu: 2, selectable: false,
    reasons: ['SYN_TEST_L001: Không đáp ứng cut-off tại cảng.', 'SYN_TEST_L001: Xác suất lỡ tàu vượt β.', 'Tổng TEU tập lô vượt chuyến đã chọn.', 'Tổng gross tập lô thiếu hoặc vượt ngân sách nghiên cứu.'] }
  const output = render(ui.F4TripSelection, { trips: [trip], tripId: '', onChange() {} })
  for (const text of ['Không kịp thời hạn giao cảng', 'Rủi ro lỡ tàu vượt mức cho phép', 'Không đủ sức chứa', 'giới hạn tải trọng', 'Backend chưa cung cấp kết quả riêng']) assert.ok(output.includes(text), text)
  assert.match(output, /disabled=""/)
  assert.match(output, /Chưa thể so chi phí/)
  assert.doesNotMatch(output, />Không phù hợp</)
  assert.match(output, /chưa phải kết luận sà lan đắt hơn xe tải/)
  const allowed = render(ui.F4TripSelection, { trips: [{ ...trip, selectable:true, reasons:[] }], tripId:'', onChange() {} })
  assert.match(allowed, /Đủ điều kiện để so chi phí/)
  assert.match(allowed, /chưa kết luận phương án này rẻ hơn/)
  assert.equal(helpers.backendCheckLabel({ ...trip, perLot: [{ checks: { withinBeta: true } }] }, ['withinBeta']), 'Đạt kiểm tra từng lô')
  assert.equal(helpers.backendCheckLabel({ ...trip, perLot: [{ checks: { withinBeta: false } }] }, ['withinBeta']), 'Có lô không đáp ứng hoặc thiếu dữ liệu')
})
function reply() {
  return { scenarioId:'SYN_ONLY', serviceType:'FULL_CHARTER_COHORT', cohort:{ origin:'SYN_KCN', lotCount:2, containers20ft:2, containers40ft:1, totalTeu:4 },
    assessment:{ status:'OK', recommendation:'MULTIMODAL', roadCostVnd:'1000', multimodalCostVnd:'900', deltaVnd:'100', savingsPercent:'10', breakevenMinContainers:99, thresholdUnit:'MIXED_NO_SCALAR', missingInputs:[], notes:[] },
    fixedTripCostVnd:'500', result:{ barge_trips:1 }, risk:{ costVnd:'0' }, ledger:[], sensitivity:[], limitations:[], assumptions:[], sourceGaps:[], sources:{}, provenance:{} }
}
test('result displays whole-charter cost once and suppresses unsupported mixed-cohort scalar threshold', () => {
  const output = render(TotalCostResult, { reply: reply() })
  for (const text of ['1.000 VND','900 VND','100 VND','10%', 'không chia xuống từng lô', 'chưa có một ngưỡng hòa vốn chung', 'Nguồn và chi tiết tính toán']) assert.ok(output.includes(text), text)
  assert.ok(!output.includes('99 container'))
})
test('missing data or a missing recommendation never becomes a confident ROAD recommendation', () => {
  const data = reply()
  data.assessment = { ...data.assessment, status:'INSUFFICIENT_DATA', recommendation:null, roadCostVnd:null, multimodalCostVnd:null, deltaVnd:null, savingsPercent:null, missingInputs:['TEST_MISSING_FEE'], breakevenMinContainers:null }
  const output = render(TotalCostResult, { reply:data })
  assert.match(output, /Không có kết luận/)
  assert.match(output, /Chưa xác định/)
  assert.ok(!output.includes('Xe tải có chi phí thấp hơn.'))
  data.assessment.status='OK'; data.assessment.missingInputs=[]
  assert.match(render(TotalCostResult, { reply:data }), /Backend chưa đưa ra phương án/)
})
