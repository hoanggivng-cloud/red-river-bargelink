"""Exercise proposals and rejection paths without solving or approving a dataset."""

import copy
import csv
import io
import json
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[3]))
import tv1_scenario_inputs as tv1


class TV1InputsTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.files = tv1.generate()
        cls.request = json.loads(cls.files["tv1_inputs.proposed.json"])
        cls.validation = json.loads(cls.files["validation.json"])
        cls.tables, _ = tv1.rd.sources()

    def proposal_probe(self):
        request = copy.deepcopy(self.request)
        request["tv1_provision"]["research_approved"] = True
        return request

    def test_fixed_seed_reproduces_every_generated_byte(self):
        self.assertEqual(self.files, tv1.generate())
        for name, body in self.files.items():
            self.assertEqual(body, (tv1.OUT / name).read_bytes(), name)

    def test_coverage_and_actual_f5_schema(self):
        envelope = tv1.rd.dc.F5Input.model_validate(self.request["f5_input"])
        model = envelope.model
        self.assertEqual(len(model.shipments), 16)
        self.assertEqual(len(model.pairs), 32)
        self.assertEqual(len(model.trips), 2)
        for park in model.industrial_parks:
            shipments = [s for s in model.shipments if s.park == park]
            self.assertEqual(
                {(s.n20 > 0, s.n40 > 0) for s in shipments},
                {(True, False), (False, True)},
            )
        self.assertEqual({j.capacity_teu for j in model.trips}, {48})

    def test_unapproved_configuration_cannot_export(self):
        result = tv1.rd.prepare(self.request, self.tables)
        self.assertEqual(result["status"], "BLOCKED")
        self.assertEqual(
            result["blockers"], ["TV1_PROVISION_AND_RESEARCH_APPROVAL_REQUIRED"]
        )
        self.assertIsNone(result["f5_payload"])
        self.assertFalse((tv1.OUT / "f5_input.json").exists())
        self.assertFalse(self.validation["milp_run"])

    def test_hypothetical_approval_contract_probe_only(self):
        result = tv1.rd.prepare(self.proposal_probe(), self.tables)
        self.assertEqual(result["status"], "PASS_RESEARCH_ONLY", result)
        self.assertFalse(self.request["tv1_provision"]["research_approved"])

    def test_no_known_forbidden_routes_and_explicit_profile_allowlist(self):
        routes = self.request["sidecar"]["routes"]
        self.assertEqual(len(routes), 32)
        self.assertTrue(all(r["status"] != "OSM_RESTRICTED" for r in routes))
        self.assertEqual(
            {r["id"] for r in routes},
            set(self.request["sidecar"]["allow_unverified_route_ids"]),
        )
        request = self.proposal_probe()
        request["sidecar"]["routes"][0]["status"] = "OSM_RESTRICTED"
        self.assertEqual(tv1.rd.prepare(request, self.tables)["status"], "BLOCKED")

    def test_independent_deadline_gross_and_icd_checks(self):
        for key, count in (
            ("road_checks", 16),
            ("weight_checks", 2),
            ("icd_checks", 16),
        ):
            self.assertEqual(len(self.validation[key]), count)
            self.assertTrue(all(r["status"] == "PASS" for r in self.validation[key]))
        request = self.proposal_probe()
        request["external_checks"]["road_times"] = {}
        self.assertEqual(tv1.rd.prepare(request, self.tables)["status"], "BLOCKED")
        request = self.proposal_probe()
        for row in request["external_checks"]["trip_weight_budgets"].values():
            row["available_container_gross_kg"] = 1
        self.assertEqual(tv1.rd.prepare(request, self.tables)["status"], "BLOCKED")

    def test_cost_reconciliation_and_both_signs(self):
        rows = list(csv.DictReader(io.StringIO(self.files["shipments.csv"].decode())))
        for row in rows:
            delta = int(row["multimodal_total_vnd_per_container"]) - int(
                row["road_total_vnd_per_container"]
            )
            self.assertEqual(delta, -1209200 if row["container_ft"] == "20" else 130400)
        # Real F5 schema reconciles all component sums; pipeline checks event bijection.
        self.assertEqual(
            self.validation["hypothetical_approval_technical_probe"],
            "PASS_RESEARCH_ONLY",
        )
        self.assertTrue(
            all(
                j["fixed_vnd"] == 0 and not j["chartered"]
                for j in self.request["f5_input"]["model"]["trips"]
            )
        )

    def test_source_road_price_stays_missing(self):
        rows = self.tables["ROAD_PRICE"]
        self.assertEqual(len(rows), 32)
        self.assertTrue(
            all(
                row["price_status"] == "MISSING" and row["price_vnd"] == ""
                for row in rows
            )
        )

    def test_risk_deadline_and_whole_lot_emissions_units(self):
        model = tv1.rd.dc.F5Input.model_validate(self.request["f5_input"]).model
        self.assertEqual({p.p_bps for p in model.pairs}, {200, 800, 1400})
        self.assertTrue(any(tv1.rd.eligible(model, p) for p in model.pairs))
        self.assertTrue(any(not tv1.rd.eligible(model, p) for p in model.pairs))
        total = 0
        for shipment in model.shipments:
            total += shipment.truck_kgco2e
            self.assertEqual(
                shipment.truck_kgco2e, shipment.n20 * 120 + shipment.n40 * 180
            )
            for pair in (p for p in model.pairs if p.shipment == shipment.id):
                self.assertEqual(pair.kgco2e, shipment.n20 * 60 + shipment.n40 * 90)
        self.assertEqual(total, 3780)
        self.assertEqual(model.emission_cap_kgco2e, 3024)

    def test_all_numeric_assumptions_and_53_contract_fields_filled(self):
        numeric = tv1.rd.dc.numeric_paths(self.request["f5_input"])
        assumptions = self.request["sidecar"]["assumptions"]
        self.assertEqual(set(numeric), set(assumptions))
        for path, value in numeric.items():
            self.assertEqual(value, assumptions[path]["value"])
            if value == 0:
                self.assertTrue(assumptions[path]["zero_reason"])
        rows = list(
            csv.DictReader(
                io.StringIO(self.files["tv1_parameters.proposed.csv"].decode())
            )
        )
        self.assertEqual(len(rows), 53)
        self.assertTrue(
            all(
                row["tv1_value"] and row["status"] == "PROPOSED_PENDING_DECISION"
                for row in rows
            )
        )


if __name__ == "__main__":
    unittest.main()
