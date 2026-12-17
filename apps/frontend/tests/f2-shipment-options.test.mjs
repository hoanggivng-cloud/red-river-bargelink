import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

let vite
let DataModeContext
let ShipmentFormModal
let formValidation
let locationOptions

before(async () => {
  globalThis.window = { setTimeout, clearTimeout }
  vite = await createServer({
    configFile: false,
    envDir: false,
    appType: 'custom',
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  })
  ;({ DataModeContext } = await vite.ssrLoadModule('/src/context/dataModeStore.ts'))
  ;({ ShipmentFormModal } = await vite.ssrLoadModule('/src/components/shipments/ShipmentFormModal.tsx'))
  formValidation = await vite.ssrLoadModule('/src/utils/shipmentFormValidation.ts')
  locationOptions = await vite.ssrLoadModule('/src/utils/shipmentLocationOptions.ts')
})

after(async () => {
  await vite?.close()
  delete globalThis.window
})

function location(id, code, { isActive = false, tv2Provenance = null } = {}) {
  return {
    id,
    code,
    name: `${code} location`,
    nodeType: code === 'PORT' ? 'seaport' : 'industrial_cluster',
    province: null,
    address: null,
    longitude: 106.1,
    latitude: 21.1,
    isActive,
    dataLabel: 'synthetic',
    sourceName: 'f2-shipment-options-test',
    sourceUrl: null,
    sourceRetrievedAt: null,
    tv2Provenance,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  }
}

function render(locations, editing = null) {
  return renderToStaticMarkup(createElement(
    DataModeContext.Provider,
    { value: { dataMode: 'api', dataService: { createShipment: async () => ({}) } } },
    createElement(ShipmentFormModal, {
      open: true,
      editing,
      locations,
      locationsError: null,
      onClose() {},
      onSaved() {},
    }),
  ))
}

test('F2 accepts synthetic non-TV2 nodes and excludes unverified TV2 locations', () => {
  const markup = render([
    location('id-kcn', 'SYNTHETIC-ORIGIN', { isActive: false }),
    location('id-port', 'SYNTHETIC-DESTINATION', { isActive: true }),
    location('id-research', 'TV2-PENDING', {
      isActive: true,
      tv2Provenance: {
        sourceRecordId: 'TV2-PENDING',
        verificationStatus: 'PENDING',
        fieldVerified: false,
        logisticsReady: false,
      },
    }),
  ])
  const selects = [...markup.matchAll(/<select[^>]*>([\s\S]*?)<\/select>/g)]
    .slice(0, 2)
    .map(([, content]) => content)

  assert.equal(selects.length, 2)
  for (const content of selects) {
    assert.match(content, /value="id-kcn"/)
    assert.match(content, /value="id-port"/)
    assert.doesNotMatch(content, /value="id-research"/)
  }
  assert.match(selects[0], /SYNTHETIC-ORIGIN · SYNTHETIC-ORIGIN location/)
  assert.match(selects[1], /SYNTHETIC-DESTINATION · SYNTHETIC-DESTINATION location/)
  assert.doesNotMatch(markup, /disabled=""[^>]*>Tạo lô hàng/)
})

test('F2 disables shipment creation when no eligible locations exist', () => {
  const markup = render([location('id-research', 'TV2-PENDING', {
    isActive: true,
    tv2Provenance: {
      sourceRecordId: 'TV2-PENDING',
      verificationStatus: 'PENDING',
      fieldVerified: false,
      logisticsReady: false,
    },
  })])
  const selects = [...markup.matchAll(/<select[^>]*>([\s\S]*?)<\/select>/g)]
    .slice(0, 2)
    .map(([, content]) =>
      [...content.matchAll(/<option\b([^>]*)>/g)]
        .slice(1)
        .filter(([, attributes]) => !attributes.includes('disabled')).length,
    )

  assert.deepEqual(selects, [0, 0])
  assert.match(markup, /Chưa có địa điểm đủ điều kiện vận hành/)
  assert.match(markup, /disabled=""[^>]*>Tạo lô hàng/)
})


test('F2 explains excluded counts and accepts TV2 only with the existing verified readiness contract',()=>{
 const provenance={verificationStatus:'VERIFIED',fieldVerified:true,logisticsReady:true}
 const markup=render([location('one','ONE',{tv2Provenance:provenance}),location('two','TWO'),location('bad','BAD',{tv2Provenance:{...provenance,logisticsReady:false}})])
 assert.match(markup,/value="one"/);assert.doesNotMatch(markup,/value="bad"/)
 assert.match(markup,/Chỉ hiển thị địa điểm đủ điều kiện vận hành/);assert.match(markup,/1 địa điểm chưa đủ điều kiện/)
})
test('F2 edit preserves missing legacy location references as disabled view-only values without remapping',()=>{
 const origin=location('legacy-origin','LEGACY-O'),destination=location('legacy-destination','LEGACY-D')
 const markup=render([location('one','ONE'),location('two','TWO')],{referenceCode:'Legacy synthetic',originNodeId:origin.id,destinationNodeId:destination.id,originNode:origin,destinationNode:destination,containers20ft:1,containers40ft:0,readyAt:'2026-12-20T00:00:00Z',cutoffAt:'2026-12-21T00:00:00Z',dataLabel:'synthetic',sourceName:'synthetic fixture',sourceUrl:null,sourceRetrievedAt:null})
 assert.match(markup,/<option value="legacy-origin" disabled="" selected="">/)
 assert.match(markup,/<option value="legacy-destination" disabled="" selected="">/)
 assert.match(markup,/không tự thay thế/)
})
test('F2 one eligible location keeps save disabled and calls for two distinct endpoints',()=>{
 const markup=render([location('one','ONE')]);assert.match(markup,/2 địa điểm đủ điều kiện vận hành khác nhau/);assert.match(markup,/disabled=""[^>]*>Tạo lô hàng/)
})

const SAME = 'Điểm xuất phát và điểm đến phải khác nhau.'
const PENDING = {
  sourceRecordId: 'TV2-PENDING',
  verificationStatus: 'PENDING',
  fieldVerified: false,
  logisticsReady: false,
}

function shipment(originNode, destinationNode) {
  return {
    referenceCode: 'Synthetic pair',
    originNodeId: originNode.id,
    destinationNodeId: destinationNode.id,
    originNode,
    destinationNode,
    containers20ft: 1,
    containers40ft: 0,
    readyAt: '2026-12-20T00:00:00Z',
    cutoffAt: '2026-12-21T00:00:00Z',
    dataLabel: 'synthetic',
    sourceName: 'synthetic fixture',
    sourceUrl: null,
    sourceRetrievedAt: null,
  }
}

function validValues(overrides = {}) {
  return {
    referenceCode: '',
    originNodeId: 'one',
    destinationNodeId: 'two',
    containers20ft: '1',
    containers40ft: '1',
    readyAt: '2026-12-20T08:00',
    cutoffAt: '2026-12-21T08:00',
    dataLabel: 'synthetic',
    sourceName: 'f2-pair-test',
    sourceUrl: '',
    sourceRetrievedAt: '',
    ...overrides,
  }
}

test('F2 pair check flags identical endpoints only once both are chosen', () => {
  const { shipmentLocationPairError, SAME_LOCATION_ERROR } = formValidation
  assert.equal(SAME_LOCATION_ERROR, SAME)
  assert.equal(shipmentLocationPairError('one', 'one'), SAME)
  assert.equal(shipmentLocationPairError('one', 'two'), null)
  assert.equal(shipmentLocationPairError('', ''), null)
  assert.equal(shipmentLocationPairError('one', ''), null)
  assert.equal(shipmentLocationPairError('', 'one'), null)
})

test('F2 submit validation blocks identical endpoints and accepts the corrected pair as a create payload', () => {
  const { validateShipmentForm } = formValidation
  const identical = validateShipmentForm(validValues({ destinationNodeId: 'one' }))
  assert.equal(identical.parsed, undefined)
  assert.equal(identical.errors.locationPair, SAME)

  const corrected = validateShipmentForm(validValues())
  assert.deepEqual(corrected.errors, {})
  assert.deepEqual(corrected.parsed, {
    referenceCode: null,
    originNodeId: 'one',
    destinationNodeId: 'two',
    containers20ft: 1,
    containers40ft: 1,
    readyAt: '2026-12-20T01:00:00.000Z',
    cutoffAt: '2026-12-21T01:00:00.000Z',
    dataLabel: 'synthetic',
    sourceName: 'f2-pair-test',
    sourceUrl: null,
    sourceRetrievedAt: null,
  })
})

test('F2 renders the identical-endpoint error inline and disables save without waiting for submit', () => {
  const one = location('one', 'ONE'), two = location('two', 'TWO')
  const markup = render([one, two], shipment(one, one))
  assert.match(markup, /<span class="field-error" id="shipment-location-pair-error" role="alert">Điểm xuất phát và điểm đến phải khác nhau\.<\/span>/)
  const selects = [...markup.matchAll(/<select[^>]*aria-describedby="([^"]*)"[^>]*aria-invalid="true"/g)]
  assert.equal(selects.length, 2)
  for (const [, describedBy] of selects) assert.match(describedBy, /shipment-location-pair-error/)
  assert.match(markup, /disabled=""[^>]*>Lưu cập nhật/)
})

test('F2 distinct endpoints show no pair error and keep save enabled', () => {
  const one = location('one', 'ONE'), two = location('two', 'TWO')
  const edit = render([one, two], shipment(one, two))
  assert.doesNotMatch(edit, /shipment-location-pair-error/)
  assert.doesNotMatch(edit, /aria-invalid/)
  assert.doesNotMatch(edit, /disabled=""[^>]*>Lưu cập nhật/)
  const create = render([one, two])
  assert.doesNotMatch(create, /shipment-location-pair-error/)
  assert.doesNotMatch(create, /disabled=""[^>]*>Tạo lô hàng/)
})

test('F2 edit keeps an identical legacy pair visible but blocked, without remapping', () => {
  const legacy = location('legacy', 'LEGACY')
  const markup = render([location('one', 'ONE'), location('two', 'TWO')], shipment(legacy, legacy))
  const selected = [...markup.matchAll(/<option value="legacy" disabled="" selected="">/g)]
  assert.equal(selected.length, 2)
  assert.match(markup, /Điểm xuất phát và điểm đến phải khác nhau\./)
  assert.match(markup, /disabled=""[^>]*>Lưu cập nhật/)
})

test('F2 lists excluded locations with derived reasons and links to the read-only Catalog', () => {
  const markup = render([
    location('one', 'ONE'),
    location('two', 'TWO'),
    location('r1', 'KCN-R1', { tv2Provenance: PENDING }),
    location('r2', 'KCN-R2', { tv2Provenance: { ...PENDING, verificationStatus: 'VERIFIED', fieldVerified: true } }),
  ])
  const selects = [...markup.matchAll(/<select[^>]*>([\s\S]*?)<\/select>/g)].slice(0, 2)
  for (const [, content] of selects) {
    assert.doesNotMatch(content, /value="r1"|value="r2"/)
  }
  assert.match(markup, /2 địa điểm chưa đủ điều kiện trong dữ liệu đã tải/)
  assert.match(markup, /Xem 2 địa điểm chưa đủ điều kiện và lý do/)
  assert.match(markup, /KCN-R1 · KCN-R1 location — Điểm nghiên cứu: trạng thái TV2 PENDING, chưa xác minh thực địa, chưa sẵn sàng vận hành \(logistics_ready=false\)/)
  assert.match(markup, /KCN-R2 · KCN-R2 location — Điểm nghiên cứu: chưa sẵn sàng vận hành \(logistics_ready=false\)/)
  assert.match(markup, /<a href="#\/catalog">Danh mục địa điểm<\/a>/)
  assert.doesNotMatch(render([location('one', 'ONE'), location('two', 'TWO')]), /data-testid="excluded-locations"/)
})

test('F2 eligibility mirrors the Backend strict boolean readiness contract', () => {
  const { isShipmentLocationSelectable, shipmentLocationOptions } = locationOptions
  const ready = { verificationStatus: 'VERIFIED', fieldVerified: true, logisticsReady: true }
  assert.equal(isShipmentLocationSelectable(location('a', 'A')), true)
  assert.equal(isShipmentLocationSelectable(location('b', 'B', { tv2Provenance: ready })), true)
  assert.equal(isShipmentLocationSelectable(location('c', 'C', { tv2Provenance: { ...ready, logisticsReady: 'true' } })), false)
  assert.equal(isShipmentLocationSelectable(location('d', 'D', { tv2Provenance: { ...ready, verificationStatus: 'PENDING' } })), false)
  const result = shipmentLocationOptions([
    location('a', 'A'),
    location('b', 'B', { tv2Provenance: ready }),
    location('c', 'C', { tv2Provenance: PENDING }),
  ], null)
  assert.equal(result.eligibleCount, 2)
  assert.equal(result.excludedCount, 1)
  assert.deepEqual(result.excluded.map((l) => l.id), ['c'])
})
