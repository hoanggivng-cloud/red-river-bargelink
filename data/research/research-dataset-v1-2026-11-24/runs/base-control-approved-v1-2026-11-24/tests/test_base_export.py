"""Validate research approval and fail-closed guards, without calling a solver."""

import copy
import importlib.util
import json
import unittest
from pathlib import Path

OUT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("base_export", OUT / "export_base.py")
e = importlib.util.module_from_spec(spec)
spec.loader.exec_module(e)


class BaseExportTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.files = e.build()
        cls.request = json.loads(cls.files["tv1_input.approved.json"])
        cls.payload = json.loads(cls.files["f5_input.json"])
        cls.tables, _ = e.rd.sources()

    def test_reproduction_bytes_and_real_schema(self):
        for name, body in self.files.items():
            self.assertEqual(body, (OUT / name).read_bytes(), name)
        self.assertEqual(self.files, e.build())
        model = e.rd.dc.F5Input.model_validate(self.payload).model
        self.assertEqual(
            (
                sum(s.count for s in model.shipments),
                sum(s.teu for s in model.shipments),
            ),
            (25, 38),
        )

    def test_only_new_request_approved_and_numeric_parameters_unchanged(self):
        old = json.loads((e.tv1.OUT / "tv1_inputs.proposed.json").read_bytes())
        self.assertFalse(old["tv1_provision"]["research_approved"])
        self.assertTrue(self.request["tv1_provision"]["research_approved"])
        self.assertEqual(
            e.rd.dc.numeric_paths(self.payload), e.rd.dc.numeric_paths(old["f5_input"])
        )
        self.assertFalse(json.loads(self.files["decision.json"])["logistics_ready"])

    def test_pipeline_contract_and_independent_prechecks(self):
        prepared = json.loads(self.files["preparation.json"])
        self.assertEqual(prepared["status"], "PASS_RESEARCH_ONLY")
        self.assertEqual(
            e.rd.dc.validate_research(self.payload, prepared["sidecar"])["status"],
            "PASS_RESEARCH_POLICY_ONLY",
        )
        validation = json.loads(self.files["validation.json"])
        for key, length in (
            ("road_checks", 16),
            ("gross_checks", 2),
            ("icd_loading_checks", 32),
        ):
            self.assertEqual(len(validation[key]), length)
            self.assertTrue(all(row["status"] == "PASS" for row in validation[key]))
        self.assertEqual(validation["cost_source_events"], 176)

    def test_cost_conflict_and_double_count_fail(self):
        snap = e.rd.dc.Snapshot()
        breakdown = snap.rows("cost-model-v1-2026-11-23", "cost_breakdown.csv")
        config = json.loads(
            snap.read("data/research/cost-model-v1-2026-11-23/model_config.json")
        )
        wrong = copy.deepcopy(self.request)
        wrong["f5_input"]["multimodal_costs"][0]["components"].append(
            {"code": "ICD_BARGE_LOADING", "amount_vnd": 507600}
        )
        with self.assertRaisesRegex(ValueError, "component conflict"):
            e.reconcile_costs(wrong, breakdown, config)
        wrong = copy.deepcopy(config)
        next(s for s in wrong["scenarios"] if s["scenario"] == "BASE")[
            "icd_load_bundled"
        ] = False
        with self.assertRaisesRegex(ValueError, "bundle policy"):
            e.reconcile_costs(self.request, breakdown, wrong)

    def test_road_unknown_not_silently_permitted_and_source_data_blocked(self):
        wrong = copy.deepcopy(self.request)
        wrong["sidecar"]["routes"][0]["status"] = "OSM_RESTRICTED"
        self.assertEqual(e.rd.prepare(wrong, self.tables)["status"], "BLOCKED")
        wrong = copy.deepcopy(self.request)
        wrong["sidecar"]["allow_unverified_route_ids"] = []
        self.assertEqual(e.rd.prepare(wrong, self.tables)["status"], "BLOCKED")
        wrong = copy.deepcopy(self.request)
        wrong["mode"] = "SOURCE_DATA"
        self.assertEqual(e.rd.prepare(wrong, self.tables)["status"], "BLOCKED")

    def test_historical_prices_and_source_status_unchanged(self):
        catalog = json.loads(self.files["source_catalog.json"])
        self.assertEqual(catalog, self.tables)
        self.assertEqual(len(catalog["ROAD_PRICE"]), 32)
        self.assertTrue(
            all(
                row["price_status"] == "MISSING" and row["price_vnd"] == ""
                for row in catalog["ROAD_PRICE"]
            )
        )
        self.assertEqual(e.check_manifests(), 520)
        self.assertEqual(
            self.files["f5_input.sha256"].decode().split()[0],
            e.rd.dc.sha(self.files["f5_input.json"]),
        )


if __name__ == "__main__":
    unittest.main()
