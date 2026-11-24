"""Capacity arithmetic and missing-data guards, with hand-computed expectations."""

import copy
import importlib.util
import sys
import unittest
from decimal import Decimal
from pathlib import Path

DATA = Path(__file__).resolve().parents[1]
if str(DATA) not in sys.path:
    sys.path.insert(0, str(DATA))
SPEC = importlib.util.spec_from_file_location("capacity", DATA / "capacity.py")
cap = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(cap)


class CapacityTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.config = cap.read_json(cap.OUT / "model_config.json")

    def check(self, loads, scenario="LOW", **limits):
        capacity = {
            **cap.derive_available(self.config["scenarios"][scenario]),
            **limits,
        }
        return cap.check_trip(capacity, loads)

    def load(self, count=8, size=20, gross=20000):
        return {
            "quantity": count,
            "container_ft": size,
            "gross_kg_per_container": gross,
        }

    def test_container_factors(self):
        self.assertEqual(cap.teu_factor(20), 1)
        self.assertEqual(cap.teu_factor(40), 2)
        for size in (0, 10, 30, 45, True):
            with self.assertRaises(ValueError):
                cap.teu_factor(size)

    def test_three_levels_not_interchangeable(self):
        for scenario, teu, kg in (
            ("LOW", 24, 400000),
            ("BASE", 48, 1000000),
            ("HIGH", 72, 1600000),
        ):
            available = cap.derive_available(self.config["scenarios"][scenario])
            self.assertEqual(available["available_teu"], teu)
            self.assertEqual(available["available_container_gross_kg"], kg)
            self.assertLess(available["available_teu"], 96)

    def test_mixed_lots_hand_calculation(self):
        row = self.check([self.load(), self.load(4, 40, 28000)])
        self.assertEqual(row["allocated_teu"], "16")
        self.assertEqual(row["allocated_container_gross_kg"], "272000")
        self.assertEqual(row["remaining_teu"], "8")
        self.assertEqual(row["capacity_result"], "AGGREGATE_LIMITS_PASS")
        self.assertEqual(row["logistics_ready"], "false")

    def test_equal_teu_and_mass_boundaries(self):
        row = self.check([self.load(8), self.load(8, 40, 28000)])
        self.assertEqual(row["allocated_teu"], "24")
        self.assertEqual(row["capacity_result"], "AGGREGATE_LIMITS_PASS")
        exact = self.check([self.load(20, 20, 20000)])
        self.assertEqual(exact["remaining_container_gross_kg"], "0")
        self.assertEqual(exact["weight_result"], "PASS")

    def test_teu_over_without_mass_over(self):
        row = self.check([self.load(25, 20, 10000)])
        self.assertEqual(row["teu_result"], "FAIL")
        self.assertEqual(row["weight_result"], "PASS")
        self.assertEqual(row["remaining_teu"], "-1")

    def test_mass_over_despite_teu_fit(self):
        row = self.check([self.load(20, 20, 30000)])
        self.assertEqual(row["teu_result"], "PASS")
        self.assertEqual(row["weight_result"], "FAIL")
        self.assertIn("GROSS_WEIGHT_OVER_BUDGET", row["capacity_failure_reasons"])

    def test_per_trip_cannot_borrow_other_boat_space(self):
        loads = [self.load(20, 20, 10000), self.load(20, 40, 10000)]
        j1 = self.check(loads, "BASE")
        j2 = self.check([], "BASE")
        self.assertEqual(Decimal(j1["allocated_teu"]), 60)
        self.assertLess(
            Decimal(j1["allocated_teu"]),
            Decimal(j1["available_teu"]) + Decimal(j2["available_teu"]),
        )
        self.assertEqual(j1["capacity_result"], "FAIL")
        self.assertEqual(j2["allocated_teu"], "0")

    def test_split_across_distinct_trips_can_fit(self):
        loads = [self.load(10, 20, 10000), self.load(10, 40, 10000)]
        for _ in range(2):
            row = self.check(loads, "BASE")
            self.assertEqual(row["allocated_teu"], "30")
            self.assertEqual(row["capacity_result"], "AGGREGATE_LIMITS_PASS")

    def test_missing_mass_is_not_zero(self):
        row = self.check([self.load(12, 20, None), self.load(4, 40, 28000)])
        self.assertEqual(row["teu_result"], "PASS")
        self.assertEqual(row["weight_result"], "UNDETERMINED")
        self.assertEqual(row["allocated_container_gross_kg"], "")
        self.assertEqual(row["known_gross_lower_bound_kg"], "112000")
        self.assertEqual(row["capacity_result"], "INCOMPLETE")

    def test_known_mass_lower_bound_can_prove_overload(self):
        row = self.check([self.load(1, 20, None), self.load(20, 20, 30000)])
        self.assertEqual(row["allocated_container_gross_kg"], "")
        self.assertEqual(row["weight_result"], "FAIL")
        self.assertEqual(row["capacity_result"], "FAIL")

    def test_actual_missing_not_filled_from_nominal(self):
        available = cap.derive_available({"assumed_nominal_teu": 96})
        self.assertIsNone(available["available_teu"])
        self.assertIsNone(available["available_container_gross_kg"])
        row = cap.check_trip(available, [self.load()])
        self.assertEqual(row["capacity_result"], "INCOMPLETE")
        actual = cap.read_csv(cap.OUT / "actual_capacity.csv")[0]
        self.assertEqual(actual["bookable_teu"], "")
        self.assertEqual(actual["vessel_id"], "")

    def test_optional_container_and_layout_limits(self):
        row = self.check([self.load(6, 40, 28000)], available_40ft_positions=4)
        self.assertEqual(row["teu_result"], "PASS")
        self.assertIn("40FT_POSITION_LIMIT", row["capacity_failure_reasons"])
        row = self.check([self.load(2, 20, 30000)], max_20ft_gross_kg=25000)
        self.assertIn("PER_CONTAINER_GROSS_LIMIT", row["capacity_failure_reasons"])

    def test_invalid_inputs_rejected(self):
        for count in (-1, 0, 1.5, True, "NaN", "Infinity"):
            with self.assertRaises(ValueError):
                self.check([self.load(count)])
        for gross in (-1, 0, "NaN", "Infinity"):
            with self.assertRaises(ValueError):
                self.check([self.load(gross=gross)])
        with self.assertRaises(ValueError):
            cap.derive_available(
                {**self.config["scenarios"]["LOW"], "previous_booked_teu": 100}
            )
        with self.assertRaises(ValueError):
            cap.derive_available(
                {**self.config["scenarios"]["LOW"], "assumed_operational_teu": 100}
            )

    def test_allocation_reconciliation_and_unknown_trip(self):
        original = cap.read_json(cap.OUT / "fixture_cases.json")[6]
        cap.validate_case(original, {"SYN_J1", "SYN_J2"})
        for mutation in ("overcount", "duplicate", "unknown_trip"):
            case = copy.deepcopy(original)
            if mutation == "overcount":
                case["allocations"][0]["quantity"] = 15
            elif mutation == "duplicate":
                case["allocations"].append(dict(case["allocations"][0]))
            else:
                case["allocations"][0]["voyage_id"] = "MADE_UP_TRIP"
            with self.assertRaises(ValueError):
                cap.validate_case(case, {"SYN_J1", "SYN_J2"})

    def test_time_and_capacity_results_separate(self):
        rows = cap.read_csv(cap.OUT / "capacity_checks.csv")
        late = next(
            row
            for row in rows
            if row["case_id"] == "LATE_GOODS"
            and row["scenario"] == "HIGH"
            and row["voyage_id"] == "SYN_J1"
        )
        self.assertEqual(late["capacity_result"], "AGGREGATE_LIMITS_PASS")
        self.assertEqual(late["time_result"], "FAIL")
        self.assertEqual(late["combined_result"], "TIME_FAIL")
        links = cap.read_csv(cap.OUT / "allocation_time_checks.csv")
        self.assertTrue(
            any(
                "MISSED_SELECTED_BARGE" in row["source_failure_reasons"]
                for row in links
            )
        )
        voyages = cap.read_csv(cap.OUT / "voyages.csv")
        self.assertEqual(voyages[0]["departure_utc"], voyages[1]["departure_utc"])
        self.assertNotEqual(
            voyages[0]["physical_vessel_id"], voyages[1]["physical_vessel_id"]
        )

    def test_source_quotes_numeric_and_temporal_scope(self):
        facts = cap.source_facts()
        self.assertEqual(len(facts), 8)
        self.assertTrue(
            all(row["approved_as_actual_booking_capacity"] == "false" for row in facts)
        )
        official = [row for row in facts if row["source_type"] == "official"]
        self.assertTrue(
            all(row["temporal_status"] == "HISTORICAL_REFERENCE" for row in official)
        )
        nd98 = next(
            row
            for row in cap.read_csv(cap.OUT / "vessel_references.csv")
            if row["vessel_reference_id"] == "NAM_DUONG_98"
        )
        self.assertEqual(nd98["published_deadweight_t"], "")

    def test_reproduce_outputs_and_old_inputs(self):
        files, validation = cap.generate()
        self.assertEqual(validation["capacity_checks"], 54)
        self.assertEqual(validation["capacity_scenarios"], 6)
        self.assertEqual(validation["allocation_time_links"], 60)
        for name, content in files.items():
            self.assertEqual((cap.OUT / name).read_bytes(), content, name)
        rows = cap.read_csv(cap.OUT / "capacity_checks.csv")
        self.assertTrue(
            all(
                row["actual_capacity_result"] == "UNDETERMINED"
                and row["logistics_ready"] == "false"
                for row in rows
            )
        )


if __name__ == "__main__":
    unittest.main()
