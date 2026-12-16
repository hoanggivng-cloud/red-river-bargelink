"""Timing under harder conditions: multi-page PDFs, rotated photos, concurrency.

    python -m eval.stress --manifest datasets/manifest.csv --out DIR

Runs against a real uvicorn server started here (so the HTTP layer and the
single-engine lock are included). Each scanned page is one EIR receipt, so the
target applies per page: <= 5 s/receipt. Machine is kept awake while timing.
"""

from __future__ import annotations

import argparse
import csv
import io
import json
import os
import platform
import socket
import subprocess
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import httpx
from fpdf import FPDF
from PIL import Image

from eval.keep_awake import keep_awake
from eval.metrics import percentile

TARGET_PER_RECEIPT_MS = 5000.0


def _free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return int(s.getsockname()[1])


def _images(root: Path, rows: list[dict[str, str]], count: int) -> list[Image.Image]:
    out = []
    for row in rows:
        if row["source_kind"] == "image" and row["defect"] == "none":
            out.append(Image.open(root / row["file_name"]).convert("RGB"))
        if len(out) == count:
            break
    return out


def _png(img: Image.Image) -> bytes:
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def _scan_pdf(pages: list[Image.Image]) -> bytes:
    pdf = FPDF(unit="mm", format=(148, 210))
    for img in pages:
        pdf.add_page()
        buf = io.BytesIO()
        img.save(buf, format="JPEG", quality=80)
        pdf.image(buf, x=0, y=0, w=148)
    return bytes(pdf.output())


def _summary(times: list[float], per: int = 1) -> dict[str, Any]:
    per_receipt = [t / per for t in times]
    p95 = percentile(per_receipt, 95)
    return {
        "requests": len(times),
        "request_p50_ms": percentile(times, 50),
        "request_max_ms": max(times),
        "per_receipt_p50_ms": percentile(per_receipt, 50),
        "per_receipt_p95_ms": p95,
        "target_per_receipt_le_5s": (
            "MET" if p95 is not None and p95 <= TARGET_PER_RECEIPT_MS else "NOT MET"
        ),
    }


def run(manifest: Path) -> dict[str, Any]:
    root = manifest.parent
    with manifest.open(encoding="utf-8", newline="") as handle:
        rows = list(csv.DictReader(handle))
    pages = _images(root, rows, 10)
    port = _free_port()
    server = subprocess.Popen(
        [
            sys.executable,
            "-m",
            "uvicorn",
            "bargelink_ocr.app:app",
            "--port",
            str(port),
            "--log-level",
            "warning",
        ],  # fmt: skip
        env={**os.environ, "PYTHONIOENCODING": "utf-8"},
    )
    report: dict[str, Any] = {}
    try:
        with httpx.Client(base_url=f"http://127.0.0.1:{port}", timeout=600) as client:
            started = time.perf_counter()
            while True:
                try:
                    if client.get("/health").status_code == 200:
                        break
                except httpx.HTTPError:
                    time.sleep(0.5)
            report["startup_until_healthy_ms"] = (time.perf_counter() - started) * 1000

            def post(data: bytes, name: str) -> float:
                t = time.perf_counter()
                r = client.post(
                    "/v1/extract", files={"file": (name, data)}, data={"file_id": "s"}
                )
                r.raise_for_status()
                return (time.perf_counter() - t) * 1000

            post(_png(pages[0]), "warm.png")  # first request after start-up

            multi = {}
            for n in (1, 3, 5, 10):
                data = _scan_pdf(pages[:n])
                times = [post(data, f"scan{n}.pdf") for _ in range(2)]
                multi[f"{n}_pages"] = _summary(times, per=n)
            report["multi_page_pdf_scan"] = multi

            rotated = {}
            for degrees in (0, 90, 180, 270):
                times = [
                    post(_png(img.rotate(degrees, expand=True)), "rot.png")
                    for img in pages[:6]
                ]
                rotated[f"{degrees}_deg"] = _summary(times)
            report["rotated_image"] = rotated

            concurrent = {}
            for workers in (1, 2, 4, 8):
                jobs = [_png(pages[i % len(pages)]) for i in range(workers * 2)]
                t = time.perf_counter()
                with ThreadPoolExecutor(workers) as pool:
                    times = list(pool.map(lambda d: post(d, "c.png"), jobs))
                wall = (time.perf_counter() - t) * 1000
                entry = _summary(times)
                entry["receipts_per_minute"] = len(jobs) / (wall / 60000)
                concurrent[f"{workers}_clients"] = entry
            report["concurrent_images"] = concurrent
    finally:
        server.terminate()
        server.wait(timeout=30)
    return {
        "generated_at_utc": datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "environment": {
            "python": platform.python_version(),
            "platform": platform.platform(),
            "cpu_count": os.cpu_count(),
            "roi_shortcut": os.environ.get("BARGELINK_OCR_ROI", "0") == "1",
        },
        **report,
        "note": (
            "Synthetic samples on one machine. Latency includes HTTP and waiting "
            "for the single OCR engine, which serves one page at a time."
        ),
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--manifest", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    with keep_awake():
        report = run(args.manifest)
    args.out.mkdir(parents=True, exist_ok=True)
    (args.out / "stress.json").write_text(
        json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )
    print(json.dumps(report, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()
