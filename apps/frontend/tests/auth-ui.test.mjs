import assert from 'node:assert/strict'
import { PassThrough } from 'node:stream'
import { after, before, test } from 'node:test'
import { createElement } from 'react'
import { renderToPipeableStream, renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

let vite

before(async () => {
  globalThis.window = { location: { hash: '' }, setTimeout, clearTimeout }
  vite = await createServer({
    configFile: false,
    envDir: false,
    appType: 'custom',
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  })
})

after(async () => {
  await vite?.close()
  delete globalThis.window
})

function renderStream(element) {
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

test('real login delegates password verification to Backend; Demo is an unverified preview', async () => {
  const { validateLoginInputs, startDemoSession, hasSessionPermission } = await vite.ssrLoadModule('/src/context/authSession.ts')
  assert.deepEqual(validateLoginInputs('', ''), {usernameError:'Vui lòng nhập tên đăng nhập.',passwordError:'Vui lòng nhập mật khẩu.'})
  assert.match(validateLoginInputs('ab','123').usernameError,/3–64/)
  assert.equal(validateLoginInputs('valid-user','x').passwordError,null)
  const preview=startDemoSession(false)
  assert.equal(preview.kind,'demo_preview');assert.equal(preview.displayName,'Xem trước Demo')
  assert.equal('password' in preview,false);assert.equal(hasSessionPermission('research:plan:create'),false)
})

test('LoginPage keeps the Demo entry and barge hero without exposing sample account details', async () => {
  const { LoginPage } = await vite.ssrLoadModule('/src/pages/LoginPage.tsx')
  const html = renderToStaticMarkup(createElement(LoginPage, { onEnterDemo: () => {} }))

  assert.match(html, /Điều phối Vận tải/)
  assert.match(html, /Container đa phương thức/)
  assert.match(html, /Kết nối vận tải\./)
  assert.match(html, /Tối ưu hành trình\./)
  assert.match(html, /<img[^>]*class="login-hero__image"[^>]*src="[^"]*login-container-barge\.webp"[^>]*alt="Sà lan thân xanh navy/)
  assert.doesNotMatch(html, /login-scene__|login-hero__scene/)
  assert.match(html, /Tên đăng nhập/)
  assert.match(html, /Mật khẩu/)
  assert.match(html, /Cổng truy cập nghiên cứu/)
  assert.match(html, /dữ liệu mô phỏng/)
  assert.doesNotMatch(html, /\badmin\b|BargeLink123|Điều phối viên|Tài khoản Demo kiểm thử|JWT|TV5/)
  assert.match(html, /Trải nghiệm bản Demo/)
  assert.doesNotMatch(html, /<svg[^>]*role="img"/)
})

test('App renders LoginPage for #/login and renders Account Menu in AppShell', async () => {
  const { default: App } = await vite.ssrLoadModule('/src/App.tsx')

  window.location.hash = '#/login'
  const loginHtml = await renderStream(createElement(App))
  assert.match(loginHtml, /Đăng nhập hệ thống/)
  assert.match(loginHtml, /Cổng truy cập nghiên cứu/)
  assert.doesNotMatch(loginHtml, /login-demo-credentials/)

  window.location.hash = '#/overview'
  const overviewHtml = await renderStream(createElement(App))
  assert.match(overviewHtml, /Menu tài khoản/)
  assert.match(overviewHtml, /page-header__title">Tổng quan<\/h1>/)
})
