import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { createServer } from 'vite'

const apiBaseUrl = process.env.BARGELINK_EIR_WORKFLOW_LIVE_API_URL

test(
  'executes full end-to-end OCR workflow (upload JPEG & PDF -> PaddleOCR/pdfplumber extract -> preview -> validate -> confirm/reject -> F10 travel-times)',
  { skip: !apiBaseUrl },
  async () => {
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

    const originalFetch = globalThis.fetch
    try {
      globalThis.window = { setTimeout, clearTimeout }
      globalThis.fetch = (url, options = {}) => originalFetch(url, {...options,headers:{...options.headers,Origin:process.env.BARGELINK_EIR_WORKFLOW_ORIGIN ?? 'http://127.0.0.1:5173'}})
      // Keep this opt-in harness confined to a disposable local-demo file store.
      const status = await originalFetch(`${apiBaseUrl}/eirs/local-demo/status`).then(r=>r.json())
      assert.equal(status.storageMode, 'local_file')
      const fixturesDir = resolve(
        process.cwd(),
        '../../services/ocr/tests/fixtures',
      )
      const client = await vite.ssrLoadModule('/src/api/client.ts')
      const eirApi = await vite.ssrLoadModule('/src/api/eir.ts')
      const { apiDataService } = await vite.ssrLoadModule(
        '/src/services/apiDataService.ts',
      )

      // 1. Verify NestJS health reports Python OCR is UP
      const health = await client.apiGet('/health')
      assert.equal(health.ocr, 'up', 'Python OCR service must be up')

      // 2. Upload real JPEG photo -> PaddleOCR ONNX extraction
      const jpgBytes = readFileSync(resolve(fixturesDir, 'port_image_jpg.jpg'))
      const jpgFile = new File([jpgBytes], 'port_image_jpg.jpg', {
        type: 'image/jpeg',
      })
      const jpgDoc = await eirApi.uploadLiveEirDocument(jpgFile, {
        dataLabel: 'synthetic',
      })
      assert.equal(jpgDoc.extract.source_kind, 'image')
      assert.equal(jpgDoc.extract.engine.name, 'paddleocr')
      const [jpgRec] = jpgDoc.extract.records
      assert.equal(jpgRec.status, 'pending')
      assert.equal(jpgRec.can_confirm, false)
      assert.equal(jpgRec.extracted_fields.container_number, 'VGDU9939844')
      assert.ok(jpgRec.review_reasons?.includes('EVENT_TIME_UNCONFIRMED'))

      // 3. Verify stored preview endpoint streams exact JPEG bytes
      assert.ok(jpgDoc.previewUrl)
      const previewRes = await fetch(jpgDoc.previewUrl)
      assert.equal(previewRes.status, 200)
      assert.equal(previewRes.headers.get('content-type'), 'image/jpeg')
      const streamedBytes = Buffer.from(await previewRes.arrayBuffer())
      assert.equal(streamedBytes.equals(jpgBytes), true)

      // 4. Validate edited/reviewed fields via NestJS -> Python /v1/validate
      const valRes = await apiDataService.validateEirRecord(
        jpgDoc.id,
        jpgRec.page,
        jpgRec.extracted_fields,
        undefined,
        { eventTimeConfirmed: true },
      )
      assert.equal(valRes.can_confirm, true)
      assert.equal(
        valRes.validation_errors.filter((e) => e.blocking).length,
        0,
      )

      // 5. Confirm the JPEG receipt
      const confirmedJpg = await apiDataService.decideEirRecord(
        jpgDoc.id,
        jpgRec.page,
        'confirmed',
        {
          reviewSnapshot: jpgDoc.reviewSnapshot,
          editedFields: jpgRec.extracted_fields,
          eventTimeConfirmed: true,
        },
      )
      assert.equal(confirmedJpg.extract.records[0].status, 'confirmed')
      assert.ok(confirmedJpg.confirmedAt)
      assert.equal(confirmedJpg.audit?.[0]?.eventType, 'confirmed')

      // 6. Upload bad check-digit PDF -> verify blocking error -> Reject with reason
      const badPdfBytes = readFileSync(
        resolve(fixturesDir, 'icd_bad_check_digit.pdf'),
      )
      const badPdfFile = new File([badPdfBytes], 'icd_bad_check_digit.pdf', {
        type: 'application/pdf',
      })
      const badDoc = await eirApi.uploadLiveEirDocument(badPdfFile, {
        dataLabel: 'synthetic',
      })
      const [badRec] = badDoc.extract.records
      assert.equal(badRec.can_confirm, false)
      assert.ok(
        badRec.validation_errors.some(
          (err) => err.code === 'ISO6346_CHECK_DIGIT' && err.blocking,
        ),
      )
      const rejectedDoc = await apiDataService.decideEirRecord(
        badDoc.id,
        badRec.page,
        'rejected',
        { reason: 'Sai check digit ISO 6346 trên chứng từ kiểm thử.', reviewSnapshot: badDoc.reviewSnapshot },
      )
      assert.equal(rejectedDoc.extract.records[0].status, 'rejected')
      assert.equal(
        rejectedDoc.rejectionReason,
        'Sai check digit ISO 6346 trên chứng từ kiểm thử.',
      )

      // 7. Seed & confirm matched GATE_OUT + GATE_IN pair (leaves icd_valid_barge as newest synthetic doc for research-read too)
      await eirApi.seedLiveTravelPair()
      // Also upload one clean icd_valid_barge.pdf as most recent synthetic doc so eir-live-api.test.mjs sees IBDU1756438 at index 0
      const icdPdfBytes = readFileSync(
        resolve(fixturesDir, 'icd_valid_barge.pdf'),
      )
      await eirApi.uploadLiveEirDocument(
        new File([icdPdfBytes], 'icd_valid_barge.pdf', {
          type: 'application/pdf',
        }),
        { dataLabel: 'synthetic' },
      )

      // 8. Compute live F10 travel-time statistics via NestJS -> Python /v1/travel-times
      const travel = await eirApi.fetchLiveEirTravelTimes({
        minHours: 0.5,
        maxHours: 120,
        minSamples: 1,
      })
      assert.equal(travel.response.contract_version, '0.3-proposed')
      assert.ok(travel.response.counts.confirmed >= 3)
      assert.ok(travel.response.counts.paired >= 1)
      const matchedPair = travel.response.pairs.find(
        (p) => p.container_number === 'IBDU1756438',
      )
      assert.ok(matchedPair, 'Expected IBDU1756438GATE_OUT->GATE_IN pair')
      assert.equal(matchedPair.origin_node, 'ICD001_GATE')
      assert.equal(matchedPair.dest_node, 'PORT001_GATE')
      assert.equal(matchedPair.travel_hours, 14)
      assert.ok(travel.response.summary.length >= 1)

      // 9. Verify listEirDocuments returns all persisted documents
      const listed = await apiDataService.listEirDocuments()
      assert.ok(listed.length >= 5)
    } finally {
      globalThis.fetch = originalFetch
      await vite.close()
      delete globalThis.window
    }
  },
)
