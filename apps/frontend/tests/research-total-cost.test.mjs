import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import fs from 'node:fs'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { test } from 'node:test'
import { createServer } from 'vite'

const liveUrl = process.env.BARGELINK_TLC_LIVE_API_URL

test('Hybrid TLC is calculated through Nest/Python with a complete reconcilable ledger and live sensitivity', { skip: !liveUrl }, async () => {
  const require = createRequire(new URL('../../backend/package.json', import.meta.url))
  const canonicalize = require('canonicalize')
  const vite = await createServer({ configFile: false, root: process.cwd(), envDir: false, appType: 'custom',
    define: { 'import.meta.env.VITE_API_BASE_URL': JSON.stringify(liveUrl) },
    server: { middlewareMode: true, hmr: false, ws: false, watch: null } })
  try {
    globalThis.window = { setTimeout, clearTimeout }
    const api = await vite.ssrLoadModule('/src/api/researchPlanning.ts')
    const tlc = await vite.ssrLoadModule('/src/api/researchTotalCost.ts')
    const { TotalCostResult } = await vite.ssrLoadModule('/src/components/planning/ResearchTotalCostPanel.tsx')
    const scenarios = await api.listImportedScenarios()
    const s = scenarios.find((r) => r.id === 'HYB_MEDIUM_WET_R3')
    const byCode = (code) => s.shipments.find((r) => r.referenceCode === `${s.id}_${code}`)
    const baseline = { scenarioId: s.id, shipmentIds: [byCode('L002').id], betaBps: 1000 }
    const options = await tlc.getTlcOptions(baseline)
    const scheduled = options.trips.find((t) => !t.fullCharter && t.selectable)
    const reply = await tlc.calculateTlc({ ...baseline, tripId: scheduled.id, profileId: 'TLC_RESEARCH_SEPARATE_V1' })
    assert.equal(reply.verificationStatus, 'ASSUMED_NOT_VERIFIED')
    assert.equal(reply.assessment.status, 'OK')
    assert.equal(reply.assessment.roadCostVnd, '12880400')
    assert.equal(reply.assessment.multimodalCostVnd, '11703920')
    assert.equal(reply.assessment.deltaVnd, '1176480')
    assert.equal(reply.assessment.breakevenMinContainers, 1)
    assert.equal(reply.fixedTripCostVnd, '0')
    assert.equal(reply.result.total_teu, 2)
    for (const [mode, expected] of [['ROAD', reply.assessment.roadCostVnd], ['MULTIMODAL', reply.assessment.multimodalCostVnd]]) {
      const sum = reply.ledger.filter((r) => r.mode === mode || r.mode === 'COMMON')
        .reduce((n, r) => n + (r.contributionVnd === null ? 0n : BigInt(r.contributionVnd)), 0n)
      assert.equal(sum.toString(), expected)
    }
    for (const line of reply.ledger) for (const id of [...line.sourceIds, ...line.assumptionIds]) assert.ok(reply.sources[id]?.quote, id)
    assert.equal(reply.provenance.inputHash, createHash('sha256').update(canonicalize(reply.provenance.calculationInput)).digest('hex'))
    assert.ok(reply.ledger.some((r) => r.status === 'MISSING' && r.includedIn))
    const bundled = reply.sensitivity.find((r) => r.variant === 'BUNDLED_LIFTS')
    assert.ok(BigInt(bundled.assessment.multimodalCostVnd) < BigInt(reply.assessment.multimodalCostVnd))
    const roadBundled = reply.sensitivity.find((r) => r.variant === 'ROAD_TERMINAL_BUNDLED')
    assert.equal(roadBundled.assessment.roadCostVnd, '10180400')
    assert.equal(roadBundled.assessment.recommendation, 'ROAD')
    const html = renderToStaticMarkup(React.createElement(TotalCostResult, { reply }))
    for (const value of ['12.880.400 VND', '11.703.920 VND', '1.176.480 VND', 'SOURCE_BASED', 'ASSUMED', 'MISSING', 'Độ nhạy']) assert.ok(html.includes(value), value)

    const group = { ...baseline, shipmentIds: [byCode('L002').id, byCode('L011').id] }
    const groupOptions = await tlc.getTlcOptions(group)
    const charter = groupOptions.trips.find((t) => t.fullCharter && t.selectable)
    const shared = await tlc.calculateTlc({ ...group, tripId: charter.id, profileId: 'TLC_RESEARCH_SEPARATE_V1' })
    assert.equal(shared.assessment.roadCostVnd, '19320600')
    assert.equal(shared.assessment.multimodalCostVnd, '121295880')
    assert.equal(shared.cohort.allocationRule, 'NONE_COHORT_TOTAL_ONLY')
    assert.equal(shared.assessment.breakevenMinContainers, 46)
    assert.equal(shared.breakevenMinTeu, 46)
    assert.equal(shared.provenance.calculationInput.cost_items.filter((i) => i.basis === 'PER_TRIP').length, 1)
    assert.equal(shared.provenance.calculationInput.cost_items.some((i) => i.item_id.startsWith('M_SLOT')), false)
    assert.equal(shared.sensitivity.find((r) => r.variant === 'CHARTER_LOW').assessment.breakevenMinContainers, 37)
    assert.equal(shared.sensitivity.find((r) => r.variant === 'CHARTER_HIGH').assessment.breakevenMinContainers, 55)
    const capacityStep = shared.sensitivity.find((r) => r.variant === 'CAPACITY_STEP')
    assert.equal(capacityStep.result.barge_trips, 2)
    assert.equal(capacityStep.result.total_teu, 73)

    const fortySelection = { ...baseline, shipmentIds: [byCode('L001').id] }
    const fortyOptions = await tlc.getTlcOptions(fortySelection)
    const fortyTrip = fortyOptions.trips.find((t) => t.fullCharter && t.selectable)
    const fortyReply = await tlc.calculateTlc({ ...fortySelection, tripId: fortyTrip.id, profileId: 'TLC_RESEARCH_SEPARATE_V1' })
    assert.equal(fortyReply.cohort.totalTeu, 2)
    assert.equal(fortyReply.assessment.status, 'NO_BREAKEVEN')
    assert.equal(fortyReply.assessment.breakevenMinContainers, null)
    // Missing mandatory input and crossing scenarios must never become fake totals.
    const invalid = options.trips.find((t) => !t.selectable)
    if (invalid) await assert.rejects(tlc.calculateTlc({ ...baseline, tripId: invalid.id, profileId: 'TLC_RESEARCH_SEPARATE_V1' }), (e) => e.statusCode === 400)
    await assert.rejects(tlc.calculateTlc({ ...baseline, tripId: scenarios.find((r) => r.id !== s.id).trips[0].id, profileId: 'TLC_RESEARCH_SEPARATE_V1' }), (e) => e.statusCode === 400)
    const injection = await fetch(`${liveUrl}/research-planning/total-cost`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...baseline, tripId: scheduled.id, profileId: 'TLC_RESEARCH_SEPARATE_V1', cost_items: [] }) })
    assert.equal(injection.status, 400)
    if (process.env.BARGELINK_TLC_EVIDENCE_PATH) fs.writeFileSync(process.env.BARGELINK_TLC_EVIDENCE_PATH, JSON.stringify({ scheduled: reply, charter: shared, forty: fortyReply }, null, 2))
    console.log(JSON.stringify({ scheduled: reply.assessment, charter: shared.assessment, forty: fortyReply.assessment }))
  } finally { await vite.close() }
})
