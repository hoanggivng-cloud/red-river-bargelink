"""Tests for the TV2-DATA-20A emission package: units, provenance, labels, formulas, F5 mapping, reproducibility.

    python -I data/research/emission-factors-v1-2026-12-08/test_emission_parameters.py

Run from the repository root. No network. The test vectors are arithmetic checks, not data.
"""
from __future__ import annotations

import csv
import importlib.util
import json
import re
import shutil
import subprocess
import tempfile
import unittest
from decimal import Decimal
from fractions import Fraction
from pathlib import Path

HERE = Path(__file__).resolve().parent
_spec = importlib.util.spec_from_file_location("build_emission_parameters", HERE / "build_emission_parameters.py")
B = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(B)  # type: ignore[union-attr]

ROOT = B.ROOT


def read_csv(p: Path) -> list[dict]:
    with p.open(encoding="utf-8", newline="") as fh:
        return list(csv.DictReader(fh))


PARAMS = read_csv(B.OUT_PARAMS)
BOUNDS = read_csv(B.OUT_BOUNDARIES)
MAPPING = read_csv(B.OUT_MAPPING)
CONTRACT = json.loads(B.OUT_CONTRACT.read_text(encoding="utf-8"))
MANIFEST = json.loads(B.OUT_MANIFEST.read_text(encoding="utf-8"))
REGISTER = read_csv(B.REGISTER)
REG = {r["evidence_id"]: r for r in REGISTER}
P = {r["parameter_id"]: r for r in PARAMS}


class SchemaAndIds(unittest.TestCase):
    def test_columns(self):
        self.assertEqual(list(PARAMS[0].keys()), B.FIELDS)
        self.assertEqual(list(BOUNDS[0].keys()), B.BOUNDARY_FIELDS)
        self.assertEqual(list(MAPPING[0].keys()), B.MAPPING_FIELDS)

    def test_unique_and_well_formed_ids(self):
        ids = [r["parameter_id"] for r in PARAMS]
        self.assertEqual(len(ids), len(set(ids)))
        for i in ids:
            self.assertRegex(i, r"^EM20\.[A-Z0-9_.]+$")
        bids = [r["boundary_id"] for r in BOUNDS]
        self.assertEqual(len(bids), len(set(bids)))
        self.assertEqual(len({r["f5_path"] for r in MAPPING}), len(MAPPING))
        self.assertEqual(len(REG), len(REGISTER))

    def test_enumerations(self):
        for r in PARAMS:
            self.assertIn(r["row_kind"], B.ROW_KINDS, r["parameter_id"])
            self.assertIn(r["data_status"], B.DATA_STATUSES, r["parameter_id"])
            self.assertIn(r["tv1_use"], B.TV1_USES, r["parameter_id"])
            self.assertIn(r["unit"], B.ALLOWED_UNITS, r["parameter_id"])

    def test_no_synthetic_value_in_the_parameter_table(self):
        # BASE synthetic coefficients live only in the contract/manifest inventory, never as a parameter row
        self.assertFalse([r for r in PARAMS if r["data_status"] == "SYNTHETIC"])
        for r in PARAMS:
            for v in B.SYNTHETIC_BASE.values():
                if r["row_kind"] in ("SOURCE_FACT", "DERIVED_ESTIMATE") and r["unit"] == "g CO2e/t-km":
                    self.assertNotEqual(Decimal(r["emission_factor"]), Decimal(v))


class UnitsAndNumbers(unittest.TestCase):
    def test_numbers_are_nonnegative_decimals_with_a_unit(self):
        for r in PARAMS:
            for col in ("emission_factor", "wtt_component", "ttw_component"):
                if r[col]:
                    self.assertRegex(r[col], r"^[0-9]+(\.[0-9]+)?$", f"{r['parameter_id']}.{col}")
                    self.assertGreaterEqual(Decimal(r[col]), 0)
            if r["emission_factor"]:
                self.assertTrue(r["unit"] and r["unit"] != "rule", r["parameter_id"])

    def test_unit_matches_quantity_family(self):
        for r in PARAMS:
            u, pid = r["unit"], r["parameter_id"]
            if r["transport_mode"] in ("ROAD", "BARGE") and ".GLEC33." in pid and pid.endswith(".WTW"):
                self.assertEqual(u, "g CO2e/t-km", pid)
            if r["transport_mode"] == "HANDLING" and r["emission_factor"]:
                self.assertEqual(u, "kg CO2e/container", pid)
            if r["scope_basis"] == "TTW_CO2_ONLY":
                self.assertTrue(u.startswith("kg CO2/") or u.startswith("g CO2/"), pid)  # never labelled CO2e

    def test_wtw_label_only_for_co2e_rows(self):
        for r in PARAMS:
            if r["scope_basis"] == "WTW" and r["unit"] in ("g CO2e/t-km", "kg CO2e/kg"):
                if r["wtt_component"] and r["ttw_component"]:
                    diff = abs(Decimal(r["wtt_component"]) + Decimal(r["ttw_component"]) - Decimal(r["emission_factor"]))
                    # the GLEC table prints rounded components; 123 vs 29+95 differs by 1 (documented), derived rows by 1.22
                    self.assertLessEqual(diff, Decimal("1.5"), r["parameter_id"])

    def test_ttw_only_rows_are_never_mixed_with_wtw(self):
        for r in PARAMS:
            if r["scope_basis"] == "TTW_CO2_ONLY":
                self.assertIn(r["tv1_use"], ("REFERENCE_ONLY", "CROSS_CHECK_ONLY"), r["parameter_id"])
                self.assertNotEqual(r["data_status"], "ESTIMATED")

    def test_derived_rows_are_recomputed(self):
        uplift = Decimal(1) + Decimal(REG["EV20A_GLEC_ASIA_UPLIFT_HEAVY"]["original_value"]) / 100
        self.assertEqual(uplift, Decimal("1.22"))
        self.assertEqual(Decimal(P["EM20.ROAD.GLEC33.ASIA_UPLIFT_HEAVY"]["emission_factor"]), uplift)
        for tag, base in (("ARTIC_34_40T_CONTAINER", "EM20.ROAD.GLEC33.EUSA.ARTIC_34_40T_CONTAINER.WTW"),
                          ("ARTIC_UP_TO_34T_CONTAINER", "EM20.ROAD.GLEC33.EUSA.ARTIC_UP_TO_34T_CONTAINER.WTW")):
            d, s = P[f"EM20.ROAD.ASIA_DERIVED.{tag}.WTW"], P[base]
            self.assertEqual(Decimal(d["emission_factor"]), Decimal(s["emission_factor"]) * uplift)
            self.assertEqual(Decimal(d["wtt_component"]), Decimal(s["wtt_component"]) * uplift)
            self.assertEqual(Decimal(d["ttw_component"]), Decimal(s["ttw_component"]) * uplift)
            self.assertEqual(d["row_kind"], "DERIVED_ESTIMATE")
            self.assertEqual(d["data_status"], "ESTIMATED")
            self.assertEqual(d["approval_status"], "PENDING_APPROVAL")
        self.assertEqual(P["EM20.ROAD.ASIA_DERIVED.ARTIC_34_40T_CONTAINER.WTW"]["emission_factor"], "123.22")

    def test_source_facts_equal_the_register_value(self):
        for pid, key, field in (
                ("EM20.ROAD.GLEC33.EUSA.ARTIC_34_40T_CONTAINER.WTW", "EV20A_GLEC_ROAD_ARTIC_34_40T_CONTAINER", "WTW"),
                ("EM20.ROAD.GLEC33.EUSA.ARTIC_UP_TO_34T_CONTAINER.WTW", "EV20A_GLEC_ROAD_ARTIC_UP_TO_34T_CONTAINER", "WTW"),
                ("EM20.BARGE.GLEC33.CONTAINER_VESSEL_110M.WTW", "EV20A_GLEC_IWW_CONTAINER_110M", "WTW"),
                ("EM20.BARGE.GLEC33.CONTAINER_VESSEL_135M.WTW", "EV20A_GLEC_IWW_CONTAINER_135M", "WTW")):
            nums = B.numbers(REG[key]["original_value"])
            self.assertEqual(Decimal(P[pid]["emission_factor"]), nums[field], pid)
            self.assertEqual(Decimal(P[pid]["wtt_component"]), nums["WTT"], pid)
            self.assertEqual(Decimal(P[pid]["ttw_component"]), nums["TTW"], pid)
        self.assertEqual(P["EM20.HANDLING.GLEC33.INTERMODAL_TERMINAL.AMBIENT"]["emission_factor"], "18.2")
        self.assertIn("ambient 18.2", REG["EV20A_GLEC_HUB_INTERMODAL_DEFAULT"]["original_value"])
        self.assertEqual(P["EM20.ROAD.VN.MONRE.DIESEL.CO2_TTW"]["emission_factor"], "74100")
        self.assertEqual(P["EM20.BARGE.VN.MONRE.DIESEL.CO2_TTW"]["emission_factor"], "74100")
        self.assertIn("4.19 kg CO2e/kg", REG["EV20A_GLEC_FUEL_DIESEL_EU"]["original_value"])
        self.assertIn("4.01 kg CO2e/kg", REG["EV20A_GLEC_FUEL_MDO_MGO"]["original_value"])

    def test_hub_value_is_not_split(self):
        hub = [r for r in PARAMS if r["transport_mode"] == "HANDLING" and r["emission_factor"]]
        self.assertEqual([r["parameter_id"] for r in hub], ["EM20.HANDLING.GLEC33.INTERMODAL_TERMINAL.AMBIENT"])
        self.assertIn("OPERATION_SPLIT", " ".join(r["parameter_id"] for r in PARAMS))
        self.assertEqual(P["EM20.HANDLING.INPUT.OPERATION_SPLIT"]["data_status"], "MISSING")


class ProvenanceAndLabels(unittest.TestCase):
    def test_register_rows_reverify_from_archived_bytes(self):
        for r in REGISTER:
            B.verify_register_row(r)

    def test_mutated_register_row_is_rejected(self):
        victim = next(r for r in REGISTER if r["quote_check"].startswith("PASS_TEXT_SIDECAR"))
        broken = dict(victim, quote=victim["quote"] + " XYZ-NOT-IN-THE-SOURCE")
        with self.assertRaises(SystemExit):
            B.verify_register_row(broken)
        wrong_hash = dict(victim, evidence_sha256="0" * 64)
        with self.assertRaises(SystemExit):
            B.verify_register_row(wrong_hash)

    def test_real_verified_policy_cannot_be_forged(self):
        victim = next(r for r in REGISTER if r["data_status"] == "REAL_VERIFIED")
        for changes in ({"source_type": "SECONDARY_BLOG"}, {"retrieval_method": "EXTRACT_ONLY"},
                        {"quote_check": "PASS_AT_ACCESS_NOT_REPRODUCIBLE_FROM_REPO"}, {"evidence_file": ""}):
            with self.assertRaises(SystemExit, msg=str(changes)):
                B.verify_register_row(dict(victim, **changes))

    def test_every_numeric_row_has_provenance(self):
        for r in PARAMS:
            if r["row_kind"] in ("SOURCE_FACT", "DERIVED_ESTIMATE", "METHOD_RULE"):
                e = REG.get(r["source_id"])
                self.assertIsNotNone(e, r["parameter_id"])
                self.assertEqual(r["source_url"], e["source_url"], r["parameter_id"])
                self.assertEqual(r["accessed_at"], e["accessed_at"], r["parameter_id"])
                self.assertEqual(r["publication_date"], e["publication_date"], r["parameter_id"])
                self.assertTrue(r["source_url"].startswith("https://"), r["parameter_id"])
                self.assertRegex(r["accessed_at"], r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$", r["parameter_id"])
                self.assertTrue(r["methodology"] and r["boundary"] or r["row_kind"] == "METHOD_RULE", r["parameter_id"])
                self.assertTrue(r["limitations"], r["parameter_id"])
                for rel_id in filter(None, r["related_evidence"].split(";")):
                    self.assertIn(rel_id, REG)

    def test_labels_agree_with_the_register(self):
        for r in PARAMS:
            e = REG.get(r["source_id"])
            if r["data_status"] == "REAL_VERIFIED":
                self.assertEqual(e["data_status"], "REAL_VERIFIED", r["parameter_id"])
                self.assertIn(e["source_type"], B.PRIMARY_TYPES, r["parameter_id"])
                self.assertEqual(e["retrieval_method"], "HTTP_200_ORIGINAL_BYTES", r["parameter_id"])
                self.assertTrue(e["evidence_file"], r["parameter_id"])
            if r["data_status"] == "REAL_UNVERIFIED":
                self.assertNotEqual(e["data_status"], "REAL_VERIFIED", r["parameter_id"])
            if r["row_kind"] == "DERIVED_ESTIMATE":
                self.assertEqual(r["data_status"], "ESTIMATED")
                self.assertTrue(r["assumptions"], r["parameter_id"])
        self.assertEqual(REG["EV20A_ISO14083_SCOPE_PREVIEW"]["data_status"], "REAL_UNVERIFIED")
        self.assertEqual(P["EM20.ROAD.VN.WB2019.FLEET_AVG.CO2_TTW"]["data_status"], "REAL_UNVERIFIED")
        self.assertNotIn("REAL_VERIFIED", [r["data_status"] for r in PARAMS if r["row_kind"] in ("DERIVED_ESTIMATE", "MISSING_INPUT", "NOT_ESTABLISHED")])

    def test_no_value_without_stated_assumption_or_limitation(self):
        for r in PARAMS:
            if r["row_kind"] in ("SOURCE_FACT", "DERIVED_ESTIMATE"):
                self.assertTrue(r["limitations"].strip(), r["parameter_id"])
            if r["data_status"] == "ESTIMATED":
                self.assertTrue(r["assumptions"].strip(), r["parameter_id"])

    def test_missing_rows_carry_no_number(self):
        missing = [r for r in PARAMS if r["data_status"] == "MISSING"]
        self.assertGreaterEqual(len(missing), 10)
        for r in missing:
            self.assertEqual((r["emission_factor"], r["wtt_component"], r["ttw_component"]), ("", "", ""), r["parameter_id"])
            self.assertEqual(r["tv1_use"], "BLOCKED_MISSING", r["parameter_id"])
        for key in ("VESSEL_CLASS", "FUEL_PER_SAILING", "FIXED_VS_MARGINAL_SPLIT", "DISTANCE_ICD_HICT_KM", "ACTUAL_TEU_PER_SAILING"):
            self.assertEqual(P[f"EM20.BARGE.INPUT.{key}"]["data_status"], "MISSING")
        self.assertEqual(P["EM20.MASS.INPUT.LOT_NET_CARGO_MASS"]["data_status"], "MISSING")

    def test_seasonal_effects_are_not_established(self):
        season = [r for r in PARAMS if ".SEASON." in r["parameter_id"]]
        self.assertEqual(len(season), 5)
        for r in season:
            self.assertEqual(r["row_kind"], "NOT_ESTABLISHED")
            self.assertEqual(r["emission_factor"], "")
            self.assertNotIn("multiplier", r["unit"])
        # no row anywhere claims that the flood season raises or lowers CO2e
        text = " ".join(r["assumptions"] + " " + r["limitations"] for r in season).lower()
        self.assertIn("no assumption is made", text)

    def test_distance_rows_point_not_copy(self):
        for pid in ("EM20.DISTANCE.EXISTING.ROAD_KCN_TO_TC_HICT_GATE", "EM20.DISTANCE.EXISTING.ROAD_KCN_TO_ICD_GATE"):
            self.assertEqual(P[pid]["emission_factor"], "")
            self.assertEqual(P[pid]["row_kind"], "EXISTING_DATA_POINTER")
        waterway = read_csv(B.WATERWAY)
        icd_port = [w for w in waterway if "ICD001_BERTH_PORT001_BERTH" in " ".join(w.values())]
        self.assertTrue(icd_port)
        for w in icd_port:  # the barge distance is still missing in the repo: if it appears, this package must be revised
            self.assertFalse(any(v.strip() for k, v in w.items() if "distance" in k.lower() and "km" in k.lower() and "status" not in k.lower()),
                             "waterway distance now filled: revisit EM20.BARGE.INPUT.DISTANCE_ICD_HICT_KM")

    def test_no_private_data_in_the_package(self):
        for p in HERE.glob("*"):
            if p.is_file() and p.suffix in (".csv", ".json", ".py", ".md"):
                text = p.read_text(encoding="utf-8")
                self.assertNotRegex(text, r"[\w.+-]+@(gmail|outlook|yahoo)\.com", p.name)


class Formulas(unittest.TestCase):
    def test_unit_conversion(self):
        self.assertEqual(B.road_lot_kg(10, 100, 100), Fraction(100))  # 10 t * 100 km * 100 g/t-km = 100 kg
        self.assertEqual(B.road_lot_kg(0, 100, 100), 0)

    def test_road_vs_barge_vector_and_cancelling_hub(self):
        road = B.road_lot_kg(10, 100, 100, boxes=1, hub_p_kg=5)
        barge = B.barge_lot_mode_a(10, 10, 100, 100, 20, boxes=1, hub_i_kg=15, hub_p_kg=5)
        self.assertEqual((road, barge), (Fraction(105), Fraction(10 * (10 * 100 + 100 * 20) // 1000 + 20)))
        # the common TC-HICT hub cancels in the comparison
        no_hp_road = B.road_lot_kg(10, 100, 100, boxes=1, hub_p_kg=0)
        no_hp_barge = B.barge_lot_mode_a(10, 10, 100, 100, 20, boxes=1, hub_i_kg=15, hub_p_kg=0)
        self.assertEqual(road - barge, no_hp_road - no_hp_barge)
        # the contract's closed-form condition agrees: M*((dF-dR)*eT + dB*eB)/1000 + n*hI
        cond = Fraction(10) * ((10 - 100) * 100 + 100 * 20) / 1000 + 1 * 15
        self.assertEqual(cond, barge - road)

    def test_barge_not_assumed_cheaper(self):
        # same intensities, but barge route much longer than road and a heavy ICD hub: barge emits more
        road = B.road_lot_kg(10, 40, 100)
        barge = B.barge_lot_mode_a(10, 30, 120, 100, 25, boxes=1, hub_i_kg=18, hub_p_kg=0)
        self.assertGreater(barge, road)

    def test_linearity_in_mass_and_distance(self):
        for k in (2, 3, 7):
            self.assertEqual(B.road_lot_kg(10 * k, 100, 100), k * B.road_lot_kg(10, 100, 100))
            self.assertEqual(B.road_lot_kg(10, 100 * k, 100), k * B.road_lot_kg(10, 100, 100))
        a, b = B.barge_lot_mode_a(5, 10, 100, 100, 20), B.barge_lot_mode_a(7, 10, 100, 100, 20)
        self.assertEqual(B.barge_lot_mode_a(12, 10, 100, 100, 20), a + b)  # additive over lots

    def test_trip_modes_and_allocation(self):
        total = B.trip_physical_kg(1000, 4)
        self.assertEqual(total, 4000)
        self.assertEqual(B.trip_linear_kg(3200, 20, 40), total)  # F + k*T reproduces the measured physical total at T=40
        self.assertEqual(B.trip_linear_kg(3200, 20, 40, opened=False), 0)  # closed trip emits nothing
        self.assertEqual(B.trip_linear_kg(3200, 20, 0, opened=True), 3200)  # opened and empty still pays the fixed part
        # allocation by TEU adds up to the total and is not a constant coefficient
        parts = [B.allocated_share_kg(total, t, 40) for t in (10, 30)]
        self.assertEqual(sum(parts), total)
        alone = B.allocated_share_kg(B.trip_linear_kg(3200, 20, 10), 10, 10)
        shared = B.allocated_share_kg(B.trip_linear_kg(3200, 20, 40), 10, 40)
        self.assertNotEqual(alone, shared)  # same lot, different share: depends on the other lots, so not a MILP coefficient

    def test_contract_vectors_match_the_functions(self):
        vec = {v["id"]: v for v in CONTRACT["test_vectors"]}
        self.assertEqual(vec, {v["id"]: v for v in B.test_vectors()})
        for v in vec.values():
            self.assertEqual(v["label"], "SYNTHETIC_TEST_VECTOR")
        self.assertEqual(Fraction(vec["TV-MODE-B-IDENTITY"]["expected_physical_kgco2e"]),
                         Fraction(vec["TV-MODE-B-IDENTITY"]["expected_fixed_plus_marginal_kgco2e"]))

    def test_no_double_count_rule_is_stated(self):
        c = CONTRACT
        self.assertIn("exactly one mode", c["modes"]["rule"])
        self.assertIn("never add", c["four_quantities"]["no_double_count"])
        self.assertIn("NOT a MILP coefficient", c["formulas"]["allocated_share_reporting_only"])
        self.assertIn("exactly 0", c["closed_trip"])
        self.assertFalse(c["approved"])
        self.assertEqual(c["status"], "PROPOSED_PENDING_TV1_TV5_APPROVAL")
        for key in ("road_lot", "barge_lot_mode_a", "trip_physical_mode_b", "trip_linear_mode_b", "plan_total", "barge_beats_road"):
            self.assertIn(key, c["formulas"])


class BoundariesAndF5(unittest.TestCase):
    def test_boundary_parameters_exist_and_hub_is_common(self):
        for b in BOUNDS:
            for pid in filter(None, b["parameter_ids"].split(";")):
                self.assertIn(pid, P, b["boundary_id"])
            self.assertEqual(b["approval_status"], "PENDING_APPROVAL")
        status = {b["boundary_id"]: b["proposed_status"] for b in BOUNDS}
        self.assertEqual(status["B.ROAD.02"], status["B.BARGE.04"])  # TC-HICT handling treated alike in both options
        self.assertTrue(status["B.ROAD.02"].endswith("COMMON_TO_BOTH_OPTIONS"))
        self.assertEqual(status["B.BARGE.08"], "ZERO_EMISSION")
        self.assertIn("replaces", next(b for b in BOUNDS if b["boundary_id"] == "B.BARGE.05")["double_count_guard"])

    def test_every_option_has_transport_and_handling(self):
        for option in ("ROAD", "BARGE"):
            statuses = [b["proposed_status"] for b in BOUNDS if b["option"] == option]
            self.assertTrue(any(s.startswith("INCLUDED") for s in statuses), option)
            self.assertTrue(any(s.startswith("EXCLUDED") for s in statuses), option)

    def test_f5_fields_exist_in_the_schema(self):
        schema = json.loads(B.F5_SCHEMA.read_text(encoding="utf-8"))["$defs"]
        self.assertIn("truck_kgco2e", schema["Shipment"]["properties"])
        self.assertIn("kgco2e", schema["Pair"]["properties"])
        self.assertIn("emission_cap_kgco2e", schema["ToyInput"]["properties"])
        for name in ("Shipment", "Pair", "ToyInput"):
            for k, v in schema[name]["properties"].items():
                if "co2" in k:
                    self.assertEqual(v["type"], "integer", k)  # whole kgCO2e, never per-container values twice
        self.assertEqual({r["f5_path"] for r in MAPPING if r["representable_now"].startswith("YES")},
                         {"model.shipments[].truck_kgco2e", "model.pairs[].kgco2e"})

    def test_f5_trip_object_still_has_no_emission_field(self):
        # if this fails, F5 gained a trip-level emission field: update f5_field_mapping.csv, the contract and the README
        schema = json.loads(B.F5_SCHEMA.read_text(encoding="utf-8"))["$defs"]
        trip_fields = list(schema["Trip"]["properties"])
        self.assertFalse([k for k in trip_fields if "co2" in k or "emission" in k], trip_fields)
        self.assertEqual(next(r for r in MAPPING if "trips" in r["f5_path"])["representable_now"], "NO")

    def test_existing_synthetic_inventory_is_untouched(self):
        inv = B.existing_inventory()
        self.assertEqual(MANIFEST["existing_data"], inv)
        self.assertEqual(inv["base_data_status"], "synthetic")
        self.assertEqual(inv["emission_cap_kgco2e"], B.SYNTHETIC_BASE["emission_cap_kgco2e"])
        base = json.loads((B.BASE_RUN / "f5_input.json").read_text(encoding="utf-8"))["model"]
        per_box = {(s["n20"], s["n40"]): s["truck_kgco2e"] for s in base["shipments"]}
        self.assertEqual(per_box[(1, 0)], B.SYNTHETIC_BASE["truck_kgco2e_per_20ft"])
        self.assertEqual(per_box[(0, 1)], B.SYNTHETIC_BASE["truck_kgco2e_per_40ft"])
        self.assertEqual(inv["trip_level_emission_fields"], [])
        self.assertEqual(inv["source_registry_emission_rows"], 0)

    def test_protected_paths_are_unchanged(self):
        git = shutil.which("git")
        if not git:
            self.skipTest("git not available")
        protected = ["data/research/research-dataset-v1-2026-11-24", "services", "apps", "data/processed", "data/source_registry.csv",
                     "AGENTS.md", "docs"]
        out = subprocess.run([git, "-C", str(ROOT), "status", "--porcelain", "--", *protected], capture_output=True, text=True)
        if out.returncode != 0:
            self.skipTest("not a git work tree")
        self.assertEqual(out.stdout.strip(), "", "protected paths changed")

    def test_manifest_inputs_match_disk(self):
        for rel, sha in MANIFEST["inputs_sha256"].items():
            self.assertEqual(B.sha256_file(ROOT / rel), sha, rel)
        base_files = [k for k in MANIFEST["inputs_sha256"] if "base-control-approved" in k]
        self.assertEqual(len(base_files), 3)
        self.assertFalse(MANIFEST["approved"])
        self.assertFalse(MANIFEST["activated_on_backend"])
        self.assertFalse(MANIFEST["logistics_ready"])


class Reproducibility(unittest.TestCase):
    def test_outputs_on_disk_equal_recomputation(self):
        outputs, rows, reg = B.build_outputs()
        for path, data in outputs.items():
            self.assertEqual(path.read_bytes(), data, path.name)
        outputs2, _, _ = B.build_outputs()
        self.assertEqual(outputs, outputs2)

    def test_check_mode_passes_and_writes_nothing(self):
        before = {p: p.stat().st_mtime_ns for p in (B.OUT_PARAMS, B.OUT_CONTRACT, B.OUT_MANIFEST)}
        self.assertEqual(B.main(["--check"]), 0)
        self.assertEqual(before, {p: p.stat().st_mtime_ns for p in before})

    def test_files_use_lf_and_no_trailing_whitespace(self):
        for p in HERE.glob("*"):
            if p.is_file() and p.suffix in (".csv", ".json", ".py", ".md"):
                raw = p.read_bytes()
                self.assertNotIn(b"\r", raw, p.name)
                self.assertTrue(raw.endswith(b"\n"), p.name)
                if p.suffix in (".py", ".md"):
                    self.assertFalse(re.search(rb"[ \t]+\n", raw), p.name)

    def test_register_rejects_a_duplicate_evidence_id(self):
        with tempfile.TemporaryDirectory() as tmp:
            dst = Path(tmp) / B.REGISTER.relative_to(ROOT)
            dst.parent.mkdir(parents=True)
            lines = B.REGISTER.read_text(encoding="utf-8").splitlines(keepends=True)
            dst.write_text("".join(lines + [lines[1]]), encoding="utf-8", newline="")
            with self.assertRaises(SystemExit) as ctx:
                B.load_register(Path(tmp))
            self.assertIn("duplicate", str(ctx.exception))

    def test_register_rejects_changed_columns(self):
        with tempfile.TemporaryDirectory() as tmp:
            dst = Path(tmp) / B.REGISTER.relative_to(ROOT)
            dst.parent.mkdir(parents=True)
            dst.write_text(B.REGISTER.read_text(encoding="utf-8").replace("evidence_id", "evidence_key", 1), encoding="utf-8", newline="")
            with self.assertRaises(SystemExit):
                B.load_register(Path(tmp))


class LocalOnlyEvidenceAndV2Mapping(unittest.TestCase):
    """DATA-20F: the World Bank 2019 PDF is not redistributed; mapping D1-D4 against HTTP v1/v2."""

    def test_local_only_rows_are_cross_check_only_and_pinned(self):
        rows = [r for r in REGISTER if r["evidence_file"] in B.LOCAL_ONLY_EVIDENCE]
        self.assertEqual(sorted(r["evidence_id"] for r in rows), ["EV20A_GLEC_V33_PUBLISHED", "EV20A_WB_VN_ROAD_143"])
        for r in rows:
            if r["evidence_id"] in B.LOCAL_ONLY_VERIFIED_ROWS:
                self.assertEqual(r["use_decision"], B.LOCAL_ONLY_VERIFIED_ROWS[r["evidence_id"]])
            else:
                self.assertNotEqual(r["data_status"], "REAL_VERIFIED")
                self.assertEqual(r["use_decision"], "CROSS_CHECK_ONLY")
            self.assertTrue(all(r[k] for k in ("source_url", "accessed_at", "evidence_sha256", "quote")))
        files = MANIFEST["local_only_evidence"]["files"]
        self.assertEqual(set(files), B.LOCAL_ONLY_EVIDENCE)
        self.assertFalse(set(files) & set(MANIFEST["inputs_sha256"]))
        for r in rows:
            self.assertEqual(files[r["evidence_file"]]["sha256"], r["evidence_sha256"])
            if r["text_sidecar"]:
                self.assertEqual(files[r["text_sidecar"]]["sha256"], r["text_sidecar_sha256"])
        for f, m in files.items():
            self.assertTrue(all(m.get(k) for k in B.LOCAL_ONLY_META_KEYS), f)
            self.assertTrue(m["source_url"].startswith("https://"), f)
            self.assertTrue(m["reason"].startswith(B.LOCAL_ONLY_REASON), f)

    def _wb(self):
        return REG["EV20A_WB_VN_ROAD_143"]

    def test_clean_clone_without_local_files_still_verifies(self):
        row = self._wb()
        with tempfile.TemporaryDirectory() as tmp:
            B.verify_register_row(row, Path(tmp))  # absent locally: accepted, hash stays pinned in the register
            for f in (row["evidence_file"], row["text_sidecar"]):
                dst = Path(tmp) / f
                dst.parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(ROOT / f, dst) if (ROOT / f).exists() else dst.write_bytes(b"not the archived bytes")
            if (ROOT / row["evidence_file"]).exists():
                B.verify_register_row(row, Path(tmp))  # present: re-hashed and quote re-checked
            (Path(tmp) / row["text_sidecar"]).write_bytes(b"tampered")
            with self.assertRaises(SystemExit):
                B.verify_register_row(row, Path(tmp))
            (Path(tmp) / row["text_sidecar"]).unlink()
            with self.assertRaises(SystemExit):  # one of the two present: refused
                B.verify_register_row(row, Path(tmp))

    def test_local_only_cannot_cover_verified_or_used_rows(self):
        row = self._wb()
        with tempfile.TemporaryDirectory() as tmp:
            for changes in ({"data_status": "REAL_VERIFIED"}, {"use_decision": "CANDIDATE_PENDING_APPROVAL"}):
                with self.assertRaises(SystemExit, msg=str(changes)):
                    B.verify_register_row(dict(row, **changes), Path(tmp))
            news = REG["EV20A_GLEC_V33_PUBLISHED"]
            with self.assertRaises(SystemExit):  # a declared currency row cannot become a numeric input
                B.verify_register_row(dict(news, use_decision="CANDIDATE_PENDING_APPROVAL"), Path(tmp))
            with self.assertRaises(SystemExit):  # an undeclared verified row cannot rely on LOCAL_ONLY
                B.verify_register_row(dict(news, evidence_id="EV20A_NOT_DECLARED"), Path(tmp))


class LocalOnlyData20C(unittest.TestCase):
    """DATA-20C: SFC news page and crosswalk are LOCAL_ONLY; ordinary evidence keeps strict checks."""

    NEWS = "EV20A_GLEC_V33_PUBLISHED"

    def test_sfc_news_and_crosswalk_are_local_only(self):
        ev = "data/research/emission-factors-v1-2026-12-08/evidence/"
        for name in ("sfc-glec-v3.3-news-13311209.html.gz", "sfc-glec-crosswalk-v3.3-vs-v3.2.pdf",
                     "sfc-glec-crosswalk-v3.3-vs-v3.2.pdftotext.txt"):
            self.assertIn(ev + name, B.LOCAL_ONLY_EVIDENCE)
        self.assertNotIn(ev + "sfc-glec-framework-v3.3-2026-10.pdf", B.LOCAL_ONLY_EVIDENCE)

    def test_local_only_rows_are_not_numeric_inputs(self):
        local_ids = {m["evidence_id"] for m in B.LOCAL_ONLY_META.values()}
        for r in PARAMS:
            used = set(filter(None, re.split(r"[;, ]+", r["source_id"] + ";" + r["related_evidence"])))
            self.assertFalse((used & local_ids) and r["tv1_use"] == "CANDIDATE_PENDING_APPROVAL", r["parameter_id"])
            self.assertNotIn(self.NEWS, used, r["parameter_id"])

    def test_missing_or_bad_metadata_fails(self):
        f = next(iter(B.LOCAL_ONLY_META))
        for key in B.LOCAL_ONLY_META_KEYS:
            meta = {k: dict(v) for k, v in B.LOCAL_ONLY_META.items()}
            del meta[f][key]
            with self.assertRaises(SystemExit, msg=key):
                B.check_local_only_meta(REGISTER, meta)
        for k, v in (("sha256", "abc"), ("source_url", "http://x.org/a.pdf"), ("accessed_at", "08/12/2026"),
                     ("evidence_id", "EV20A_UNKNOWN"), ("sha256", "0" * 64)):
            meta = {k2: dict(v2) for k2, v2 in B.LOCAL_ONLY_META.items()}
            meta[f][k] = v
            with self.assertRaises(SystemExit, msg=f"{k}={v}"):
                B.check_local_only_meta(REGISTER, meta)
        meta = {k2: dict(v2) for k2, v2 in B.LOCAL_ONLY_META.items()}
        meta[B._EV + "unreferenced.pdf"] = dict(meta[f], role="supporting_file")
        with self.assertRaises(SystemExit):
            B.check_local_only_meta(REGISTER, meta)
        B.check_local_only_meta(REGISTER)  # the real declarations are complete

    def test_absent_local_only_accepted_present_must_match(self):
        news = REG[self.NEWS]
        cross = B._EV + "sfc-glec-crosswalk-v3.3-vs-v3.2.pdf"
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            B.verify_register_row(news, root)  # absent: accepted (reported LOCAL_ONLY_ABSENT, not PASS)
            self.assertEqual(set(B.local_only_status(root).values()), {"LOCAL_ONLY_ABSENT"})
            if (ROOT / news["evidence_file"]).exists():
                dst = root / news["evidence_file"]
                dst.parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(ROOT / news["evidence_file"], dst)
                B.verify_register_row(news, root)  # present and equal: re-hashed and quote re-checked
                dst.write_bytes(b"tampered")
                with self.assertRaises(SystemExit):
                    B.verify_register_row(news, root)
                dst.unlink()
            (root / cross).parent.mkdir(parents=True, exist_ok=True)
            (root / cross).write_bytes(b"tampered crosswalk")
            with self.assertRaises(SystemExit):
                B.verify_register_row(news, root)
            with self.assertRaises(SystemExit):
                B.local_only_status(root)

    def test_ordinary_evidence_missing_or_wrong_hash_fails(self):
        row = next(r for r in REGISTER if r["evidence_file"].endswith("monre-qd2626-btnmt-2022-10-10.pdf"))
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            with self.assertRaises(SystemExit) as ctx:
                B.verify_register_row(row, root)
            self.assertIn("missing", str(ctx.exception))
            for f in (row["evidence_file"], row["text_sidecar"]):
                (root / f).parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(ROOT / f, root / f)
            B.verify_register_row(row, root)
            (root / row["evidence_file"]).write_bytes((ROOT / row["evidence_file"]).read_bytes() + b"x")
            with self.assertRaises(SystemExit):
                B.verify_register_row(row, root)

    def test_local_only_files_are_not_tracked(self):
        git = shutil.which("git")
        if not git:
            self.skipTest("git not available")
        out = subprocess.run([git, "-C", str(ROOT), "ls-files", "--", *sorted(B.LOCAL_ONLY_EVIDENCE)], capture_output=True, text=True)
        if out.returncode != 0:
            self.skipTest("not a git work tree")
        self.assertEqual(out.stdout.strip(), "")
        hist = subprocess.run([git, "-C", str(ROOT), "log", "--format=%h", "HEAD", "--", *sorted(B.LOCAL_ONLY_EVIDENCE)],
                              capture_output=True, text=True)
        self.assertEqual(hist.stdout.strip(), "", "a LOCAL_ONLY file is reachable from HEAD history")


class GitignoreAndV2Mapping(unittest.TestCase):
    """DATA-20F: .gitignore lists exactly the LOCAL_ONLY files; mapping D1-D4 against HTTP v1/v2."""

    def test_gitignore_matches_local_only_list(self):
        listed = {HERE.joinpath(line.lstrip("/")).relative_to(ROOT).as_posix()
                  for line in (HERE / ".gitignore").read_text(encoding="utf-8").splitlines()
                  if line and not line.startswith("#")}
        self.assertEqual(listed, B.LOCAL_ONLY_EVIDENCE)

    def test_mapping_separates_legacy_cap_epsilon_and_response_versions(self):
        by_path = {r["f5_path"]: r for r in MAPPING}
        cap = by_path["model.emission_cap_kgco2e"]
        self.assertEqual(cap["representable_now"], "LEGACY")
        self.assertIn("not epsilon", cap["tv2_quantity"])
        self.assertIn("objective_params.epsilon_kgco2e", cap["note"])
        self.assertIn("3024", cap["note"])
        self.assertIn("KeHoach.emissionLimitKg", by_path["http.v2.request.objective_params.epsilon_kgco2e"]["backend_landing"])
        for name in ("http.v1.response.metrics.total_co2e_kg", "http.v2.response.total_kgco2e", "http.v2.response.emission_summary"):
            self.assertIn(name, by_path)
        landings = " ".join(r["backend_landing"] for r in MAPPING)
        self.assertNotRegex(landings, r"\b(Allocation|Plan)\.")
        for path in ("model.shipments[].truck_kgco2e", "model.pairs[].kgco2e"):
            self.assertIn("WHOLE-LOT", by_path[path]["note"])
            self.assertIn("PENDING_APPROVAL", by_path[path]["rounding"])
            self.assertNotIn("0 is BLOCKED", by_path[path]["rounding"])


if __name__ == "__main__":
    unittest.main()
