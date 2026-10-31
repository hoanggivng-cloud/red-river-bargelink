"""F4 break-even tests. All inputs are SYNTHETIC TEST DATA, not real tariffs."""

import copy
import json
import random
from fractions import Fraction
from itertools import product
from pathlib import Path
from typing import Any

import pytest

from bargelink_optimizer.breakeven import (
    BreakevenInputError,
    Recommendation,
    Status,
    barge_trips_required,
    calculate_breakeven,
    half_up,
    min_breakeven_containers,
    parse_input,
)

FIXTURE = json.loads(
    (Path(__file__).parent / "fixtures/f4_breakeven_synthetic.json").read_text(
        encoding="utf-8"
    )
)
CASES = FIXTURE["cases"]


def build(case: dict[str, Any]) -> dict[str, Any]:
    raw = copy.deepcopy(FIXTURE["base"])
    raw.update(copy.deepcopy(case.get("input_patch", {})))
    items = [
        i for i in raw["cost_items"] if i["item_id"] not in case.get("remove_items", [])
    ]
    for item in items:
        item.update(case.get("item_patch", {}).get(item["item_id"], {}))
    raw["cost_items"] = items + copy.deepcopy(case.get("add_items", []))
    return raw


def run(raw: dict[str, Any]) -> dict[str, Any]:
    return calculate_breakeven(parse_input(raw), allow_synthetic=True).to_dict()


RATIO_FIELDS = {"breakeven_containers_continuous", "max_miss_probability_for_breakeven"}


def value(got: dict[str, Any], key: str) -> Any:
    """Fixture ratios are the exact "a/b" string; the response wraps them."""
    if key in RATIO_FIELDS and got[key] is not None:
        return got[key]["ratio"]
    return got[key]


def test_fixture_is_labelled_test_data() -> None:
    assert FIXTURE["fixture_status"] == "synthetic"
    assert "SYNTHETIC TEST DATA" in FIXTURE["TEST_DATA"]
    statuses = {i["status"] for i in FIXTURE["base"]["cost_items"]}
    assert statuses == {"synthetic"}
    required = {"C1", "C2", "C3", "C4a", "C5a", "C6a", "C7", "C8a", "C9a", "C10a"}
    assert required <= {c["case_id"] for c in CASES}


@pytest.mark.parametrize(
    "case", [c for c in CASES if "expected" in c], ids=lambda c: c["case_id"]
)
def test_manual_calculation(case: dict[str, Any]) -> None:
    got = run(build(case))
    for key, expected in case["expected"].items():
        assert value(got, key) == expected, f"{case['case_id']}.{key}"
    assert got["data_status"] == "synthetic"


@pytest.mark.parametrize(
    "case", [c for c in CASES if "expected_error" in c], ids=lambda c: c["case_id"]
)
def test_rejected_input(case: dict[str, Any]) -> None:
    with pytest.raises(BreakevenInputError) as err:
        run(build(case))
    assert err.value.code == case["expected_error"]


def test_synthetic_inputs_blocked_by_default() -> None:
    with pytest.raises(BreakevenInputError) as err:
        calculate_breakeven(parse_input(build({})))
    assert err.value.code == "SYNTHETIC_NOT_ALLOWED"


def test_delta_is_road_minus_multimodal_and_recommendation_follows_sign() -> None:
    for n in range(1, 61):
        res = calculate_breakeven(
            parse_input(build({"input_patch": {"containers": {"40FT": n}}})),
            allow_synthetic=True,
        )
        assert res.delta_vnd == res.road_cost_vnd - res.multimodal_cost_vnd  # type: ignore[operator]
        expected = (
            Recommendation.MULTIMODAL
            if res.delta_vnd > 0  # type: ignore[operator]
            else Recommendation.ROAD
            if res.delta_vnd < 0  # type: ignore[operator]
            else Recommendation.INDIFFERENT
        )
        assert res.recommendation is expected


def test_win_ranges_match_point_evaluations() -> None:
    case = {"input_patch": {"barge_capacity_teu": 40, "scan_max_containers": 60}}
    ranges = run(build(case))["multimodal_win_ranges"]
    wins = {n for a, b in ranges for n in range(a, b + 1)}
    for n in range(1, 61):
        res = run(
            build(
                {"input_patch": {"containers": {"40FT": n}, "barge_capacity_teu": 40}}
            )
        )
        assert (res["delta_vnd"] >= 0) == (n in wins), n


def _brute_trips(n20: int, n40: int, q: int) -> int | None:
    """Exhaustive minimum number of bins (each bin: 2*a + b <= q)."""
    if n20 + n40 == 0:
        return 0
    if q < 1 or (n40 and q < 2):
        return None
    for trips in range(1, n20 + n40 + 1):
        # Feasible iff 40ft fit k per bin and total TEU fits.
        if n40 <= trips * (q // 2) and n20 + 2 * n40 <= trips * q:
            return trips
    return None


def _brute_trips_search(n20: int, n40: int, q: int) -> int | None:
    """Independent check by explicit assignment search for small instances."""
    if n20 + n40 == 0:
        return 0
    loads = [2] * n40 + [1] * n20
    if any(x > q for x in loads):
        return None
    for trips in range(1, len(loads) + 1):
        for assignment in product(range(trips), repeat=len(loads)):
            bins = [0] * trips
            for size, b in zip(loads, assignment, strict=True):
                bins[b] += size
            if max(bins) <= q:
                return trips
    return None


@pytest.mark.parametrize("q", range(0, 8))
def test_barge_trip_packing_is_exact(q: int) -> None:
    for n20, n40 in product(range(0, 5), range(0, 5)):
        expected = (
            _brute_trips_search(n20, n40, q)
            if n20 + n40 <= 6
            else _brute_trips(n20, n40, q)
        )
        assert barge_trips_required(n20, n40, q) == expected, (n20, n40, q)


def test_min_breakeven_matches_bruteforce() -> None:
    rng = random.Random(20261025)  # deterministic synthetic grid, not data
    for _ in range(3000):
        a = Fraction(rng.randint(-5, 20), rng.randint(1, 4))
        b = Fraction(rng.randint(-40, 40))
        f = Fraction(rng.randint(0, 60))
        c = rng.randint(1, 12)
        horizon = 400
        brute = next(
            (n for n in range(1, horizon + 1) if b + a * n - f * -(-n // c) >= 0), None
        )
        got = min_breakeven_containers(a, b, f, c)
        if brute is None:
            # Closed form may only find a solution beyond the scanned horizon.
            assert got is None or got > horizon, (a, b, f, c, got)
        else:
            assert got == brute, (a, b, f, c, got, brute)


def test_mixed_lot_has_no_single_type_breakeven() -> None:
    case = next(c for c in CASES if c["case_id"] == "C7")
    res = calculate_breakeven(parse_input(build(case)), allow_synthetic=True)
    assert res.status is Status.OK
    assert res.breakeven_min_containers is None
    assert any("mixed" in note for note in res.notes)


def _line_sum(got: dict[str, Any], scope: str) -> int:
    return sum(r["line_total_vnd"] for r in got["breakdown"] if r["scope"] == scope)


@pytest.mark.parametrize("n20,n40", [(0, n) for n in range(1, 41)] + [(7, 9), (10, 10)])
def test_totals_are_sums_of_rounded_breakdown_lines(n20: int, n40: int) -> None:
    case = next(c for c in CASES if c["case_id"] == "C7")
    raw = build(case)
    raw["containers"] = {"20FT": n20, "40FT": n40}
    if n20 == 0:
        raw = build({"input_patch": {"containers": {"40FT": n40}}})
    got = run(raw)
    common = _line_sum(got, "COMMON")
    assert got["common_cost_vnd"] == common
    assert got["road_cost_vnd"] == _line_sum(got, "ROAD") + common
    assert got["multimodal_cost_vnd"] == _line_sum(got, "MULTIMODAL") + common
    assert got["delta_vnd"] == got["road_cost_vnd"] - got["multimodal_cost_vnd"]
    ids = [r["item_id"] for r in got["breakdown"]]
    assert ids == [i["item_id"] for i in raw["cost_items"]] + ["risk_expected_penalty"]


@pytest.mark.parametrize("n,unit,line", [(1, 1, 1), (3, 1, 2), (4, 1, 2)])
def test_risk_line_rounds_half_up_per_line(n: int, unit: int, line: int) -> None:
    risk = dict(FIXTURE["base"]["risk"], miss_probability="0.000001")
    risk["penalty_vnd_per_container"] = 500000  # 0.5 VND per container
    got = run(build({"input_patch": {"containers": {"40FT": n}, "risk": risk}}))
    row = got["breakdown"][-1]
    assert row["item_id"] == "risk_expected_penalty"
    assert (row["quantity"], row["unit_amount_vnd"], row["line_total_vnd"]) == (
        n,
        unit,
        line,
    )
    assert got["multimodal_cost_vnd"] == _line_sum(got, "MULTIMODAL") + _line_sum(
        got, "COMMON"
    )


def test_not_summed_items_have_zero_lines() -> None:
    got = run(build({}))
    rows = {r["item_id"]: r for r in got["breakdown"]}
    for item_id in ("R_EXPRESSWAY", "R_PORT_INFRA", "M_DISCHARGE", "M_PORT_INFRA"):
        assert rows[item_id]["unit_amount_vnd"] is None
        assert rows[item_id]["line_total_vnd"] == 0


def test_capacity_infeasible_breakdown_has_no_multimodal_lines() -> None:
    case = next(c for c in CASES if c["case_id"] == "X3")
    got = run(build(case))
    assert {r["scope"] for r in got["breakdown"]} == {"ROAD", "COMMON"}
    assert got["road_cost_vnd"] == _line_sum(got, "ROAD") + _line_sum(got, "COMMON")


def test_ratio_decimal_is_six_digit_half_up() -> None:
    got = run(build({"input_patch": {"containers": {"40FT": 10}}}))
    assert got["breakeven_containers_continuous"] == {
        "ratio": "50/3",
        "ratio_decimal": "16.666667",
    }
    assert got["max_miss_probability_for_breakeven"] == {
        "ratio": "-7/100",
        "ratio_decimal": "-0.07",
    }


@pytest.mark.parametrize(
    "x,expected",
    [("1/2", 1), ("-1/2", -1), ("3/2", 2), ("-3/2", -2), ("49/100", 0), ("0", 0)],
)
def test_half_up_is_away_from_zero(x: str, expected: int) -> None:
    assert half_up(Fraction(x)) == expected


def test_synthetic_needs_request_flag_as_well_as_server_permission() -> None:
    raw = build({"input_patch": {"allow_synthetic": False}})
    with pytest.raises(BreakevenInputError) as err:
        calculate_breakeven(parse_input(raw), allow_synthetic=True)
    assert err.value.code == "SYNTHETIC_NOT_ALLOWED"
    assert err.value.details == {"allow_synthetic": False, "data_status": "synthetic"}


def test_real_data_needs_no_synthetic_permission() -> None:
    raw = build({})
    raw["allow_synthetic"] = False
    raw["capacity_status"] = "real"
    raw["risk"] = dict(raw["risk"], status="real")
    for item in raw["cost_items"]:
        item["status"] = "real"
    got = calculate_breakeven(parse_input(raw)).to_dict()
    assert got["data_status"] == "real"
    assert got["request_id"] == raw["request_id"]


def test_error_details_point_at_the_field() -> None:
    raw = build({"item_patch": {"M_DRAYAGE": {"amount_vnd": 1500000.5}}})
    with pytest.raises(BreakevenInputError) as err:
        run(raw)
    assert err.value.details == {
        "field": "cost_items[3].amount_vnd",
        "reason": "amount_vnd must be a JSON integer",
    }


def test_version_is_checked_before_unknown_fields() -> None:
    raw = build({"input_patch": {"contract_version": "f4.2", "new_field": 1}})
    with pytest.raises(BreakevenInputError) as err:
        run(raw)
    assert err.value.code == "UNSUPPORTED_VERSION"
    assert err.value.details == {
        "received_version": "f4.2",
        "supported_versions": ["f4.1"],
    }


def test_cost_item_limit() -> None:
    raw = build({})
    raw["cost_items"] = raw["cost_items"] * 21  # 210 items
    with pytest.raises(BreakevenInputError) as err:
        run(raw)
    assert err.value.code == "INVALID_INPUT"
    assert err.value.details["field"] == "cost_items"
