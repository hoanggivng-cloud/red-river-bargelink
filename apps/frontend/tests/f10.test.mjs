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
const emptyFilters = { port: '', season: '', fromDate: '', toDate: '' }
let vite
let prepare
let filter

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

test('F10 uses byte-identical TV3 inputs and outputs without editing the source evidence', () => {
  for (const [example, fixture, expected] of [
    ['travel-request.example.json', 'mockEirTravelRequest.json', 'dd2ce91337ec054b9aa10743c6afaab1bbc7a33025f02c058a08f3af18bce83f'],
    ['travel-response.example.json', 'mockEirTravelResponse.json', '2cc99235398e0afdaab6ed3b75c66d059c0055d375ec0a5cfe078e59f714944d'],
  ]) {
    const source = readFileSync(new URL(`../../../services/ocr/contract/examples/${example}`, import.meta.url))
    assert.deepEqual(readFixture(fixture), source)
    assert.equal(createHash('sha256').update(source).digest('hex'), expected)
  }
})

test('F10 accepts the paired Mock example and preserves insufficient-data and pending exclusion', () => {
  const result = prepare(request, response)
  assert.equal(result.kind, 'ready')
  assert.deepEqual(result.counts, { received: 3, confirmed: 2, not_confirmed: 1, paired: 1, excluded: 1 })
  assert.deepEqual(result.exclusions, ['NOT_CONFIRMED'])
  const [sample] = result.samples
  assert.deepEqual([sample.port, sample.season, sample.hours, sample.arrivalDateVn], ['PORT001_BERTH', 'DRY', 18, '2026-10-13'])
  assert.deepEqual([sample.originNode, sample.mode, sample.boundary], ['ICD001_BERTH', 'BARGE', 'BERTH_TO_BERTH'])
  assert.ok(!('container_number' in sample))
  assert.deepEqual(result.groups, [{
    originNode: 'ICD001_BERTH', port: 'PORT001_BERTH', mode: 'BARGE', boundary: 'BERTH_TO_BERTH', season: 'DRY', n: 1, insufficientData: true,
  }])
})

test('F10 filters by source port, source season and inclusive arrival dates in Viet Nam', () => {
  const result = prepare(request, response)
  for (const patch of [
    { port: 'PORT001_BERTH' }, { season: 'DRY' }, { fromDate: '2026-10-13', toDate: '2026-10-13' },
  ]) {
    assert.equal(filter(result, { ...emptyFilters, ...patch }).samples.length, 1)
  }
  for (const patch of [
    { port: 'PORT002' }, { port: 'PORT001_GATE' }, { season: 'FLOOD' }, { toDate: '2026-10-12' }, { fromDate: '2026-10-14' },
  ]) {
    assert.deepEqual(filter(result, { ...emptyFilters, ...patch }), { samples: [], groups: [], invalidRange: false })
  }
  assert.equal(filter(result, { ...emptyFilters, fromDate: '2026-10-14', toDate: '2026-10-13' }).invalidRange, true)
  assert.equal(filter(result, emptyFilters).samples.length, 1)
})

test('F10 handles a missing source season and an empty paired dataset without inferring observations', () => {
  const unknownSeason = structuredClone(response)
  unknownSeason.pairs[0].season = null
  unknownSeason.summary[0].season = null
  const result = prepare(request, unknownSeason)
  assert.equal(result.kind, 'ready')
  assert.equal(result.samples[0].season, null)
  assert.equal(filter(result, { ...emptyFilters, season: 'DRY' }).samples.length, 0)

  const pending = request.records.find(({ status }) => status === 'pending')
  const noPairs = prepare({ ...request, records: [pending] }, {
    ...response, pairs: [], summary: [], counts: { received: 1, confirmed: 0, not_confirmed: 1, paired: 0, excluded: 1 },
  })
  assert.equal(noPairs.kind, 'ready')
  assert.deepEqual(filter(noPairs, emptyFilters).samples, [])
  assert.equal(noPairs.counts.confirmed, 0)
  const empty = prepare({ ...request, records: [] }, {
    ...response, pairs: [], excluded: [], summary: [],
    counts: { received: 0, confirmed: 0, not_confirmed: 0, paired: 0, excluded: 0 },
  })
  assert.equal(empty.kind, 'ready')
  assert.deepEqual(empty.groups, [])
})

test('F10 rejects malformed timestamps, negative time, unconfirmed or missing counterpart, and duplicate records', () => {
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

test('F10 keeps gate-to-gate and berth-to-berth boundaries separate and never substitutes gate events for barge events', () => {
  const mutations = [
    (input) => { input.records[0].transaction_type = 'GATE_OUT' },
    (input) => { input.records[1].transaction_type = 'GATE_IN' },
    (input) => { input.records[0].transaction_type = 'GATE_OUT'; input.records[1].transaction_type = 'GATE_IN' },
    (_input, output) => { output.pairs[0].origin_node = 'ICD001_GATE' },
    (_input, output) => { output.pairs[0].dest_node = 'PORT001_GATE' },
    (_input, output) => { output.pairs[0].mode = 'TRUCK' },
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

test('F10 refuses real or unrecognized versions in the Mock dataset', () => {
  for (const mutate of [
    (input) => { input.records[0].data_status = 'VERIFIED' },
    (_input, output) => { output.pairs[0].data_status = 'VERIFIED' },
    (_input, output) => { output.summary[0].data_status = 'VERIFIED' },
    (_input, output) => { output.contract_version = 'unexpected' },
    (_input, output) => { output.contract_version = '0.2-proposed' },
  ]) {
    const input = structuredClone(request)
    const output = structuredClone(response)
    mutate(input, output)
    assert.equal(prepare(input, output).kind, 'invalid')
  }
})

test('F10 EIR route labels synthetic examples and keeps unavailable API statistics honest', async () => {
  const { EirPage } = await vite.ssrLoadModule('/src/pages/EirPage.tsx')
  const { DataModeContext } = await vite.ssrLoadModule('/src/context/dataModeStore.ts')
  globalThis.window = { location: { hash: '#/eir?tab=statistics' } }
  const renderRoute = (dataMode) => render(createElement(
    DataModeContext.Provider, { value: { dataMode, mockVersion: 0, mockSimulation: 'normal' } }, createElement(EirPage),
  ))
  try {
    const mock = await renderRoute('mock')
    assert.match(mock, /Ví dụ synthetic/)
    assert.match(mock, /PORT001/)
    assert.match(mock.replaceAll('<!-- -->', ''), /ICD001_BERTH → PORT001_BERTH/)
    assert.match(mock, /Bến–bến \(berth-to-berth\)/)
    assert.doesNotMatch(mock, /gate-to-gate/)
    assert.match(mock, /02:35.*13\/10\/2026/)
    assert.match(mock, /Chưa có dữ liệu để vẽ histogram/)
    assert.match(mock.replaceAll('<!-- -->', ''), /Chưa xác nhận 1/)
    assert.doesNotMatch(mock, /CSQU3054383|data-chart|NaN|Infinity|Nạp kịch bản từ fixture/)

    const api = await renderRoute('api')
    assert.match(api, /Thống kê F10 · Live API/)
    assert.match(api, /Thống kê demo chưa được bật/)
    assert.doesNotMatch(api, /Đang tổng hợp thời gian vận chuyển qua Python OCR/)
    assert.doesNotMatch(api, /PORT001|ICD001_BERTH|Ví dụ synthetic/)
    window.location.hash = '#/eir'
    const f3 = await renderRoute('mock')
    assert.match(f3, /Tiếp nhận chứng từ EIR/)
    assert.match(f3, /Nạp kịch bản từ fixture/)
    assert.doesNotMatch(f3, /Chi tiết mẫu thời gian/)
  } finally {
    delete globalThis.window
  }
})
