"""Timing benchmark with cold and warm numbers reported separately.

    python -m eval.bench --manifest datasets/manifest.csv --per-kind 20 --out DIR

Cold = model loading + warm-up, and the first request of each input kind.
Warm = every following request. Targets (warm p95): PDF with a text layer
<= 1 s, scans and photos <= 10 s. The machine is kept awake while timing.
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
from eval.keep_awake import keep_awake
from eval.metrics import percentile

TARGET_MS = {"pdf_text": 1000.0, "pdf_scan": 10000.0, "image": 10000.0}


def _spread(rows: list[dict[str, str]], count: int) -> list[dict[str, str]]:
    """Evenly spaced rows, so rotated and defective samples are included."""
    if len(rows) <= count:
        return rows
    return [rows[int(i * len(rows) / count)] for i in range(count)]


def run(manifest: Path, per_kind: int) -> dict[str, Any]:
    root = manifest.parent
    with manifest.open(encoding="utf-8", newline="") as handle:
        rows = list(csv.DictReader(handle))
    t0 = time.perf_counter()
    engine = get_engine()
    load_ms = (time.perf_counter() - t0) * 1000
    warm = getattr(engine, "warmup", None)
    t0 = time.perf_counter()
    if warm is not None:
        warm()
    warmup_ms = (time.perf_counter() - t0) * 1000
    now = datetime.now(UTC)
    by_kind: dict[str, dict[str, Any]] = {}
    for kind, target in TARGET_MS.items():
        chosen = _spread([r for r in rows if r["source_kind"] == kind], per_kind + 1)
        times: list[float] = []
        cold_ms: float | None = None
        status = "measured"
        for row in chosen:
            data = (root / row["file_name"]).read_bytes()
            started = time.perf_counter()
            try:
                process(data, f"bench-{row['sample_id']}", now=now)
            except OcrServiceError as exc:
                status = f"NOT MEASURED: {exc.code.value}"
                break
            elapsed = (time.perf_counter() - started) * 1000
            if cold_ms is None:
                cold_ms = elapsed
            else:
                times.append(elapsed)
        entry: dict[str, Any] = {
            "status": status,
            "cold_first_request_ms": cold_ms,
            "warm_samples": len(times),
            "target_warm_p95_ms": target,
        }
        if times:
            p95 = percentile(times, 95)
            entry |= {
                "warm_p50_ms": percentile(times, 50),
                "warm_p95_ms": p95,
                "warm_max_ms": max(times),
                "target": "MET" if p95 is not None and p95 <= target else "NOT MET",
            }
        by_kind[kind] = entry
    return {
        "generated_at_utc": datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "environment": {
            "python": platform.python_version(),
            "platform": platform.platform(),
            "processor": platform.processor(),
            "cpu_count": os.cpu_count(),
            "ocr_engine": (
                f"{engine.name} {engine.version}" if engine else "NOT INSTALLED"
            ),
        },
        "cold": {"engine_load_ms": load_ms, "warmup_ms": warmup_ms},
        "per_kind": by_kind,
        "note": (
            "Synthetic samples on one machine; not a statement about real documents."
        ),
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--manifest", type=Path, required=True)
    parser.add_argument("--per-kind", type=int, default=20)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    with keep_awake():
        report = run(args.manifest, args.per_kind)
    args.out.mkdir(parents=True, exist_ok=True)
    (args.out / "bench.json").write_text(
        json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )
    print(json.dumps(report, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()
