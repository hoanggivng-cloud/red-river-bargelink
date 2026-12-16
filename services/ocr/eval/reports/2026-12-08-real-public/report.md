# OCR check on real public EIR images

Generated 2026-12-08T04:39:15Z. Engine: paddleocr 3.7.0 (medium, onnxruntime). Python 3.13.3.

**Not an accuracy figure:** 3 unique receipts from public guides; labels are a draft read by Claude, not yet checked by a person. The pipeline was not changed for these images.

| Sample | Container (pred / truth) | Txn (pred / truth) | Time raw (pred) | Vehicle (pred / truth) | Review reasons | ms |
|---|---|---|---|---|---|---|
| REAL-TANVU-01 | None / UETU5216817 | None / GATE_IN | None | unknown / truck | MULTIPLE_CONTAINER_NUMBERS, EVENT_TIME_UNCONFIRMED | 12522.4 |
| REAL-TANVU-02 | UETU5216817 / UETU5216817 | None / GATE_IN | None | unknown / truck | NOT_IN_PLAN, MULTIPLE_CONTAINER_NUMBERS, EVENT_TIME_UNCONFIRMED | 11994.5 |
| REAL-PNCT-01 | GESU6113610 / GESU6113610 | None / GATE_OUT | None | unknown / truck | NOT_IN_PLAN, EVENT_TIME_UNCONFIRMED | 3839.0 |
| REAL-HKQF-01 | None / TGHU9008099 | None / GATE_OUT | None | unknown / None | EVENT_TIME_UNCONFIRMED | 14230.4 |

## Scored fields (null truth = not scored)

- container_number: 2/4 correct
- transaction_type: 0/4 correct
- event_time_utc: 0/2 correct
- vehicle_mode: 0/3 correct
