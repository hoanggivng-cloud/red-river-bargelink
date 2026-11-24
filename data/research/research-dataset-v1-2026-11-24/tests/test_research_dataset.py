"""Only existing TV1 fixtures supply example shipments/coefficients in tests."""

import importlib.util
import json
import sys
import unittest
from pathlib import Path

DATA = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(DATA))
spec = importlib.util.spec_from_file_location(
    "research_dataset", DATA / "research_dataset.py"
)
rd = importlib.util.module_from_spec(spec)
spec.loader.exec_module(rd)


def model():
    return rd.dc.F5Input.model_validate_json(
        (rd.dc.TV1 / "tests/fixtures/f5/mixed.json").read_bytes()
    ).model


class DatasetTests(unittest.TestCase):
    def test_default_template_blocks_without_creating_orders(self):
        request = json.loads((rd.OUT / "tv1_input.template.json").read_text())
        result = rd.prepare(request, {})
        self.assertEqual(result["status"], "BLOCKED")
        self.assertIsNone(result["f5_payload"])

    def test_all_eight_existing_fixtures_validate_not_operational(self):
        paths = list((rd.dc.TV1 / "tests/fixtures/f5").glob("*.json"))
        self.assertEqual(len(paths), 8)
        for path in paths:
            self.assertEqual(
                rd.dc.F5Input.model_validate_json(path.read_bytes()).data_status,
                "synthetic",
            )

    def test_road_deadline_boundary_and_late(self):
        m = model()
        records = {
            s.id: {
                "planned_elapsed_h": (s.cutoff_at - s.ready_at).total_seconds() / 3600,
                "reason": "test boundary using existing fixture",
                "source_ref": "TV1 fixture",
            }
            for s in m.shipments
        }
        self.assertTrue(
            all(r["status"] == "PASS" for r in rd.road_deadlines(m, records))
        )
        records[m.shipments[0].id]["planned_elapsed_h"] += 1
        self.assertEqual(rd.road_deadlines(m, records)[0]["status"], "FAIL")

    def test_missing_road_time_never_zero(self):
        self.assertTrue(
            all(r["status"] == "BLOCKED" for r in rd.road_deadlines(model(), {}))
        )

    def test_weight_aggregates_multiple_eligible_lots_per_trip(self):
        m = model()
        gross = {
            s.id: {
                "kg_per_lot": 100,
                "reason": "synthetic unit test",
                "source_ref": "test",
            }
            for s in m.shipments
        }
        budgets = {
            j.id: {
                "available_container_gross_kg": 100000,
                "reason": "synthetic unit test",
                "source_ref": "test",
            }
            for j in m.trips
        }
        result = rd.weight_precheck(m, gross, budgets)
        self.assertTrue(all(r["status"] == "PASS" for r in result))
        self.assertEqual(
            [int(r["all_eligible_lots_gross_kg"]) for r in result],
            [
                100 * sum(p.trip == j.id and rd.eligible(m, p) for p in m.pairs)
                for j in m.trips
            ],
        )
        for row in budgets.values():
            row["available_container_gross_kg"] = 0
        self.assertTrue(
            any(r["status"] == "BLOCKED" for r in rd.weight_precheck(m, gross, budgets))
        )

    def test_missing_weight_and_budget_block(self):
        self.assertTrue(
            all(r["status"] == "BLOCKED" for r in rd.weight_precheck(model(), {}, {}))
        )

    def test_no_pooling_between_trips(self):
        m = model()
        gross = {
            s.id: {"kg_per_lot": 100, "reason": "test", "source_ref": "test"}
            for s in m.shipments
        }
        budgets = {
            j.id: {
                "available_container_gross_kg": 0 if i == 0 else 1000000,
                "reason": "test",
                "source_ref": "test",
            }
            for i, j in enumerate(m.trips)
        }
        result = rd.weight_precheck(m, gross, budgets)
        self.assertEqual(result[0]["status"], "BLOCKED")

    def test_invalid_numbers_rejected(self):
        for value in (None, True, -1, "NaN", "Infinity", "not-a-number"):
            with self.assertRaises(ValueError):
                rd.number(value)

    def test_source_binding_exact_integer_and_lineage(self):
        request = {
            "scenario_id": "unit-test",
            "f5_input": {"model": {"trips": [{"capacity_teu": None}]}},
            "source_bindings": [
                {
                    "dataset": "CAPACITY",
                    "key": {"scenario": "BASE", "voyage_id": "SYN_J1"},
                    "field": "available_teu",
                    "target": "/model/trips/0/capacity_teu",
                    "conversion": "integer_exact",
                    "joint_scenario_id": "unit-test",
                }
            ],
        }
        rows = {
            "CAPACITY": [
                {"scenario": "BASE", "voyage_id": "SYN_J1", "available_teu": "48"}
            ]
        }
        payload, lineage = rd.convert(request, rows)
        self.assertEqual(payload["model"]["trips"][0]["capacity_teu"], 48)
        self.assertEqual(lineage[0]["resolved_value"], 48)
        rows["CAPACITY"][0]["available_teu"] = ""
        with self.assertRaisesRegex(ValueError, "MISSING"):
            rd.convert(request, rows)

    def test_ambiguous_source_and_scenario_mismatch_block(self):
        request = {
            "scenario_id": "X",
            "f5_input": {},
            "source_bindings": [
                {
                    "dataset": "CAPACITY",
                    "key": {"scenario": "BASE"},
                    "field": "available_teu",
                    "target": "/x",
                    "conversion": "integer_exact",
                    "joint_scenario_id": "X",
                }
            ],
        }
        with self.assertRaisesRegex(ValueError, "Ambiguous"):
            rd.convert(
                request, {"CAPACITY": [{"scenario": "BASE"}, {"scenario": "BASE"}]}
            )

    def test_sources_use_frozen_package_and_keep_32_missing(self):
        tables, used = rd.sources()
        self.assertEqual(len(tables), 9)
        self.assertTrue(all(r["price_vnd"] == "" for r in tables["ROAD_PRICE"]))
        self.assertEqual(len(tables["ROAD_PRICE"]), 32)
        self.assertTrue(used)

    def test_reproducible_blocked_artifacts(self):
        request = json.loads((rd.OUT / "tv1_input.template.json").read_text())
        for name, body in rd.artifacts(request).items():
            self.assertEqual((rd.OUT / name).read_bytes(), body)
        self.assertFalse((rd.OUT / "f5_input.json").exists())


if __name__ == "__main__":
    unittest.main()
