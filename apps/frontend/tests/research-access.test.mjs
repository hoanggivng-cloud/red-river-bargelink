import assert from 'node:assert/strict'
import { before, after, test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

let vite
const load = path => vite.ssrLoadModule(`/src/${path}`)
before(async () => {
  vite = await createServer({ configFile: false, envDir: false, appType: 'custom',
    server: { middlewareMode: true, hmr: false, ws: false, watch: null } })
})
after(async () => { await vite?.close() })

test('research capabilities fail closed independently of operational planCreate', async () => {
  const { parseServerCapabilities, CLOSED_CAPABILITIES } = await load('api/capabilities.ts')
  const { resolveResearchAccess } = await load('context/researchAccess.ts')
  for (const state of [{ kind: 'loading' }, { kind: 'error' }, { kind: 'ready', capabilities: CLOSED_CAPABILITIES },
    { kind: 'ready', capabilities: { planCreate: true, researchScenarioRead: 'true', researchPlanningWrite: true } }]) {
    assert.deepEqual(resolveResearchAccess('api', state), { canRead: false, canWrite: false })
  }
  const read = parseServerCapabilities({ researchScenarioRead: true, researchPlanningWrite: 'true' })
  assert.deepEqual(resolveResearchAccess('api', { kind: 'ready', capabilities: read }), { canRead: true, canWrite: false })
  const both = parseServerCapabilities({ researchScenarioRead: true, researchPlanningWrite: true })
  assert.deepEqual(resolveResearchAccess('api', { kind: 'ready', capabilities: both }), { canRead: true, canWrite: true })
  assert.deepEqual(resolveResearchAccess('mock', { kind: 'ready', capabilities: both }), { canRead: false, canWrite: false })
  assert.equal(both.planCreate, false)
})

const fixture = () => ({ id: 'HYB_LOW_DRY_R1', demandTier: 'LOW', seed: 2026121101,
  admission: { status: 'ADMITTED', reason: null, policyVersion: 'gross-candidates.v1' },
  dataLabel: 'synthetic', logisticsReady: false, verificationStatus: 'NOT_VERIFIED_RESEARCH_ONLY',
  weekStart: '2027-01-04T00:00:00Z', season: 'dry', parameters: { epsilon_kgco2e: 10, delta_vnd: 20 },
  trips: [], shipments: [{ id: '00000000-0000-4000-8000-000000000001', referenceCode: 'HYB_LOW_DRY_R1_L001',
    origin: 'KCN001', containers20ft: 1, containers40ft: 2, readyAt: '2027-01-04T00:00:00Z', cutoffAt: '2027-01-06T00:00:00Z' }] })

test('scenario adapter preserves admitted/rejected inputs and the empty-list contract', async () => {
  const { parseImportedScenarios } = await load('api/researchPlanning.ts')
  assert.deepEqual(parseImportedScenarios([]), [])
  const admitted = fixture(), rejected = { ...fixture(), id: 'HYB_MEDIUM_DRY_R4', demandTier: 'MEDIUM',
    admission: { status: 'REJECTED', reason: 'conservative gross precheck failed', policyVersion: 'gross-candidates.v1' },
    shipments: [{ ...fixture().shipments[0], id: '00000000-0000-4000-8000-000000000002' }] }
  assert.deepEqual(parseImportedScenarios([admitted, rejected]), [admitted, rejected])
})

test('scenario adapter rejects forged provenance, duplicate bindings and invalid admission', async () => {
  const { parseImportedScenarios } = await load('api/researchPlanning.ts')
  for (const change of [
    { dataLabel: 'real' }, { logisticsReady: true }, { verificationStatus: 'VERIFIED' },
    { demandTier: 'OPERATIONAL' }, { admission: undefined },
    { admission: { status: 'REJECTED', reason: null, policyVersion: 'gross-candidates.v1' } },
    { admission: { status: 'ADMITTED', reason: null, policyVersion: 'unknown' } },
    { shipments: [fixture().shipments[0], fixture().shipments[0]] },
    { shipments: [{ ...fixture().shipments[0], containers20ft: -1 }] },
  ]) assert.throws(() => parseImportedScenarios([{ ...fixture(), ...change }]))
  assert.throws(() => parseImportedScenarios([fixture(), fixture()]))
  assert.throws(() => parseImportedScenarios({ data: [] }))
})

test('scenario GET propagates 403/404 without substituting offline or Mock results', async () => {
  const { listImportedScenarios } = await load('api/researchPlanning.ts')
  const savedFetch = globalThis.fetch, savedWindow = globalThis.window
  globalThis.window = { setTimeout, clearTimeout }
  try {
    for (const status of [403, 404]) {
      let calls = 0
      globalThis.fetch = async url => {
        calls++; assert.match(String(url), /\/research-planning\/scenarios$/)
        return new Response(JSON.stringify({ message: 'Research read unavailable' }), { status, headers: { 'Content-Type': 'application/json' } })
      }
      await assert.rejects(listImportedScenarios(), e => e.statusCode === status)
      assert.equal(calls, 1)
    }
  } finally { globalThis.fetch = savedFetch; globalThis.window = savedWindow }
})

test('F5 renders capability loading, unavailable and explicit research read-only states', async () => {
  const { F5ResearchWorkflow } = await load('components/planning/F5ResearchWorkflow.tsx')
  const { DataModeContext } = await load('context/dataModeStore.ts')
  const { CLOSED_CAPABILITIES } = await load('api/capabilities.ts')
  const render = capabilities => renderToStaticMarkup(createElement(DataModeContext.Provider,
    { value: { dataMode: 'api', capabilities } }, createElement(F5ResearchWorkflow)))
  assert.match(render({ kind: 'loading' }), /Đang kiểm tra quyền đọc/)
  assert.match(render({ kind: 'error' }), /Không xác định được quyền đọc/)
  assert.match(render({ kind: 'ready', capabilities: CLOSED_CAPABILITIES }), /chưa cho phép đọc/)
  const html = render({ kind: 'ready', capabilities: { ...CLOSED_CAPABILITIES, researchScenarioRead: true } })
  assert.match(html, /Chỉ đọc · synthetic/)
  assert.match(html, /tạo\/lưu kế hoạch đang bị khóa/)
  assert.doesNotMatch(html, /<form/)
})

test('re-selecting Backend preserves loaded read-only F5 capabilities in Chrome', {
  skip: !process.env.BARGELINK_RESEARCH_READ_BROWSER_URL,
}, async () => {
  const url = new URL(process.env.BARGELINK_RESEARCH_READ_BROWSER_URL)
  const cdpUrl = new URL(process.env.BARGELINK_RESEARCH_READ_CDP_URL ?? 'http://127.0.0.1:19226')
  for (const u of [url, cdpUrl]) assert.equal(u.hostname, '127.0.0.1', 'Browser tests require isolated loopback URLs')
  const version = await fetch(new URL('/json/version', cdpUrl)).then(r => r.json())
  const socket = new WebSocket(version.webSocketDebuggerUrl)
  await new Promise(resolve => { socket.onopen = resolve })
  let sequence = 0
  const pending = new Map(), writes = []
  socket.onmessage = event => {
    const message = JSON.parse(event.data)
    if (message.id && pending.has(message.id)) {
      const p = pending.get(message.id); pending.delete(message.id); clearTimeout(p.timer)
      message.error ? p.reject(new Error(message.error.message)) : p.resolve(message.result)
    }
    if (message.method === 'Network.requestWillBeSent' && !['GET', 'OPTIONS'].includes(message.params.request.method)) writes.push(message.params.request.url)
  }
  const call = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    const id = ++sequence
    const timer = setTimeout(() => { pending.delete(id); reject(new Error(`CDP timeout: ${method}`)) }, 15000)
    pending.set(id, { resolve, reject, timer })
    socket.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }))
  })
  const pause = ms => new Promise(resolve => setTimeout(resolve, ms))
  let targetId
  try {
    targetId = (await call('Target.createTarget', { url: `${url.origin}/#/login` })).targetId
    const { sessionId } = await call('Target.attachToTarget', { targetId, flatten: true })
    await call('Runtime.enable', {}, sessionId); await call('Network.enable', {}, sessionId)
    const evaluate = async expression => {
      const r = await call('Runtime.evaluate', { expression, returnByValue: true, userGesture: true }, sessionId)
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text)
      return r.result.value
    }
    for (let n = 0; n < 40 && !await evaluate('!!document.querySelector("#login-username")'); n++) await pause(100)
    const { DEMO_ACCOUNT } = await load('context/authSession.ts')
    await evaluate(`(()=>{const set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;for(const [id,value] of ${JSON.stringify([['login-username', DEMO_ACCOUNT.username], ['login-password', DEMO_ACCOUNT.password]])}){const e=document.getElementById(id);set.call(e,value);e.dispatchEvent(new Event('input',{bubbles:true}))}document.querySelector('form').requestSubmit()})()`)
    await pause(400)
    await evaluate(`(()=>{const button=[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Backend');if(button.getAttribute('aria-pressed')!=='true')button.click()})()`)
    await evaluate(`location.hash='#/planning?tab=f5&source=api'`)
    const options = () => evaluate(`document.querySelectorAll('select[aria-label="Kịch bản nghiên cứu"] option').length`)
    for (let n = 0; n < 50 && await options() !== 30; n++) await pause(100)
    assert.equal(await options(), 30)
    assert.equal(await evaluate('document.querySelector(".f5-workflow button[type=submit]").disabled'), true)
    await evaluate(`(()=>{const button=[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Backend');if(button.getAttribute('aria-pressed')!=='true')throw Error('Backend mode expected');button.click()})()`)
    await pause(400)
    assert.equal(await options(), 30)
    assert.equal(await evaluate('document.querySelector(".f5-workflow button[type=submit]").disabled'), true)
    assert.equal(await evaluate('document.querySelector(".f5-workflow").innerText.includes("Đang kiểm tra quyền đọc")'), false)
    assert.deepEqual(writes, [])
  } finally {
    if (targetId) await call('Target.closeTarget', { targetId })
    socket.close()
  }
})
