import assert from 'node:assert/strict'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { test } from 'node:test'
import { createServer } from 'vite'

const liveUrl = process.env.BARGELINK_F4_LIVE_API_URL
const server = (url) => createServer({ configFile: false, root: process.cwd(), envDir: false, appType: 'custom',
  define: { 'import.meta.env.VITE_API_BASE_URL': JSON.stringify(url ?? 'http://127.0.0.1:3000/api/v1') },
  server: { middlewareMode: true, hmr: false, ws: false, watch: null } })

test('F4 view presents Backend decisions, hides missing conclusions and never allocates a shared vessel to a lot', async () => {
  const vite = await server()
  try {
    const { ResearchBreakevenResult } = await vite.ssrLoadModule('/src/components/planning/ResearchBreakevenPanel.tsx')
    // Explicit test-only API response; not installed as a runtime Mock fallback.
    const reply = {
      scenarioId: 'SYN_TEST_ONLY', serviceType: 'FULL_CHARTER', result: { total_teu: 40 },
      assessment: { status: 'INSUFFICIENT_DATA', recommendation: null, roadCostVnd: null, multimodalCostVnd: null,
        deltaVnd: null, savingsPercent: null, breakevenMinContainers: null, breakevenContinuous: null,
        thresholdWithinSelectedTrip: null, missingInputs: ['CHARTER_ALLOCATION_UNDEFINED'], notes: [] },
      comparison: { roadCostVnd: '160000000', multimodalVariableCostVnd: '124000000', fixedTripCostVnd: '30000000',
        allocatedFixedCostVnd: null, riskCostVnd: '0', multimodalCostVnd: null },
      components: { road: [], multimodal: [] }, limitations: [],
      provenance: { packageId: 'TEST_ONLY', datasetVersion: 'TEST_ONLY', sourceFiles: [] },
      eligibility: { unverifiedConditions: [] },
    }
    const missing = renderToStaticMarkup(React.createElement(ResearchBreakevenResult, { reply }))
    assert.ok(missing.includes('Chưa đủ dữ liệu để kết luận'))
    assert.ok(missing.includes('Chưa xác định cách chia phí'))
    assert.ok(!missing.includes('Theo phạm vi mô hình:'))
    reply.serviceType = 'SCHEDULED_SLOT'
    reply.comparison = { ...reply.comparison, fixedTripCostVnd: '0', allocatedFixedCostVnd: '0', multimodalCostVnd: '154000000' }
    reply.assessment = { ...reply.assessment, status: 'OK', recommendation: 'MULTIMODAL', roadCostVnd: '160000000',
      multimodalCostVnd: '154000000', deltaVnd: '6000000', savingsPercent: '3.75',
      breakevenMinContainers: 17, breakevenContinuous: { ratio: '50/3' }, thresholdUnit: 'CONTAINER_40FT', missingInputs: [] }
    const complete = renderToStaticMarkup(React.createElement(ResearchBreakevenResult, { reply }))
    for (const text of ['160.000.000 VND', '154.000.000 VND', '6.000.000 VND', '3.75%', '17 container 40ft', '50/3']) assert.ok(complete.includes(text), text)
  } finally { await vite.close() }
})

test('F4 live Nest→Python: eligibility, missing fees, 20/40 units, charter separation and scenario isolation', { skip: !liveUrl }, async () => {
  const vite = await server(liveUrl)
  try {
    globalThis.window = { setTimeout, clearTimeout }
    const api = await vite.ssrLoadModule('/src/api/researchPlanning.ts')
    const { ResearchBreakevenResult } = await vite.ssrLoadModule('/src/components/planning/ResearchBreakevenPanel.tsx')
    const scenarios = await api.listImportedScenarios()
    const scenario = scenarios.find((s) => s.id === 'HYB_MEDIUM_WET_R3')
    for (const shipment of [scenario.shipments[0], scenario.shipments.find((s) => s.containers20ft > 0)]) {
      const base = { scenarioId: scenario.id, shipmentId: shipment.id, betaBps: 1000 }
      const options = await api.listBreakevenOptions(base)
      for (const trip of options.trips) {
        if (!trip.selectable) {
          await assert.rejects(api.checkResearchBreakeven({ ...base, tripId: trip.id }), (e) => e.statusCode === 400)
          continue
        }
        const reply = await api.checkResearchBreakeven({ ...base, tripId: trip.id })
        assert.equal(reply.eligibility.selectable, true)
        assert.equal(reply.assessment.status, 'INSUFFICIENT_DATA')
        assert.equal(reply.assessment.recommendation, null)
        assert.equal(reply.assessment.breakevenMinContainers, null)
        assert.equal(reply.result.total_teu, shipment.containers20ft + shipment.containers40ft * 2)
        assert.match(reply.provenance.inputHash, /^[0-9a-f]{64}$/)
        assert.equal(reply.provenance.datasetVersion, 'hybrid-v1')
        assert.ok(reply.assessment.missingInputs.some((s) => s.includes('TOLL')))
        if (trip.fullCharter) {
          assert.equal(reply.comparison.allocatedFixedCostVnd, null)
          assert.equal(reply.comparison.multimodalCostVnd, null)
          assert.ok(reply.assessment.missingInputs.some((s) => s.includes('CHARTER_ALLOCATION_UNDEFINED')))
        } else {
          assert.equal(reply.comparison.fixedTripCostVnd, '0')
          assert.equal(reply.comparison.allocatedFixedCostVnd, '0')
        }
        const html = renderToStaticMarkup(React.createElement(ResearchBreakevenResult, { reply }))
        assert.ok(html.includes('Chưa đủ dữ liệu để kết luận'))
        assert.ok(html.includes(scenario.id))
      }
    }
    const base = { scenarioId: scenario.id, shipmentId: scenario.shipments[0].id, betaBps: 1000 }
    const foreign = scenarios.find((s) => s.id !== scenario.id)
    await assert.rejects(api.checkResearchBreakeven({ ...base, tripId: foreign.trips[0].id }), (e) => e.statusCode === 400)
    await assert.rejects(api.listBreakevenOptions({ ...base, shipmentId: foreign.shipments[0].id }), (e) => e.statusCode === 400)
  } finally { await vite.close() }
})
