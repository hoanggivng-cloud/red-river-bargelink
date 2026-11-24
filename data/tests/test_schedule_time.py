"""Hand-calculated boundaries and reproducible, non-operational time scenarios."""

import copy
import importlib.util
import sys
import unittest
from decimal import Decimal
from pathlib import Path

MODULE = Path(__file__).resolve().parents[1] / "schedule_time.py"
SPEC = importlib.util.spec_from_file_location("schedule_time", MODULE)
st = importlib.util.module_from_spec(SPEC)
sys.modules[SPEC.name] = st
SPEC.loader.exec_module(st)


class ScheduleTimeTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.config = st.read_json(st.OUT / "model_config.json")

    def calc(
        self, scenario="BASE", fixture="EARLY_STANDARD", mode="MULTIMODAL", **overrides
    ):
        parameters = {**self.config["scenarios"][scenario], **overrides}
        return st.evaluate(
            parameters,
            self.config["fixtures"][fixture],
            self.config["synthetic_windows"],
            mode,
        )

    def test_hand_calculated_road_durations(self):
        for scenario, physical, planned in (
            ("LOW", "4.5", "4.5"),
            ("BASE", "7", "8"),
            ("HIGH", "13", "15"),
        ):
            row, _ = self.calc(scenario, mode="ROAD")
            self.assertEqual(Decimal(row["physical_elapsed_h"]), Decimal(physical))
            self.assertEqual(Decimal(row["planned_elapsed_h"]), Decimal(planned))
            self.assertEqual(row["result"], "SYNTHETIC_TIME_PASS")

    def test_hand_calculated_multimodal_and_calendar_wait(self):
        for scenario, total, wait in (
            ("LOW", "39", "23.5"),
            ("BASE", "46", "20.5"),
            ("HIGH", "59", "14"),
        ):
            row, ledger = self.calc(scenario)
            self.assertEqual(Decimal(row["physical_elapsed_h"]), Decimal(total))
            self.assertEqual(
                next(
                    item["duration_h"]
                    for item in ledger
                    if item["event"] == "wait_for_selected_barge_loading"
                ),
                wait,
            )
            self.assertEqual(
                sum(Decimal(item["duration_h"]) for item in ledger), Decimal(total)
            )
            self.assertEqual(row["logistics_ready"], "false")

    def test_missed_selected_barge_no_next_departure_fabrication(self):
        row, ledger = self.calc("HIGH", "LATE_STANDARD")
        self.assertIn("MISSED_SELECTED_BARGE", row["failure_reasons"])
        self.assertEqual(row["cy_ready_utc"], "")
        self.assertEqual(row["physical_elapsed_h"], "")
        self.assertFalse(any(item["event"] == "barge_run" for item in ledger))

    def test_cutoff_checks_acceptance_completion(self):
        windows = {
            **self.config["synthetic_windows"],
            "icd_cutoff": "2026-11-23T04:00:00Z",
        }
        row, _ = st.evaluate(
            self.config["scenarios"]["BASE"],
            self.config["fixtures"]["EARLY_STANDARD"],
            windows,
            "MULTIMODAL",
        )
        self.assertIn("ICD_ACCEPTANCE_AFTER_CUTOFF", row["failure_reasons"])
        self.assertEqual(row["icd_accept_complete_utc"], "2026-11-23T04:30:00Z")

    def test_loading_constraint_separate_from_acceptance_cutoff(self):
        row, _ = self.calc("LOW", barge_load=26)
        self.assertIn("MISSED_SELECTED_BARGE", row["failure_reasons"])
        self.assertNotIn("ICD_ACCEPTANCE_AFTER_CUTOFF", row["failure_reasons"])

    def test_deadline_checks_unload_not_only_arrival(self):
        fixture = {
            **self.config["fixtures"]["EARLY_STANDARD"],
            "deadline": "2026-11-24T14:00:00Z",
        }
        row, _ = st.evaluate(
            self.config["scenarios"]["LOW"],
            fixture,
            self.config["synthetic_windows"],
            "MULTIMODAL",
        )
        self.assertLess(
            st.parse(row["barge_arrival_utc"]), st.parse(row["deadline_utc"])
        )
        self.assertIn("CY_READY_AFTER_DEADLINE", row["failure_reasons"])

    def test_equality_inclusive_and_reserve_separate(self):
        fixture = {
            **self.config["fixtures"]["EARLY_STANDARD"],
            "deadline": "2026-11-23T07:00:00Z",
        }
        cfg = {**self.config["scenarios"]["BASE"], "buffer": 0}
        row, _ = st.evaluate(cfg, fixture, self.config["synthetic_windows"], "ROAD")
        self.assertEqual(row["result"], "SYNTHETIC_TIME_PASS")
        row2, _ = st.evaluate(
            {**cfg, "buffer": 1}, fixture, self.config["synthetic_windows"], "ROAD"
        )
        self.assertEqual(row2["physical_elapsed_h"], row["physical_elapsed_h"])
        self.assertEqual(row2["failure_reasons"], "BUFFER_AFTER_DEADLINE")

    def test_early_arrival_waits_until_window(self):
        windows = {
            **self.config["synthetic_windows"],
            "road_open": "2026-11-23T10:00:00Z",
        }
        row, ledger = st.evaluate(
            self.config["scenarios"]["LOW"],
            self.config["fixtures"]["EARLY_STANDARD"],
            windows,
            "ROAD",
        )
        self.assertEqual(
            next(
                item["duration_h"]
                for item in ledger
                if item["event"] == "road_window_wait"
            ),
            "6.5",
        )
        self.assertEqual(row["physical_elapsed_h"], "11")

    def test_reception_close_not_ignored(self):
        windows = {
            **self.config["synthetic_windows"],
            "road_close": "2026-11-23T03:00:00Z",
        }
        row, _ = st.evaluate(
            self.config["scenarios"]["LOW"],
            self.config["fixtures"]["EARLY_STANDARD"],
            windows,
            "ROAD",
        )
        self.assertIn("ROAD_RECEIVING_CLOSED", row["failure_reasons"])

    def test_timezone_and_invalid_durations(self):
        self.assertEqual(
            st.stamp(st.parse("2026-11-23T07:00:00+07:00")), "2026-11-23T00:00:00Z"
        )
        with self.assertRaises(ValueError):
            st.parse("2026-11-23T07:00:00")
        for amount in (-1, "NaN", "Infinity"):
            with self.assertRaises(ValueError):
                st.hours(amount)
        windows = {
            **self.config["synthetic_windows"],
            "icd_open": "2026-11-25T00:00:00Z",
        }
        with self.assertRaises(ValueError):
            st.evaluate(
                self.config["scenarios"]["LOW"],
                self.config["fixtures"]["EARLY_STANDARD"],
                windows,
                "MULTIMODAL",
            )

    def test_latest_ready_bounds_and_downstream_deadline(self):
        expected = {
            "LOW": "2026-11-23T22:30:00Z",
            "BASE": "2026-11-23T20:30:00Z",
            "HIGH": "2026-11-23T14:00:00Z",
        }
        for scenario, cutoff in expected.items():
            row, _ = self.calc(scenario)
            self.assertEqual(row["latest_ready_for_selected_departure_utc"], cutoff)
            if scenario == "HIGH":
                self.assertEqual(row["latest_ready_for_end_to_end_deadline_utc"], "")
            else:
                fixture = {**self.config["fixtures"]["EARLY_STANDARD"], "ready": cutoff}
                boundary, _ = st.evaluate(
                    self.config["scenarios"][scenario],
                    fixture,
                    self.config["synthetic_windows"],
                    "MULTIMODAL",
                )
                self.assertEqual(boundary["result"], "SYNTHETIC_TIME_PASS")

    def test_missing_actual_not_zero_or_frequency_fallback(self):
        self.assertEqual(
            st.actual_check({"frequency": 2, "transit_days": 2}), "UNDETERMINED"
        )
        schedule = st.read_csv(st.OUT / "actual_schedule.csv")[0]
        self.assertEqual(schedule["departure_utc"], "")
        for row in st.read_csv(st.OUT / "road_times.csv"):
            self.assertEqual(row["road_run_h"], "")
            self.assertEqual(row["status"], "MISSING")

    def test_no_advertised_transit_addition_or_distance_dependence(self):
        config = copy.deepcopy(self.config)
        config["advertised_transit_h"] = 48
        config["route_distance_km"] = 9999
        row, _ = st.evaluate(
            config["scenarios"]["LOW"],
            config["fixtures"]["EARLY_STANDARD"],
            config["synthetic_windows"],
            "MULTIMODAL",
        )
        self.assertEqual(row["physical_elapsed_h"], "39")

    def test_source_quotes_and_evidence_alignment(self):
        sources, evidence = st.source_records()
        self.assertEqual(len(sources), 8)
        self.assertIn(
            "NOT_ORIGINAL_BYTES", evidence["CMA_CAMPAIGN"]["retrieval_method"]
        )
        self.assertTrue(
            all(row["approved_as_actual_schedule"] == "false" for row in sources)
        )

    def test_full_reproduction_and_coverage(self):
        files, validation = st.generate()
        self.assertEqual(validation["scenario_cases"], 288)
        self.assertEqual(
            validation["scenario_counts"],
            {"SYNTHETIC_TIME_PASS": 192, "SYNTHETIC_TIME_FAIL": 96},
        )
        for filename, content in files.items():
            self.assertEqual((st.OUT / filename).read_bytes(), content, filename)
        results = st.read_csv(st.OUT / "scenario_times.csv")
        self.assertEqual(len({row["origin_id"] for row in results}), 8)
        self.assertEqual({row["container_ft"] for row in results}, {"20", "40"})
        self.assertTrue(
            all(
                row["actual_time_result"] == "UNDETERMINED"
                and row["f5_ready"] == "false"
                for row in results
            )
        )


if __name__ == "__main__":
    unittest.main()
