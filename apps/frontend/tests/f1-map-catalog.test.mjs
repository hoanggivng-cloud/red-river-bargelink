import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

const liveApiBaseUrl = process.env.BARGELINK_F1_MAP_LIVE_API_URL
let vite
let helpers
let Section

before(async () => {
  vite = await createServer({
    configFile: false,
    envDir: false,
    appType: 'custom',
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  })
  helpers = await vite.ssrLoadModule('/src/utils/resultsViewHelpers.ts')
  Section = (await vite.ssrLoadModule('/src/components/results/F1CatalogMapSection.tsx')).F1CatalogMapSection
})

after(async () => {
  await vite?.close()
})

const pendingProvenance = (coordinateRole) => ({
  sourceRecordId: 'TEST', sourceArtifact: 'test.csv', sourceArtifactSha256: '0'.repeat(64), sourceBranch: 'test',
  sourceCommit: 'test', sourceStatus: 'PENDING', coordinateRole, sourceCoordinate: '', sourceReference: '',
  derivationMethod: '', verificationMethod: '', researchApprovalStatus: 'RESEARCH_APPROVED', researchApprovalDate: '',
  ownerDecisionDate: '', verificationStatus: 'PENDING', fieldVerified: false, logisticsReady: false,
  conditionCode: null, useConditions: '', limitations: '',
})

function location(code, nodeType, latitude, longitude, overrides = {}) {
  return {
    id: `id-${code}`, code, name: `Test ${code}`, nodeType, province: null, address: null, latitude, longitude,
    isActive: false, dataLabel: 'estimated', sourceName: 'Test catalogue', sourceUrl: null, sourceRetrievedAt: null,
    tv2Provenance: pendingProvenance('TEST_ROLE'), createdAt: '', updatedAt: '', ...overrides,
  }
}

const catalogue = [
  location('KCN001', 'industrial_cluster', 21.15, 106.13),
  location('ICD001_GATE', 'icd', 21.11, 106.25),
  location('ICD001_BERTH', 'inland_port', 21.12, 106.26),
  location('PORT001_BERTH', 'inland_port', 20.81, 106.91),
  location('F2_TEST_ORIGIN_V1', 'icd', 21.1, 106.1, { dataLabel: 'synthetic', tv2Provenance: null }),
  location('BAD_LAT', 'other', 95, 106, { tv2Provenance: null }),
  location('BAD_LON', 'other', 21, Number.NaN, { tv2Provenance: null }),
]

test('F1 catalogue map draws Backend coordinates as-is and keeps TV2 PENDING points research-only', () => {
  const { model, excluded, unverifiedCount } = helpers.buildF1CatalogMapModel(catalogue)
  assert.deepEqual(model.nodes.map((node) => node.code), ['KCN001', 'ICD001_GATE', 'ICD001_BERTH', 'PORT001_BERTH'])
  const berth = model.nodes.find((node) => node.code === 'PORT001_BERTH')
  assert.deepEqual([berth.latitude, berth.longitude, berth.role], [20.81, 106.91, 'port_berth'])
  assert.equal(model.nodes.find((node) => node.code === 'ICD001_BERTH').role, 'icd_berth')
  for (const node of model.nodes) {
    assert.equal(node.logisticsReady, false)
    assert.equal(node.catalog.operationallyVerified, false)
    assert.equal(node.catalog.verificationLabel, 'Chờ xác minh (PENDING) · chưa khảo sát thực địa')
    assert.equal(node.catalog.approvalLabel, 'Chỉ được duyệt cho nghiên cứu')
    assert.match(node.catalog.warning, /nghiên cứu TV2, chưa xác minh; không dùng cho kế hoạch vận hành/)
    assert.match(node.catalog.nodeTypeLabel, /không hoạt động$/)
  }
  assert.equal(unverifiedCount, 4)
  assert.deepEqual(model.schematicLegs, [])
  assert.equal(model.geometryAvailable, false)
  assert.match(model.geometryNotice, /không vẽ tuyến/)
  assert.deepEqual(excluded.map((item) => item.code), ['F2_TEST_ORIGIN_V1', 'BAD_LAT', 'BAD_LON'])
  assert.match(excluded[0].reason, /giá trị giữ chỗ/)
  assert.match(excluded[1].reason, /tọa độ WGS84/)
})

test('F1 catalogue map only treats a fully verified, active, logistics-ready record as operational', () => {
  const verified = location('KCN009', 'industrial_cluster', 21, 106, {
    isActive: true,
    tv2Provenance: { ...pendingProvenance('X'), verificationStatus: 'VERIFIED', fieldVerified: true, logisticsReady: true },
  })
  for (const [record, expected] of [
    [verified, true],
    [{ ...verified, isActive: false }, false],
    [{ ...verified, tv2Provenance: { ...verified.tv2Provenance, fieldVerified: false } }, false],
    [{ ...verified, tv2Provenance: { ...verified.tv2Provenance, logisticsReady: false } }, false],
    [location('X1', 'other', 21, 106, { tv2Provenance: null, dataLabel: 'estimated', isActive: true }), false],
  ]) {
    const [node] = helpers.buildF1CatalogMapModel([record]).model.nodes
    assert.equal(node.catalog.operationallyVerified, expected, record.code)
    assert.equal(node.catalog.warning === null, expected)
  }
})

test('F1 catalogue map shows loading, error and empty states without Simulation markers', () => {
  const render = (state) => renderToStaticMarkup(createElement(Section, { state, onRetry: () => {} }))
  const loading = render({ status: 'loading' })
  assert.match(loading, /Đang tải danh mục địa điểm F1/)
  const error = render({ status: 'error', message: 'Không kết nối được Backend.' })
  assert.match(error, /Không tải được danh mục địa điểm F1/)
  assert.match(error, /không thay bằng dữ liệu mô phỏng/)
  assert.match(error, /Thử lại/)
  const empty = render({ status: 'ready', locations: [catalogue[4]] })
  assert.match(empty, /Chưa có địa điểm có tọa độ để vẽ/)
  for (const html of [loading, error, empty]) {
    assert.doesNotMatch(html, /KCN Quế Võ|TV2 identity-routing|ICD001_GATE/)
  }
})

test('F1 catalogue map reads every page of the live NestJS locations API', { skip: !liveApiBaseUrl }, async () => {
  const live = await createServer({
    configFile: false,
    root: process.cwd(),
    envDir: false,
    appType: 'custom',
    define: { 'import.meta.env.VITE_API_BASE_URL': JSON.stringify(liveApiBaseUrl) },
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  })
  try {
    globalThis.window = { setTimeout, clearTimeout }
    const { apiDataService } = await live.ssrLoadModule('/src/services/apiDataService.ts')
    const liveHelpers = await live.ssrLoadModule('/src/utils/resultsViewHelpers.ts')
    const locations = await apiDataService.listAllLocations()
    const { model, excluded } = liveHelpers.buildF1CatalogMapModel(locations)
    const tv2 = locations.filter((row) => row.tv2Provenance)
    assert.equal(model.nodes.length, tv2.length)
    for (const node of model.nodes) {
      const source = locations.find((row) => row.code === node.code)
      assert.deepEqual([node.latitude, node.longitude], [source.latitude, source.longitude])
      assert.equal(node.logisticsReady, source.tv2Provenance.logisticsReady)
      assert.equal(node.catalog.operationallyVerified, false)
    }
    assert.deepEqual(
      excluded.map((item) => item.code).sort(),
      locations.filter((row) => !row.tv2Provenance && row.dataLabel === 'synthetic').map((row) => row.code).sort(),
    )
  } finally {
    delete globalThis.window
    await live.close()
  }
})
