import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createServer } from 'vite'

const apiBaseUrl = process.env.BARGELINK_OVERVIEW_LIVE_API_URL

test('dashboard reads shipment and saved-plan totals from every live NestJS page', {
  skip: !apiBaseUrl,
}, async () => {
  const vite = await createServer({
    configFile: false,
    root: process.cwd(),
    envDir: false,
    appType: 'custom',
    define: { 'import.meta.env.VITE_API_BASE_URL': JSON.stringify(apiBaseUrl) },
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  })
  try {
    // The API client schedules request timeouts through window.setTimeout (same shim as the other live tests).
    globalThis.window = { setTimeout, clearTimeout }
    const [shipmentsApi, plansApi, dashboard] = await Promise.all([
      vite.ssrLoadModule('/src/api/shipments.ts'),
      vite.ssrLoadModule('/src/api/plans.ts'),
      vite.ssrLoadModule('/src/utils/overviewDashboard.ts'),
    ])
    const signal = new AbortController().signal
    const shipmentResult = await dashboard.loadAllPages(
      (page, pageSignal) => shipmentsApi.listShipments({ page, limit: 100 }, pageSignal),
      signal,
    )
    const planResult = await dashboard.loadAllPages(
      (page, pageSignal) => plansApi.listPlans({ page, limit: 100 }, pageSignal),
      signal,
    )
    const summary = dashboard.shipmentSummary(shipmentResult.records, shipmentResult.total)

    assert.equal(shipmentResult.records.length, shipmentResult.total)
    assert.equal(summary.total, shipmentResult.total)
    assert.equal(summary.containers, shipmentResult.records.reduce((sum, row) => sum + row.containerCount, 0))
    assert.equal(summary.teu, shipmentResult.records.reduce((sum, row) => sum + row.teuTotal, 0))
    assert.equal(planResult.records.length, planResult.total)
    assert.ok(shipmentResult.records.every((row) => row.originNode?.name && row.destinationNode?.name))

    console.log(JSON.stringify({
      source: 'NestJS/PostgreSQL read API',
      shipments: summary.total,
      containers: summary.containers,
      teu: summary.teu,
      containers20ft: summary.containers20ft,
      containers40ft: summary.containers40ft,
      origins: new Set(shipmentResult.records.map((row) => row.originNode.id)).size,
      savedPlans: planResult.total,
    }))
  } finally {
    delete globalThis.window
    await vite.close()
  }
})
