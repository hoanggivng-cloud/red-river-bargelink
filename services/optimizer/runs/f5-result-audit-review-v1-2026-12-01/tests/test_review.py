"""Independent rechecks of saved results; no solver invocation."""

import importlib.util
import json
import unittest
from pathlib import Path

OUT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("result_review", OUT / "review.py")
r = importlib.util.module_from_spec(spec)
spec.loader.exec_module(r)


class ResultReviewTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.result = r.review()

    def test_counts_and_objective(self):
        self.assertEqual(
            self.result["counts"],
            {"MULTIMODAL_20": 7, "MULTIMODAL_40": 4, "ROAD_20": 5, "ROAD_40": 9},
        )
        self.assertEqual(
            self.result["base_cash_vnd"] + self.result["base_risk_vnd"], 152556800
        )

    def test_greedy_equal_objective_and_reproducible(self):
        self.assertEqual(self.result["base_cost_vnd"], self.result["greedy_cost_vnd"])
        self.assertTrue(self.result["greedy_assignment_reproduced"])

    def test_control_changes_only_emission_cap_and_fails_base_r7(self):
        self.assertEqual(self.result["control_cost_vnd"], 151915200)
        self.assertEqual(self.result["control_co2_kgco2e"], 3360)
        self.assertEqual(self.result["control_r7_violations_under_base"], ["R7"])
        self.assertEqual(self.result["r7_cost_increment_vnd"], 641600)

    def test_corrupted_container_csv_is_rejected(self):
        a = r.a
        inp = a.F5Input.model_validate_json((a.APPROVED / "f5_input.json").read_bytes())
        req = json.loads((a.APPROVED / "tv1_input.approved.json").read_bytes())
        plan = json.loads((a.BASE / "f5_solution.json").read_bytes())["plan"]
        metric = a.metrics(inp, plan, req)
        containers = a.rows(a.BASE / "container_allocation.csv")
        containers[0]["risk_penalty_vnd"] = "0"
        with self.assertRaisesRegex(ValueError, "Container cost mismatch"):
            a.check_csvs(metric, a.rows(a.BASE / "shipment_allocation.csv"), containers)

    def test_gross_deadline_hashes_and_no_new_solver(self):
        self.assertEqual(
            self.result["base_gross_kg_by_trip"], {"SYN_J1": 90000, "SYN_J2": 140000}
        )
        self.assertEqual(self.result["road_elapsed_h"], [8])
        self.assertEqual(self.result["base_manifest_hashes_pass"], 9)
        self.assertTrue(self.result["base_preserved"])
        self.assertFalse(self.result["solver_executed_in_this_review"])


if __name__ == "__main__":
    unittest.main()
