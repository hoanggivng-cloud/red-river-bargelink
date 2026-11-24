"""Independent arithmetic, missing-road guards, event accounting and sensitivity."""

import copy
import sys
import unittest
from decimal import Decimal as D
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import cost_model as c


class CostModelTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.config = c.read_json(c.OUT / "model_config.json")
        cls.data = c.load_sources()

    def test_source_schemas_and_original_missing_approvals(self):
        self.assertEqual(len(self.data["road"]), 32)
        self.assertTrue(
            all(
                r["price_status"] == "MISSING" and r["price_vnd"] == ""
                for r in self.data["road"]
            )
        )
        self.assertTrue(
            all(r["approved_for_model"] == "false" for r in self.data["candidates"])
        )

    def test_hand_computed_cash_thresholds_for_six_cases(self):
        # Independent hand calculation: B*FX + external handling - HICT road receipt/fuel.
        expected = {
            ("LOW", 20): 330000,
            ("BASE", 20): 1290800,
            ("HIGH", 20): 2407700,
            ("LOW", 40): 520800,
            ("BASE", 40): 1930400,
            ("HIGH", 40): 3566700,
        }
        for scenario in self.config["scenarios"]:
            for size in [20, 40]:
                calc = c.evaluate(self.data, scenario, size, self.config)
                self.assertEqual(calc["k"], D(expected[(scenario["scenario"], size)]))

    def test_inclusive_vat_not_added_twice(self):
        row = c.fee(self.data, "H_TRUCK", 20, 8)
        net, tax, gross, _ = c.cash_parts(row, 10)
        self.assertEqual((net, tax, gross), (D(1150000), D(92000), D(1242000)))

    def test_exclusive_vat_explicit_and_msc_tax_not_invented(self):
        row = c.fee(self.data, "QV_YARD", 20)
        self.assertEqual(c.cash_parts(row, 8)[:3], (D(760000), D(60800), D(820800)))
        calc = c.evaluate(self.data, self.config["scenarios"][1], 20, self.config)
        barge = next(e for e in calc["events"] if e["event"] == "MSC_BARGE")
        self.assertEqual(barge["incremental_gross_vnd"], "1820000.00")
        self.assertEqual(barge["reference_vat_vnd"], "")

    def test_missing_totals_not_filled_by_stress_gap(self):
        results, breakdown, _, _ = c.generate(self.config, self.data)
        self.assertEqual(len(results), 48)
        for r in results:
            for key in [
                "direct_truck_price_vnd",
                "feeder_truck_price_vnd",
                "direct_total_vnd",
                "multimodal_total_vnd",
                "actual_delta_vnd",
            ]:
                self.assertEqual(r[key], "")
            self.assertEqual(r["logistics_ready"], "false")
        self.assertTrue(
            all(
                r["incremental_gross_vnd"] == ""
                for r in breakdown
                if r["event"].endswith("_UNKNOWN")
            )
        )

    def test_bundled_and_duplicate_events_cannot_be_charged(self):
        events = c.evaluate(self.data, self.config["scenarios"][0], 20, self.config)[
            "events"
        ]
        self.assertTrue(
            all(
                e["incremental_gross_vnd"] == "0.00"
                for e in events
                if e["bundled_in_msc_assumption"] == "true"
            )
        )
        with self.assertRaisesRegex(ValueError, "Duplicate physical"):
            c.validate_events(events + [events[0]])
        changed = copy.deepcopy(events)
        e = next(e for e in changed if e["bundled_in_msc_assumption"] == "true")
        e["incremental_gross_vnd"] = "1"
        with self.assertRaisesRegex(ValueError, "charged twice"):
            c.validate_events(changed)

    def test_break_even_equalities_and_sign(self):
        self.assertEqual(c.delta("1290800", "1290800"), 0)
        self.assertGreater(c.delta("1290800", 0), 0)
        self.assertLess(c.delta("1290800", "2000000"), 0)
        calc = c.evaluate(self.data, self.config["scenarios"][2], 40, self.config)
        boundary = c.break_even_barge_usd(calc, 2000000)
        self.assertAlmostEqual(
            float(
                boundary * calc["fx"] + calc["external_handling"] - calc["ad"] - 2000000
            ),
            0,
            places=6,
        )

    def test_multimodal_not_assumed_always_cheaper(self):
        results, _, _, _ = c.generate(self.config, self.data)
        outcomes = {r["illustrative_outcome"] for r in results}
        self.assertIn("MULTIMODAL_LOWER_SCENARIO_ONLY", outcomes)
        self.assertIn("ROAD_LOWER_SCENARIO_ONLY", outcomes)

    def test_sensitivity_slopes_and_unmodelled_cost_can_flip_base40(self):
        scenario = self.config["scenarios"][1]
        lo = c.evaluate(self.data, scenario, 40, self.config, fx=24000)
        hi = c.evaluate(self.data, scenario, 40, self.config, fx=28000)
        self.assertEqual(hi["k"] - lo["k"], D(400000))
        self.assertEqual(
            c.delta(lo["k"], 2500000) - c.delta(lo["k"], 2000000), D(-500000)
        )
        base = c.evaluate(self.data, scenario, 40, self.config)
        self.assertLess(c.delta(base["k"], 2000000, 0), 0)
        self.assertGreater(c.delta(base["k"], 2000000, 500000), 0)

    def test_no_distance_based_trucking_calibration(self):
        changed = copy.deepcopy(self.data)
        for row in changed["filtered"]:
            row["distance_km"] = "999999"
        original = c.generate(self.config, self.data)
        mutated = c.generate(self.config, changed)
        self.assertEqual(original[:3], mutated[:3])

    def test_date_fx_and_vat_source_guards(self):
        changed = copy.deepcopy(self.config)
        changed["as_of_local"] = "2027-01-01"
        with self.assertRaisesRegex(ValueError, "expired"):
            c.evaluate(self.data, changed["scenarios"][0], 20, changed)
        with self.assertRaisesRegex(ValueError, "FX must be positive"):
            c.evaluate(self.data, self.config["scenarios"][0], 20, self.config, fx=0)
        with self.assertRaisesRegex(ValueError, "Ambiguous fee"):
            c.fee(self.data, "H_TRUCK", 20, 9)

    def test_reproducible_artifacts_and_protected_source_integrity(self):
        for name, body in c.artifacts().items():
            self.assertEqual((c.OUT / name).read_bytes(), body, name)
        self.assertGreater(c.verify_protected(), 300)


if __name__ == "__main__":
    unittest.main()
