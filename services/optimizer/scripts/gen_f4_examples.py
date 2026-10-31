"""Generate docs/api/examples/f4/<case>.{request,response}.json for contract f4.1.

SYNTHETIC TEST DATA ONLY. Requests are the F4 fixture base with a case patch;
responses come from the HTTP adapter (handle_breakeven, synthetic permitted) and
are checked against the fixture's hand-computed values and the breakdown rule
(totals = sums of rounded lines). tests/test_breakeven_api.py replays every file.

Usage (from services/optimizer): python scripts/gen_f4_examples.py
"""

from __future__ import annotations

import copy
import json
from pathlib import Path
from typing import Any

from bargelink_optimizer.breakeven_api import handle_breakeven

ROOT = Path(__file__).resolve().parents[3]
FIXTURE = json.loads(
    (ROOT / "services/optimizer/tests/fixtures/f4_breakeven_synthetic.json").read_text(
        encoding="utf-8"
    )
)
CASES = {c["case_id"]: c for c in FIXTURE["cases"]}
OUT = ROOT / "docs/api/examples/f4"
UUID = "f4f4f4f4-0000-4000-8000-0000000000{:02d}"
RATIO_FIELDS = {"breakeven_containers_continuous", "max_miss_probability_for_breakeven"}

# (example name, fixture case, top-level override, expected HTTP status)
EXAMPLES: list[tuple[str, str, dict[str, Any], int]] = [
    ("road", "C1", {}, 200),
    ("multimodal", "C2", {}, 200),
    ("indifferent", "C3", {}, 200),
    ("insufficient-data", "X1", {}, 200),
    ("mixed-lot", "C7", {}, 200),
    ("invalid-unit", "C10b", {}, 422),
    ("fractional-amount", "X8", {}, 422),
    ("unsupported-version", "C2", {"contract_version": "f9.9"}, 422),
    ("synthetic-blocked", "C2", {"allow_synthetic": False}, 422),
    ("port-infra-discount", "P1", {}, 200),
]


def build(case: dict[str, Any]) -> dict[str, Any]:
    """Same patch semantics as tests/test_breakeven.py."""
    raw = copy.deepcopy(FIXTURE["base"])
    raw.update(copy.deepcopy(case.get("input_patch", {})))
    items = [
        i for i in raw["cost_items"] if i["item_id"] not in case.get("remove_items", [])
    ]
    for item in items:
        item.update(case.get("item_patch", {}).get(item["item_id"], {}))
    raw["cost_items"] = items + copy.deepcopy(case.get("add_items", []))
    return raw


def check(case: dict[str, Any], status: int, resp: dict[str, Any]) -> None:
    if "expected" in case and status == 200:
        for key, value in case["expected"].items():
            got = resp[key]
            if key in RATIO_FIELDS and got is not None:
                got = got["ratio"]
            assert got == value, (case["case_id"], key, got, value)
    elif "expected_error" in case:
        assert resp["code"] == case["expected_error"], case["case_id"]
    if status == 200 and resp["breakdown"]:
        line = {
            s: sum(r["line_total_vnd"] for r in resp["breakdown"] if r["scope"] == s)
            for s in ("ROAD", "MULTIMODAL", "COMMON")
        }
        assert resp["common_cost_vnd"] == line["COMMON"]
        assert resp["road_cost_vnd"] == line["ROAD"] + line["COMMON"]
        assert resp["multimodal_cost_vnd"] == line["MULTIMODAL"] + line["COMMON"]


def write(name: str, obj: dict[str, Any]) -> None:
    path = OUT / name
    path.write_text(
        json.dumps(obj, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
        newline="\n",
    )
    json.loads(path.read_text(encoding="utf-8"))


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    for n, (name, case_id, override, expected_status) in enumerate(EXAMPLES, 1):
        req = build(CASES[case_id]) | {"request_id": UUID.format(n)} | override
        status, resp = handle_breakeven(
            json.dumps(req, ensure_ascii=False).encode(), allow_synthetic=True
        )
        assert status == expected_status, (name, status, resp)
        check(CASES[case_id], status, resp)
        write(f"{name}.request.json", req)
        write(f"{name}.response.json", resp)
    print(f"wrote {2 * len(EXAMPLES)} files to {OUT}")


if __name__ == "__main__":
    main()
