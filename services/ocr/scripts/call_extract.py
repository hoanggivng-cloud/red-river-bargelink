"""Stand-in for the NestJS caller: send one file to a running OCR service.

Usage (service on 8002):
    python scripts/call_extract.py tests/fixtures/icd_valid_barge.pdf [--url URL]
Prints the JSON response. Uses only httpx (a dev dependency).
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import httpx


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("file", type=Path)
    parser.add_argument("--url", default="http://127.0.0.1:8002")
    parser.add_argument("--file-id", default="cli-1")
    args = parser.parse_args()
    sys.stdout.reconfigure(encoding="utf-8")  # type: ignore[union-attr]
    with args.file.open("rb") as handle:
        response = httpx.post(
            f"{args.url}/v1/extract",
            files={"file": (args.file.name, handle)},
            data={"file_id": args.file_id},
            timeout=60,
        )
    print(response.status_code)
    print(json.dumps(response.json(), ensure_ascii=False, indent=2))
    return 0 if response.status_code == 200 else 1


if __name__ == "__main__":
    sys.exit(main())
