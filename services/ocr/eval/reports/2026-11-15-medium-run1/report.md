# OCR evaluation report

Generated 2026-11-15T10:51:11Z from `manifest.csv` (sha256 `12bd2b1e397e71f5...`).
Machine: Python 3.13.3, Windows-11-10.0.26200-SP0, 12 CPUs. OCR engine: paddleocr 3.7.0 (medium).

**Data caveat: every sample is synthetic. These numbers do not describe real EIR documents.**

## Overall

- Samples: 120; evaluated: 120; not evaluated: 0
- Container exact match: 95.0%
- Container character error rate: 0.9%
- Time exact match: 94.2%
- Manual fix needed (any wrong field or cannot confirm): 27.5%
- Invalid container numbers blocked: 100.0% of 16
- Records that can be confirmed but contain a wrong field: 0
- Time per sample p50/p95/max (ms): 26274.5 / 59443.7 / 112702.1

| Field | Accuracy |
|---|---|
| container_number | 95.0% |
| size_type_code | 97.5% |
| teu | 97.5% |
| issuer_code | 95.8% |
| transaction_type | 99.2% |
| event_time_utc | 94.2% |
| vehicle_mode | 99.2% |

## Targets

| Target | Status |
|---|---|
| container_exact_ge_95pct | MET |
| time_le_5s_p95 | NOT MET |
| invalid_container_always_blocked | MET |

## By source kind

| Kind | Samples | Evaluated | Container exact | p95 ms |
|---|---|---|---|---|
| image | 36 | 36 | 91.7% | 36328.3 |
| pdf_scan | 36 | 36 | 91.7% | 90978.2 |
| pdf_text | 48 | 48 | 100.0% | 61.7 |

## Limitations

- All samples are SYNTHETIC with a layout designed by the team; accuracy here must NOT be read as accuracy on real EIR documents.
- Synthetic labels use ASCII only, so Vietnamese diacritics are not tested.
- Timing is for this machine only (see environment).
