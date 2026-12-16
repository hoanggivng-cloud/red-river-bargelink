import assert from 'node:assert/strict'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { test } from 'node:test'
import { createServer } from 'vite'

const apiBaseUrl = process.env.BARGELINK_EIR_LIVE_API_URL

test('renders persisted synthetic OCR data returned by the live NestJS API', {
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
    const api = await vite.ssrLoadModule('/src/api/client.ts')
    const history = await api.apiGet('/eirs/research-read/documents')
    assert.ok(history.data.length > 0)
    const selected = history.data[0]
    assert.equal(selected.dataLabel, 'synthetic')
    const detail = await api.apiGet(`/eirs/research-read/documents/${selected.id}`)
    const { LiveEirDocumentView } = await vite.ssrLoadModule(
      '/src/components/eir/LiveEirHistory.tsx',
    )
    const { LiveEirHistory } = await vite.ssrLoadModule(
      '/src/components/eir/LiveEirHistory.tsx',
    )
    const markup = renderToStaticMarkup(
      React.createElement(LiveEirDocumentView, { detail }),
    )
    assert.ok(markup.includes('synthetic'))
    assert.ok(markup.includes('pdfplumber'))
    assert.ok(markup.includes('IBDU1756438'))
    assert.ok(markup.includes('ICD001_GATE'))
    assert.ok(markup.includes('2026-10-12T01:35:00Z'))
    const initialView = renderToStaticMarkup(React.createElement(LiveEirHistory))
    const controlsFieldset = initialView.match(/<fieldset\b[^>]*>/)?.[0]
    assert.ok(controlsFieldset, 'The EIR controls must be grouped in a fieldset.')
    assert.match(
      controlsFieldset,
      /\sdisabled(?:=""|(?=\s|>))/,
      'The EIR mutation fieldset must be disabled regardless of CSS classes or attribute order.',
    )
    assert.match(initialView, /Đang tải hồ sơ EIR/)
  } finally {
    await vite.close()
  }
})
