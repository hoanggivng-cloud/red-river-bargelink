"""Build RESEARCH_SEMI_SYNTHETIC_V1 (candidate) from the approved synthetic BASE_CONTROL.

Inheritance rule: every numeric/boolean value of f5_input.json is inherited unchanged
from the locked BASE. Only three string fields change (scenario_id, generation_method,
model.reason). The research evidence in TV2 packs is attached as provenance; it is NOT
used to overwrite any value, because DATA-02..06 found no evidence that meets the bar.

No MILP, no solver, no Backend call. Run (from repo root):
    services/optimizer/.venv/Scripts/python.exe -X utf8 <this file> [--check]
"""

import argparse
import copy
import csv
import hashlib
import io
import json
import sys
from pathlib import Path

OUT = Path(__file__).resolve().parent
ROOT = next(p for p in OUT.parents if (p / "data/research_dataset.py").exists())
sys.path.insert(0, str(ROOT / "data"))
import data_contract as dc  # noqa: E402  (F5Input = the real f5-offline.1 schema)

RES = ROOT / "data/research"
BASE_DIR = RES / "research-dataset-v1-2026-11-24/runs/base-control-approved-v1-2026-11-24"
BASE_SHA256 = "0afcf30a84cb44aabe048ed3e40180d52b29c654d2640e6e280c0433c364a524"

DATASET_ID = "RESEARCH_SEMI_SYNTHETIC_V1"
DATASET_VERSION = "1.0.0-candidate"
SCENARIO_ID = "RESEARCH_SEMI_SYNTHETIC_V1_20261206"
CREATED = "2026-12-06"
PACKAGE_STATUS = "CANDIDATE_PENDING_APPROVAL"
GENERATION_METHOD = (
    "Research-informed semi-synthetic v1: every numeric value inherited unchanged from "
    "locked synthetic BASE_CONTROL (TV1_BASE_CONTROL_APPROVED_20261124, seed 20261124); "
    "TV2 research attached as per-field provenance only; not verified operational data."
)
REASON = (
    "RESEARCH_SEMI_SYNTHETIC_V1 candidate for simulation/comparison only: no real "
    "shipments, quotes, schedules or available bookings; published tariffs are attached "
    "as provenance with unverified applicability (payer, bundle, VAT); see "
    "provenance_mapping.csv. Common equal fees excluded from both cost alternatives."
)
CHANGED_STRINGS = ["scenario_id", "generation_method", "model.reason"]


def packed(value):
    return (json.dumps(value, indent=2, ensure_ascii=False) + "\n").encode("utf-8")


def csv_bytes(rows):
    stream = io.StringIO(newline="")
    writer = csv.DictWriter(stream, fieldnames=list(rows[0]), lineterminator="\n")
    writer.writeheader()
    writer.writerows(rows)
    return stream.getvalue().encode("utf-8")


def jcs_sha256(value):
    """RFC 8785 for this payload (ASCII keys, ints, strings, bools; no floats)."""
    text = json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


# ----------------------------------------------------------------------------- fields
ID_META = {
    "contract_version", "scenario_id", "data_status", "generation_method", "seed",
    "model.status", "model.reason",
}
LINKAGE = (
    ".id", "pairs[].shipment", "pairs[].trip", "locks[].", "road_costs[].shipment",
    "multimodal_costs[].shipment", "multimodal_costs[].trip", "trip_costs[].trip",
    ".basis", "components[].code", "model.industrial_parks[]", "model.icd",
    "model.terminal", "shipments[].park", "shipments[].terminal", "trips[].icd",
    "trips[].terminal",
)
POLICY = {
    "model.beta_bps": "Author maximum missed-vessel risk 10% (1000 bps); R4 threshold.",
    "model.max_chartered_trips": "K0: per-container slot purchase, no chartered vessel.",
    "model.shipments[].penalty_vnd_per_container": "Author stress penalty, not measured loss.",
    "model.emission_cap_kgco2e": "ceil(80% of all-road whole-lot kgCO2e); rule on synthetic values.",
    "model.trips[].fixed_vnd": "0 because K0 per-container purchase.",
    "model.trips[].chartered": "false because K0.",
    "trip_costs[].components[].amount_vnd": "NO_CHARTER_FIXED = 0 by K0 policy, not a real zero price.",
}
SIMULATED = {
    "model.shipments[].n20", "model.shipments[].n40", "model.shipments[].ready_at",
    "model.shipments[].cutoff_at", "model.trips[].departure_at", "model.trips[].arrival_at",
    "model.trips[].capacity_teu", "model.pairs[].p_bps", "model.pairs[].terminal_buffer_h",
    "model.shipments[].truck_kgco2e", "model.pairs[].kgco2e",
}
DERIVED = {
    "model.shipments[].truck_vnd_per_container": "Sum of road_costs components for the shipment.",
    "model.pairs[].multimodal_vnd_per_container": "Sum of multimodal_costs components for the pair.",
    "model.pairs[].drayage_h": "Barge departure minus ready_at (both synthetic).",
}
MIXED = {
    "road_costs[].components[].amount_vnd": "see provenance_components.csv (D + B)",
    "multimodal_costs[].components[].amount_vnd": "see provenance_components.csv (D + B + FX synthetic)",
}
SENSITIVE = {
    "model.beta_bps", "model.shipments[].penalty_vnd_per_container",
    "model.emission_cap_kgco2e", "model.shipments[].truck_vnd_per_container",
    "model.pairs[].multimodal_vnd_per_container", "model.pairs[].p_bps",
    "model.pairs[].drayage_h", "model.pairs[].terminal_buffer_h",
    "model.trips[].capacity_teu", "model.trips[].departure_at", "model.trips[].arrival_at",
    "model.shipments[].truck_kgco2e", "model.pairs[].kgco2e",
    "road_costs[].components[].amount_vnd", "multimodal_costs[].components[].amount_vnd",
    "model.shipments[].cutoff_at",
}
FIELD_SOURCES = {
    "model.industrial_parks[]": "IDENTITY nodes.csv", "model.icd": "IDENTITY nodes.csv",
    "model.terminal": "IDENTITY nodes.csv", "model.shipments[].park": "IDENTITY nodes.csv",
    "model.shipments[].terminal": "IDENTITY nodes.csv", "model.trips[].icd": "IDENTITY nodes.csv",
    "model.trips[].terminal": "IDENTITY nodes.csv",
}
SCOPE_NOTE = {
    "model.trips[].capacity_teu": "Nominal 72/96 TEU and ICD 128 TEU envelope are not bookable space; 48 kept.",
    "model.trips[].departure_at": "Advertised 2 sailings/week has no dated ETD; synthetic kept.",
    "model.trips[].arrival_at": "Reference 10h (Nam Duong) / 2 days (CMA) have unknown boundaries; synthetic 14h kept.",
    "model.shipments[].truck_kgco2e": "GLEC factors found are secondary and need real mass/km; synthetic kept.",
    "model.pairs[].kgco2e": "No barge km/hub factor; synthetic kept.",
    "model.pairs[].p_bps": "No observed delay data; heuristic by slack kept.",
}


def classify(path):
    if path in ID_META:
        return "ID_META", "Contract constant / metadata"
    if path in POLICY:
        return "F", POLICY[path]
    if path in SIMULATED:
        return "D", SCOPE_NOTE.get(path, "Seeded simulation of the 16-lot BASE (seed 20261124).")
    if path in DERIVED:
        return "E", DERIVED[path]
    if path in MIXED:
        return "MIXED_D_B", MIXED[path]
    if any(token in path for token in LINKAGE):
        return "ID_META", "Identifier or linkage"
    raise ValueError("Unclassified field: " + path)


def origin_label(code):
    return {
        "ID_META": "Identifier / metadata / linkage (not an observation)",
        "F": "Policy parameter",
        "D": "Synthetic assumption (simulation)",
        "E": "Derived value",
        "MIXED_D_B": "Mixed: synthetic components + sourced components",
    }[code]


# ------------------------------------------------------------- cost-component ledger
COMPONENTS = [
    ("road_costs", "ASSUMED_DIRECT_TRUCK_GROSS", "D",
     "Synthetic gross 4.5M/5.0M VND per container (20/40ft).",
     "Reference only, not applied: TTL 4,674,000-5,166,000; VTM 2.3-4.5M; ANT 3.9-4.8M (2025); HL 4.5-4.8M (simulation). "
     "Direction/VAT/BOT/terminal unverified.", "road-price (TTL, VTM, ANT, HL)"),
    ("road_costs", "HICT_TRUCK_RECEIPT", "B",
     "128/QĐ-HICT item 4.2 (truck<->yard), VAT 8% column: 1,242,000 / 1,728,000 VND per container (eff. 01/02/2026).",
     "Published value read from document image; payer (shipper vs shipping line, 128 Part I.1/3.5) and domestic-vs-foreign tariff (129/QĐ-HICT absent) unverified.",
     "handling-price H26"),
    ("road_costs", "HICT_YARD_TRUCK_FUEL", "B",
     "532/QĐ-HICT tier 25,001-30,000 VND/litre, loaded: 100,000 / 140,000 excl. VAT, x1.08 = 108,000 / 151,200.",
     "Tier uses Petrolimex DO 0.05S-II 26,340 VND/l (19/11/2026); price on 24/11/2026 09:00 not observed; tier is 0 if threshold applies to pre-VAT price; VAT rate 8% assumed.",
     "handling-price HF26, PLX"),
    ("multimodal_costs", "ASSUMED_FEEDER_TRUCK_GROSS", "D",
     "Synthetic gross 2.0M/3.2M VND per container (20/40ft).",
     "No source for KCN -> ICD Que Vo. Only HL illustration 1.2M (40ft, unspecified factory) which is not a quote.", "road-price (HL)"),
    ("multimodal_costs", "ICD_TRUCK_RECEIPT", "B",
     "Que Vo yard table (1548/QĐ-TCg, eff. 15/04/2025): 760,000 / 1,120,000 excl. VAT, x1.08 = 820,800 / 1,209,600.",
     "Row 'Bai - Xe khach hang'; export receiving direction, payer and VAT rate unverified.", "handling-price QV25"),
    ("multimodal_costs", "MSC_BARGE", "MIXED_B_D",
     "MSC USD 70 (20'DV) / USD 100 (40'DV/HC), inclusive of TAX, valid 01/05-31/12/2026; x synthetic FX 26,000 = 1,820,000 / 2,600,000.",
     "Web extract only (no original PDF); applies to MSC bookings; ICD/HICT barge lifts treated as bundled (unproven); FX has no sourced value.",
     "barge-price MSC_EXPORT_AUG"),
    ("trip_costs", "NO_CHARTER_FIXED", "F",
     "0 VND per trip: K0, per-container slot purchase.", "Policy, not a real zero price.", "policy"),
]
COMPONENT_VALUES = {
    "ASSUMED_DIRECT_TRUCK_GROSS": (4500000, 5000000),
    "HICT_TRUCK_RECEIPT": (1242000, 1728000),
    "HICT_YARD_TRUCK_FUEL": (108000, 151200),
    "ASSUMED_FEEDER_TRUCK_GROSS": (2000000, 3200000),
    "ICD_TRUCK_RECEIPT": (820800, 1209600),
    "MSC_BARGE": (1820000, 2600000),
    "NO_CHARTER_FIXED": (0, 0),
}

SOURCE_USE = {
    "H26": ("VALUE_SOURCE", "HICT_TRUCK_RECEIPT"),
    "HF26": ("VALUE_SOURCE", "HICT_YARD_TRUCK_FUEL"),
    "PLX": ("VALUE_SOURCE", "HICT_YARD_TRUCK_FUEL (tier basis)"),
    "QV25": ("VALUE_SOURCE", "ICD_TRUCK_RECEIPT"),
    "QV24": ("CONTEXT", "ICD barge lift (bundled assumption; no F5 amount)"),
    "MSC_EXPORT_AUG": ("VALUE_SOURCE", "MSC_BARGE"),
    "MSC_EXPORT_MAY": ("REFERENCE_NOT_APPLIED", "expired 30/06/2026"),
    "MSC_LOCAL": ("REFERENCE_NOT_APPLIED", "THC/local charges; excluded as common"),
    "TTL": ("REFERENCE_NOT_APPLIED", "direct truck reference"),
    "TTL2": ("REFERENCE_NOT_APPLIED", "same provider corroboration"),
    "VTM": ("REFERENCE_NOT_APPLIED", "direct truck reference"),
    "ANT": ("REFERENCE_NOT_APPLIED", "direct truck reference (2025)"),
    "HL": ("REFERENCE_NOT_APPLIED", "illustrative simulation, not a quote"),
    "ST1_CMA_CAMPAIGN": ("REFERENCE_NOT_APPLIED", "advertised frequency/transit"),
    "ST1_NAMDUONG_RUN": ("REFERENCE_NOT_APPLIED", "approx. barge running time"),
    "ST1_HICT_RECEIVING": ("REFERENCE_NOT_APPLIED", "7-day early receiving policy"),
    "CP1_ND54_NOMINAL_TEU": ("REFERENCE_NOT_APPLIED", "nominal 72 TEU"),
    "CP1_TC011_NOMINAL_TEU": ("REFERENCE_NOT_APPLIED", "nominal 96 TEU (2022)"),
    "CP1_ICD_RECEPTION_TEU_2023": ("REFERENCE_NOT_APPLIED", "ICD 128 TEU reception envelope (2023)"),
}


def read_csv(path):
    return list(csv.DictReader(path.read_text(encoding="utf-8-sig").splitlines()))


def evidence_state(evidence_file, recorded):
    if not evidence_file:
        return "NO_EVIDENCE_FILE", ""
    path = ROOT / evidence_file
    if not path.exists():
        return "EVIDENCE_FILE_NOT_FOUND", ""
    actual = dc.sha(path.read_bytes())
    if not recorded:
        return "NO_RECORDED_HASH", actual
    return ("MATCH" if actual == recorded else "MISMATCH_WITH_RECORDED"), actual


def source_rows():
    rows = []
    packs = [
        ("handling-price-v1-2026-11-22", "sources.csv", "doc_id", "sha256", "title"),
        ("barge-price-v1-2026-11-23", "sources.csv", "doc_id", "evidence_sha256", "source_role"),
        ("road-price-v1-2026-11-23", "sources.csv", "doc_id", "sha256", "classification"),
        ("schedule-time-v1-2026-11-23", "sources.csv", "source_id", "evidence_sha256", "role"),
        ("capacity-v1-2026-11-23", "source_parameters.csv", "fact_id", "evidence_sha256", "entity_id"),
    ]
    for pack, name, key, hash_key, title_key in packs:
        for row in read_csv(RES / pack / name):
            sid = row[key]
            if pack.startswith("capacity"):
                sid = row["source_id"]
            if sid not in SOURCE_USE:
                continue
            role, used = SOURCE_USE[sid]
            state, actual = evidence_state(row.get("evidence_file", ""), row.get(hash_key, ""))
            rows.append(
                {
                    "source_id": sid,
                    "pack": pack,
                    "title": row.get(title_key, ""),
                    "role_in_dataset": role,
                    "used_for": used,
                    "source_url": row.get("source_url", ""),
                    "published_at": row.get("published_at", ""),
                    "effective_at": row.get("effective_at", ""),
                    "accessed_at": row.get("accessed_at", ""),
                    "evidence_file": row.get("evidence_file", ""),
                    "sha256_recorded": row.get(hash_key, ""),
                    "sha256_checked_now": actual,
                    "hash_check": state,
                    "pack_status": row.get("status", ""),
                    "confidence_level": row.get("confidence_level", ""),
                }
            )
    nodes = RES / "identity-routing-v1-2026-11-22/nodes.csv"
    rows.append(
        {
            "source_id": "IDENTITY_NODES",
            "pack": "identity-routing-v1-2026-11-22",
            "title": "12 research nodes (8 KCN, ICD gate/berth, port gate/berth)",
            "role_in_dataset": "VALUE_SOURCE",
            "used_for": "IDs of industrial_parks/icd/terminal (coordinates PENDING, logistics_ready=false)",
            "source_url": "", "published_at": "", "effective_at": "", "accessed_at": "",
            "evidence_file": nodes.relative_to(ROOT).as_posix(),
            "sha256_recorded": "", "sha256_checked_now": dc.sha(nodes.read_bytes()),
            "hash_check": "NO_RECORDED_HASH", "pack_status": "RESEARCH_APPROVED/PENDING",
            "confidence_level": "",
        }
    )
    rows.append(
        {
            "source_id": "BASE_CONTROL", "pack": "research-dataset-v1-2026-11-24/runs/base-control-approved-v1-2026-11-24",
            "title": "Locked synthetic BASE_CONTROL f5_input.json (inheritance source)",
            "role_in_dataset": "INHERITANCE_SOURCE", "used_for": "all numeric/boolean values",
            "source_url": "", "published_at": "", "effective_at": "", "accessed_at": "",
            "evidence_file": (BASE_DIR / "f5_input.json").relative_to(ROOT).as_posix(),
            "sha256_recorded": BASE_SHA256,
            "sha256_checked_now": dc.sha((BASE_DIR / "f5_input.json").read_bytes()),
            "hash_check": "MATCH", "pack_status": "synthetic", "confidence_level": "",
        }
    )
    return rows


ASSUMPTIONS = [
    ("A01", "Inheritance", "All numeric/boolean values equal locked BASE_CONTROL", "No evidence in DATA-02..06 meets the bar to replace any value", "F", "Keep"),
    ("A02", "Truck boundary", "Direct/feeder gross includes linehaul, VAT, fuel, tolls, ordinary surcharges, empty/depot", "Author boundary; terminal events listed separately", "D", "Keep; sensitivity S03/S04"),
    ("A03", "HICT payer", "Shipper pays HICT_TRUCK_RECEIPT and fuel on ROAD", "128/QĐ-HICT payer depends on contract; 129/QĐ-HICT absent", "B", "Conditional; sensitivity S01"),
    ("A04", "MSC bundle", "ICD barge loading and HICT barge unloading are inside MSC fee", "MSC extract lists no inclusions", "D", "Conditional; sensitivity S02"),
    ("A05", "VAT", "8% on exclusive services; HICT 8% column; MSC tax-inclusive", "128/QĐ-HICT has 8% and 10% columns; rate for 24/11/2026 not established", "D", "Conditional; sensitivity S06"),
    ("A06", "FX", "26,000 VND/USD", "No sourced FX in repository", "D", "Synthetic stress S07"),
    ("A07", "Fuel surcharge", "Tier 25,001-30,000 applied, x1.08", "Petrolimex 26,340 (19/11/2026); 24/11 09:00 price unobserved", "B", "Conditional; sensitivity S05"),
    ("A08", "Common costs", "THC/sea loading, infrastructure fee, seal/documents/ocean excluded from both alternatives", "Equal-cost hypothesis, unproven; unknown is MISSING not zero", "D", "Keep; disclose"),
    ("A09", "Charter", "K0: no chartered trips, fixed 0", "Per-container slot purchase", "F", "Keep"),
    ("A10", "Barge schedule", "SYN_J1/SYN_J2 depart 2026-11-24T03:00Z, arrive 17:00Z", "Advertised 2/week has no dated ETD/ETA", "D", "Keep; S09"),
    ("A11", "Barge capacity", "48 TEU per trip", "Nominal 72/96 TEU and ICD 128 TEU are not bookable", "D", "Keep; S08"),
    ("A12", "Shipments", "16 lots, 25 containers, 38 TEU, seed 20261124", "Seeded simulation, no real shipment", "D", "Keep"),
    ("A13", "Time and risk", "drayage_h 27/11, buffer 6h, p_bps 200/800/1400 by slack", "No observed times; EIR samples are synthetic", "D", "Keep; S09"),
    ("A14", "Risk policy", "beta 1000 bps, penalty 1,500,000 VND per container", "Author policy, not measured loss", "F", "Keep"),
    ("A15", "Emissions", "truck 120/180, multimodal 60/90 kgCO2e per box; cap 3,024", "Author values; GLEC factors found are secondary and need mass/km", "D", "Keep; S10"),
    ("A16", "Routes", "Distances/access from OSM, not certified for container trucks", "logistics_ready=false", "D", "Keep"),
]

SENSITIVITY = [
    ("S01", "HICT payer", "Conditional Scenario", "A (BASE: on ROAD) vs B (inside carrier charge: remove HICT_TRUCK_RECEIPT + fuel from ROAD)", "128/QĐ-HICT I.1, 3.5", "ROAD -1,350,000 / -1,879,200 per container (20/40ft) under B", "NOT_GENERATED"),
    ("S02", "MSC handling inclusion", "Conditional Scenario", "C (BASE: bundled) vs D (add ICD barge load + HICT barge unload)", "21/KD-CNMB; 128/QĐ-HICT 4.1", "MULTIMODAL +968,760 / +1,422,360 under D (QV VAT 8%)", "NOT_GENERATED"),
    ("S03", "Direct trucking", "Research Estimate (reference-only)", "TTL 4,674,000/4,981,500 (KCN001-003), 4,797,000/5,166,000 (others), x1.08 if excl. VAT; ANT 2025 low 3.9M/4.3M", "road-price TTL, ANT", "Direction/VAT/BOT unverified; not a quote", "NOT_GENERATED"),
    ("S04", "Feeder trucking", "Synthetic Stress Test", "40ft 1.2M (HL illustration); 20ft none", "HL simulation", "No sourced range; not a real price interval", "NOT_GENERATED"),
    ("S05", "Fuel surcharge", "Conditional Scenario", "0 (pre-VAT threshold) vs tier 100,000/140,000 x1.08 or x1.10", "532/QĐ-HICT; Petrolimex", "24/11 price unobserved", "NOT_GENERATED"),
    ("S06", "VAT", "Conditional Scenario", "8% vs 10% on HICT/Que Vo services", "128/QĐ-HICT columns", "Legal rate for service date unestablished", "NOT_GENERATED"),
    ("S07", "FX USD/VND", "Synthetic Stress Test", "24,000 / 26,000 / 28,000", "none (cost-model synthetic)", "No sourced range", "NOT_GENERATED"),
    ("S08", "Barge capacity", "Synthetic Stress Test", "48 / 72 / 96 TEU", "Nam Duong, SNP (nominal)", "Nominal is not bookable", "NOT_GENERATED"),
    ("S09", "Schedule, time, p_bps", "Synthetic Stress Test", "drayage/buffer/arrival and p_bps variants", "none (reference 10h/2 days)", "No observed distribution", "NOT_GENERATED"),
    ("S10", "Emissions and cap", "Synthetic Stress Test", "blocked until real mass, barge km, hub factor", "GLEC v3.2 via secondary page", "Prerequisites missing (DATA-06)", "NOT_GENERATED"),
    ("S11", "Combination", "Conditional Scenario", "S01(B) + S02(D)", "as S01, S02", "Largest cost swing found", "NOT_GENERATED"),
]


def build():
    base_bytes = (BASE_DIR / "f5_input.json").read_bytes()
    dc.require(dc.sha(base_bytes) == BASE_SHA256, "BASE f5_input.json changed")
    base = json.loads(base_bytes)
    payload = copy.deepcopy(base)
    payload["scenario_id"] = SCENARIO_ID
    payload["generation_method"] = GENERATION_METHOD
    payload["model"]["reason"] = REASON
    model = dc.F5Input.model_validate(payload)
    dc.require(model.data_status == "synthetic", "data_status must stay synthetic")
    dc.require(payload["contract_version"] == "f5-offline.1", "contract version changed")
    dc.require(
        dc.numeric_paths(payload) == dc.numeric_paths(base),
        "Numeric/boolean values differ from BASE",
    )
    f5_bytes = packed(payload)
    f5_hash = dc.sha(f5_bytes)

    mapping = read_csv(RES / "data-contract-v1-2026-11-24/mapping.csv")
    dc.require(len(mapping) == 53, "Contract no longer maps 53 fields")
    fields = []
    for row in mapping:
        code, note = classify(row["f5_path"])
        fields.append(
            {
                "f5_path": row["f5_path"],
                "unit": row["unit"],
                "origin_class": code,
                "origin": origin_label(code),
                "repo_verification_status": row["verification_status"],
                "inherited_from_base": "false" if row["f5_path"] in CHANGED_STRINGS or row["f5_path"] == "model.reason" else "true",
                "source_ids": FIELD_SOURCES.get(row["f5_path"], "BASE_CONTROL"),
                "method_or_assumption": note,
                "sensitivity_axis": "yes" if row["f5_path"] in SENSITIVE else "no",
                "research_scenario_use": "metadata/provenance updated" if row["f5_path"] in ("scenario_id", "generation_method", "model.reason") else "inherited unchanged",
            }
        )
    components = []
    for group, code, origin, value, condition, source in COMPONENTS:
        v20, v40 = COMPONENT_VALUES[code]
        components.append(
            {
                "f5_group": group, "component_code": code, "origin_class": origin,
                "value_20ft_vnd": v20, "value_40ft_vnd": v40,
                "source_value_and_formula": value, "applicability_conditions": condition,
                "source_ids": source, "inherited_from_base": "true",
                "verification": "UNVERIFIED_APPLICABILITY" if origin != "F" else "POLICY",
            }
        )
    # Cost arithmetic: component sums must reproduce the aggregate fields.
    for ship in payload["model"]["shipments"]:
        size = 20 if ship["n20"] else 40
        road = next(r for r in payload["road_costs"] if r["shipment"] == ship["id"])
        dc.require(
            sum(c["amount_vnd"] for c in road["components"]) == ship["truck_vnd_per_container"],
            "truck_vnd_per_container != component sum " + ship["id"],
        )
        idx = 0 if size == 20 else 1
        for comp in road["components"]:
            dc.require(comp["amount_vnd"] == COMPONENT_VALUES[comp["code"]][idx], "Component drift " + comp["code"])
    for pair in payload["model"]["pairs"]:
        mm = next(m for m in payload["multimodal_costs"] if m["shipment"] == pair["shipment"] and m["trip"] == pair["trip"])
        dc.require(
            sum(c["amount_vnd"] for c in mm["components"]) == pair["multimodal_vnd_per_container"],
            "multimodal_vnd != component sum",
        )
    model_dict = payload["model"]
    checks = {
        "json_valid": True,
        "schema": "PASS f5-offline.1 (F5Input.model_validate)",
        "data_status": payload["data_status"],
        "industrial_parks": model_dict["industrial_parks"],
        "icd": model_dict["icd"], "terminal": model_dict["terminal"],
        "shipments": len(model_dict["shipments"]),
        "containers": sum(s["n20"] + s["n40"] for s in model_dict["shipments"]),
        "teu": sum(s["n20"] + 2 * s["n40"] for s in model_dict["shipments"]),
        "trips": len(model_dict["trips"]),
        "capacity_teu": sorted({t["capacity_teu"] for t in model_dict["trips"]}),
        "pairs": len(model_dict["pairs"]),
        "etd_before_eta": all(t["departure_at"] < t["arrival_at"] for t in model_dict["trips"]),
        "numeric_boolean_values_equal_base": True,
        "string_fields_changed_vs_base": CHANGED_STRINGS,
        "cost_component_sums_match_aggregates": True,
        "contract_53_fields_classified": len(fields),
        "base_f5_input_sha256_unchanged": True,
    }
    dc.require(
        checks["industrial_parks"] == [f"KCN00{i}" for i in range(1, 9)]
        and checks["icd"] == "ICD001" and checks["terminal"] == "PORT001"
        and checks["shipments"] == 16 and checks["containers"] == 25
        and checks["teu"] == 38 and checks["trips"] == 2 and checks["pairs"] == 32
        and checks["etd_before_eta"],
        "Scope/count check failed",
    )
    sources = source_rows()
    metadata = {
        "dataset_id": DATASET_ID,
        "dataset_version": DATASET_VERSION,
        "scenario_id": SCENARIO_ID,
        "package_status": PACKAGE_STATUS,
        "activated_on_backend": False,
        "input_file": "f5_input.json",
        "input_schema_version": "f5-offline.1",
        "data_classification": "synthetic (data_status=synthetic); research-informed semi-synthetic by metadata/provenance only",
        "generation_method": GENERATION_METHOD,
        "generation_seed": payload["seed"],
        "created_at": CREATED,
        "input_sha256_file_bytes": f5_hash,
        "input_sha256_jcs_rfc8785": jcs_sha256(payload),
        "hash_note": "file-bytes hash matches the BASE convention (f5_input.sha256); JCS hash is the canonical form used for the HTTP envelope input_sha256",
        "inherited_from": {
            "scenario_id": base["scenario_id"],
            "f5_input_sha256": BASE_SHA256,
            "inherited": "all numeric and boolean values, all IDs, all arrays and their order",
            "changed": CHANGED_STRINGS,
        },
        "values_replaced_from_research": 0,
        "values_kept_synthetic_or_assumed": "see provenance_mapping.csv / provenance_components.csv",
        "logistics_ready": False,
        "milp_executed": False,
        "not_claimed": [
            "verified operational data", "real quotes", "real schedule or bookable capacity",
            "certified truck access", "measured emissions",
        ],
        "known_limitation": "TV2 pipeline (research_dataset.artifacts) cannot re-run on this checkout: Snapshot recovery check fails on acquisition.json and the BASE export check fails on protected .github/workflows/ci.yml. Validators were not modified; this package was built by metadata-only inheritance and checked with F5Input and dataset checks.",
        "source_count": len(sources),
    }
    validation = {
        "status": "PASS_CANDIDATE_NOT_APPROVED",
        "checks": checks,
        "evidence_hash_mismatches": [r["source_id"] for r in sources if r["hash_check"].startswith("MISMATCH")],
        "evidence_without_recorded_hash": [r["source_id"] for r in sources if r["hash_check"] in ("NO_RECORDED_HASH", "NO_EVIDENCE_FILE")],
        "check_data_skill": "run separately (see report)",
        "milp_executed": False,
        "benchmark_executed": False,
    }
    return {
        "f5_input.json": f5_bytes,
        "f5_input.sha256": (f5_hash + "  f5_input.json\n").encode(),
        "dataset_metadata.json": packed(metadata),
        "source_manifest.csv": csv_bytes(sources),
        "provenance_mapping.csv": csv_bytes(fields),
        "provenance_components.csv": csv_bytes(components),
        "assumptions.csv": csv_bytes(
            [dict(zip(["id", "topic", "assumption", "basis_and_limit", "origin_class", "treatment"], a)) for a in ASSUMPTIONS]
        ),
        "sensitivity_plan.csv": csv_bytes(
            [dict(zip(["id", "axis", "class", "levels", "source", "limit", "status"], s)) for s in SENSITIVITY]
        ),
        "validation.json": packed(validation),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    files = build()
    for name, body in files.items():
        path = OUT / name
        if args.check:
            dc.require(path.read_bytes() == body, "Artifact differs: " + name)
        else:
            path.write_bytes(body)
    print(("CHECK_OK " if args.check else "WROTE ") + str(len(files)) + " files; solver not called")


if __name__ == "__main__":
    main()
