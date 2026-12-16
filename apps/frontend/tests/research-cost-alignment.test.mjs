import assert from 'node:assert/strict'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { test } from 'node:test'
import { createServer } from 'vite'

const planId = process.env.BARGELINK_ALIGNMENT_PLAN_ID
const base = process.env.BARGELINK_ALIGNMENT_API_URL
test('F7 renders actual persisted TLC totals, sources and no Mock substitute', { skip: !planId || !base }, async () => {
  const response = await fetch(`${base}/research-planning/plans/${encodeURIComponent(planId)}/cost-comparison`)
  assert.equal(response.status, 200)
  const data = await response.json()
  const vite = await createServer({ configFile: false, root: process.cwd(), envDir: false, appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } })
  try {
    const { ExperimentalCostResult } = await vite.ssrLoadModule('/src/components/comparison/ExperimentalCostComparison.tsx')
    const html = renderToStaticMarkup(React.createElement(ExperimentalCostResult, { data }))
    for (const text of ['352.269.640','376.798.800','24.529.160','8.184','11.207','ASSUMED','hybrid-v1',data.inputHash,'chưa phê duyệt','NOT_IMPLEMENTED']) assert.ok(html.includes(text), text)
    assert.ok(!html.includes('mock_ui_shape_only'))
    const errorHtml = renderToStaticMarkup(React.createElement(ExperimentalCostResult, { data: null, error: 'Unavailable' }))
    assert.ok(errorHtml.includes('Unavailable'))
    assert.ok(!errorHtml.includes('352.269.640'))
  } finally { await vite.close() }
})
