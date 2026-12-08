"""Smoke test a RUNNING OCR service. Standard library only (runs inside the image).

    python scripts/smoke_test.py --url http://127.0.0.1:8002
    python scripts/smoke_test.py --mode offline        # also: no outbound Internet
    python scripts/smoke_test.py --mode model-missing  # models absent on purpose

normal/offline: five synthetic receipts (timed), wrong format -> 400, truncated
image -> 422, and a caller that gives up early (client timeout) must not hurt
the service. model-missing: PDF text still works, photos get 503 without leaking
internals. Exits non-zero on any failure.
"""

from __future__ import annotations

import argparse
import json
import sys
import time
import urllib.error
import urllib.request
import uuid
from pathlib import Path

DEFAULT_FIXTURES = Path(__file__).resolve().parents[1] / "tests" / "fixtures"
SAMPLES = (
    "icd_valid_barge.pdf",
    "port_valid_truck.pdf",
    "icd_bad_check_digit.pdf",
    "icd_scan_pdf.pdf",
    "port_image_jpg.jpg",
)


def request(
    url: str, data: bytes | None = None, ctype: str = "", timeout: float = 60.0
) -> tuple[int, bytes]:
    req = urllib.request.Request(url, data=data, method="POST" if data else "GET")
    if ctype:
        req.add_header("Content-Type", ctype)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return resp.status, resp.read()
    except urllib.error.HTTPError as err:
        return err.code, err.read()


def extract(
    base: str, name: str, data: bytes, timeout: float = 60.0
) -> tuple[int, dict]:
    boundary = uuid.uuid4().hex
    body = (
        (
            f'--{boundary}\r\nContent-Disposition: form-data; name="file_id"\r\n\r\n'
            f'smoke\r\n--{boundary}\r\nContent-Disposition: form-data; name="file"; '
            f'filename="{name}"\r\nContent-Type: application/octet-stream\r\n\r\n'
        ).encode()
        + data
        + f"\r\n--{boundary}--\r\n".encode()
    )
    status, raw = request(
        f"{base}/v1/extract", body, f"multipart/form-data; boundary={boundary}", timeout
    )
    try:
        return status, json.loads(raw)
    except ValueError:
        return status, {"raw": raw[:200].decode("utf-8", "replace")}


def wait_healthy(base: str, seconds: int) -> float:
    started = time.monotonic()
    while time.monotonic() - started < seconds:
        try:
            if request(f"{base}/health", timeout=5)[0] == 200:
                return time.monotonic() - started
        except OSError:
            pass
        time.sleep(1)
    raise SystemExit("FAIL service did not become healthy")


def receipts(base: str, fixtures: Path, failures: list[str]) -> None:
    print(f"{'sample':26} {'kind':9} {'seconds':>7}  container")
    for name in SAMPLES:
        truth = json.loads((fixtures / name).with_suffix(".json").read_text("utf-8"))
        begin = time.monotonic()
        status, body = extract(base, name, (fixtures / name).read_bytes())
        seconds = time.monotonic() - begin
        if status != 200:
            failures.append(f"{name}: HTTP {status} {body}")
            continue
        record = body["records"][0]
        number = record["extracted_fields"]["container_number"]
        print(f"{name:26} {body['source_kind']:9} {seconds:7.2f}  {number}")
        if record["status"] != "pending" or record["can_confirm"]:
            failures.append(f"{name}: must be pending and not confirmable")
        if number != truth["container_number"]:
            failures.append(f"{name}: read {number}")
        blocked = any(e["blocking"] for e in record["validation_errors"])
        if blocked is truth["expected_can_confirm"]:
            failures.append(f"{name}: blocking={blocked} unexpected")


def error_cases(base: str, fixtures: Path, failures: list[str]) -> None:
    status, body = extract(base, "x.pdf", b"not a document at all")
    print(f"wrong format       -> {status} {body.get('code')}")
    if status != 400 or body.get("code") != "UNSUPPORTED_MEDIA_TYPE":
        failures.append("wrong format must be 400 UNSUPPORTED_MEDIA_TYPE")
    jpg = (fixtures / "port_image_jpg.jpg").read_bytes()
    status, body = extract(base, "cut.jpg", jpg[: len(jpg) // 2])
    print(f"truncated image    -> {status} {body.get('code')}")
    if status != 422 or body.get("code") != "UNREADABLE_DOCUMENT":
        failures.append("truncated image must be 422 UNREADABLE_DOCUMENT")


def caller_timeout(base: str, fixtures: Path, failures: list[str]) -> None:
    """The caller gives up after 0.3 s; the service must stay usable."""
    jpg = (fixtures / "port_image_jpg.jpg").read_bytes()
    try:
        extract(base, "slow.jpg", jpg, timeout=0.3)
        print("caller timeout     -> request finished within 0.3 s (not tested)")
    except (TimeoutError, urllib.error.URLError):
        begin = time.monotonic()
        status = request(f"{base}/health", timeout=10)[0]
        print(
            f"caller timeout     -> health {status} after "
            f"{time.monotonic() - begin:.2f}s while OCR still runs"
        )
        if status != 200:
            failures.append("health must answer while an OCR request runs")
    status, _ = extract(base, "after.jpg", jpg)
    print(f"next request       -> {status}")
    if status != 200:
        failures.append("service must serve requests after a caller timeout")


def no_internet(failures: list[str]) -> None:
    try:
        urllib.request.urlopen("https://pypi.org", timeout=5)
        failures.append("container unexpectedly reached the Internet")
    except OSError:
        print("outbound Internet  -> blocked (as intended)")


def model_missing(base: str, fixtures: Path, failures: list[str]) -> None:
    status, _ = extract(base, "a.pdf", (fixtures / "icd_valid_barge.pdf").read_bytes())
    print(f"PDF text           -> {status}")
    if status != 200:
        failures.append("PDF text must still work without OCR models")
    status, body = extract(
        base, "a.jpg", (fixtures / "port_image_jpg.jpg").read_bytes()
    )
    print(f"photo              -> {status} {body.get('code')}")
    if status != 503 or body.get("code") != "OCR_ENGINE_UNAVAILABLE":
        failures.append("photo without models must be 503 OCR_ENGINE_UNAVAILABLE")
    if "Traceback" in json.dumps(body) or "/home" in json.dumps(body):
        failures.append("error body leaks internals")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", default="http://127.0.0.1:8002")
    parser.add_argument("--fixtures", type=Path, default=DEFAULT_FIXTURES)
    parser.add_argument(
        "--mode", choices=("normal", "offline", "model-missing"), default="normal"
    )
    args = parser.parse_args()
    base = args.url.rstrip("/")
    failures: list[str] = []
    print(f"mode={args.mode} service healthy after {wait_healthy(base, 180):.1f}s")
    if args.mode == "model-missing":
        model_missing(base, args.fixtures, failures)
    else:
        if args.mode == "offline":
            no_internet(failures)
        receipts(base, args.fixtures, failures)
        error_cases(base, args.fixtures, failures)
        caller_timeout(base, args.fixtures, failures)
    for failure in failures:
        print("FAIL", failure)
    print("smoke test FAILED" if failures else "smoke test OK")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
