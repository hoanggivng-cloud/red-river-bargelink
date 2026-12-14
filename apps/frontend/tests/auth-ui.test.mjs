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

test('validateLoginInputs and authenticateDemoAccount validate Demo credentials accurately', async () => {
  const { validateLoginInputs, authenticateDemoAccount, startDemoSession } =
    await vite.ssrLoadModule('/src/context/authSession.ts')

  assert.deepEqual(validateLoginInputs('', ''), {
    usernameError: 'Vui lòng nhập tên đăng nhập.',
    passwordError: 'Vui lòng nhập mật khẩu.',
  })
  assert.deepEqual(validateLoginInputs('ab', '123'), {
    usernameError: 'Tên đăng nhập cần ít nhất 3 ký tự.',
    passwordError: 'Mật khẩu cần ít nhất 6 ký tự.',
  })
  assert.equal(authenticateDemoAccount('admin', 'BargeLink123').ok, true)
  const wrong = authenticateDemoAccount('admin', 'wrongpass')
  assert.equal(wrong.ok, false)
  assert.match(wrong.error, /Tên đăng nhập hoặc mật khẩu Demo chưa đúng/)

  const session = startDemoSession(true)
  assert.equal(session.displayName, 'Điều phối viên')
  assert.equal(session.username, 'admin')
  assert.equal('password' in session, false)
})

test('LoginPage renders split CSS barge hero, Demo test account details, and honest F14 note without fake JWT', async () => {
  const { LoginPage } = await vite.ssrLoadModule('/src/pages/LoginPage.tsx')
  const html = renderToStaticMarkup(createElement(LoginPage, { onEnterDemo: () => {} }))

  assert.match(html, /Điều phối Vận tải/)
  assert.match(html, /Container đa phương thức/)
  assert.match(html, /Kết nối vận tải\./)
  assert.match(html, /Tối ưu hành trình\./)
  assert.match(html, /class="login-hero__scene" role="img" aria-label="Minh họa sà lan chở container/)
  assert.equal((html.match(/login-scene__container--/g) ?? []).length, 12)
  // The unverified raster hero must not ship: no <img>, no bundled image asset.
  assert.doesNotMatch(html, /<img|login-barge-hero|\.webp/)
  assert.match(html, /Tên đăng nhập/)
  assert.match(html, /Mật khẩu/)
  assert.match(html, /admin/)
  assert.match(html, /BargeLink123/)
  assert.match(html, /Điều phối viên/)
  assert.match(html, /Trải nghiệm bản Demo/)
  assert.match(html, /xác thực mô phỏng phục vụ Demo/i)
  assert.doesNotMatch(html, /<svg[^>]*role="img"/)
})

test('App renders LoginPage for #/login and renders Account Menu in AppShell', async () => {
  const { default: App } = await vite.ssrLoadModule('/src/App.tsx')

  window.location.hash = '#/login'
  const loginHtml = await renderStream(createElement(App))
  assert.match(loginHtml, /Đăng nhập hệ thống/)
  assert.match(loginHtml, /Tài khoản Demo kiểm thử/)

  window.location.hash = '#/overview'
  const overviewHtml = await renderStream(createElement(App))
  assert.match(overviewHtml, /Menu tài khoản/)
  assert.match(overviewHtml, /page-header__title">Tổng quan<\/h1>/)
})
