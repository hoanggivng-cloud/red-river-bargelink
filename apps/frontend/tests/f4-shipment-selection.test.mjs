import assert from 'node:assert/strict'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { after, before, test } from 'node:test'
import { createServer } from 'vite'

let vite
let presentation
let selectionMod

before(async () => {
  globalThis.window = { setTimeout, clearTimeout }
  vite = await createServer({
    configFile: false,
    envDir: false,
    appType: 'custom',
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  })
  ;[presentation, selectionMod] = await Promise.all([
    vite.ssrLoadModule('/src/components/planning/f4Presentation.ts'),
    vite.ssrLoadModule('/src/components/planning/F4Selection.tsx'),
  ])
})

after(async () => {
  await vite?.close()
  delete globalThis.window
})

function buildScenario(lotCount) {
  const kcnPool = ['KCN001', 'KCN002', 'KCN003', 'KCN004']
  const shipments = Array.from({ length: lotCount }, (_, idx) => {
    const num = String(idx + 1).padStart(3, '0')
    const c20 = idx % 3 === 0 ? 0 : (idx % 3) + 1
    const c40 = idx % 2 === 0 ? 1 : 0
    return {
      id: `ship-${num}`,
      referenceCode: `HYB_HIGH_WET_R5_L${num}`,
      origin: kcnPool[idx % kcnPool.length],
      containers20ft: c20,
      containers40ft: c40 === 0 && c20 === 0 ? 1 : c40,
      readyAt: '2026-11-23T00:00:00Z',
      cutoffAt: '2026-11-26T05:00:00Z',
    }
  })
  return {
    id: 'HYB_HIGH_WET_R5',
    dataLabel: 'synthetic',
    logisticsReady: false,
    verificationStatus: 'RESEARCH_ONLY',
    weekStart: '2026-11-23T00:00:00Z',
    season: 'wet',
    parameters: { epsilon_kgco2e: 3000, delta_vnd: 0 },
    trips: [],
    shipments,
  }
}

test('F4 Shipment Selection: renders all 44 lots, hides zero container types, filters by KCN & search, and computes exact totals', () => {
  const scenario = buildScenario(44)
  const selectedIds = ['ship-001', 'ship-002', 'ship-004']
  const html = renderToStaticMarkup(
    React.createElement(selectionMod.F4ShipmentSelection, {
      scenario,
      ids: selectedIds,
      onChange: () => {},
    }),
  )

  // 1. All 44 lots rendered
  assert.ok(html.includes('L001'))
  assert.ok(html.includes('L044'))
  assert.ok(html.includes('HYB_HIGH_WET_R5_L044'))
  assert.ok(html.includes('Tất cả KCN (44 lô)'))

  // 2. Zero container type hidden
  assert.equal(presentation.formatContainerComposition(2, 1), '2 × 20ft + 1 × 40ft')
  assert.equal(presentation.formatContainerComposition(0, 3), '3 × 40ft')
  assert.equal(presentation.formatContainerComposition(2, 0), '2 × 20ft')
  assert.ok(!html.includes('0 × 20ft'))
  assert.ok(!html.includes('0 × 40ft'))

  // 3. Filtering by KCN and search query
  const kcn2 = presentation.filterScenarioShipments(scenario.shipments, 'KCN002', '')
  assert.equal(kcn2.length, 11)
  assert.ok(kcn2.every((s) => s.origin === 'KCN002'))

  const byCode = presentation.filterScenarioShipments(scenario.shipments, 'ALL', 'L044')
  assert.equal(byCode.length, 1)
  assert.equal(byCode[0].id, 'ship-044')

  // 4. Selection totals across different KCNs (ship-001 KCN001: 0x20+1x40; ship-002 KCN002: 2x20+0x40; ship-004 KCN004: 0x20+1x40)
  const lots = presentation.selectedLots(scenario, selectedIds)
  const totals = presentation.selectionTotals(lots)
  assert.equal(totals.lots, 3)
  assert.equal(totals.containers, 4) // 1 + 2 + 1
  assert.equal(totals.teu, 6) // 2 + 2 + 2
  assert.ok(html.includes('3 lô · 4 container · 6 TEU'))

  // 5. Guidance note & empty state
  assert.ok(html.includes('Mỗi lô có thể gồm nhiều container. Các lô được chọn sẽ được kiểm tra khả năng sử dụng chung chuyến sà lan dựa trên tuyến đường, thời gian, sức chứa và rủi ro.'))
  const emptyHtml = renderToStaticMarkup(
    React.createElement(selectionMod.F4ShipmentSelection, {
      scenario,
      ids: [],
      onChange: () => {},
    }),
  )
  assert.ok(emptyHtml.includes('Chưa chọn lô hàng để so sánh chi phí.'))
})
