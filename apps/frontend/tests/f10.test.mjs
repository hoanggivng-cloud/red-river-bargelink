import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { PassThrough } from 'node:stream'
import { after, before, test } from 'node:test'
import { createElement } from 'react'
import { renderToPipeableStream } from 'react-dom/server'
import { createServer } from 'vite'

const readFixture = (filename) => readFileSync(new URL(`../src/data/${filename}`, import.meta.url))
const request = JSON.parse(readFixture('mockEirTravelRequest.json'))
const response = JSON.parse(readFixture('mockEirTravelResponse.json'))
const emptyFilters = {
  originNode: '', destNode: '', mode: '', season: '', dataStatus: '', fromDate: '', toDate: '',
}
let vite
let prepare
let filter
let pairKind
let groupKey

before(async () => {
  vite = await createServer({
    configFile: false,
    envDir: false,
    appType: 'custom',
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  })
  const module = await vite.ssrLoadModule('/src/utils/eirTravelTimeExample.ts')
  prepare = module.prepareEirTravelTimeExample
  filter = module.filterEirTravelTimeExample
  pairKind = module.travelEventPairKind
  groupKey = module.eirTravelTimeGroupKey
})

after(async () => {
  await vite?.close()
})

function render(element) {
  return new Promise((resolve, reject) => {
    const output = new PassThrough()
    output.setEncoding('utf8')
    let markup = ''
    output.on('data', (chunk) => { markup += chunk })
    output.on('end', () => resolve(markup))
    output.on('error', reject)
    const stream = renderToPipeableStream(element, {
      onAllReady: () => stream.pipe(output),
      onError: reject,
    })
  })
}

test('F10 uses byte-identical OCR 0.3-proposed input and output examples', () => {
  for (const [example, fixture, expected] of [
    ['travel-request.example.json', 'mockEirTravelRequest.json', 'dd2ce91337ec054b9aa10743c6afaab1bbc7a33025f02c058a08f3af18bce83f'],
    ['travel-response.example.json', 'mockEirTravelResponse.json', '2cc99235398e0afdaab6ed3b75c66d059c0055d375ec0a5cfe078e59f714944d'],
  ]) {
    const source = readFileSync(new URL(`../../../services/ocr/contract/examples/${example}`, import.meta.url))
    assert.deepEqual(readFixture(fixture), source)
    assert.equal(createHash('sha256').update(source).digest('hex'), expected)
  }
  assert.equal(response.contract_version, '0.3-proposed')
  assert.equal(request.records[0].transaction_type, 'BARGE_LOAD')
  assert.equal(request.records[1].transaction_type, 'BARGE_DISCHARGE')
  assert.equal(request.records[0].data_status, 'SYNTHETIC')
  assert.equal(response.pairs[0].origin_node, 'ICD001_BERTH')
  assert.equal(response.pairs[0].dest_node, 'PORT001_BERTH')
  assert.equal(response.pairs[0].mode, 'BARGE')
})

test('F10 uses its OCR 0.3 type version without changing the shared F3 OCR version', async () => {
  const travelTypes = await vite.ssrLoadModule('/src/types/eirTravelTime.ts')
  const eirTypes = await vite.ssrLoadModule('/src/types/eir.ts')
  assert.equal(travelTypes.OCR_TRAVEL_TIME_CONTRACT_VERSION, '0.3-proposed')
  assert.equal(eirTypes.OCR_CONTRACT_VERSION, '0.2-proposed')
})

test('F10 keeps gate and berth event pairs distinct and rejects cross-pairing', () => {
  assert.equal(pairKind('GATE_OUT', 'GATE_IN'), 'GATE')
  assert.equal(pairKind('BARGE_LOAD', 'BARGE_DISCHARGE'), 'BERTH')
  assert.equal(pairKind('GATE_OUT', 'BARGE_DISCHARGE'), null)
  assert.equal(pairKind('BARGE_LOAD', 'GATE_IN'), null)

  const crossPair = structuredClone(request)
  crossPair.records[1].transaction_type = 'GATE_IN'
  assert.equal(prepare(crossPair, response).kind, 'invalid')

  const gateGroup = { origin_node: 'ICD001_GATE', dest_node: 'PORT001_GATE', mode: 'TRUCK', season: 'DRY', data_status: 'SYNTHETIC' }
  const berthGroup = { origin_node: 'ICD001_BERTH', dest_node: 'PORT001_BERTH', mode: 'BARGE', season: 'DRY', data_status: 'SYNTHETIC' }
  const candidateGroup = { ...berthGroup, data_status: 'CANDIDATE' }
  assert.notEqual(groupKey(gateGroup), groupKey(berthGroup))
  assert.notEqual(groupKey(berthGroup), groupKey(candidateGroup))
})

test('F10 validates OCR 0.3 pairing, counts and preserves node/mode/status dimensions', () => {
  const result = prepare(request, response)
  assert.equal(result.kind, 'ready')
  assert.equal(result.version, '0.3-proposed')
  assert.deepEqual(result.counts, { received: 3, confirmed: 2, not_confirmed: 1, paired: 1, excluded: 1 })
  assert.deepEqual(result.exclusions, [{ record_id: 'r3', reason: 'NOT_CONFIRMED' }])
  assert.deepEqual(result.samples[0], {
    key: 'r2',
    container_number: 'CSQU3054383',
    origin_node: 'ICD001_BERTH',
    dest_node: 'PORT001_BERTH',
    mode: 'BARGE',
    season: 'DRY',
    data_status: 'SYNTHETIC',
    depart_utc: '2026-10-12T01:35:00Z',
    arrive_utc: '2026-10-12T19:35:00Z',
    arrivalDateVn: '2026-10-13',
    travel_hours: 18,
  })
  assert.deepEqual(result.groups, [{
    origin_node: 'ICD001_BERTH',
    dest_node: 'PORT001_BERTH',
    mode: 'BARGE',
    season: 'DRY',
    data_status: 'SYNTHETIC',
    n: 1,
    insufficient_data: true,
  }])
})

test('F10 does not recompute travel-time bounds from provisional request rules', () => {
  const unusualButSchemaValidRules = structuredClone(request)
  unusualButSchemaValidRules.rules.min_hours = 25
  unusualButSchemaValidRules.rules.max_hours = 30
  const result = prepare(unusualButSchemaValidRules, response)
  assert.equal(result.kind, 'ready')
  assert.equal(result.samples[0].travel_hours, 18)
})

test('F10 filters independently by source dimensions and inclusive arrival dates', () => {
  const result = prepare(request, response)
  for (const patch of [
    { originNode: 'ICD001_BERTH' },
    { destNode: 'PORT001_BERTH' },
    { mode: 'BARGE' },
    { season: 'DRY' },
    { dataStatus: 'SYNTHETIC' },
    { fromDate: '2026-10-13', toDate: '2026-10-13' },
  ]) {
    assert.equal(filter(result, { ...emptyFilters, ...patch }).samples.length, 1)
  }
  for (const patch of [
    { originNode: 'ICD001_GATE' }, { destNode: 'PORT001_GATE' }, { mode: 'TRUCK' },
    { season: 'FLOOD' }, { dataStatus: 'VERIFIED' }, { toDate: '2026-10-12' }, { fromDate: '2026-10-14' },
  ]) {
    assert.deepEqual(filter(result, { ...emptyFilters, ...patch }), { samples: [], groups: [], invalidRange: false })
  }
  assert.equal(filter(result, { ...emptyFilters, fromDate: '2026-10-14', toDate: '2026-10-13' }).invalidRange, true)
  assert.equal(filter(result, emptyFilters).samples.length, 1)
})

test('F10 rejects malformed timestamps, wrong provenance, invalid pair semantics and duplicate records', () => {
  const mutations = [
    (input) => { input.records[0].event_time_utc = null },
    (input) => { input.records[0].event_time_utc = '2026-02-30T01:35:00Z' },
    (_input, output) => { output.pairs[0].travel_hours = -1 },
    (_input, output) => { output.pairs[0].travel_hours = Infinity },
    (input) => { input.records[0].status = 'pending' },
    (_input, output) => { output.pairs[0].origin_record_id = 'unknown' },
    (input) => { input.records.push(input.records[0]) },
    (_input, output) => { output.pairs.push(output.pairs[0]) },
    (_input, output) => { output.summary[0].n = 4 },
    (_input, output) => { output.summary[0].origin_node = 'ICD001_GATE' },
    (_input, output) => { output.summary[0].mode = 'TRUCK' },
    (_input, output) => { output.summary[0].data_status = 'VERIFIED' },
    (input) => { input.records[0].data_status = 'synthetic' },
    (_input, output) => { output.pairs[0].data_status = 'synthetic' },
    (_input, output) => { output.contract_version = '0.2-proposed' },
  ]
  for (const mutate of mutations) {
    const input = structuredClone(request)
    const output = structuredClone(response)
    mutate(input, output)
    const result = prepare(input, output)
    assert.equal(result.kind, 'invalid', String(mutate))
    assert.ok(result.message)
  }
})

test('F10 renders only the OCR 0.3 Mock demo and keeps API Mode blocked', async () => {
  const { EirPage } = await vite.ssrLoadModule('/src/pages/EirPage.tsx')
  const { DataModeContext } = await vite.ssrLoadModule('/src/context/dataModeStore.ts')
  globalThis.window = { location: { hash: '#/eir?tab=statistics' } }
  const renderRoute = (dataMode) => render(createElement(
    DataModeContext.Provider, { value: { dataMode, mockVersion: 0, mockSimulation: 'normal' } }, createElement(EirPage),
  ))
  try {
    const mock = await renderRoute('mock')
    assert.match(mock, /Ví dụ TV3 · Mock \/ Synthetic/)
    assert.match(mock, /PROVISIONAL DEMO CONTRACT — NOT OPERATIONALLY APPROVED/)
    assert.match(mock, /ICD001_BERTH/)
    assert.match(mock, /PORT001_BERTH/)
    assert.match(mock, /SYNTHETIC/)
    assert.match(mock, /BARGE/)
    assert.match(mock, /Chưa có dữ liệu để vẽ histogram/)
    assert.match(mock.replaceAll('<!-- -->', ''), /Chưa xác nhận 1/)
    assert.doesNotMatch(mock, /data-chart|NaN|Infinity|Nạp kịch bản từ fixture/)

    const api = await renderRoute('api')
    assert.match(api, /F10 API · BLOCKED/)
    assert.doesNotMatch(api, /ICD001_BERTH|PORT001_BERTH|\/v1\/travel-times/)
    window.location.hash = '#/eir'
    const f3 = await renderRoute('mock')
    assert.match(f3, /đối soát phiếu EIR/)
    assert.match(f3, /Nạp kịch bản từ fixture/)
    assert.doesNotMatch(f3, /Chi tiết mẫu thời gian/)
  } finally {
    delete globalThis.window
  }
})
