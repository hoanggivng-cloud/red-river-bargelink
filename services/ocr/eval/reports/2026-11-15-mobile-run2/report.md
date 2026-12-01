# OCR evaluation report

Generated 2026-11-15T14:22:25Z from `manifest.csv` (sha256 `12bd2b1e397e71f5...`).
Machine: Python 3.13.3, Windows-11-10.0.26200-SP0, 12 CPUs. OCR engine: paddleocr 3.7.0 (mobile).

**Data caveat: every sample is synthetic. These numbers do not describe real EIR documents.**

## Overall

- Samples: 120; evaluated: 120; not evaluated: 0
- Container exact match: 91.7%
- Container character error rate: 1.8%
- Time exact match: 89.2%
- Manual fix needed (any wrong field or cannot confirm): 39.2%
- Invalid container numbers blocked: 100.0% of 20
- Records that can be confirmed but contain a wrong field: 0
- Time per sample p50/p95/max (ms): 10934.6 / 21108.7 / 108787.1

| Field | Accuracy |
|---|---|
| container_number | 91.7% |
| size_type_code | 90.8% |
| teu | 90.8% |
| issuer_code | 77.5% |
| transaction_type | 98.3% |
| event_time_utc | 89.2% |
| vehicle_mode | 98.3% |

Scans and photos only (72 samples): container exact 86.1%, CER 3.0%, time p50/p95/max (ms) 15558 / 21947 / 108787

## Wrong fields (count over all samples)

- container_number: 10
- event_time_utc: 13
- issuer_code: 27
- size_type_code: 11
- teu: 11
- transaction_type: 2
- vehicle_mode: 2

## Targets

| Target | Status |
|---|---|
| container_exact_ge_95pct | NOT MET |
| time_le_5s_p95 | NOT MET |
| invalid_container_always_blocked | MET |

## By source kind

| Kind | Samples | Evaluated | Container exact | p95 ms |
|---|---|---|---|---|
| image | 36 | 36 | 88.9% | 19279.7 |
| pdf_scan | 36 | 36 | 83.3% | 25228.9 |
| pdf_text | 48 | 48 | 100.0% | 95.3 |

## Limitations

- All samples are SYNTHETIC with a layout designed by the team; accuracy here must NOT be read as accuracy on real EIR documents.
- Synthetic labels use ASCII only, so Vietnamese diacritics are not tested.
- Timing is for this machine only (see environment).
