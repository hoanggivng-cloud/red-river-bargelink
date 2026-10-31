"""Generate docs/api/examples/f4/<case>.{request,response}.json for contract f4.1.

SYNTHETIC TEST DATA ONLY. Requests are built from the F4 fixture; responses are
computed here (breakdown, per-line half-up rounding) and cross-checked against
calculate_breakeven and the fixture's hand-computed expected values.

Usage (from services/optimizer): python scripts/gen_f4_examples.py
"""

from __future__ import annotations

import copy
import json
from decimal import ROUND_HALF_UP, Decimal
from fractions import Fraction
from pathlib import Path
from typing import Any

from bargelink_optimizer.breakeven import calculate_breakeven, parse_input

ROOT = Path(__file__).resolve().parents[3]
FIXTURE = json.loads(
    (ROOT / "services/optimizer/tests/fixtures/f4_breakeven_synthetic.json").read_text(
        encoding="utf-8"
    )
)
CASES = {c["case_id"]: c for c in FIXTURE["cases"]}
OUT = ROOT / "docs/api/examples/f4"
UUID = "f4f4f4f4-0000-4000-8000-0000000000{:02d}"

# fixture item_id -> (cost_code, scope); item_id is kept.
COST_CODE = {
    "R_TRUCK": "truck_kcn_port",
    "R_TRUCK_20": "truck_kcn_port",
    "R_TRUCK_40": "truck_kcn_port",
    "M_DRAYAGE": "truck_kcn_icd",
    "M_DRAYAGE_20": "truck_kcn_icd",
    "M_DRAYAGE_40": "truck_kcn_icd",
    "M_ICD_HANDLING": "lift_icd",
    "M_BARGE_FREIGHT": "barge_freight",
    "M_BARGE_TRIP": "barge_freight",
    "C_PORT_TERMINAL": "terminal_handling",
}
# Mandatory items the fixture does not model: declared, never summed.
EXTRA_AFTER = {
    "R_TRUCK": [
        ("R_EXPRESSWAY", "expressway_fee", "ROAD", "PER_CONTAINER", None),
        ("R_PORT_INFRA", "port_infra_fee", "ROAD", "PER_CONTAINER", None),
    ],
    "M_BARGE_TRIP": [
        (
            "M_DISCHARGE",
            "barge_discharge_port",
            "MULTIMODAL",
            "PER_TEU",
            "M_BARGE_FREIGHT",
        ),
        ("M_PORT_INFRA", "port_infra_fee", "MULTIMODAL", "PER_CONTAINER", None),
    ],
}
UNIT = {
    "PER_CONTAINER": "VND/container",
    "PER_TEU": "VND/TEU",
    "PER_TRIP": "VND/trip",
    "PER_LOT": "VND/lot",
}


def f41_item(it: dict[str, Any]) -> dict[str, Any]:
    ct = it.get("container_type")
    return {
        "item_id": it["item_id"],
        "cost_code": COST_CODE[it["item_id"]],
        "scope": it["applies_to"],
        "applies_to": "ALL" if ct is None else ct.removesuffix("FT"),
        "basis": it["basis"],
        "unit": it["unit"],
        "amount_vnd": it["amount_vnd"],
        "status": it["status"],
        "applicability": "APPLIES",
    }


def extra_item(
    item_id: str, code: str, scope: str, basis: str, included_in: str | None
) -> dict[str, Any]:
    item = {
        "item_id": item_id,
        "cost_code": code,
        "scope": scope,
        "applies_to": "ALL",
        "basis": basis,
        "unit": UNIT[basis],
        "amount_vnd": None,
        "status": "synthetic",
        "applicability": "NOT_APPLICABLE" if included_in is None else "INCLUDED_IN",
    }
    if included_in is not None:
        item["included_in"] = included_in
    return item


def fixture_core(case_id: str) -> dict[str, Any]:
    case = CASES[case_id]
    raw = copy.deepcopy(FIXTURE["base"])
    raw.update(copy.deepcopy(case.get("input_patch", {})))
    items = [
        i for i in raw["cost_items"] if i["item_id"] not in case.get("remove_items", [])
    ]
    for item in items:
        item.update(case.get("item_patch", {}).get(item["item_id"], {}))
    raw["cost_items"] = items + copy.deepcopy(case.get("add_items", []))
    return raw


def request(case_id: str, n: int, **override: Any) -> dict[str, Any]:
    """f4.1 base (fixture items + extras) with the case patch applied on top."""
    case = CASES[case_id]
    core = fixture_core(case_id)
    base: list[dict[str, Any]] = []
    for it in FIXTURE["base"]["cost_items"]:
        base.append(f41_item(it))
        base += [extra_item(*e) for e in EXTRA_AFTER.get(it["item_id"], [])]
    items = [i for i in base if i["item_id"] not in case.get("remove_items", [])]
    for item in items:
        item.update(case.get("item_patch", {}).get(item["item_id"], {}))
    items += [f41_item(i) for i in case.get("add_items", [])]
    body = {
        "contract_version": "f4.1",
        "request_id": UUID.format(n),
        "lot_id": core["lot_id"],
        "containers": core["containers"],
        "cost_items": items,
        "barge_capacity_teu": core["barge_capacity_teu"],
        "capacity_status": core["capacity_status"],
        "risk": core["risk"],
        "allow_synthetic": True,
    }
    body.update(override)
    return body


def half_up(x: Fraction) -> int:
    q = Decimal(x.numerator) / Decimal(x.denominator)
    return int(q.quantize(Decimal(1), rounding=ROUND_HALF_UP))


def ratio(x: Fraction | None) -> dict[str, str] | None:
    if x is None:
        return None
    d = (Decimal(x.numerator) / Decimal(x.denominator)).quantize(
        Decimal("0.000001"), rounding=ROUND_HALF_UP
    )
    text = format(d.normalize(), "f")
    return {
        "ratio": str(x.numerator) if x.denominator == 1 else str(x),
        "ratio_decimal": "0" if text == "-0" else text,
    }


def breakdown(body: dict[str, Any], trips: int | None) -> list[dict[str, Any]]:
    n20 = body["containers"].get("20FT", 0)
    n40 = body["containers"].get("40FT", 0)
    count = {"ALL": n20 + n40, "20": n20, "40": n40}
    rows = []
    for it in body["cost_items"]:
        if it["scope"] == "MULTIMODAL" and trips is None:
            continue
        qty = {
            "PER_CONTAINER": count[it["applies_to"]],
            "PER_TEU": n20 + 2 * n40,
            "PER_TRIP": trips,
            "PER_LOT": 1,
        }[it["basis"]]
        applies = it["applicability"] == "APPLIES"
        rows.append(
            {
                "item_id": it["item_id"],
                "scope": it["scope"],
                "basis": it["basis"],
                "quantity": qty,
                "unit_amount_vnd": it["amount_vnd"] if applies else None,
                "line_total_vnd": qty * it["amount_vnd"] if applies else 0,
            }
        )
    if trips is not None:
        risk = body["risk"]
        unit = Fraction(risk["miss_probability"]) * risk["penalty_vnd_per_container"]
        rows.append(
            {
                "item_id": "risk_expected_penalty",
                "scope": "MULTIMODAL",
                "basis": "PER_CONTAINER",
                "quantity": n20 + n40,
                "unit_amount_vnd": half_up(unit),
                "line_total_vnd": half_up(unit * (n20 + n40)),
            }
        )
    return rows


def success(case_id: str, n: int) -> tuple[dict[str, Any], dict[str, Any]]:
    core = fixture_core(case_id)
    res = calculate_breakeven(parse_input(core), allow_synthetic=True)
    got = res.to_dict()
    for key, value in CASES[case_id]["expected"].items():
        assert got[key] == value, (case_id, key, got[key], value)
    body = request(case_id, n)
    insufficient = res.status.value == "INSUFFICIENT_DATA"
    rows = [] if insufficient else breakdown(body, res.barge_trips)
    total = {
        s: sum(r["line_total_vnd"] for r in rows if r["scope"] == s)
        for s in ("ROAD", "MULTIMODAL", "COMMON")
    }
    resp = {"contract_version": "f4.1", "request_id": body["request_id"], **got}
    if not insufficient:
        resp["common_cost_vnd"] = total["COMMON"]
        resp["road_cost_vnd"] = total["ROAD"] + total["COMMON"]
        if res.barge_trips is not None:
            resp["multimodal_cost_vnd"] = total["MULTIMODAL"] + total["COMMON"]
            resp["delta_vnd"] = resp["road_cost_vnd"] - resp["multimodal_cost_vnd"]
        for key in ("common_cost_vnd", "road_cost_vnd", "multimodal_cost_vnd"):
            assert resp[key] == got[key], (case_id, key)  # line sum == core total
    resp["breakeven_containers_continuous"] = ratio(res.breakeven_containers_continuous)
    resp["max_miss_probability_for_breakeven"] = ratio(
        res.max_miss_probability_for_breakeven
    )
    missing, notes = resp.pop("missing_inputs"), resp.pop("notes")
    resp |= {"breakdown": rows, "missing_inputs": missing, "notes": notes}
    return body, resp


def error(body: dict[str, Any], code: str, message: str, details: dict[str, Any]):
    return {
        "contract_version": "f4.1",
        "request_id": body["request_id"],
        "status": "ERROR",
        "code": code,
        "message": message,
        "missing_inputs": [],
        "details": details,
    }


def write(name: str, req: dict[str, Any], resp: dict[str, Any]) -> None:
    for suffix, obj in (("request", req), ("response", resp)):
        path = OUT / f"{name}.{suffix}.json"
        text = json.dumps(obj, ensure_ascii=False, indent=2) + "\n"
        path.write_text(text, encoding="utf-8", newline="\n")
        json.loads(path.read_text(encoding="utf-8"))


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    write("road", *success("C1", 1))
    write("multimodal", *success("C2", 2))
    write("indifferent", *success("C3", 3))
    write("insufficient-data", *success("X1", 4))
    write("mixed-lot", *success("C7", 5))

    req = request("C10b", 6)
    write(
        "invalid-unit",
        req,
        error(
            req,
            "COST_UNIT_MISMATCH",
            "Đơn vị không khớp basis.",
            {
                "field": "cost_items[0].unit",
                "expected": "VND/container",
                "received": "USD/container",
            },
        ),
    )

    req = request("C2", 7)
    idx = next(
        i for i, it in enumerate(req["cost_items"]) if it["item_id"] == "M_DRAYAGE"
    )
    req["cost_items"][idx]["amount_vnd"] = 1500000.5  # fixture X8 amount, as a number
    req["containers"] = {"40FT": 1}
    write(
        "fractional-amount",
        req,
        error(
            req,
            "INVALID_INPUT",
            "Dữ liệu đầu vào không hợp lệ.",
            {
                "field": f"cost_items[{idx}].amount_vnd",
                "reason": "amount_vnd must be a JSON integer",
            },
        ),
    )

    req = request("C2", 8, contract_version="f9.9")
    write(
        "unsupported-version",
        req,
        error(
            req,
            "UNSUPPORTED_VERSION",
            "Phiên bản contract không được hỗ trợ.",
            {"received_version": "f9.9", "supported_versions": ["f4.1"]},
        ),
    )

    req = request("C2", 9, allow_synthetic=False)
    write(
        "synthetic-blocked",
        req,
        error(
            req,
            "SYNTHETIC_NOT_ALLOWED",
            "Dữ liệu mô phỏng chưa được cho phép.",
            {"allow_synthetic": False, "data_status": "synthetic"},
        ),
    )
    print(f"wrote {len(list(OUT.glob('*.json')))} files to {OUT}")


if __name__ == "__main__":
    main()
