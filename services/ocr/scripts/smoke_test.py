"""Smoke test a RUNNING OCR service with five synthetic receipts and time them.

    python scripts/smoke_test.py --url http://127.0.0.1:8002

Used by CI against the Docker image. Needs only httpx. Exits non-zero when a
request fails, a record is auto-confirmable, a container number is wrong, or the
wrong check digit is not blocked. Times are printed, not judged (CI hardware
differs); a request over --timeout seconds fails.
"""

from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path

import httpx

FIXTURES = Path(__file__).resolve().parents[1] / "tests" / "fixtures"
SAMPLES = (
    "icd_valid_barge.pdf",
    "port_valid_truck.pdf",
    "icd_bad_check_digit.pdf",
    "icd_scan_pdf.pdf",
    "port_image_jpg.jpg",
)


def wait_healthy(client: httpx.Client, seconds: int) -> None:
    deadline = time.monotonic() + seconds
    while True:
        try:
            if client.get("/health").status_code == 200:
                return
        except httpx.HTTPError:
            pass
        if time.monotonic() > deadline:
            raise SystemExit("service did not become healthy")
        time.sleep(2)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", default="http://127.0.0.1:8002")
    parser.add_argument("--timeout", type=float, default=60.0)
    args = parser.parse_args()
    failures: list[str] = []
    with httpx.Client(base_url=args.url, timeout=args.timeout) as client:
        started = time.monotonic()
        wait_healthy(client, 180)
        print(f"service healthy after {time.monotonic() - started:.1f}s")
        print(f"{'sample':26} {'kind':9} {'seconds':>7}  container")
        for index, name in enumerate(SAMPLES):
            path = FIXTURES / name
            truth = json.loads(path.with_suffix(".json").read_text(encoding="utf-8"))
            begin = time.monotonic()
            with path.open("rb") as handle:
                response = client.post(
                    "/v1/extract",
                    files={"file": (name, handle)},
                    data={"file_id": f"smoke-{index}"},
                )
            seconds = time.monotonic() - begin
            if response.status_code != 200:
                failures.append(f"{name}: HTTP {response.status_code} {response.text}")
                continue
            body = response.json()
            record = body["records"][0]
            number = record["extracted_fields"]["container_number"]
            print(f"{name:26} {body['source_kind']:9} {seconds:7.2f}  {number}")
            if record["status"] != "pending" or record["can_confirm"]:
                failures.append(f"{name}: record must be pending and unconfirmable")
            if number != truth["container_number"]:
                failures.append(f"{name}: read {number}")
            blocked = any(e["blocking"] for e in record["validation_errors"])
            if blocked is truth["expected_can_confirm"]:
                failures.append(f"{name}: blocking={blocked} unexpected")
    for failure in failures:
        print("FAIL", failure)
    print("smoke test FAILED" if failures else "smoke test OK")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
