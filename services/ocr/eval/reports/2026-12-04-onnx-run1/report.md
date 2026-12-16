# OCR evaluation report

Generated 2026-12-04T06:51:15Z from `manifest.csv` (sha256 `bf057874d663eed1...`).
Machine: Python 3.13.3, Windows-11-10.0.26300-SP0, 12 CPUs. OCR engine: paddleocr 3.7.0 (medium, onnxruntime).

**Read data labels separately; synthetic samples do not establish accuracy on real EIR documents.**

## Overall

- Samples: 120; evaluated: 120; not evaluated: 0
- Container exact match: 95.8%
- Container character error rate: 2.7%
- Time exact match: 93.3%
- Manual fix needed (any wrong field or cannot confirm): 25.8%
- Invalid container numbers blocked: 100.0% of 15
- Confirmable after human check but with a wrong field: 0
- Wrong container that no automatic check stops (valid check digit and in plan): 0
- Records auto-confirmable at extraction (must be 0): 0
- Second-pass readings: 1; flagged NOT_IN_PLAN: 0
- Suspected machine suspension during a sample: 0
- Time per sample p50/p95/max (ms): 5167.3 / 7108.6 / 9991.6

| Field | Accuracy |
|---|---|
| container_number | 95.8% |
| size_type_code | 97.5% |
| teu | 97.5% |
| issuer_code | 95.8% |
| transaction_type | 99.2% |
| event_time_utc | 93.3% |
| vehicle_mode | 99.2% |

Scans and photos only (72 samples): container exact 93.1%, CER 4.4%, time p50/p95/max (ms) 5606 / 7375 / 9992

## Wrong fields (count over all samples)

- container_number: 5
- event_time_utc: 8
- issuer_code: 5
- size_type_code: 3
- teu: 3
- transaction_type: 1
- vehicle_mode: 1

## Targets

| Target | Status |
|---|---|
| container_exact_ge_95pct | MET |
| container_exact_scan_image_ge_95pct | NOT MET |
| time_pdf_text_p95_le_1s | MET |
| time_pdf_scan_p95_le_10s | MET |
| time_image_p95_le_10s | MET |
| invalid_container_always_blocked | MET |

## By source kind

| Kind | Samples | Evaluated | Container exact | p95 ms |
|---|---|---|---|---|
| image | 36 | 36 | 88.9% | 8036.2 |
| pdf_scan | 36 | 36 | 97.2% | 7256.8 |
| pdf_text | 48 | 48 | 100.0% | 116.3 |

## Accuracy by input type and field

| Field | image | pdf_scan | pdf_text |
|---|---|---|---|
| container_number | 88.9% | 97.2% | 100.0% |
| size_type_code | 94.4% | 97.2% | 100.0% |
| teu | 94.4% | 97.2% | 100.0% |
| issuer_code | 91.7% | 94.4% | 100.0% |
| transaction_type | 97.2% | 100.0% | 100.0% |
| event_time_utc | 88.9% | 88.9% | 100.0% |
| vehicle_mode | 97.2% | 100.0% | 100.0% |

## Limitations

- All samples are SYNTHETIC with a layout designed by the team; accuracy here must NOT be read as accuracy on real EIR documents.
- Synthetic labels use ASCII only, so Vietnamese diacritics are not tested.
- Timing is for this machine only (see environment).
