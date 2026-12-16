import assert from 'node:assert/strict'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { test } from 'node:test'
import { createServer } from 'vite'

const apiBaseUrl = process.env.BARGELINK_OPTIMIZER_LIVE_API_URL

test('renders actual F5 v2 and F4 results returned through NestJS HTTP', {
  skip: !apiBaseUrl,
}, async () => {
  const vite = await createServer({
    configFile: false,
    root: process.cwd(),
    envDir: false,
    appType: 'custom',
    define: {
      'import.meta.env.VITE_API_BASE_URL': JSON.stringify(apiBaseUrl),
    },
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  })
  try {
    globalThis.window = { setTimeout, clearTimeout }
    const api = await vite.ssrLoadModule('/src/api/research-optimizer.ts')
    const { ResearchF4Result, ResearchF5Result } = await vite.ssrLoadModule(
      '/src/components/planning/ResearchOptimizerPanel.tsx',
    )
    for (const [mode, fields, cost, co2] of [
      ['cheapest', {}, '151915200', '3360'],
      ['balanced', { epsilon_kgco2e: 3024 }, '152556800', '3000'],
      ['green', { delta_vnd: 500000 }, '152236000', '3180'],
    ]) {
      const result = await api.solveResearchF5({
        optimization_mode: mode,
        ...fields,
      })
      assert.equal(result.solve_status, 'OPTIMAL')
      assert.equal(result.total_cost_vnd, cost)
      assert.equal(result.total_kgco2e, co2)
      const markup = renderToStaticMarkup(
        React.createElement(ResearchF5Result, { result }),
      )
      assert.ok(markup.includes(new Intl.NumberFormat('vi-VN').format(Number(cost))))
      assert.ok(markup.includes(new Intl.NumberFormat('vi-VN').format(Number(co2))))
      assert.ok(markup.includes('SYN_KCN001_20'))
    }

    const f4Result = await api.calculateResearchF4()
    assert.equal(f4Result.contract_version, 'f4.1')
    assert.equal(f4Result.data_status, 'synthetic')
    assert.equal(f4Result.road_cost_vnd, '160000000')
    assert.equal(f4Result.multimodal_cost_vnd, '154000000')
    const f4Markup = renderToStaticMarkup(
      React.createElement(ResearchF4Result, { result: f4Result }),
    )
    assert.ok(f4Markup.includes('160.000.000 VND'))
    assert.ok(f4Markup.includes('154.000.000 VND'))
    assert.ok(f4Markup.includes('50/3'))
  } finally {
    await vite.close()
  }
})
