"""Boundary tests use in-memory model copies and independent arithmetic only."""

import importlib.util
import json
import sys
import unittest
from pathlib import Path

OUT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("signoff_audit", OUT / "audit.py")
a = importlib.util.module_from_spec(spec)
sys.modules[spec.name] = a
spec.loader.exec_module(a)


class SignoffTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.summary, _, _, _, _ = a.audit()
        cls.model = a.rd.dc.F5Input.model_validate(
            json.loads((a.tv1.OUT / "tv1_inputs.proposed.json").read_bytes())[
                "f5_input"
            ]
        ).model

    def test_counts_and_no_solver_feasible_witness(self):
        self.assertEqual((self.summary["containers"], self.summary["teu"]), (25, 38))
        self.assertEqual(self.summary["eligible_teu_per_trip"], 21)
        self.assertEqual(self.summary["hand_witness_violations"], [])
        self.assertEqual(self.summary["hand_witness_emissions"], 3000)

    def test_capacity_exact_boundary_and_overload_single_trip(self):
        hand = a.witness(self.model)
        self.assertEqual(self.summary["hand_witness_teu_j1"], 15)
        for cap, fails in ((16, False), (14, True)):
            trips = (
                self.model.trips[0].model_copy(update={"capacity_teu": cap}),
                self.model.trips[1],
            )
            self.assertEqual(
                "R2"
                in a.validate_toy(self.model.model_copy(update={"trips": trips}), hand),
                fails,
            )
        # Exact boundary with an even14TEU fixture: move one1TEU lot back to ROAD.
        selected = {
            p.shipment for p, v in zip(self.model.pairs, hand.barge, strict=True) if v
        } - {"SYN_KCN001_20"}
        plan = a.ToyPlan(
            road=tuple(int(s.id not in selected) for s in self.model.shipments),
            barge=tuple(
                int(p.shipment in selected and p.trip == "SYN_J1")
                for p in self.model.pairs
            ),
            opened=(1, 0),
        )
        modified = self.model.model_copy(
            update={
                "trips": (
                    self.model.trips[0].model_copy(update={"capacity_teu": 14}),
                    self.model.trips[1],
                )
            }
        )
        self.assertNotIn("R2", a.validate_toy(modified, plan))

    def test_emissions_exact_boundary_and_one_kg_failure(self):
        hand = a.witness(self.model)
        self.assertNotIn(
            "R7",
            a.validate_toy(
                self.model.model_copy(update={"emission_cap_kgco2e": 3000}), hand
            ),
        )
        self.assertIn(
            "R7",
            a.validate_toy(
                self.model.model_copy(update={"emission_cap_kgco2e": 2999}), hand
            ),
        )
        self.assertEqual(self.summary["emission_lower_bound_ignoring_capacity"], 2730)
        self.assertGreater(
            self.summary["emission_lower_bound_ignoring_capacity"], 2729
        )  # analytically impossible cap, not solver status

    def test_risk_conversion_and_independent_r4_effect(self):
        self.assertEqual([int(p * 100) for p in (2, 8, 14)], [200, 800, 1400])
        self.assertEqual(len(self.summary["risk_only_excluded_lots"]), 3)
        relaxed = self.model.model_copy(update={"beta_bps": 1400})
        self.assertGreater(
            sum(a.rd.eligible(relaxed, p) for p in relaxed.pairs),
            sum(a.rd.eligible(self.model, p) for p in self.model.pairs),
        )

    def test_deadline_and_icd_exact_boundary_plus_one_second(self):
        pair = next(p for p in self.model.pairs if p.shipment == "SYN_KCN002_20")
        j = next(j for j in self.model.trips if j.id == pair.trip)
        cutoff = j.arrival_at + a.timedelta(hours=pair.terminal_buffer_h)
        shipments = tuple(
            s.model_copy(update={"cutoff_at": cutoff}) if s.id == pair.shipment else s
            for s in self.model.shipments
        )
        modified = self.model.model_copy(update={"shipments": shipments})
        self.assertTrue(a.time_ok(modified, pair))
        shipments = tuple(
            s.model_copy(update={"cutoff_at": cutoff - a.timedelta(seconds=1)})
            if s.id == pair.shipment
            else s
            for s in self.model.shipments
        )
        self.assertFalse(
            a.time_ok(self.model.model_copy(update={"shipments": shipments}), pair)
        )
        self.assertTrue(a.icd_check("2026-11-23T20:30:00Z"))
        self.assertFalse(a.icd_check("2026-11-23T20:30:01Z"))

    def test_approval_and_source_protection(self):
        self.assertFalse(self.summary["research_approved"])
        self.assertFalse(self.summary["milp_run"])
        self.assertEqual(self.summary["prepare"], "BLOCKED")


if __name__ == "__main__":
    unittest.main()
