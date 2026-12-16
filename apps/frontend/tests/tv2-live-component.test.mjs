import assert from 'node:assert/strict'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { test } from 'node:test'
import { createServer } from 'vite'

const apiBaseUrl = process.env.BARGELINK_TV2_LIVE_API_URL

test('renders a TV2 provenance record from the live NestJS API in React', {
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
    globalThis.window = { setTimeout, clearTimeout }
    const { apiDataService } = await vite.ssrLoadModule('/src/services/apiDataService.ts')
    const response = await apiDataService.listLocations({ page: 1, limit: 20 })
    const location = response.data.find((row) => row.code === 'PORT001_BERTH')
    assert.ok(location, 'The imported TV2 source row must be present in PostgreSQL and the API response.')
    assert.equal(location.dataLabel, 'estimated')
    assert.equal(location.isActive, false)
    assert.equal(location.tv2Provenance.verificationStatus, 'PENDING')
    assert.equal(location.tv2Provenance.researchApprovalStatus, 'RESEARCH_APPROVED')
    assert.equal(location.tv2Provenance.fieldVerified, false)
    assert.equal(location.tv2Provenance.logisticsReady, false)

    const { Tv2CoordinateProvenanceBlock } = await vite.ssrLoadModule(
      '/src/components/catalog/Tv2CoordinateProvenanceBlock.tsx',
    )
    const html = renderToStaticMarkup(
      React.createElement(Tv2CoordinateProvenanceBlock, {
        provenance: location.tv2Provenance,
      }),
    )
    for (const value of [
      'PORT001_BERTH',
      'RESEARCH_APPROVED',
      'PENDING',
      'logistics_ready=false',
      location.tv2Provenance.sourceArtifactSha256,
    ]) {
      assert.ok(html.includes(value), `Rendered React HTML must contain ${value}.`)
    }
  } finally {
    await vite.close()
  }
})

test('renders TV2 source inventory and research routes from the live NestJS API in React', {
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
    globalThis.window = { setTimeout, clearTimeout }
    const api = await vite.ssrLoadModule('/src/api/tv2-research.ts')
    const [inventory, routes] = await Promise.all([
      api.listTv2SourceInventory(),
      api.listTv2ResearchRoutes(),
    ])
    assert.equal(inventory.length, 8)
    assert.equal(routes.length, 24)
    const roadFinal = routes.find((row) => row.datasetKey === 'routes.road-final')
    assert.ok(roadFinal, 'Imported road-final records must be present in the API response.')
    assert.equal(roadFinal.verificationStatus, 'PENDING')
    assert.equal(roadFinal.logisticsReady, false)

    const { Tv2ResearchInventoryView } = await vite.ssrLoadModule(
      '/src/components/catalog/Tv2ResearchTab.tsx',
    )
    const html = renderToStaticMarkup(
      React.createElement(Tv2ResearchInventoryView, { inventory, routes }),
    )
    for (const value of [
      'Inventory nguồn TV2 (8 bộ dữ liệu)',
      'Route candidates nghiên cứu (24 bản ghi)',
      roadFinal.recordId,
      roadFinal.sourceBranchSha,
      'PENDING',
      'false',
    ]) {
      assert.ok(html.includes(value), `Rendered React HTML must contain ${value}.`)
    }
  } finally {
    await vite.close()
  }
})
