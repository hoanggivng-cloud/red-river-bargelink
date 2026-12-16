"""Regenerate tests/fixtures (small committed synthetic samples).

Run from services/ocr: python -m tools.make_fixtures
"""

import json
from datetime import datetime
from pathlib import Path

from tools.synth_eir.generator import generate_sample

OUT = Path(__file__).resolve().parents[1] / "tests" / "fixtures"
SEED = 20261114
T = datetime(2026, 10, 12, 8, 35)
SPECS: dict[str, dict[str, object]] = {
    "icd_valid_barge": dict(
        index=1,
        source_kind="pdf_text",
        issuer_code="ICD001",
        vehicle_mode="barge",
        local_time=T,
    ),
    "port_valid_truck": dict(
        index=2,
        source_kind="pdf_text",
        issuer_code="PORT001",
        vehicle_mode="truck",
        local_time=T,
    ),
    "icd_bad_check_digit": dict(
        index=3,
        source_kind="pdf_text",
        issuer_code="ICD001",
        vehicle_mode="barge",
        local_time=T,
        defect="bad_check_digit",
    ),
    "icd_missing_time": dict(
        index=4,
        source_kind="pdf_text",
        issuer_code="ICD001",
        vehicle_mode="barge",
        local_time=T,
        defect="missing_time",
    ),
    "icd_scan_pdf": dict(
        index=5,
        source_kind="pdf_scan",
        issuer_code="ICD001",
        vehicle_mode="barge",
        local_time=T,
    ),
    "port_image_jpg": dict(
        image_format="jpg",
        index=6,
        source_kind="image",
        issuer_code="PORT001",
        vehicle_mode="barge",
        local_time=T,
    ),
}


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    for name, spec in SPECS.items():
        index = int(spec.pop("index"))  # type: ignore[call-overload]
        s = generate_sample(SEED, index, **spec)  # type: ignore[arg-type]
        (OUT / f"{name}.{s.ext}").write_bytes(s.content)
        (OUT / f"{name}.json").write_text(
            json.dumps(s.ground_truth, ensure_ascii=False, indent=2, sort_keys=True)
            + "\n",
            encoding="utf-8",
        )
        print(name, s.ext, len(s.content))


if __name__ == "__main__":
    main()
