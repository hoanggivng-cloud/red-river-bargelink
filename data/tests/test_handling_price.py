"""Tariff provenance, tax distinctions and fail-closed commercial applicability."""

import copy
import csv
import io
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import handling_price as h


class HandlingPriceTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.data = h.read_json(h.OUT / "facts.json")
        cls.acquisition = h.read_json(h.OUT / "acquisition.json")
        cls.facts = {f["id"]: f for f in cls.data["facts"]}

    def test_local_sources_and_real_utc_are_required(self):
        h.validate_facts(self.data, self.acquisition)
        records = copy.deepcopy(self.acquisition)
        for r in records:
            if r.get("evidence_file", "").endswith("quevo-2024.pdf"):
                r["accessed_at"] = ""
        with self.assertRaisesRegex(ValueError, "UTC"):
            h.validate_facts(self.data, records)

    def test_wrong_value_rejected_even_if_token_exists(self):
        changed = copy.deepcopy(self.data)
        changed["facts"][0]["cells"]["20"]["value"] += 1
        with self.assertRaisesRegex(ValueError, "transcription"):
            h.validate_facts(changed, self.acquisition)

    def test_edited_source_digest_rejected(self):
        changed = copy.deepcopy(self.acquisition)
        changed[0]["sha256"] = "0" * 64
        with self.assertRaisesRegex(ValueError, "bytes changed"):
            h.validate_facts(self.data, changed)

    def test_duplicate_facts_rejected(self):
        changed = copy.deepcopy(self.data)
        changed["facts"].append(changed["facts"][0])
        with self.assertRaisesRegex(ValueError, "Duplicate fact"):
            h.validate_facts(changed, self.acquisition)

    def test_fuel_thresholds_and_no_extrapolation(self):
        for price, tier in [
            (25000, "HF1"),
            (25001, "HF2"),
            (26340, "HF2"),
            (30000, "HF2"),
            (30001, "HF3"),
            (60000, "HF8"),
        ]:
            self.assertEqual(h.fuel_tier(self.facts, price), tier)
        for unsupported in [60001, -1, 26340.5]:
            with self.assertRaises(ValueError):
                h.fuel_tier(self.facts, unsupported)

    def test_surcharge_excludes_vat_while_base_includes(self):
        rows = h.build_fee_rows(self.data)
        for r in rows:
            if r["event"] == "FUEL_SURCHARGE_YARD_TRUCK":
                self.assertEqual(r["vat_basis"], "EXCLUSIVE")
                self.assertEqual(r["vat_percent"], "UNVERIFIED")
                self.assertEqual(r["fact_id"], "HF2")
            if r["fact_id"] in {"H_BARGE", "H_TRUCK"}:
                self.assertEqual(r["vat_basis"], "INCLUSIVE")
                self.assertIn(r["vat_percent"], {"8", "10"})

    def test_yard_amendment_supersedes_old_price_only(self):
        rows = h.build_fee_rows(self.data)
        yard = next(
            r for r in rows if r["fact_id"] == "QV_YARD" and r["container_ft"] == 20
        )
        barge = next(
            r for r in rows if r["fact_id"] == "QV_BARGE" and r["container_ft"] == 20
        )
        self.assertEqual(yard["price_vnd"], 760000)
        self.assertEqual(yard["effective_at"], "2025-04-15")
        self.assertEqual(barge["price_vnd"], 470000)
        self.assertEqual(barge["effective_at"], "2024-02-01")

    def test_no_automatic_costs_or_unproven_reverse_direction(self):
        rows = h.build_fee_rows(self.data)
        h.validate_fees(rows, self.data)
        for r in rows:
            self.assertEqual(r["auto_include"], "false")
            self.assertEqual(r["logistics_ready"], "false")
            if r["fact_id"] in {"QV_YARD", "QV_BARGE"}:
                self.assertEqual(r["applicability"], "UNVERIFIED_DIRECTION")
        changed = copy.deepcopy(rows)
        changed[0]["auto_include"] = "true"
        with self.assertRaisesRegex(ValueError, "must not enter model"):
            h.validate_fees(changed, self.data)

    def test_infrastructure_separate_and_not_assumed_discounted(self):
        rows = h.build_fee_rows(self.data)
        infra = [r for r in rows if r["fee_group"] == "PUBLIC_INFRASTRUCTURE"]
        self.assertEqual(len(infra), 2)
        self.assertEqual({r["price_vnd"] for r in infra}, {250000, 500000})
        self.assertTrue(all(r["applicability"] == "UNVERIFIED" for r in infra))

    def test_events_do_not_publish_invented_zero_or_total(self):
        for event in h.event_mapping():
            self.assertEqual(event["amount_vnd"], "")
            self.assertEqual(event["auto_include"], "false")
        self.assertTrue(all(g[2] in {"MISSING", "UNVERIFIED"} for g in h.GAPS))

    def test_registries_have_same_columns_and_unique_links(self):
        result = h.artifacts()
        registry = list(
            csv.DictReader(io.StringIO(result["source_registry.csv"].decode("utf-8")))
        )
        fees = list(csv.DictReader(io.StringIO(result["fees.csv"].decode("utf-8"))))
        old_header = next(
            csv.reader(
                (h.ROOT / "data/source_registry.csv")
                .read_text(encoding="utf-8-sig")
                .splitlines()
            )
        )
        self.assertEqual(list(registry[0]), old_header)
        self.assertEqual(len({r["source_id"] for r in registry}), len(registry))
        ids = {r["source_id"] for r in registry}
        self.assertTrue(all(r["source_id"] in ids for r in fees))

    def test_artifacts_reproduce_without_changing_existing_files(self):
        before = {
            p: h.digest(h.OUT / p) for p in ["fees.csv", "manifest.json", "facts.json"]
        }
        expected = h.artifacts()
        for name, body in expected.items():
            self.assertEqual((h.OUT / name).read_bytes(), body, name)
        self.assertEqual(before, {p: h.digest(h.OUT / p) for p in before})


if __name__ == "__main__":
    unittest.main()
