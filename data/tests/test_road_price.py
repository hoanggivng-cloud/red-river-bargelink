"""Fail-closed tests for unrelated quotes, missing prices and numeric provenance."""

import copy
import csv
import io
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import road_price as r


class RoadPriceTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.observations = r.read_json(r.OUT / "observations.json")
        cls.parsed, cls.sources = r.read_sources(cls.observations)
        cls.refs = r.references(cls.observations, cls.parsed, cls.sources)
        cls.nodes = r.read_csv(r.ROUTING / "nodes.csv")
        cls.routes = r.read_csv(r.ROUTING / "routes.csv")

    def test_all_32_slots_and_exact_research_ids(self):
        rows = r.build_prices(self.nodes, self.routes, self.refs)
        r.validate_prices(rows)
        self.assertEqual(
            len({(p["origin_id"], p["dest_id"], p["container_ft"]) for p in rows}), 32
        )
        self.assertEqual({p["dest_id"] for p in rows}, {"ICD001_GATE", "PORT001_GATE"})
        self.assertTrue(all(p["price_vnd"] == "" for p in rows))

    def test_missing_does_not_turn_into_zero_or_reference(self):
        rows = r.build_prices(self.nodes, self.routes, self.refs)
        for wrong in [0, "0", 1200000, 4674000]:
            changed = copy.deepcopy(rows)
            changed[0]["price_vnd"] = wrong
            with self.assertRaisesRegex(ValueError, "MISSING must remain blank"):
                r.validate_prices(changed)

    def test_distance_changes_cannot_create_or_change_price(self):
        changed = copy.deepcopy(self.routes)
        for route in changed:
            route["distance_km"] = "999999999"
            route["baseline_distance_km"] = "0"
        self.assertEqual(
            r.build_prices(self.nodes, changed, self.refs),
            r.build_prices(self.nodes, self.routes, self.refs),
        )

    def test_generic_hai_phong_quote_is_not_hict_export_quote(self):
        ref = next(x for x in self.refs if x["ref_id"] == "TTL_KCN001_20")
        reasons = r.rejection_reasons(ref, "KCN001", "PORT001_GATE", 20)
        self.assertIn("EXACT_DESTINATION_UNVERIFIED", reasons)
        self.assertIn("EXPORT_DIRECTION_UNVERIFIED", reasons)
        self.assertIn("2026_VALIDITY_UNVERIFIED", reasons)
        self.assertEqual(ref["vat"], "UNVERIFIED")

    def test_ii_c_and_shortened_names_not_exact_origins(self):
        for node in ["KCN005", "KCN007", "KCN008"]:
            ref = next(x for x in self.refs if x["ref_id"] == f"TTL_{node}_20")
            self.assertNotEqual(ref["origin_match"], "EXACT_RESEARCH_POINT")
            self.assertIn(
                "EXACT_ORIGIN_UNVERIFIED",
                r.rejection_reasons(ref, node, "PORT001_GATE", 20),
            )
        self.assertEqual(
            next(n for n in self.nodes if n["node_id"] == "KCN005")["spatial_scope"],
            "YEN_PHONG_II_C_ONLY",
        )

    def test_simulation_never_becomes_an_icd_quote(self):
        ref = next(x for x in self.refs if x["ref_id"] == "HL_SHORT_40")
        self.assertEqual(ref["price_vnd"], 1200000)
        self.assertIn(
            "SIMULATION_NOT_OFFER",
            r.rejection_reasons(ref, "KCN001", "ICD001_GATE", 40),
        )
        self.assertEqual(ref["auto_include"], "false")

    def test_ranges_stay_ranges_without_midpoint(self):
        ref = next(x for x in self.refs if x["ref_id"] == "ANT_BACNINH_20")
        self.assertEqual(
            (ref["price_vnd"], ref["price_min_vnd"], ref["price_max_vnd"]),
            ("", 3900000, 4500000),
        )
        self.assertIn(
            "RANGE_NOT_POINT_PRICE",
            r.rejection_reasons(ref, "KCN001", "PORT001_GATE", 20),
        )
        self.assertEqual(r.money("3,9", "MILLION_VND_DECIMAL_COMMA"), 3900000)
        self.assertEqual(r.money("4,674,000"), 4674000)

    def test_source_tax_and_toll_scope_not_transferred_between_providers(self):
        ttl = next(x for x in self.refs if x["doc_id"] == "TTL")
        ant = next(x for x in self.refs if x["doc_id"] == "ANT")
        direct = next(x for x in self.refs if x["ref_id"] == "HL_DIRECT_40")
        self.assertEqual(ttl["vat"], "UNVERIFIED")
        self.assertEqual(ant["vat"], "EXCLUDED_RATE_UNVERIFIED")
        self.assertEqual(ttl["tolls"], "UNVERIFIED")
        self.assertEqual(direct["tolls"], "INCLUDED_BOT_IN_THIS_EXAMPLE_ONLY")
        self.assertEqual(
            {x["component"] for x in self.refs if x["ref_id"] == "ANT_WAIT"},
            {"SURCHARGE"},
        )

    def test_wrong_paragraph_amount_is_rejected(self):
        changed = copy.deepcopy(self.observations)
        changed["paragraph_prices"][0]["values"][0] += 1
        with self.assertRaisesRegex(ValueError, "Numeric provenance"):
            r.references(changed, self.parsed, self.sources)

    def test_table_header_change_rejected_before_conversion(self):
        changed = copy.deepcopy(self.parsed)
        changed["ANT"].rows[0][1] = "VND/kg"
        with self.assertRaisesRegex(ValueError, "unit no longer"):
            r.references(self.observations, changed, self.sources)

    def test_visible_parser_skips_scripts_and_keeps_cells(self):
        parser = r.SourceHTML()
        parser.feed(
            "<style>bad</style><script>999999</script><table><tr><td>A&nbsp;B</td><td>4,674,000</td></tr></table>"
        )
        self.assertEqual(parser.rows, [["A B", "4,674,000"]])
        self.assertNotIn("999999", parser.text)

    def test_reproduces_and_preserves_old_datasets(self):
        before = r.digest(r.OUT / "prices.csv")
        for name, body in r.artifacts().items():
            self.assertEqual((r.OUT / name).read_bytes(), body, name)
        self.assertEqual(before, r.digest(r.OUT / "prices.csv"))
        self.assertGreater(r.verify_protected(), 200)
        refs = list(
            csv.DictReader(
                io.StringIO(
                    (r.OUT / "reference_prices.csv").read_text(encoding="utf-8")
                )
            )
        )
        self.assertEqual(len(refs), 24)


if __name__ == "__main__":
    unittest.main()
