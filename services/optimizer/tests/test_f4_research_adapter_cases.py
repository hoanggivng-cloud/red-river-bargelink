"""F4 acceptance checks on copies of synthetic contract data, not new tariffs."""

import copy
import json
from pathlib import Path

from bargelink_optimizer.breakeven_api import handle_breakeven


def example():
    path = (
        Path(__file__).resolve().parents[3]
        / "apps/backend/src/integrations/fixtures/f4/multimodal.request.json"
    )
    return json.loads(path.read_text(encoding="utf-8"))


def run(raw):
    status, body = handle_breakeven(json.dumps(raw).encode(), allow_synthetic=True)
    assert status == 200
    return body


def test_complete_lot_and_cost_sensitivity_are_computed_not_fixed_twenty():
    raw = example()
    first = run(raw)
    assert first["status"] == "OK"
    assert first["breakeven_min_containers"] == 17
    changed = copy.deepcopy(raw)
    next(i for i in changed["cost_items"] if i["item_id"] == "M_BARGE_TRIP")[
        "amount_vnd"
    ] = 36_000_000
    second = run(changed)
    assert second["breakeven_min_containers"] == 20
    assert first["multimodal_cost_vnd"] == 154_000_000
    assert second["multimodal_cost_vnd"] == 160_000_000
    assert raw != changed


def test_scheduled_slot_does_not_inherit_charter_cost():
    raw = example()
    next(i for i in raw["cost_items"] if i["item_id"] == "M_BARGE_TRIP")[
        "amount_vnd"
    ] = 0
    result = run(raw)
    assert result["trip_fixed_cost_vnd"] == 0
    assert result["breakeven_min_containers"] == 1
    assert result["multimodal_cost_vnd"] == 124_000_000


def test_teu_based_cost_uses_one_for_20ft_and_two_for_40ft():
    for containers, expected_teu in [
        ({"20FT": 1, "40FT": 0}, 1),
        ({"20FT": 0, "40FT": 1}, 2),
    ]:
        raw = example()
        raw["containers"] = containers
        result = run(raw)
        assert result["total_teu"] == expected_teu
        freight = next(
            row for row in result["breakdown"] if row["item_id"] == "M_BARGE_FREIGHT"
        )
        assert freight["quantity"] == expected_teu
        assert freight["line_total_vnd"] == expected_teu * 500_000


def test_missing_required_fee_never_produces_recommendation_or_threshold():
    raw = example()
    next(i for i in raw["cost_items"] if i["item_id"] == "M_ICD_HANDLING")[
        "amount_vnd"
    ] = None
    result = run(raw)
    assert result["status"] == "INSUFFICIENT_DATA"
    for key in [
        "recommendation",
        "road_cost_vnd",
        "multimodal_cost_vnd",
        "breakeven_min_containers",
    ]:
        assert result[key] is None
