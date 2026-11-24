# OCR evaluation report

Generated 2026-11-15T16:40:10Z from `manifest.csv` (sha256 `12bd2b1e397e71f5...`).
Machine: Python 3.13.3, Windows-11-10.0.26200-SP0, 12 CPUs. OCR engine: NOT INSTALLED.

**Read data labels separately; synthetic samples do not establish accuracy on real EIR documents.**

## Overall

- Samples: 120; evaluated: 48; not evaluated: 72
- Container exact match: 100.0%
- Container character error rate: 0.0%
- Time exact match: 100.0%
- Manual fix needed (any wrong field or cannot confirm): 16.7%
- Invalid container numbers blocked: 100.0% of 3
- Records that can be confirmed but contain a wrong field: 0
- Time per sample p50/p95/max (ms): 47.7 / 61.8 / 77.0

| Field | Accuracy |
|---|---|
| container_number | 100.0% |
| size_type_code | 100.0% |
| teu | 100.0% |
| issuer_code | 100.0% |
| transaction_type | 100.0% |
| event_time_utc | 100.0% |
| vehicle_mode | 100.0% |

## Targets

| Target | Status |
|---|---|
| container_exact_ge_95pct | NOT EVALUABLE: only 48 of 120 samples evaluated (need >= 100) |
| time_le_5s_p95 | PARTIAL (MET on 48 of 120 evaluated samples only; the rest were not evaluated) |
| time_le_5s_every_sample | PARTIAL (MET on 48 of 120 evaluated samples only; the rest were not evaluated) |
| invalid_container_always_blocked | PARTIAL (MET on 48 of 120 evaluated samples only; the rest were not evaluated) |

## By source kind

| Kind | Samples | Evaluated | Container exact | p95 ms |
|---|---|---|---|---|
| image | 36 | 0 | n/a | n/a |
| pdf_scan | 36 | 0 | n/a | n/a |
| pdf_text | 48 | 48 | 100.0% | 61.8 |

## Not evaluated (72 samples)

Reasons: not_evaluated:engine_unavailable.

## Limitations

- All samples are SYNTHETIC with a layout designed by the team; accuracy here must NOT be read as accuracy on real EIR documents.
- Synthetic labels use ASCII only, so Vietnamese diacritics are not tested.
- Timing is for this machine only (see environment).
