import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { after, before, test } from 'node:test'
import { createServer } from 'vite'

const raw = JSON.parse(
  readFileSync(new URL('../src/data/research/hybrid/hybrid-research-preview.v1.json', import.meta.url)),
)
let vite
let parse
let load

before(async () => {
  vite = await createServer({
    configFile: false,
    envDir: false,
    appType: 'custom',
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  })
  const module = await vite.ssrLoadModule('/src/data/hybridResearchPreview.ts')
  parse = module.parseHybridResearchPreview
  load = module.getHybridResearchPreview
})

after(async () => {
  await vite?.close()
})

const clone = () => structuredClone(raw)

test('exposes 30 research scenarios: 19 admitted, 11 rejected, none a plan', () => {
  const preview = load()
  assert.equal(preview.kind, 'research-preview')
  assert.equal(preview.isPlan, false)
  assert.equal(preview.logisticsReady, false)
  assert.equal(preview.packageStatus, 'RESEARCH_ONLY_NOT_VERIFIED')
  assert.deepEqual(preview.counts, { total: 30, admitted: 19, rejected: 11 })
  assert.equal(preview.scenarios.reduce((sum, row) => sum + row.teu, 0), 2694)
  assert.ok(!JSON.stringify(preview).includes('assignment'))
})

test('rejected scenarios stay visible with the actual TV1 reason and no results', () => {
  const rejected = load().scenarios.filter((row) => row.admission.status === 'REJECTED')
  assert.deepEqual(
    rejected.map((row) => row.scenarioId),
    ['HYB_MEDIUM_DRY_R4', ...['DRY', 'WET'].flatMap((season) => [1, 2, 3, 4, 5].map((r) => `HYB_HIGH_${season}_R${r}`))],
  )
  for (const row of rejected) {
    assert.equal(row.admission.reason, 'conservative gross precheck failed')
    assert.equal(row.admission.classification, 'TV1_ADMISSION_REJECTION')
    assert.deepEqual(row.evidence, {})
  }
})

test('admitted scenarios carry pinned evidence for every mode', () => {
  const low = load().scenarios.find((row) => row.scenarioId === 'HYB_LOW_DRY_R1')
  assert.equal(low.seed, 2026121101)
  assert.equal(low.conditionId, 'S2_DRY_OPERATING')
  assert.match(low.conditionMappingStatus, /^ASSUMED_PENDING_TV5/)
  assert.deepEqual(low.evidence.cheapest, {
    solveStatus: 'OPTIMAL',
    totalCostVnd: '125034200',
    totalCo2eKg: '3248',
    roadLots: 0,
    bargeLots: 11,
    tripsOpened: 2,
    charteredOpened: 0,
    violations: 0,
  })
})

test('rejects previews that would overstate readiness or solvability', () => {
  const ready = clone()
  ready.logistics_ready = true
  assert.throws(() => parse(ready), /logistics-ready/)

  const solvedRejected = clone()
  const high = solvedRejected.scenarios.find((row) => row.scenario_id === 'HYB_HIGH_DRY_R1')
  high.evidence.modes.cheapest = { ...solvedRejected.scenarios[0].evidence.modes.cheapest }
  assert.throws(() => parse(solvedRejected), /rejected but has solver evidence/)

  const promoted = clone()
  promoted.scenarios[0].provenance.logistics_ready = true
  assert.throws(() => parse(promoted), /must not be logistics-ready/)

  const unknown = clone()
  unknown.scenarios[0].scenario_id = '../BASE'
  assert.throws(() => parse(unknown), /unexpected scenario id/)

  const missingMode = clone()
  delete missingMode.scenarios[0].evidence.modes.green
  assert.throws(() => parse(missingMode), /every mode/)
})
