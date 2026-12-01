"""Expiry, equipment, direction, tax/currency and cost-boundary guards."""

import copy
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import barge_price as b


class BargePriceTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.facts = b.read_json(b.OUT / "facts.json")
        cls.src, cls.texts = b.sources(cls.facts)
        cls.rows = b.tariff_rows(cls.facts, cls.src, cls.texts)
        cls.scenarios = b.scenario_candidates(
            cls.rows, cls.facts["as_of_local"], cls.facts["selected_document"]
        )

    def test_expiry_inclusive_boundaries_and_future(self):
        for at, expected in [
            ("2026-04-30", "FUTURE_REFERENCE"),
            ("2026-05-01", "WITHIN_PUBLISHED_VALIDITY"),
            ("2026-06-30", "WITHIN_PUBLISHED_VALIDITY"),
            ("2026-07-01", "HISTORICAL_REFERENCE"),
        ]:
            self.assertEqual(
                b.temporal_status(at, "2026-05-01", "2026-06-30"), expected
            )

    def test_old_document_never_becomes_current_quote(self):
        old = [r for r in self.rows if r["doc_id"] == "MSC_EXPORT_MAY"]
        self.assertEqual(len(old), 2)
        self.assertTrue(
            all(r["temporal_status"] == "HISTORICAL_REFERENCE" for r in old)
        )
        changed = copy.deepcopy(self.rows)
        changed[0]["temporal_status"] = "WITHIN_PUBLISHED_VALIDITY"
        with self.assertRaisesRegex(ValueError, "Expired tariff"):
            b.validate(changed, self.scenarios, self.facts)

    def test_august_link_extends_window_without_changing_fee(self):
        current = [r for r in self.rows if r["doc_id"] == "MSC_EXPORT_AUG"]
        self.assertEqual({r["price_usd"] for r in current}, {70, 100})
        self.assertTrue(all(r["effective_until"] == "2026-12-31" for r in current))
        self.assertEqual(
            {r["tariff_id"] for r in self.scenarios}, {r["tariff_id"] for r in current}
        )

    def test_no_future_use_after_december(self):
        self.assertEqual(
            b.scenario_candidates(self.rows, "2027-01-01", "MSC_EXPORT_AUG"), []
        )
        self.assertEqual(
            len(b.scenario_candidates(self.rows, "2026-12-31", "MSC_EXPORT_AUG")), 2
        )

    def test_invented_validity_not_supported_by_source_is_rejected(self):
        changed = copy.deepcopy(self.facts)
        changed["documents"][1]["effective_until"] = "2027-12-31"
        with self.assertRaisesRegex(ValueError, "Validity date/source"):
            b.sources(changed)

    def test_changed_numeric_quote_is_rejected(self):
        changed = copy.deepcopy(self.facts)
        changed["equipment"][0]["value_usd"] = 71
        with self.assertRaisesRegex(ValueError, "Numeric/equipment"):
            b.tariff_rows(changed, self.src, self.texts)

    def test_export_laden_dry_not_import_or_wrong_equipment(self):
        for row in self.rows:
            self.assertEqual(row["direction"], "EXPORT_ICD_TO_POL")
            self.assertEqual(row["cargo"], "LADEN_DRY")
            self.assertIn(row["container_type"], {"DV", "DV/HC"})
            self.assertEqual(row["dest_node_id"], "PORT001_BERTH")
        changed = copy.deepcopy(self.rows)
        changed[0]["direction"] = "IMPORT"
        with self.assertRaisesRegex(ValueError, "Wrong route/cargo"):
            b.validate(changed, self.scenarios, self.facts)

    def test_no_fabricated_exchange_rate_or_vat_percentage(self):
        for field, value in [("price_vnd", 1800000), ("vat_percent", 8)]:
            changed = copy.deepcopy(self.rows)
            changed[0][field] = value
            with self.assertRaisesRegex(ValueError, "Invented FX or tax"):
                b.validate(changed, self.scenarios, self.facts)

    def test_container_tariff_is_not_charter_cost_or_teu_rate(self):
        self.assertTrue(all(s["unit"] == "USD/container" for s in self.scenarios))
        self.assertEqual(
            next(s for s in self.scenarios if s["container_ft"] == 40)[
                "candidate_value_usd"
            ],
            100,
        )
        changed = copy.deepcopy(self.scenarios)
        changed[0]["charter_fixed_cost_vnd"] = 0
        with self.assertRaisesRegex(ValueError, "Fabricated conversion/charter"):
            b.validate(self.rows, changed, self.facts)

    def test_bundle_and_schedule_must_remain_unverified(self):
        b.validate(self.rows, self.scenarios, self.facts)
        for field in [
            "handling_inclusion",
            "thc_inclusion",
            "operational_schedule_status",
        ]:
            changed = copy.deepcopy(self.rows)
            changed[0][field] = "INCLUDED_OR_CONFIRMED"
            with self.assertRaisesRegex(ValueError, "Invented bundle or schedule"):
                b.validate(changed, self.scenarios, self.facts)

    def test_failed_web_read_and_fake_original_hash_rejected(self):
        failed = b.read_json(b.OUT / "evidence/msc-local-web.json")
        self.assertNotIn("accessed_at", failed)
        with self.assertRaises(ValueError):
            b.extract_text(failed)
        self.assertTrue(all(s["original_pdf_sha256"] == "" for s in self.src.values()))

    def test_artifacts_and_old_dataset_integrity(self):
        for name, body in b.artifacts().items():
            self.assertEqual((b.OUT / name).read_bytes(), body, name)
        self.assertGreater(b.verify_protected(), 250)


if __name__ == "__main__":
    unittest.main()
