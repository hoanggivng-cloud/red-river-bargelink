import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import { test } from 'node:test'

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8')

async function allCss() {
  const files = ['../src/App.css', '../src/index.css']
  for (const dir of ['eir', 'planning', 'comparison']) {
    for (const name of await readdir(new URL(`../src/components/${dir}/`, import.meta.url))) {
      if (name.endsWith('.css')) files.push(`../src/components/${dir}/${name}`)
    }
  }
  return (await Promise.all(files.map(read))).join('\n')
}

function classTokens(source) {
  const prefix = /^(?:eir-|btn|f4-|f5-|form-|field-|feedback-banner|checkbox-|cell-|detail-|page-stack|action-row|state-notice)/
  const tokens = [...source.matchAll(/className="([^"]+)"/g)].flatMap((m) => m[1].split(/\s+/))
  const literals = [...source.matchAll(/'([a-z0-9_ -]+)'/g)].flatMap((m) => m[1].split(/\s+/)).filter((t) => prefix.test(t))
  return new Set([...tokens, ...literals].filter(Boolean))
}

const defined = (css, name) => new RegExp(`\\.${name.replace(/[-_]/g, '\\$&')}(?![\\w-])`).test(css)

test('F3 saved EIR records use only TV6 classes that have styles', async () => {
  const source = await read('../src/components/eir/LiveEirHistory.tsx')
  const css = await allCss()
  const classes = classTokens(source)
  assert.ok(classes.has('eir-queue-list') && classes.has('eir-queue-item--active'))
  assert.deepEqual([...classes].filter((name) => !defined(css, name)), [])
  assert.doesNotMatch(source, /className="field"/, 'no undefined legacy field wrapper')
  assert.doesNotMatch(source, /<button type="button">/, 'no browser-default buttons')
})

test('F3 saved EIR records keep operator controls locked and never read Backend in Demo or without eir:read', async () => {
  const source = await read('../src/components/eir/LiveEirHistory.tsx')
  assert.match(source, /<fieldset className="eir-readonly-controls" disabled>/)
  assert.match(source, /dataMode === 'mock' \? 'mock'/)
  assert.match(source, /sessionEirAccess\(capabilities, auth\)\.canRead/)
  assert.match(source, /if \(unavailable\) return/)
  assert.match(source, /if \(unavailable \|\| !readRequestedDocumentId\(\)\) return/)
  assert.doesNotMatch(source, /apiPost|method: 'POST'/)
})

test('Remaining legacy form styles are replaced by TV6 controls', async () => {
  const results = await read('../src/pages/ResultsPage.tsx')
  assert.doesNotMatch(results, /select-input/, 'F6 map lot picker uses field-select')
  const optimizer = await read('../src/components/planning/ResearchOptimizerPanel.tsx')
  assert.match(optimizer, /<label className="form-field">/)
  assert.match(optimizer, /className="field-select"/)
  const index = await read('../src/index.css')
  assert.doesNotMatch(index, /\.research-optimizer__form input/, 'no duplicate input styling outside the TV6 system')
  const css = await allCss()
  for (const name of ['checkbox-row', 'f6-map-lot-select__control']) assert.ok(defined(css, name), name)
  assert.match(css, /main p\[role='status'\]:not\(\[class\]\)/, 'plain status text has the TV6 inline-notice look')
  assert.match(css, /\.field-input\[type='file'\]::file-selector-button/)
})

test('Dialogs move focus inside on open and the dashboard explains missing EIR permission', async () => {
  const modal = await read('../src/components/ui/ModalDialog.tsx')
  assert.match(modal, /panelRef\.current\?\.focus\(\)/)
  assert.match(modal, /return \(\) => previous\?\.focus\(\)/)
  assert.match(modal, /tabIndex=\{-1\}/)
  const overview = await read('../src/pages/OverviewPage.tsx')
  assert.match(overview, /sessionWorkflow && !canReadSession \? <div className="overview-attention-item"><span>Phiếu EIR<\/span><strong>Không có quyền xem<\/strong>/)
})

test('Session EIR actions hold a synchronous in-flight lock and clear the picker after upload', async () => {
  const source = await read('../src/components/eir/SessionEirWorkspace.tsx')
  assert.match(source, /const inFlight = useRef\(false\)/)
  assert.match(source, /if \(busy \|\| inFlight\.current\) return\s*\n\s*inFlight\.current = true/)
  assert.match(source, /finally \{\s*inFlight\.current = false/)
  assert.match(source, /setFile\(null\)\s*\n\s*if \(fileInput\.current\) fileInput\.current\.value = ''/)
})

test('Mobile navigation drawer moves focus in on open and back to the menu button on close', async () => {
  const shell = await read('../src/components/layout/AppShell.tsx')
  assert.match(shell, /drawerCloseRef\.current\?\.focus\(\)/)
  assert.match(shell, /menuButtonRef\.current\?\.focus\(\)/)
  assert.match(shell, /ref=\{drawerCloseRef\}/)
  assert.match(shell, /ref=\{menuButtonRef\}/)
})
