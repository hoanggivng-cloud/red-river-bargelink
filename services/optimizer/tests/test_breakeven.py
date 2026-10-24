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
    for key, value in case["expected"].items():
        assert got[key] == value, f"{case['case_id']}.{key}"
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


def test_exact_arithmetic_with_decimal_strings() -> None:
    case = {
        "item_patch": {
            "M_DRAYAGE": {"amount_vnd": "0.1"},
            "M_ICD_HANDLING": {"amount_vnd": "0.2"},
        }
    }
    res = calculate_breakeven(parse_input(build(case)), allow_synthetic=True)
    # 20 containers * (0.1 + 0.2) must be exactly 6, not 6.000000000000001.
    variable = res.multimodal_cost_vnd - 20 * (1000000 + 500000) - 30000000 - 40000000  # type: ignore[operator]
    assert variable == Fraction(6)
