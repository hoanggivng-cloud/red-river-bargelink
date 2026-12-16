# OCR evaluation report

Generated 2026-12-14T09:07:36Z from `manifest.csv` (sha256 `bf057874d663eed1...`).
Machine: Python 3.13.3, Windows-11-10.0.26300-SP0, 12 CPUs. OCR engine: paddleocr 3.7.0 (medium, onnxruntime).

**Read data labels separately; synthetic samples do not establish accuracy on real EIR documents.**

## Overall

- Samples: 120; evaluated: 120; not evaluated: 0
- Container exact match: 100.0%
- Container character error rate: 0.0%
- Time exact match: 100.0%
- Manual fix needed (any wrong field or cannot confirm): 14.2%
- Invalid container numbers blocked: 100.0% of 10
- Confirmable after human check but with a wrong field: 0
- Wrong container that no automatic check stops (valid check digit and in plan): 0
- Records auto-confirmable at extraction (must be 0): 0
- Second-pass readings: 1; flagged NOT_IN_PLAN: 0
- Suspected machine suspension during a sample: 0
- Time per sample p50/p95/max (ms): 5891.9 / 7497.5 / 8733.1

| Field | Accuracy |
|---|---|
| container_number | 100.0% |
| size_type_code | 100.0% |
| teu | 100.0% |
| issuer_code | 100.0% |
| transaction_type | 100.0% |
| event_time_utc | 100.0% |
| vehicle_mode | 100.0% |

Scans and photos only (72 samples): container exact 100.0%, CER 0.0%, time p50/p95/max (ms) 6543 / 7813 / 8733

## Targets

| Target | Status |
|---|---|
| container_exact_ge_95pct | MET |
| container_exact_scan_image_ge_95pct | MET |
| time_pdf_text_p95_le_1s | MET |
| time_pdf_scan_p95_le_10s | MET |
| time_image_p95_le_10s | MET |
| time_overall_p95_le_5s | NOT MET |
| time_scan_image_p95_le_5s | NOT MET |
| invalid_container_always_blocked | MET |

## By source kind

| Kind | Samples | Evaluated | Container exact | p95 ms |
|---|---|---|---|---|
| image | 36 | 36 | 100.0% | 8165.3 |
| pdf_scan | 36 | 36 | 100.0% | 7635.4 |
| pdf_text | 48 | 48 | 100.0% | 119.2 |

## Accuracy by input type and field

| Field | image | pdf_scan | pdf_text |
|---|---|---|---|
| container_number | 100.0% | 100.0% | 100.0% |
| size_type_code | 100.0% | 100.0% | 100.0% |
| teu | 100.0% | 100.0% | 100.0% |
| issuer_code | 100.0% | 100.0% | 100.0% |
| transaction_type | 100.0% | 100.0% | 100.0% |
| event_time_utc | 100.0% | 100.0% | 100.0% |
| vehicle_mode | 100.0% | 100.0% | 100.0% |

## Limitations

- All samples are SYNTHETIC with a layout designed by the team; accuracy here must NOT be read as accuracy on real EIR documents.
- Synthetic labels use ASCII only, so Vietnamese diacritics are not tested.
- Timing is for this machine only (see environment).
