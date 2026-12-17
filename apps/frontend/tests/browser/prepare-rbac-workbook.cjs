const fs = require("fs"),
  ExcelJS = require(
    process.env.RBAC_E2E_REPO + "/apps/backend/node_modules/exceljs",
  );
(async () => {
  const b = new ExcelJS.Workbook(),
    s = b.addWorksheet("Shipments");
  s.addRow([
    "referenceCode",
    "originCode",
    "destinationCode",
    "containers20ft",
    "containers40ft",
    "readyAt",
    "cutoffAt",
    "dataLabel",
    "sourceName",
    "sourceUrl",
    "sourceRetrievedAt",
  ]);
  const run = process.argv[2];
  s.addRow([
    run + "-EXCEL",
    run + "-O",
    run + "-D",
    1,
    0,
    "2026-12-20T01:00:00.000Z",
    "2026-12-21T01:00:00.000Z",
    "synthetic",
    "recovery-browser-fixture",
    null,
    null,
  ]);
  await b.xlsx.writeFile(
    process.env.RBAC_E2E_OUTPUT_DIR + "/recovery-shipments.xlsx",
  );
})();
