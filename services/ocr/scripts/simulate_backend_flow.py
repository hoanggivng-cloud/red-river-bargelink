"""Walk the whole EIR flow against a RUNNING OCR service, playing NestJS.

    python scripts/simulate_backend_flow.py [--url http://127.0.0.1:8002]

Steps (each one asserts what the contract promises):
  1. upload an ICD receipt and a port receipt  -> status pending
  2. a receipt with a wrong check digit        -> cannot be confirmed
  3. the "user" fixes it, backend re-validates -> can be confirmed
  4. only confirmed records go to /v1/travel-times; pending ones are excluded

This stands in for the NestJS/React work (TV5/TV6), which does not exist yet:
it proves the contract can be driven end to end, NOT that the real backend works.
The record store below is a plain dict, not a database.
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path
from typing import Any

import httpx

FIXTURES = Path(__file__).resolve().parents[1] / "tests" / "fixtures"
Store = dict[str, dict[str, Any]]


def upload(client: httpx.Client, name: str, file_id: str) -> dict[str, Any]:
    path = FIXTURES / name
    with path.open("rb") as handle:
        files = {"file": (path.name, handle)}
        r = client.post("/v1/extract", files=files, data={"file_id": file_id})
    r.raise_for_status()
    return dict(r.json())


def validate(
    client: httpx.Client, fields: dict[str, Any], checked_time: bool = True
) -> dict[str, Any]:
    """``checked_time``: the user has ticked "event time is correct"."""
    body = {"extracted_fields": fields, "event_time_confirmed": checked_time}
    r = client.post("/v1/validate", json=body)
    r.raise_for_status()
    return dict(r.json())


def travel_record(file_id: str, entry: dict[str, Any]) -> dict[str, Any]:
    f = entry["fields"]
    return {
        "record_id": file_id,
        "status": entry["status"],
        "container_number": f["container_number"],
        "issuer_code": f["issuer_code"],
        "transaction_type": f["transaction_type"],
        "event_time_utc": f["event_time_utc"] or "2026-10-12T01:35:00Z",
        "vehicle_mode": f["vehicle_mode"],
        "data_status": "SYNTHETIC",
        "season": "DRY",
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", default="http://127.0.0.1:8002")
    args = parser.parse_args()
    sys.stdout.reconfigure(encoding="utf-8")  # type: ignore[union-attr]
    store: Store = {}
    with httpx.Client(base_url=args.url, timeout=120) as client:
        # 1. uploads: OCR only ever proposes.
        for file_id, name in (
            ("f-icd", "icd_valid_barge.pdf"),
            ("f-port", "port_valid_truck.pdf"),
            ("f-bad", "icd_bad_check_digit.pdf"),
        ):
            rec = upload(client, name, file_id)["records"][0]
            assert rec["status"] == "pending", "OCR must never confirm"
            store[file_id] = {
                "fields": rec["extracted_fields"],
                "status": "pending",
                "can_confirm": rec["can_confirm"],
            }
            print(f"1. {file_id}: pending, can_confirm={rec['can_confirm']}")
        # nothing is confirmable until a person has checked the event time
        assert not any(e["can_confirm"] for e in store.values())
        unchecked = validate(client, store["f-icd"]["fields"], checked_time=False)
        assert unchecked["can_confirm"] is False

        # 2. the wrong check digit cannot be confirmed.
        assert store["f-bad"]["can_confirm"] is False
        check = validate(client, store["f-bad"]["fields"])
        codes = [e["code"] for e in check["validation_errors"]]
        assert "ISO6346_CHECK_DIGIT" in codes and check["can_confirm"] is False
        print(f"2. f-bad blocked: {codes}")

        # 3. the user types a corrected number; the backend re-validates it.
        fixed = dict(store["f-bad"]["fields"], container_number="CSQU3054383")
        assert validate(client, fixed)["can_confirm"] is True
        store["f-bad"].update(fields=fixed, status="confirmed")
        print("3. f-bad corrected by the user and re-validated: confirmable")
        # The user also edits the port receipt so both refer to the same container
        # and a plausible later time (this is a demo of editing, not of OCR).
        edited = dict(store["f-port"]["fields"], container_number="CSQU3054383")
        edited["event_time_utc"] = "2026-10-12T19:35:00Z"
        edited["node_id"] = "PORT001_GATE"
        assert validate(client, edited)["can_confirm"] is True
        store["f-port"]["fields"] = edited
        for file_id in ("f-icd", "f-port"):  # the user clicks "confirm"
            assert validate(client, store[file_id]["fields"])["can_confirm"]
            store[file_id]["status"] = "confirmed"

        # 4. travel times: only confirmed records. One pending record on purpose.
        records = [travel_record(i, e) for i, e in store.items()]
        pending = dict(records[0], record_id="extra-pending", status="pending")
        pending["container_number"] = "MSCU6639870"
        records.append(pending)
        rules = {"min_hours": 0, "max_hours": 10000}
        r = client.post("/v1/travel-times", json={"records": records, "rules": rules})
        r.raise_for_status()
        out = r.json()
        used = {p["origin_record_id"] for p in out["pairs"]}
        used |= {p["dest_record_id"] for p in out["pairs"]}
        assert "extra-pending" not in used, "pending record entered a pair!"
        excluded = {"record_id": "extra-pending", "reason": "NOT_CONFIRMED"}
        assert excluded in out["excluded"]
        assert len(out["pairs"]) == 1 and out["pairs"][0]["travel_hours"] == 18.0
        print(f"4. pairs={len(out['pairs'])} excluded={out['excluded']}")
    print("OK: flow behaved as the contract promises (simulated backend).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
