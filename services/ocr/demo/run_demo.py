"""Demo cases for the EIR pipeline (all data synthetic). No server needed.

    python -m demo.run_demo     # PDF cases are fast; photo cases need [ocr]

Each case prints what the OCR proposes and asserts the rules that matter:
status is always `pending`; a wrong check digit can never be confirmed; a
look-alike hint is only a suggestion; the user must confirm. Photo cases need
the `[ocr]` extra and are SKIPPED (not passed) when it is missing; they take
20-60 s each on CPU.
"""

from __future__ import annotations

import io
import sys
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from PIL import Image

from bargelink_ocr.engine import get_engine
from bargelink_ocr.pipeline import process
from tools.synth_eir.generator import build_lines, generate_sample, render_pdf_text

FIXTURES = Path(__file__).resolve().parents[1] / "tests" / "fixtures"


def show(title: str, response: Any) -> Any:
    rec = response.records[0]
    f = rec.extracted_fields
    print(f"\n== {title}")
    print(f"   source={response.source_kind.value} engine={response.engine.name}")
    print(
        f"   container={f.container_number} issuer={f.issuer_code} "
        f"tx={f.transaction_type.value if f.transaction_type else None} "
        f"time_utc={f.event_time_utc} vehicle={f.vehicle_mode.value}"
    )
    print(f"   review={rec.review_reasons}")
    print(
        f"   status={rec.status.value} can_confirm={rec.can_confirm} "
        f"needs_review={rec.needs_review_fields}"
    )
    for e in rec.validation_errors:
        print(f"   ! {e.code}{' (blocking)' if e.blocking else ''}: {e.message}")
    for s in rec.suggestions:
        print(f"   ? suggestion (NOT applied): {s.field} -> {s.value}")
    assert rec.status.value == "pending"
    return rec


NOW = datetime(2026, 11, 14, tzinfo=UTC)


def run_case(name: str) -> Any:
    data = (FIXTURES / name).read_bytes()
    return process(data, f"demo-{name}", now=NOW)


def blocked(rec: Any) -> bool:
    return any(e.blocking for e in rec.validation_errors)


def main() -> int:
    sys.stdout.reconfigure(encoding="utf-8")  # type: ignore[union-attr]
    rec = show("1. Clean ICD receipt (PDF with text)", run_case("icd_valid_barge.pdf"))
    assert not blocked(rec) and not rec.can_confirm  # a person must confirm

    rec = show(
        "2. Clean port receipt, truck (PDF with text)", run_case("port_valid_truck.pdf")
    )
    assert not blocked(rec) and rec.extracted_fields.vehicle_mode.value == "truck"

    rec = show("3. Wrong check digit -> blocked", run_case("icd_bad_check_digit.pdf"))
    assert blocked(rec) and rec.suggestions == []

    rec = show("4. Missing date/time -> blocked", run_case("icd_missing_time.pdf"))
    assert blocked(rec)

    # 5. A look-alike letter (O instead of 0), injected on purpose into a synthetic
    #    receipt: the service blocks it and only SUGGESTS the fix.
    gt = generate_sample(
        1, 1, source_kind="pdf_text", issuer_code="ICD001"
    ).ground_truth
    good = gt["container_number"]
    typo = "".join("O" if c == "0" else c for c in good)
    if typo == good:  # no zero in this number: swap another look-alike
        typo = good.replace("1", "I", 1)
    gt = dict(gt, container_number=typo)
    pdf = render_pdf_text(build_lines(gt), 12)
    rec = show(
        f"5. Look-alike typo injected ({good} -> {typo})",
        process(pdf, "demo-typo", now=NOW),
    )
    if typo != good:
        assert blocked(rec)
        assert [s.value for s in rec.suggestions] in ([good], [])

    # 6-7. Photo cases need the OCR engine.
    if get_engine() is None:
        print("\n== 6-7. Photo / scanned PDF: SKIPPED (extra [ocr] not installed)")
        return 0
    rec = show("6. Photo of a receipt (JPEG, OCR)", run_case("port_image_jpg.jpg"))
    rotated = Image.open(FIXTURES / "port_image_jpg.jpg").rotate(
        90, expand=True, fillcolor="white"
    )
    buf = io.BytesIO()
    rotated.save(buf, format="PNG")
    show(
        "7. Same photo rotated 90 degrees (OCR)",
        process(buf.getvalue(), "demo-rot", now=NOW),
    )
    print("\nOK: demo assertions passed.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
