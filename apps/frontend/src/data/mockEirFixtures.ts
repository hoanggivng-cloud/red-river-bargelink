import {
  OCR_CONTRACT_VERSION,
  type EirDocumentItem,
  type MockEirScenarioKey,
} from '../types/eir'

export const MOCK_EIR_SCENARIOS: ReadonlyArray<{
  key: MockEirScenarioKey
  label: string
  fixtureSource: string
  description: string
}> = [
  {
    key: 'valid_icd_barge',
    label: 'Phiếu hợp lệ — ICD xuất sà lan (PDF có lớp chữ)',
    fixtureSource: 'services/ocr/tests/fixtures/icd_valid_barge.{pdf,json}',
    description:
      'Mẫu synthetic SYN-000001 (IBDU1756438 · 20GP · ICD001 · GATE_OUT · barge) với can_confirm = true.',
  },
  {
    key: 'valid_port_truck',
    label: 'Phiếu hợp lệ — Cảng hạ bãi xe tải (PDF có lớp chữ)',
    fixtureSource: 'services/ocr/tests/fixtures/port_valid_truck.{pdf,json}',
    description:
      'Mẫu synthetic SYN-000002 (FHEU9066641 · 22G1 · PORT001 · GATE_IN · truck) với can_confirm = true.',
  },
  {
    key: 'valid_port_image',
    label: 'Phiếu hợp lệ — Cảng ảnh chụp JPEG (image)',
    fixtureSource: 'services/ocr/tests/fixtures/port_image_jpg.{jpg,json}',
    description:
      'Mẫu synthetic SYN-000006 (VGDU9939844 · 22G1 · PORT001 · GATE_IN · barge) dạng ảnh chụp JPG.',
  },
  {
    key: 'bad_check_digit',
    label: 'Sai check digit container (lỗi chặn ISO6346_CHECK_DIGIT)',
    fixtureSource: 'services/ocr/tests/fixtures/icd_bad_check_digit.{pdf,json}',
    description:
      'Mẫu synthetic SYN-000003 (MNCU7521524 · 42G1) sai chữ số kiểm tra ISO 6346, can_confirm = false.',
  },
  {
    key: 'suggestion_lookalike',
    label: 'Sai cú pháp kèm gợi ý sửa O→0 (contract example TV3)',
    fixtureSource:
      'services/ocr/contract/examples/extract-response.bad-check-digit-with-suggestion.json',
    description:
      'Ví dụ contract chính thức TV3 (file-0002): container CSQU3O54383 (confidence 0.62) kèm gợi ý CSQU3054383; không tự động áp dụng.',
  },
  {
    key: 'missing_time',
    label: 'Thiếu trường bắt buộc — Thiếu ngày giờ (MISSING_FIELD)',
    fixtureSource: 'services/ocr/tests/fixtures/icd_missing_time.{pdf,json}',
    description:
      'Mẫu synthetic SYN-000004 (DNXU6241408 · 40HC) thiếu event_time_utc, giữ null và chặn xác nhận.',
  },
  {
    key: 'non_blocking_warning',
    label: 'Cảnh báo không chặn — Phương tiện unknown (VEHICLE_UNKNOWN)',
    fixtureSource:
      'services/ocr/contract/examples/extract-response.pdf-text-valid.json + validation.py VEHICLE_UNKNOWN',
    description:
      'Mẫu dựa trên extract-response.pdf-text-valid.json với vehicle_mode = "unknown": phát sinh cảnh báo blocking = false nhưng vẫn can_confirm = true.',
  },
  {
    key: 'engine_unavailable',
    label: 'Lỗi 503 — OCR_ENGINE_UNAVAILABLE (PDF scan thiếu extra [ocr])',
    fixtureSource:
      'services/ocr/tests/fixtures/icd_scan_pdf.pdf + contract/examples/error.engine-unavailable.json',
    description:
      'Mô phỏng tài liệu pdf_scan khi service OCR thiếu extra [ocr]: trả 503 OCR_ENGINE_UNAVAILABLE, không trả kết quả giả.',
  },
]

const SYNTHETIC_UPLOADED_AT = '2026-10-12T01:40:00Z'

export const MOCK_EIR_DOCUMENTS: Record<
  Exclude<MockEirScenarioKey, 'engine_unavailable'>,
  EirDocumentItem
> = {
  valid_icd_barge: {
    id: '00000000-0000-4000-8000-000000004001',
    title: 'SYN-000001 · ICD001 GATE_OUT (barge)',
    sourceFixtureRef: 'services/ocr/tests/fixtures/icd_valid_barge.{pdf,json}',
    previewUrl: '/eir-fixtures/icd_valid_barge.pdf',
    previewMimeType: 'application/pdf',
    originalFilename: 'icd_valid_barge.pdf',
    dataLabel: 'synthetic',
    shipmentId: null,
    rejectionReason: null,
    uploadedAt: SYNTHETIC_UPLOADED_AT,
    confirmedAt: null,
    extract: {
      contract_version: OCR_CONTRACT_VERSION,
      file_id: 'SYN-20261114-0001',
      content_sha256:
        '1111111111111111111111111111111111111111111111111111111111111111',
      source_kind: 'pdf_text',
      page_count: 1,
      engine: { name: 'pdfplumber', version: '0.11' },
      timings_ms: { total: 42.1, extract: 38.4 },
      synthetic_marker_detected: true,
      records: [
        {
          page: 1,
          status: 'pending',
          extracted_fields: {
            container_number: 'IBDU1756438',
            size_type_code: '20GP',
            teu: 1,
            issuer_code: 'ICD001',
            transaction_type: 'GATE_OUT',
            event_time_utc: '2026-10-12T01:35:00Z',
            event_time_raw: '12/10/2026 08:35',
            vehicle_mode: 'barge',
          },
          confidence_by_field: {
            container_number: 1.0,
            size_type_code: 1.0,
            issuer_code: 1.0,
            transaction_type: 1.0,
            event_time_utc: 1.0,
            vehicle_mode: 1.0,
          },
          validation_errors: [],
          suggestions: [],
          needs_review_fields: [],
          can_confirm: true,
        },
      ],
    },
  },
  valid_port_truck: {
    id: '00000000-0000-4000-8000-000000004002',
    title: 'SYN-000002 · PORT001 GATE_IN (truck)',
    sourceFixtureRef: 'services/ocr/tests/fixtures/port_valid_truck.{pdf,json}',
    previewUrl: '/eir-fixtures/port_valid_truck.pdf',
    previewMimeType: 'application/pdf',
    originalFilename: 'port_valid_truck.pdf',
    dataLabel: 'synthetic',
    shipmentId: null,
    rejectionReason: null,
    uploadedAt: SYNTHETIC_UPLOADED_AT,
    confirmedAt: null,
    extract: {
      contract_version: OCR_CONTRACT_VERSION,
      file_id: 'SYN-20261114-0002',
      content_sha256:
        '2222222222222222222222222222222222222222222222222222222222222222',
      source_kind: 'pdf_text',
      page_count: 1,
      engine: { name: 'pdfplumber', version: '0.11' },
      timings_ms: { total: 40.2, extract: 36.8 },
      synthetic_marker_detected: true,
      records: [
        {
          page: 1,
          status: 'pending',
          extracted_fields: {
            container_number: 'FHEU9066641',
            size_type_code: '22G1',
            teu: 1,
            issuer_code: 'PORT001',
            transaction_type: 'GATE_IN',
            event_time_utc: '2026-10-12T01:35:00Z',
            event_time_raw: '12/10/2026 08:35',
            vehicle_mode: 'truck',
          },
          confidence_by_field: {
            container_number: 1.0,
            size_type_code: 1.0,
            issuer_code: 1.0,
            transaction_type: 1.0,
            event_time_utc: 1.0,
            vehicle_mode: 1.0,
          },
          validation_errors: [],
          suggestions: [],
          needs_review_fields: [],
          can_confirm: true,
        },
      ],
    },
  },
  valid_port_image: {
    id: '00000000-0000-4000-8000-000000004003',
    title: 'SYN-000006 · PORT001 GATE_IN (ảnh JPEG)',
    sourceFixtureRef: 'services/ocr/tests/fixtures/port_image_jpg.{jpg,json}',
    previewUrl: '/eir-fixtures/port_image_jpg.jpg',
    previewMimeType: 'image/jpeg',
    originalFilename: 'port_image_jpg.jpg',
    dataLabel: 'synthetic',
    shipmentId: null,
    rejectionReason: null,
    uploadedAt: SYNTHETIC_UPLOADED_AT,
    confirmedAt: null,
    extract: {
      contract_version: OCR_CONTRACT_VERSION,
      file_id: 'SYN-20261114-0006',
      content_sha256:
        '6666666666666666666666666666666666666666666666666666666666666666',
      source_kind: 'image',
      page_count: 1,
      engine: { name: 'paddleocr', version: '3.0' },
      timings_ms: { total: 2450.0, preprocess: 185.0, ocr: 2190.0 },
      synthetic_marker_detected: true,
      records: [
        {
          page: 1,
          status: 'pending',
          extracted_fields: {
            container_number: 'VGDU9939844',
            size_type_code: '22G1',
            teu: 1,
            issuer_code: 'PORT001',
            transaction_type: 'GATE_IN',
            event_time_utc: '2026-10-12T01:35:00Z',
            event_time_raw: '12/10/2026 08:35',
            vehicle_mode: 'barge',
          },
          confidence_by_field: {
            container_number: 0.94,
            size_type_code: 0.91,
            issuer_code: 0.95,
            transaction_type: 0.93,
            event_time_utc: 0.89,
            vehicle_mode: 0.92,
          },
          validation_errors: [],
          suggestions: [],
          needs_review_fields: [],
          can_confirm: true,
        },
      ],
    },
  },
  bad_check_digit: {
    id: '00000000-0000-4000-8000-000000004004',
    title: 'SYN-000003 · Sai check digit ISO 6346',
    sourceFixtureRef:
      'services/ocr/tests/fixtures/icd_bad_check_digit.{pdf,json}',
    previewUrl: '/eir-fixtures/icd_bad_check_digit.pdf',
    previewMimeType: 'application/pdf',
    originalFilename: 'icd_bad_check_digit.pdf',
    dataLabel: 'synthetic',
    shipmentId: null,
    rejectionReason: null,
    uploadedAt: SYNTHETIC_UPLOADED_AT,
    confirmedAt: null,
    extract: {
      contract_version: OCR_CONTRACT_VERSION,
      file_id: 'SYN-20261114-0003',
      content_sha256:
        '3333333333333333333333333333333333333333333333333333333333333333',
      source_kind: 'pdf_text',
      page_count: 1,
      engine: { name: 'pdfplumber', version: '0.11' },
      timings_ms: { total: 43.0, extract: 39.1 },
      synthetic_marker_detected: true,
      records: [
        {
          page: 1,
          status: 'pending',
          extracted_fields: {
            container_number: 'MNCU7521524',
            size_type_code: '42G1',
            teu: 2,
            issuer_code: 'ICD001',
            transaction_type: 'GATE_OUT',
            event_time_utc: '2026-10-12T01:35:00Z',
            event_time_raw: '12/10/2026 08:35',
            vehicle_mode: 'barge',
          },
          confidence_by_field: {
            container_number: 1.0,
            size_type_code: 1.0,
            issuer_code: 1.0,
            transaction_type: 1.0,
            event_time_utc: 1.0,
            vehicle_mode: 1.0,
          },
          validation_errors: [
            {
              field: 'container_number',
              code: 'ISO6346_CHECK_DIGIT',
              message: 'Chữ số kiểm tra ISO 6346 không khớp.',
              blocking: true,
            },
          ],
          suggestions: [],
          needs_review_fields: ['container_number'],
          can_confirm: false,
        },
      ],
    },
  },
  suggestion_lookalike: {
    id: '00000000-0000-4000-8000-000000004005',
    title: 'file-0002 · Có gợi ý sửa O→0 (Contract example)',
    sourceFixtureRef:
      'services/ocr/contract/examples/extract-response.bad-check-digit-with-suggestion.json',
    previewUrl: null,
    previewMimeType: null,
    originalFilename: null,
    dataLabel: 'synthetic',
    shipmentId: null,
    rejectionReason: null,
    uploadedAt: SYNTHETIC_UPLOADED_AT,
    confirmedAt: null,
    extract: {
      contract_version: OCR_CONTRACT_VERSION,
      file_id: 'file-0002',
      content_sha256:
        'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
      source_kind: 'image',
      page_count: 1,
      engine: { name: 'paddleocr', version: '3.0' },
      timings_ms: { total: 2310.0, preprocess: 180.0, ocr: 2050.0 },
      synthetic_marker_detected: true,
      records: [
        {
          page: 1,
          status: 'pending',
          extracted_fields: {
            container_number: 'CSQU3O54383',
            size_type_code: '42G1',
            teu: 2,
            issuer_code: 'PORT001',
            transaction_type: 'GATE_IN',
            event_time_utc: '2026-10-12T09:10:00Z',
            event_time_raw: '12/10/2026 16:10',
            vehicle_mode: 'truck',
          },
          confidence_by_field: {
            container_number: 0.62,
            size_type_code: 1.0,
            issuer_code: 1.0,
            transaction_type: 1.0,
            event_time_utc: 1.0,
            vehicle_mode: 1.0,
          },
          validation_errors: [
            {
              field: 'container_number',
              code: 'ISO6346_SYNTAX',
              message:
                'Số container sai cú pháp ISO 6346 (3 chữ + U/J/Z + 7 số).',
              blocking: true,
            },
          ],
          suggestions: [
            {
              field: 'container_number',
              value: 'CSQU3054383',
              reason:
                'Thay O bằng 0 cho đúng một số hợp lệ ISO 6346; cần người dùng xác nhận.',
            },
          ],
          needs_review_fields: ['container_number'],
          can_confirm: false,
        },
      ],
    },
  },
  missing_time: {
    id: '00000000-0000-4000-8000-000000004006',
    title: 'SYN-000004 · Thiếu ngày giờ (MISSING_FIELD)',
    sourceFixtureRef: 'services/ocr/tests/fixtures/icd_missing_time.{pdf,json}',
    previewUrl: '/eir-fixtures/icd_missing_time.pdf',
    previewMimeType: 'application/pdf',
    originalFilename: 'icd_missing_time.pdf',
    dataLabel: 'synthetic',
    shipmentId: null,
    rejectionReason: null,
    uploadedAt: SYNTHETIC_UPLOADED_AT,
    confirmedAt: null,
    extract: {
      contract_version: OCR_CONTRACT_VERSION,
      file_id: 'SYN-20261114-0004',
      content_sha256:
        '4444444444444444444444444444444444444444444444444444444444444444',
      source_kind: 'pdf_text',
      page_count: 1,
      engine: { name: 'pdfplumber', version: '0.11' },
      timings_ms: { total: 36.4, extract: 32.9 },
      synthetic_marker_detected: true,
      records: [
        {
          page: 1,
          status: 'pending',
          extracted_fields: {
            container_number: 'DNXU6241408',
            size_type_code: '40HC',
            teu: 2,
            issuer_code: 'ICD001',
            transaction_type: 'GATE_OUT',
            event_time_utc: null,
            event_time_raw: null,
            vehicle_mode: 'barge',
          },
          confidence_by_field: {
            container_number: 1.0,
            size_type_code: 1.0,
            issuer_code: 1.0,
            transaction_type: 1.0,
            vehicle_mode: 1.0,
          },
          validation_errors: [
            {
              field: 'event_time_utc',
              code: 'MISSING_FIELD',
              message: 'Không tìm thấy trường event_time_utc trên phiếu.',
              blocking: true,
            },
          ],
          suggestions: [],
          needs_review_fields: ['event_time_utc'],
          can_confirm: false,
        },
      ],
    },
  },
  non_blocking_warning: {
    id: '00000000-0000-4000-8000-000000004007',
    title: 'file-0001-warn · Cảnh báo VEHICLE_UNKNOWN (không chặn)',
    sourceFixtureRef:
      'services/ocr/contract/examples/extract-response.pdf-text-valid.json (vehicle_mode=unknown theo validation.py)',
    previewUrl: null,
    previewMimeType: null,
    originalFilename: null,
    dataLabel: 'synthetic',
    shipmentId: null,
    rejectionReason: null,
    uploadedAt: SYNTHETIC_UPLOADED_AT,
    confirmedAt: null,
    extract: {
      contract_version: OCR_CONTRACT_VERSION,
      file_id: 'file-0001-warn',
      content_sha256:
        'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      source_kind: 'pdf_text',
      page_count: 1,
      engine: { name: 'pdfplumber', version: '0.11' },
      timings_ms: { total: 41.5, extract: 38.2 },
      synthetic_marker_detected: true,
      records: [
        {
          page: 1,
          status: 'pending',
          extracted_fields: {
            container_number: 'CSQU3054383',
            size_type_code: '22G1',
            teu: 1,
            issuer_code: 'ICD001',
            transaction_type: 'GATE_OUT',
            event_time_utc: '2026-10-12T01:35:00Z',
            event_time_raw: '12/10/2026 08:35',
            vehicle_mode: 'unknown',
          },
          confidence_by_field: {
            container_number: 1.0,
            size_type_code: 1.0,
            issuer_code: 1.0,
            transaction_type: 1.0,
            event_time_utc: 1.0,
          },
          validation_errors: [
            {
              field: 'vehicle_mode',
              code: 'VEHICLE_UNKNOWN',
              message: 'Chưa phân loại được xe hay sà lan.',
              blocking: false,
            },
          ],
          suggestions: [],
          needs_review_fields: ['vehicle_mode'],
          can_confirm: true,
        },
      ],
    },
  },
}
