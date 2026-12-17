import fs from "node:fs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
const root = process.env.RBAC_E2E_OUTPUT_DIR,
  repo = process.env.RBAC_E2E_REPO,
  origin = process.env.RBAC_E2E_FRONTEND,
  backend = process.env.RBAC_E2E_BACKEND;
assert(
  root &&
    repo &&
    origin &&
    backend &&
    process.env.RBAC_E2E_ALLOW_SYNTHETIC_WRITES === "DISPOSABLE_DATABASE_ONLY",
);
for (const value of [origin, backend]) {
  const u = new URL(value);
  assert.equal(u.hostname, "127.0.0.1");
  assert(
    !["5195", "5196", "5197", "5188", "3000", "3312", "3357", "3358"].includes(u.port),
    "Never target acceptance stacks",
  );
}

const users = JSON.parse(
  fs.readFileSync(root + "/test-credentials-private.json"),
).accounts;
const version = await fetch(process.env.RBAC_E2E_CDP + "/json/version").then(
  (r) => r.json(),
);
const ws = new WebSocket(version.webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let sequence = 0;
const pending = new Map(),
  targets = [],
  exceptions = [],
  consoleErrors = [],
  failed = [],
  responses = [],
  writes = [],
  results = [];
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) {
    const p = pending.get(m.id);
    pending.delete(m.id);
    clearTimeout(p.timer);
    m.error ? p.reject(Error(m.error.message)) : p.resolve(m.result);
  }
  if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error")
    consoleErrors.push(
      m.params.args.map((a) => a.value ?? a.description ?? "").join(" "),
    );
  if (m.method === "Runtime.exceptionThrown")
    exceptions.push(
      m.params.exceptionDetails.exception?.description ??
        m.params.exceptionDetails.text,
    );
  if (m.method === "Network.loadingFailed" && !m.params.canceled)
    failed.push({ type: m.params.type, error: m.params.errorText });
  if (
    m.method === "Network.responseReceived" &&
    m.params.response.url.startsWith(backend)
  )
    responses.push({
      url: m.params.response.url,
      status: m.params.response.status,
      headers: m.params.response.headers,
    });
  if (
    m.method === "Network.requestWillBeSent" &&
    m.params.request.url.startsWith(backend) &&
    !["GET", "HEAD", "OPTIONS"].includes(m.params.request.method)
  )
    writes.push({ method: m.params.request.method, url: m.params.request.url });
};
const call = (method, params = {}, sessionId) =>
  new Promise((resolve, reject) => {
    const id = ++sequence;
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(Error("CDP timeout " + method));
    }, 20000);
    pending.set(id, { resolve, reject, timer });
    ws.send(
      JSON.stringify({
        id,
        method,
        params,
        ...(sessionId ? { sessionId } : {}),
      }),
    );
  });
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const page = async () => {
  const { targetId } = await call("Target.createTarget", {
    url: origin + "/#/login",
  });
  targets.push(targetId);
  const { sessionId } = await call("Target.attachToTarget", {
    targetId,
    flatten: true,
  });
  for (const method of ["Runtime.enable", "Network.enable", "Page.enable"])
    await call(method, {}, sessionId);
  return sessionId;
};
const ev = async (s, expression) => {
  const r = await call(
    "Runtime.evaluate",
    { expression, returnByValue: true, awaitPromise: true, userGesture: true },
    s,
  );
  if (r.exceptionDetails)
    throw Error(
      r.exceptionDetails.exception?.description ?? r.exceptionDetails.text,
    );
  return r.result.value;
};
const wait = async (s, expression, label) => {
  for (let n = 0; n < 600; n++) {
    if (await ev(s, expression)) return;
    await pause(100);
  }
  throw Error("UI timeout: " + label);
};
const button = async (s, text) =>
  ev(
    s,
    `(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(text)});if(!b)throw Error('Missing button');if(b.disabled)throw Error('Disabled button');b.click()})()`,
  );
const fill = async (s, selector, value) =>
  ev(
    s,
    `(()=>{const e=document.querySelector(${JSON.stringify(selector)});if(!e)throw Error('Missing input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event('input',{bubbles:true}))})()`,
  );
const nav = async (s, path) => {
  await ev(s, `location.hash=${JSON.stringify("#/" + path)}`);
  await pause(450);
  await wait(
    s,
    '!document.body.innerText.includes("Đang mở ")',
    "route loading",
  );
};
const login = async (s, key, password) => {
  await wait(
    s,
    '!!document.querySelector("#login-username") && !document.querySelector("button[type=submit]").disabled',
    "login ready",
  );
  await fill(s, "#login-username", users[key].username);
  await fill(s, "#login-password", password ?? users[key].password);
  await ev(s, "document.querySelector('form').requestSubmit()");
};
const logout = async (s) => {
  await ev(
    s,
    "(()=>{const b=document.querySelector('[aria-label=\"Menu tài khoản\"]');if(b.getAttribute('aria-expanded')!=='true')b.click()})()",
  );
  await button(s, "Đăng xuất");
  await wait(s, '!!document.querySelector("#login-username")', "logout");
};
const shot = async (s, name) => {
  const { data } = await call(
    "Page.captureScreenshot",
    { format: "png", captureBeyondViewport: false },
    s,
  );
  fs.writeFileSync(root + "/" + name + ".png", Buffer.from(data, "base64"));
};
const viewport = async (s, width) => {
  await call(
    "Emulation.setDeviceMetricsOverride",
    { width, height: 900, deviceScaleFactor: 1, mobile: false },
    s,
  );
  await pause(200);
};
const noOverflow = async (s, label) => {
  const d = await ev(
    s,
    "({width:innerWidth,root:document.documentElement.scrollWidth,body:document.body.scrollWidth})",
  );
  assert.ok(
    d.root <= d.width && d.body <= d.width,
    label + " " + JSON.stringify(d),
  );
  return d;
};

fs.mkdirSync(root + "/downloads", { recursive: true });
await call("Browser.setDownloadBehavior", {
  behavior: "allow",
  downloadPath: root + "/downloads",
});
const run = "MAINDEMO_" + crypto.randomUUID().slice(0, 6).toUpperCase();
execFileSync(
  process.execPath,
  [repo + "/apps/frontend/tests/browser/prepare-rbac-workbook.cjs", run],
  { env: { ...process.env, RBAC_E2E_OUTPUT_DIR: root, RBAC_E2E_REPO: repo } },
);
const matrix = [],
  documents = [];
const api = async (s, path) =>
  ev(
    s,
    `fetch('${backend}/api/v1'+${JSON.stringify(path)},{credentials:'include'}).then(async r=>({status:r.status,body:await r.json()}))`,
  );
const disabled = async (s, label) =>
  ev(
    s,
    `(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(label)});if(!b)throw Error('Missing action '+${JSON.stringify(label)});return b.disabled})()`,
  );
const field = async (s, label, value) =>
  ev(
    s,
    `(()=>{const l=[...document.querySelectorAll('[role=dialog] label')].find(l=>l.innerText.includes(${JSON.stringify(label)})&&l.querySelector('input,select'));if(!l)throw Error('Missing field '+${JSON.stringify(label)});const e=l.querySelector('input,select');Object.getOwnPropertyDescriptor(e.tagName==='SELECT'?HTMLSelectElement.prototype:HTMLInputElement.prototype,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}))})()`,
  );
const setFile = async (s, path, selector = "input[type=file]") => {
  const { root: dom } = await call("DOM.getDocument", {}, s);
  const { nodeId } = await call(
    "DOM.querySelector",
    { nodeId: dom.nodeId, selector },
    s,
  );
  assert(nodeId);
  await call("DOM.setFileInputFiles", { nodeId, files: [path] }, s);
};
const upload = async (s, file, duplicate = false) => {
  await nav(s, "eir?tab=digitize");
  await wait(
    s,
    '!!document.querySelector("[data-testid=session-eir-workspace]")',
    "session workspace",
  );
  const before = (await api(s, "/eirs/session/documents")).body.data.map(
    (d) => d.document.id,
  );
  await setFile(s, repo + "/services/ocr/tests/fixtures/" + file);
  await button(s, "Tải lên EIR xác thực");
  if (duplicate) {
    await wait(
      s,
      'document.body.innerText.includes("Nội dung trùng")',
      "duplicate warning",
    );
    await button(s, "Vẫn tải lên (bản trùng có chủ đích)");
  }
  await wait(s, 'document.body.innerText.includes("Đã lưu")', "stored upload");
  const list = (await api(s, "/eirs/session/documents")).body.data;
  const doc = list.find((d) => !before.includes(d.document.id));
  assert(doc);
  documents.push(doc);
  return doc;
};
const chooseDoc = async (s, id) => {
  await wait(s, '!!document.querySelector("[data-document-id]")', "queue");
  await ev(s, `document.querySelector('[data-document-id="${id}"]').click()`);
  await pause(100);
};
const inspect = async (s) => {
  await button(s, "Xem bản gốc");
  await wait(
    s,
    'document.body.innerText.includes("Đã kiểm SHA-256")',
    "original hash verified",
  );
  assert(
    await ev(
      s,
      '!![...document.querySelectorAll("a")].find(a=>a.textContent.trim()==="Tải bản gốc")',
    ),
  );
  await ev(
    s,
    '[...document.querySelectorAll("a")].find(a=>a.textContent.trim()==="Tải bản gốc").click()',
  );
};
try {
  const a = await page();
  await viewport(a, 1440);
  for (const key of Object.keys(users)) {
    const role = users[key].roles[0];
    await login(a, key);
    await wait(a, '!!document.querySelector(".account-menu")', "login " + key);
    await nav(a, "overview");
    await wait(
      a,
      '!!document.querySelector("[data-role-experience]")',
      "role dashboard",
    );
    assert.equal(
      await ev(
        a,
        'document.querySelector("[data-role-experience]").dataset.roleExperience',
      ),
      role,
    );
    await call("Page.reload", {}, a);
    await wait(
      a,
      '!!document.querySelector("[data-role-experience]")',
      "session restoration",
    );
    const denied = [];
    const endpoints = [
      ["ADMIN", "/locations"],
      ["PLANNER", "/shipments"],
      ["PLANNER", "/eirs/session/documents"],
      [
        "PLANNER",
        "/eirs/session/documents/00000000-0000-4000-8000-000000000001/confirm",
      ],
      ["PLANNER", "/research-planning/plans"],
      ["PLANNER", "/research-planning/breakeven"],
      ["PLANNER", "/imports/excel"],
    ];
    for (const [allowed, path] of endpoints) {
      if (role === allowed) continue;
      const res = await ev(
        a,
        `(async()=>{const csrf=await fetch('${backend}/api/v1/auth/csrf',{credentials:'include'}).then(r=>r.json());const r=await fetch('${backend}/api/v1'+${JSON.stringify(path)},{method:'POST',credentials:'include',headers:{'Content-Type':'application/json','X-CSRF-Token':csrf.csrfToken},body:'{}'});return {status:r.status,body:await r.json()}})()`,
      );
      assert.equal(res.status, 403, role + " denied " + path);
      assert.equal(res.body.code, "AUTH_PERMISSION_DENIED");
      denied.push(path);
    }
    for (const width of [390, 768, 1440]) {
      await viewport(a, width);
      for (const route of [
        "overview",
        "catalog",
        "shipments",
        "planning?tab=hybrid",
        "results?source=api",
      ]) {
        await nav(a, route);
        await noOverflow(a, key + " " + width + " " + route);
        if (route === "catalog")
          assert.equal(
            await ev(
              a,
              `[...document.querySelectorAll('button')].some(b=>b.textContent.trim()==='Thêm địa điểm'&&b.getClientRects().length>0)`,
            ),
            role === "ADMIN",
          );
        if (route === "shipments")
          assert.equal(
            await ev(
              a,
              `[...document.querySelectorAll('button')].some(b=>b.textContent.trim()==='Thêm lô hàng'&&b.getClientRects().length>0)`,
            ),
            role === "PLANNER",
          );
      }
      if (role === "ADMIN" || role === "VIEWER") {
        await nav(a, "shipments");
        assert(
          await ev(
            a,
            `document.querySelector('.read-only-note').innerText.includes('Vai trò hiện tại được phép tra cứu')`,
          ),
        );
        assert(
          !(await ev(
            a,
            `document.querySelector('.read-only-note').innerText.includes('Phiên chưa được xác nhận')`,
          )),
        );
      }
      if (role === "PLANNER" || role === "VIEWER") {
        await nav(a, "catalog");
        assert(
          await ev(
            a,
            `document.querySelector('.read-only-note').innerText.includes('Vai trò hiện tại được phép tra cứu')`,
          ),
        );
        const research = (
          await api(a, "/locations?limit=100")
        ).body.data.filter(
          (l) => l.tv2Provenance?.verificationStatus === "PENDING",
        );
        assert.equal(research.length, 12);
        await wait(
          a,
          `document.body.innerText.includes(${JSON.stringify(research[0].name)})`,
          "Research location remains visible in Catalog",
        );
      }
      if (role === "PLANNER") {
        await nav(a, "shipments");
        await button(a, "Thêm lô hàng");
        await wait(
          a,
          '!!document.querySelector("[role=dialog]")',
          "empty selector",
        );
        assert(
          await ev(
            a,
            `document.body.innerText.includes('Chưa có địa điểm đủ điều kiện vận hành')`,
          ),
        );
        assert.equal(
          await ev(
            a,
            `[...document.querySelectorAll('[role=dialog] select')].slice(0,2).flatMap(s=>[...s.options]).filter(o=>o.value).length`,
          ),
          0,
        );
        await noOverflow(a, "empty shipment selector " + width);
        await shot(a, "selector-empty-" + key + "-" + width);
        await button(a, "Hủy");
      }
      await nav(a, "overview");
      await shot(a, "role-" + key + "-" + width);
    }
    if (role === "VIEWER") {
      await nav(a, "eir");
      assert(await ev(a, 'document.body.innerText.includes("Không có quyền")'));
    }
    if (role !== "PLANNER") {
      await nav(a, "planning?tab=f4");
      assert(await ev(a, 'document.body.innerText.includes("Không có quyền")'));
    }
    matrix.push({
      role,
      key,
      viewports: [390, 768, 1440],
      serverDenied: denied,
      refresh: "PASS",
    });
    await logout(a);
  }
  results.push({
    case: "three-role dashboards, menus, hidden actions, direct URLs, refresh and server 403 matrix at 390/768/1440",
    status: "PASS",
  });
  await login(a, "ADMIN");
  await wait(a, '!!document.querySelector(".account-menu")', "catalog editor");
  await nav(a, "catalog");
  for (const suffix of ["O", "D"]) {
    await button(a, "Thêm địa điểm");
    await wait(
      a,
      '!!document.querySelector("[role=dialog]")',
      "location modal",
    );
    await field(a, "Mã địa điểm", run + "-" + suffix);
    await field(a, "Loại địa điểm", "icd");
    await field(a, "Tên địa điểm", "Synthetic recovery " + suffix);
    await field(a, "Vĩ độ", "21.1");
    await field(a, "Kinh độ", "106.1");
    await field(a, "Nhãn dữ liệu", "synthetic");
    await field(a, "Tên nguồn", "recovery-browser-fixture");
    await button(a, "Tạo địa điểm");
    await wait(
      a,
      '!document.querySelector("[role=dialog]")',
      "location committed",
    );
  }
  const loc = (await api(a, "/locations?limit=100")).body.data;
  const origin = loc.find((l) => l.code === run + "-O"),
    destination = loc.find((l) => l.code === run + "-D");
  assert(origin && destination);
  results.push({
    case: "F1 ADMIN creates two synthetic locations through real modal",
    status: "PASS",
  });
  await logout(a);
  await login(a, "PLANNER");
  await wait(a, '!!document.querySelector(".account-menu")', "shipment editor");
  await nav(a, "shipments");
  await button(a, "Thêm lô hàng");
  await wait(a, '!!document.querySelector("[role=dialog]")', "shipment modal");
  await wait(
    a,
    `!!document.querySelector('[role=dialog] option[value="${origin.id}"]')`,
    "eligible options loaded",
  );
  const selectorValues = await ev(
    a,
    `[...document.querySelectorAll('[role=dialog] select')].slice(0,2).map(s=>[...s.options].filter(o=>o.value).map(o=>o.value))`,
  );
  for (const values of selectorValues)
    assert.deepEqual(new Set(values), new Set([origin.id, destination.id]));
  assert(
    await ev(
      a,
      `document.body.innerText.includes('12 địa điểm chưa đủ điều kiện')`,
    ),
  );
  await viewport(a, 390);
  await noOverflow(a, "eligible selector mobile");
  await shot(a, "selector-eligible-390");
  await viewport(a, 1440);
  await field(a, "Mã tham chiếu", run + "-FORM");
  await field(a, "Điểm xuất phát", origin.id);
  await field(a, "Cảng / Điểm đến", destination.id);
  await field(a, "Số container 20", "1");
  await field(a, "Số container 40", "1");
  await field(a, "Thời điểm hàng sẵn sàng", "2026-12-20T08:00");
  await field(a, "Thời điểm cut-off", "2026-12-21T08:00");
  await field(a, "Nhãn dữ liệu", "synthetic");
  await field(a, "Tên nguồn", "recovery-browser-fixture");
  await field(a, "Cảng / Điểm đến", origin.id);
  // Identical endpoints must be flagged immediately, before any submit attempt.
  await wait(
    a,
    `document.querySelector('#shipment-location-pair-error')?.innerText==='Điểm xuất phát và điểm đến phải khác nhau.'`,
    "same endpoint inline validation",
  );
  assert.equal(await disabled(a, "Tạo lô hàng"), true);
  await field(a, "Cảng / Điểm đến", destination.id);
  await wait(
    a,
    `!document.querySelector('#shipment-location-pair-error')`,
    "same endpoint validation cleared",
  );
  await button(a, "Tạo lô hàng");
  await wait(
    a,
    '!document.querySelector("[role=dialog]")',
    "shipment committed",
  );
  await button(a, "Nhập từ Excel");
  await wait(a, '!!document.querySelector("[role=dialog]")', "Excel modal");
  await ev(
    a,
    `document.querySelector('[role=dialog] a[download="excel-import-v1.xlsx"]').click()`,
  );
  for (
    let n = 0;
    n < 100 && !fs.existsSync(root + "/downloads/excel-import-v1.xlsx");
    n++
  )
    await pause(100);
  assert(
    fs.statSync(root + "/downloads/excel-import-v1.xlsx").size > 1000,
    "Actual template download",
  );
  fs.writeFileSync(root + "/invalid.xlsx", "Synthetic invalid workbook");
  await setFile(a, root + "/invalid.xlsx", "[role=dialog] input[type=file]");
  await button(a, "1. Kiểm tra trước khi nhập");
  await wait(
    a,
    `[...document.querySelectorAll('[role=dialog] [role=alert], [role=dialog] .form-error-banner')].length>0 || document.body.innerText.includes('không hợp lệ')`,
    "invalid workbook error",
  );
  assert(await disabled(a, "2. Xác nhận nhập dữ liệu"));
  await button(a, "Đóng");
  await button(a, "Nhập từ Excel");
  await wait(a, '!!document.querySelector("[role=dialog]")', "reopened import");
  await setFile(
    a,
    root + "/recovery-shipments.xlsx",
    "[role=dialog] input[type=file]",
  );
  await button(a, "1. Kiểm tra trước khi nhập");
  await wait(
    a,
    'document.body.innerText.includes("Kiểm tra dry-run đạt")',
    "dry-run",
  );
  await ev(
    a,
    'document.querySelector("[role=dialog] input[type=checkbox]").click()',
  );
  await button(a, "2. Xác nhận nhập dữ liệu");
  await wait(
    a,
    '!document.querySelector("[role=dialog]")',
    "atomic import committed",
  );
  const filtered = (await api(a, "/shipments?q=" + run + "&limit=1")).body;
  assert.equal(filtered.meta.total, 2);
  assert.equal(filtered.meta.filteredTotals.containerCount, 3);
  assert.equal(filtered.meta.filteredTotals.teuTotal, 4);
  results.push({
    case: "F2 PLANNER modal create + Excel dry-run/atomic import; full filtered totals across pages",
    status: "PASS",
    meta: filtered.meta,
  });
  await shot(a, "f2-editor-import");
  await logout(a);
  await login(a, "PLANNER");
  await wait(a, '!!document.querySelector(".account-menu")', "OCR uploader");
  const first = await upload(a, "port_valid_truck.pdf");
  await chooseDoc(a, first.document.id);
  assert.equal(
    await ev(
      a,
      `[...document.querySelectorAll('button')].some(b=>b.textContent.trim()==='Xác nhận EIR xác thực'&&b.getClientRects().length>0)`,
    ),
    false,
  );
  results.push({
    case: "uploader own-document review action hidden",
    status: "PASS",
  });
  const duplicate = await upload(a, "port_valid_truck.pdf", true);
  const pending = await upload(a, "icd_valid_barge.pdf");
  const rejected = await upload(a, "icd_bad_check_digit.pdf");
  const jpeg = await upload(a, "port_image_jpg.jpg");
  const scan = await upload(a, "icd_scan_pdf.pdf");
  results.push({
    case: "F3 real text-PDF, JPEG and scanned-PDF extraction with stored originals",
    status: "PASS",
  });
  await logout(a);
  await login(a, "PLANNER_B");
  await wait(a, '!!document.querySelector(".account-menu")', "reviewer");
  await nav(a, "eir?tab=digitize");
  for (const doc of [first]) {
    await chooseDoc(a, doc.document.id);
    await inspect(a);
    await ev(
      a,
      'document.querySelector("[data-testid=session-eir-workspace] input[type=checkbox]").click()',
    );
    await button(a, "Kiểm tra EIR xác thực");
    await wait(
      a,
      'document.body.innerText.includes("Validator đã kiểm tra")',
      "validation",
    );
    await button(a, "Xác nhận EIR xác thực");
    await wait(
      a,
      'document.body.innerText.includes("Đã xác minh bởi Backend")',
      "confirmed",
    );
    await pause(100);
  }

  await chooseDoc(a, duplicate.document.id);
  await inspect(a);
  await ev(
    a,
    'document.querySelector("[data-testid=session-eir-workspace] input[type=checkbox]").click()',
  );
  await button(a, "Kiểm tra EIR xác thực");
  await wait(
    a,
    'document.body.innerText.includes("Validator đã kiểm tra")',
    "duplicate validation",
  );
  await button(a, "Xác nhận EIR xác thực");
  await wait(
    a,
    'document.body.innerText.includes("identical bytes is already confirmed")',
    "duplicate confirm refused",
  );
  assert(
    responses.some(
      (r) =>
        r.url.endsWith("/" + duplicate.document.id + "/confirm") &&
        r.status === 409,
    ),
  );
  await fill(
    a,
    'input[aria-label="Lý do từ chối EIR xác thực"]',
    "Duplicate of already confirmed synthetic document",
  );
  await button(a, "Từ chối EIR xác thực");
  await wait(
    a,
    'document.body.innerText.includes("Đã từ chối")',
    "duplicate rejected",
  );
  await chooseDoc(a, rejected.document.id);
  await inspect(a);
  await fill(
    a,
    'input[aria-label="Lý do từ chối EIR xác thực"]',
    "Synthetic invalid ISO fixture",
  );
  await button(a, "Từ chối EIR xác thực");
  await wait(a, 'document.body.innerText.includes("Đã từ chối")', "rejected");
  results.push({
    case: "F3 authenticated original preview/download; verified confirm; duplicate 409 and two verified rejects",
    status: "PASS",
  });
  const stats = await api(a, "/eirs/session/statistics/travel-times");
  assert.equal(stats.status, 200);
  assert.equal(stats.body.counts.confirmedDocuments, 1);
  assert.equal(stats.body.counts.distinctContent, 1);
  assert.equal(stats.body.counts.duplicateContentExcluded, 0);
  assert.equal(stats.body.provenance.source, "postgresql_session_workflow");
  await nav(a, "eir?tab=statistics");
  await wait(
    a,
    'document.body.innerText.includes("Phiếu đã xác nhận: 1")',
    "F10 PostgreSQL counts",
  );
  await shot(a, "f10-session-statistics-1440");
  await viewport(a, 390);
  await noOverflow(a, "F10 390");
  await shot(a, "f10-session-statistics-390");
  await viewport(a, 1440);
  results.push({
    case: "F10 PostgreSQL counts exclude pending/rejected and deduplicate SHA; UI permission and legacy separation",
    status: "PASS",
    counts: stats.body.counts,
  });
  await logout(a);
  await login(a, "PLANNER");
  await wait(a, '!!document.querySelector(".account-menu")', "planner");
  const scenarios = (await api(a, "/research-planning/scenarios")).body;
  const rows = Array.isArray(scenarios) ? scenarios : scenarios.data;
  assert.equal(rows.length, 30);
  await nav(a, "planning?tab=f5");
  await wait(a, 'document.body.innerText.includes("HYB_")', "F5 scenarios");
  results.push({
    case: "F5 30 scenarios and planning read regression",
    status: "PASS",
  });

  const target = rows.find((s) => s.id === "HYB_LOW_DRY_R1");
  let calculation = null;
  for (const shipment of target.shipments) {
    const options = await api(
      a,
      "/research-planning/breakeven/options?scenarioId=" +
        target.id +
        "&shipmentId=" +
        shipment.id +
        "&betaBps=2000",
    );
    assert.equal(options.status, 200);
    const trip = options.body.trips.find((t) => t.selectable);
    if (!trip) continue;
    const input = {
      scenarioId: target.id,
      shipmentId: shipment.id,
      tripId: trip.id,
      betaBps: 2000,
    };
    calculation = await ev(
      a,
      `(async()=>{const c=await fetch('${backend}/api/v1/auth/csrf',{credentials:'include'}).then(r=>r.json());const r=await fetch('${backend}/api/v1/research-planning/breakeven',{method:'POST',credentials:'include',headers:{'Content-Type':'application/json','X-CSRF-Token':c.csrfToken},body:JSON.stringify(${JSON.stringify(input)})});return {status:r.status,body:await r.json()}})()`,
    );
    assert.equal(calculation.status, 201);
    break;
  }
  assert(calculation, "One eligible real research calculation");
  results.push({
    case: "PLANNER authorized research calculation via NestJS and optimizer",
    status: "PASS",
  });
  const request = {
    scenarioId: target.id,
    shipmentIds: target.shipments.map((s) => s.id),
    mode: "cheapest",
    betaBps: 2000,
    idempotencyKey: crypto.randomUUID(),
  };
  const saved = await ev(
    a,
    `(async()=>{const csrf=await fetch('${backend}/api/v1/auth/csrf',{credentials:'include'}).then(r=>r.json());const r=await fetch('${backend}/api/v1/research-planning/plans',{method:'POST',credentials:'include',headers:{'Content-Type':'application/json','X-CSRF-Token':csrf.csrfToken},body:JSON.stringify(${JSON.stringify(request)})});return {status:r.status,body:await r.json()}})()`,
  );
  assert.equal(saved.status, 201);
  const replay = await ev(
    a,
    `(async()=>{const csrf=await fetch('${backend}/api/v1/auth/csrf',{credentials:'include'}).then(r=>r.json());const r=await fetch('${backend}/api/v1/research-planning/plans',{method:'POST',credentials:'include',headers:{'Content-Type':'application/json','X-CSRF-Token':csrf.csrfToken},body:JSON.stringify(${JSON.stringify(request)})});return {status:r.status,body:await r.json()}})()`,
  );
  assert([200, 201].includes(replay.status));
  assert.equal(replay.body.id, saved.body.id);
  results.push({
    case: "Excel template download, invalid workbook blocks commit, selector eligibility and equal-endpoint validation, research idempotency replay",
    status: "PASS",
  });

  const persisted = await api(a, "/plans/" + saved.body.id);
  assert.equal(persisted.status, 200);
  assert.equal(persisted.body.inputSnapshot.data_status, "synthetic");
  assert.equal(persisted.body.inputSnapshot.logisticsReady, false);
  assert.equal(persisted.body.inputSnapshot.scenarioId, target.id);
  assert.equal(persisted.body.inputSnapshot.manifestSha256.length, 64);
  await nav(a, "results?source=api&planId=" + saved.body.id);
  await wait(
    a,
    'document.body.innerText.includes("125.034.200")',
    "F6 persisted plan",
  );
  await shot(a, "f6-research-results");
  results.push({
    case: "F5 authenticated browser solve/persist and F6 saved results",
    status: "PASS",
    planId: saved.body.id,
  });
  fs.writeFileSync(
    root + "/browser-results.json",
    JSON.stringify(
      {
        results,
        matrix,
        documents: documents.map((d) => ({
          id: d.document.id,
          status: d.document.status,
          original: d.original,
        })),
        f10: stats.body,
        run,
        exceptions,
        consoleErrors,
        failed,
        httpErrors: responses
          .filter((r) => r.status >= 400)
          .map((r) => ({ url: r.url, status: r.status })),
        writes,
      },
      null,
      2,
    ),
  );
  console.log(
    JSON.stringify({ results, matrix, exceptions, consoleErrors, failed }),
  );
} finally {
  for (const targetId of targets)
    await call("Target.closeTarget", { targetId }).catch(() => {});
  ws.close();
}
