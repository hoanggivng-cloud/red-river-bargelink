"""Timing benchmark: seconds per receipt, cold vs warm, per source kind.

    python -m eval.bench --manifest datasets/manifest.csv --per-kind 5 --out DIR

Runs the real pipeline. Kinds that need the OCR engine are reported as
NOT MEASURED when the [ocr] extra is missing. Target: p95 <= 5000 ms per
receipt. Engine loading and the first call of each kind are reported
separately from the warm numbers.
"""

from __future__ import annotations

import argparse
import csv
import json
import os
import platform
import time
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from bargelink_ocr.engine import get_engine
from bargelink_ocr.errors import OcrServiceError
from bargelink_ocr.pipeline import process
from eval.metrics import percentile

TARGET_MS = 5000.0


def run(manifest: Path, per_kind: int) -> dict[str, Any]:
    root = manifest.parent
    rows = list(csv.DictReader(manifest.open(encoding="utf-8", newline="")))
    t0 = time.perf_counter()
    engine = get_engine()  # model loading happens here, reported as engine_init_ms
    init_ms = (time.perf_counter() - t0) * 1000
    now = datetime.now(UTC)
    by_kind: dict[str, dict[str, Any]] = {}
    for kind in ("pdf_text", "pdf_scan", "image"):
        sample_rows = [r for r in rows if r["source_kind"] == kind][:per_kind]
        times: list[float] = []
        first_ms: float | None = None
        status = "measured"
        for row in sample_rows:
            data = (root / row["file_name"]).read_bytes()
            started = time.perf_counter()
            try:
                process(data, f"bench-{row['sample_id']}", now=now)
            except OcrServiceError as exc:
                status = f"NOT MEASURED: {exc.code.value}"
                break
            elapsed = (time.perf_counter() - started) * 1000
            if first_ms is None:
                first_ms = elapsed  # first call of this kind: reported, not averaged
                continue
            times.append(elapsed)
        entry: dict[str, Any] = {
            "status": status,
            "first_call_ms": first_ms,
            "samples_timed": len(times),
        }
        if times:
            p95 = percentile(times, 95)
            entry |= {
                "p50_ms": percentile(times, 50),
                "p95_ms": p95,
                "max_ms": max(times),
                "target_p95_le_5000ms": "MET"
                if p95 and p95 <= TARGET_MS
                else "NOT MET",
            }
        by_kind[kind] = entry
    return {
        "generated_at_utc": datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "environment": {
            "python": platform.python_version(),
            "platform": platform.platform(),
            "processor": platform.processor(),
            "cpu_count": os.cpu_count(),
            "ocr_engine": f"{engine.name} {engine.version}"
            if engine
            else "NOT INSTALLED",
            "ocr_profile_env": os.environ.get("BARGELINK_OCR_PROFILE", "(default)"),
        },
        "engine_init_ms": init_ms,
        "per_kind": by_kind,
        "note": (
            "Synthetic samples on one machine; not a statement about real documents."
        ),
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--manifest", type=Path, required=True)
    parser.add_argument("--per-kind", type=int, default=5)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    report = run(args.manifest, args.per_kind)
    args.out.mkdir(parents=True, exist_ok=True)
    (args.out / "bench.json").write_text(
        json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )
    print(json.dumps(report, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()
