# OCR check on real public EIR images

Generated 2026-12-08T07:12:58Z. Engine: paddleocr 3.7.0 (medium, onnxruntime). Python 3.13.3.

**Not an accuracy figure:** 3 unique receipts from public guides; labels are a draft read by Claude, not yet checked by a person.

Pipeline state: AFTER FIX: extraction rules were changed on 2026-12-08 after looking at these images (inline table labels, container serial digit check, title transaction, gate in/out time choice). NOT an independent check.

| Sample | Container (pred / truth) | Txn (pred / truth) | Time raw (pred) | Vehicle (pred / truth) | Review reasons | ms |
|---|---|---|---|---|---|---|
| REAL-TANVU-01 | UETU5216817 / UETU5216817 | None / GATE_IN | None | unknown / truck | NOT_IN_PLAN, EVENT_TIME_UNCONFIRMED | 13636.9 |
| REAL-TANVU-02 | UETU5216817 / UETU5216817 | None / GATE_IN | None | unknown / truck | NOT_IN_PLAN, EVENT_TIME_UNCONFIRMED | 17635.7 |
| REAL-PNCT-01 | GESU6113610 / GESU6113610 | None / GATE_OUT | None | unknown / truck | NOT_IN_PLAN, EVENT_TIME_UNCONFIRMED | 5230.5 |
| REAL-HKQF-01 | None / TGHU9008099 | None / GATE_OUT | None | unknown / None | EVENT_TIME_UNCONFIRMED | 17714.3 |

## Scored fields (null truth = not scored)

- container_number: 3/4 correct
- transaction_type: 0/4 correct
- event_time_utc: 0/2 correct
- vehicle_mode: 0/3 correct
