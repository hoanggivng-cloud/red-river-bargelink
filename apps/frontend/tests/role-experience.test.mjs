import assert from "node:assert/strict";
import { before, after, test } from "node:test";
import { createServer } from "vite";
let vite, experience, api;
const reads = [
  "catalog:read",
  "shipment:read",
  "plan:read",
  "research:read",
  "report:read",
];
const session = (role, extra = []) => ({
  kind: "authenticated",
  roles: [role],
  permissions: [...reads, ...extra],
});
before(async () => {
  vite = await createServer({
    configFile: false,
    envDir: false,
    appType: "custom",
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  });
  experience = await vite.ssrLoadModule("/src/context/roleExperience.ts");
  api = await vite.ssrLoadModule("/src/api/auth.ts");
});
after(async () => {
  await vite.close();
});
test("three distinct experiences share the existing page registry", () => {
  assert.equal(
    new Set(Object.values(experience.ROLE_EXPERIENCES).map((x) => x.title))
      .size,
    3,
  );
  assert.deepEqual(Object.keys(experience.ROLE_EXPERIENCES), [
    "ADMIN",
    "PLANNER",
    "VIEWER",
  ]);
  for (const role of ["ADMIN", "PLANNER", "VIEWER"])
    assert.ok(
      experience.rolePages(session(role)).some((p) => p.id === "shipments"),
    );
});
test("viewer retains research/results reads but cannot enter EIR or calculation routes", () => {
  const s = session("VIEWER");
  assert.equal(experience.canVisitPage("eir", "#/eir", s), false);
  assert.equal(
    experience.canVisitPage("planning", "#/planning?tab=f4", s),
    false,
  );
  for (const hash of [
    "#/planning?tab=%664",
    "#/planning?tab=unknown",
    "#/planning?foo=bar",
  ])
    assert.equal(experience.canVisitPage("planning", hash, s), false);
  assert.equal(
    experience.canVisitPage("planning", "#/planning?tab=hybrid", s),
    true,
  );
  assert.equal(experience.canVisitPage("results", "#/results", s), true);
  assert.equal(experience.rolePageHash("planning", s), "#/planning?tab=hybrid");
  assert.equal(
    experience.rolePages(s).some((p) => p.id === "eir"),
    false,
  );
});
test("permission rather than role name controls protected routes", () => {
  assert.equal(
    experience.canVisitPage("eir", "#/eir", session("ADMIN")),
    false,
  );
  assert.equal(
    experience.canVisitPage("eir", "#/eir", session("ADMIN", ["eir:read"])),
    true,
  );
  assert.equal(
    experience.canVisitPage(
      "planning",
      "#/planning?tab=f4",
      session("PLANNER", ["research:calculate"]),
    ),
    true,
  );
});
test("legacy, empty and multiple-role server responses fail closed", () => {
  for (const roles of [
    [],
    ["ADMIN", "VIEWER"],
    ["OCR_UPLOADER"],
    ["EIR_REVIEWER"],
    ["CATALOG_EDITOR"],
    ["SHIPMENT_EDITOR"],
  ])
    assert.throws(() =>
      api.parseAuthResponse({
        user: {
          id: "00000000-0000-4000-8000-000000000076",
          displayName: "Synthetic",
        },
        roles,
        permissions: reads,
        csrfToken: "A".repeat(43),
        expiresAt: new Date(Date.now() + 100000).toISOString(),
        idleExpiresAt: new Date(Date.now() + 10000).toISOString(),
      }),
    );
});
