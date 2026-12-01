"""Test actual F5 input validation and TV2 guards; never invoke MILP."""

import importlib.util
import json
import sys
import unittest
from pathlib import Path

DATA = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(DATA))
spec = importlib.util.spec_from_file_location(
    "data_contract", DATA / "data_contract.py"
)
dc = importlib.util.module_from_spec(spec)
spec.loader.exec_module(dc)


def fixture():
    payload = json.loads((dc.TV1 / "tests/fixtures/f5/mixed.json").read_text())
    # Policy metadata for testing only: this does not manufacture a TV2 dataset.
    ctx = {
        "mode": "RESEARCH_SCENARIO",
        "scenario_id": payload["scenario_id"],
        "scenario_bindings": {
            key: {
                "joint_scenario_id": payload["scenario_id"],
                "source_version": "TV1_EXISTING_TEST_FIXTURE",
                "source_scenario_id": "mixed",
            }
            for key in ("cost", "time", "capacity", "route")
        },
        "assumptions": {
            path: {
                "value": value,
                "reason": "Existing TV1 synthetic test fixture, not a quote",
                "zero_reason": "Explicit TV1 fixture zero, not missing-as-zero",
            }
            for path, value in dc.numeric_paths(payload).items()
        },
        "routes": [{"id": "SYN_ROUTE", "status": "NEEDS_VERIFICATION"}],
        "allow_unverified_route_ids": ["SYN_ROUTE"],
        "route_policy_reason": "Unit test of explicit research-only exception",
        "road_time_eligible_shipments": [
            r["id"] for r in payload["model"]["shipments"]
        ],
        "gross_weight_precheck": "PASS_RESEARCH_PRECHECK",
        "trips": {
            r["id"]: {
                "capacity_kind": "SYNTHETIC_AVAILABLE_NOT_BOOKING",
                "available_teu": r["capacity_teu"],
                "departure_utc": r["departure_at"],
                "arrival_utc": r["arrival_at"],
            }
            for r in payload["model"]["trips"]
        },
        "cost_events": [],
    }
    for kind, key in (
        ("ROAD", "road_costs"),
        ("MULTIMODAL", "multimodal_costs"),
        ("TRIP", "trip_costs"),
    ):
        for row in payload[key]:
            for component in row["components"]:
                ctx["cost_events"].append(
                    {
                        "alternative": kind,
                        "shipment": row.get("shipment"),
                        "trip": row.get("trip"),
                        "component_code": component["code"],
                        "event": component["code"],
                        "amount_vnd": component["amount_vnd"],
                    }
                )
    return payload, ctx


class ContractTests(unittest.TestCase):
    def test_existing_eight_fixtures_use_actual_schema(self):
        paths = list((dc.TV1 / "tests/fixtures/f5").glob("*.json"))
        self.assertEqual(len(paths), 8)
        for path in paths:
            dc.F5Input.model_validate_json(path.read_bytes())

    def test_complete_explicit_research_policy(self):
        payload, ctx = fixture()
        self.assertFalse(dc.validate_research(payload, ctx)["milp_executed"])

    def test_source_data_cannot_be_exported(self):
        payload, ctx = fixture()
        ctx["mode"] = "SOURCE_DATA"
        with self.assertRaisesRegex(ValueError, "synthetic-only"):
            dc.validate_research(payload, ctx)

    def test_missing_assumption_and_silent_zero_blocked(self):
        payload, ctx = fixture()
        path = next(iter(ctx["assumptions"]))
        del ctx["assumptions"][path]
        with self.assertRaisesRegex(ValueError, "numeric assumption"):
            dc.validate_research(payload, ctx)
        payload, ctx = fixture()
        zero = next(
            value for value in ctx["assumptions"].values() if value["value"] == 0
        )
        del zero["zero_reason"]
        with self.assertRaisesRegex(ValueError, "Silent zero"):
            dc.validate_research(payload, ctx)

    def test_scenario_mix_rejected(self):
        payload, ctx = fixture()
        ctx["scenario_bindings"]["time"]["joint_scenario_id"] = "OTHER"
        with self.assertRaisesRegex(ValueError, "Mixed"):
            dc.validate_research(payload, ctx)

    def test_routes_require_explicit_exception_and_never_known_ban(self):
        payload, ctx = fixture()
        ctx["allow_unverified_route_ids"] = []
        with self.assertRaisesRegex(ValueError, "exception"):
            dc.validate_research(payload, ctx)
        payload, ctx = fixture()
        ctx["routes"][0]["status"] = "OSM_RESTRICTED"
        with self.assertRaisesRegex(ValueError, "prohibited"):
            dc.validate_research(payload, ctx)

    def test_cost_double_count_or_wrong_code_rejected(self):
        payload, ctx = fixture()
        ctx["cost_events"][0]["already_inside_bundle"] = True
        with self.assertRaisesRegex(ValueError, "bundle"):
            dc.validate_research(payload, ctx)
        payload, ctx = fixture()
        ctx["cost_events"][0]["component_code"] = "FAKE"
        with self.assertRaisesRegex(ValueError, "bijection"):
            dc.validate_research(payload, ctx)

    def test_capacity_time_and_external_guards(self):
        for field in ("gross_weight_precheck", "road_time_eligible_shipments"):
            payload, ctx = fixture()
            del ctx[field]
            with self.assertRaises(ValueError):
                dc.validate_research(payload, ctx)
        payload, ctx = fixture()
        next(iter(ctx["trips"].values()))["available_teu"] += 2
        with self.assertRaisesRegex(ValueError, "Capacity"):
            dc.validate_research(payload, ctx)

    def test_actual_schema_rejects_missing_price_and_fractional_hours(self):
        payload, _ = fixture()
        payload["model"]["shipments"][0]["truck_vnd_per_container"] = None
        with self.assertRaises(ValueError):
            dc.F5Input.model_validate(payload)
        payload, _ = fixture()
        payload["model"]["pairs"][0]["drayage_h"] = 1.5
        with self.assertRaises(ValueError):
            dc.F5Input.model_validate(payload)

    def test_trusted_snapshot_preserves_32_missing(self):
        snapshot = dc.Snapshot()
        rows = snapshot.rows("road-price-v1-2026-11-23", "prices.csv")
        self.assertEqual(len(rows), 32)
        self.assertTrue(all(row["price_vnd"] == "" for row in rows))


if __name__ == "__main__":
    unittest.main()
