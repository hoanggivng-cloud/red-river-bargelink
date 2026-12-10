import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

const outputDirectory = path.dirname(new URL(import.meta.url).pathname)
const sleep = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds))
const target = await fetch('http://127.0.0.1:9222/json/new?about:blank', {
  method: 'PUT',
}).then((response) => response.json())
const browser = await fetch('http://127.0.0.1:9222/json/version').then((response) => response.json())
const socket = new WebSocket(target.webSocketDebuggerUrl)
await new Promise((resolve, reject) => {
  socket.onopen = resolve
  socket.onerror = reject
})

let sequence = 0
const pending = new Map()
const requests = []
const responses = []
const outcomes = []
socket.onmessage = ({ data }) => {
  const message = JSON.parse(data)
  if (message.id && pending.has(message.id)) {
    const current = pending.get(message.id)
    pending.delete(message.id)
    if (message.error) current.reject(new Error(message.error.message))
    else current.resolve(message.result)
    return
  }
  if (!message.params?.response?.url && message.method === 'Network.requestWillBeSent') {
    const url = new URL(message.params.request.url)
    if (url.pathname.startsWith('/api/v1/optimizer-research/'))
      requests.push({ method: message.params.request.method, path: url.pathname })
  }
  if (message.method === 'Network.responseReceived') {
    const url = new URL(message.params.response.url)
    if (url.pathname.startsWith('/api/v1/optimizer-research/'))
      responses.push({
        path: url.pathname,
        status: message.params.response.status,
        allowOrigin:
          Object.entries(message.params.response.headers).find(
            ([key]) => key.toLowerCase() === 'access-control-allow-origin',
          )?.[1] ?? null,
      })
  }
}

function send(method, params = {}) {
  const id = ++sequence
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject })
    socket.send(JSON.stringify({ id, method, params }))
  })
}

async function evaluate(expression) {
  const reply = await send('Runtime.evaluate', {
    expression,
    awaitPromise: true,
    returnByValue: true,
  })
  if (reply.exceptionDetails) throw new Error(reply.exceptionDetails.text)
  return reply.result.value
}

async function text() {
  return evaluate('document.body.innerText')
}

async function waitForText(expected, timeout = 12000) {
  const until = Date.now() + timeout
  while (Date.now() < until) {
    const body = await text()
    if (body.includes(expected)) return body
    await sleep(100)
  }
  throw new Error(`Timed out waiting for ${expected}:\n${(await text()).slice(-1200)}`)
}

async function screenshot(name) {
  const reply = await send('Page.captureScreenshot', {
    format: 'png',
    captureBeyondViewport: true,
  })
  fs.writeFileSync(path.join(outputDirectory, name), Buffer.from(reply.data, 'base64'))
}

async function setMode(mode) {
  await evaluate(`(() => {
    const input = document.querySelector('.research-optimizer__form select');
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(input, ${JSON.stringify(mode)});
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  })()`)
}

async function setParameter(value) {
  await evaluate(`(() => {
    const input = document.querySelector('.research-optimizer__form input');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, ${JSON.stringify(String(value))});
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  })()`)
}

async function clickSolve() {
  await evaluate("document.querySelector('.research-optimizer__form button[type=submit]').click()")
}

async function runF5({ name, mode, parameter, cost, co2 }) {
  await setMode(mode)
  if (parameter !== undefined) await setParameter(parameter)
  const requestsBefore = requests.length
  await clickSolve()
  await sleep(70)
  const loading = (await text()).includes('Đang gọi optimizer')
  const body = await waitForText('Trạng thái solver')
  assert.ok(loading, `${name} did not show its loading state`)
  assert.ok(body.includes('OPTIMAL'), `${name} did not return OPTIMAL`)
  assert.ok(body.includes(new Intl.NumberFormat('vi-VN').format(cost)), `${name} cost is missing`)
  assert.ok(body.includes(new Intl.NumberFormat('vi-VN').format(co2)), `${name} emissions are missing`)
  assert.ok(body.includes('APPROVED_RESEARCH_ONLY · synthetic'), `${name} research label is missing`)
  await evaluate("document.querySelector('.research-optimizer__result details').open=true")
  assert.ok((await text()).includes('SYN_KCN001_20'), `${name} assignment detail is missing`)
  assert.ok(requests.length > requestsBefore, `${name} sent no HTTP request`)
  await screenshot(`${name}.png`)
  outcomes.push({
    name,
    loading,
    cost,
    co2,
    assignmentsVisible: true,
    request: requests.at(-1),
    response: responses.at(-1),
  })
}

try {
  await send('Page.enable')
  await send('Runtime.enable')
  await send('Network.enable')
  await send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 350,
    downloadThroughput: 5000000,
    uploadThroughput: 5000000,
    connectionType: 'wifi',
  })
  await send('Page.navigate', {
    url: 'http://127.0.0.1:5173/#/planning?tab=f5',
  })
  const initial = await waitForText('Optimizer nghiên cứu · Python thật')
  assert.ok(initial.includes('APPROVED_RESEARCH_ONLY · synthetic'))
  await screenshot('panel-enabled.png')
  outcomes.push({ name: 'panel-enabled', visible: true, route: 'Planning?tab=f5' })

  await runF5({ name: 'cheapest', mode: 'cheapest', cost: 151915200, co2: 3360 })
  await runF5({ name: 'balanced', mode: 'balanced', parameter: 3024, cost: 152556800, co2: 3000 })
  await runF5({ name: 'green', mode: 'green', parameter: 500000, cost: 152236000, co2: 3180 })

  await evaluate("document.querySelectorAll('.research-optimizer__form button')[1].click()")
  const f4 = await waitForText('50/3')
  assert.ok(f4.includes('160.000.000 VND'))
  assert.ok(f4.includes('154.000.000 VND'))
  assert.ok(f4.includes('dữ liệu synthetic'))
  await screenshot('f4-breakeven.png')
  outcomes.push({
    name: 'f4',
    roadCost: 160000000,
    multimodalCost: 154000000,
    breakEvenRatio: '50/3',
    request: requests.at(-1),
    response: responses.at(-1),
  })

  await setMode('balanced')
  await setParameter('')
  const requestCount = requests.length
  await clickSolve()
  assert.equal(
    await evaluate("document.querySelector('.research-optimizer__form input').validity.valueMissing"),
    true,
  )
  assert.equal(requests.length, requestCount)
  outcomes.push({ name: 'missing-epsilon', browserRejected: true, httpSent: false })

  await send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 0,
    downloadThroughput: -1,
    uploadThroughput: -1,
    connectionType: 'wifi',
  })
  const evidence = {
    browser: browser.Browser,
    url: 'http://127.0.0.1:5173/#/planning?tab=f5',
    outcomes,
    requests,
    responses,
  }
  fs.writeFileSync(
    path.join(outputDirectory, 'browser-e2e-results.json'),
    `${JSON.stringify(evidence, null, 2)}\n`,
  )
  console.log(JSON.stringify(evidence, null, 2))
} finally {
  socket.close()
}
