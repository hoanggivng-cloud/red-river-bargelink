"""Generate field mapping from the actual exported F5 schema, not invented DTOs."""

import csv
import io
import json
import sys
from pathlib import Path

OUT = Path(__file__).resolve().parent
schema = json.loads((OUT / "f5-input.schema.json").read_text())


def walk(node, path="", required=True):
    if "$ref" in node:
        yield from walk(schema["$defs"][node["$ref"].split("/")[-1]], path, required)
    elif node.get("type") == "object":
        for key, value in node["properties"].items():
            yield from walk(
                value,
                path + "." + key if path else key,
                key in node.get("required", []),
            )
    elif node.get("type") == "array":
        yield from walk(node["items"], path + "[]", required)
    else:
        yield path, node, required


rows = []
for path, node, required in walk(schema):
    field = path.split(".")[-1].removesuffix("[]")
    source, availability, owner = (
        "Explicit TV1 scenario fixture/policy",
        "BLOCKED_PENDING_FIXTURE",
        "TV1",
    )
    unit, rule = (
        "identifier/text",
        "No default; preserve actual F5 type and constraints",
    )
    if "vnd" in field or field == "amount_vnd":
        source, unit = (
            "ROAD_PRICE.prices.price_vnd; COST_MODEL symbolic coefficients; HANDLING.fees; BARGE.scenario_candidates",
            "VND/trip"
            if path.startswith("trip_costs") or field == "fixed_vnd"
            else "VND/container",
        )
        rule = "Integer gross VND, explicit VAT/FX/rounding and event boundaries; no km inference; no reference OD promotion; component sums must match F5"
    if field in ("industrial_parks", "park", "icd", "terminal"):
        source, availability, owner = (
            "IDENTITY.nodes.node_id; KCN001..008/ICD001/PORT001 facility grouping",
            "AVAILABLE_REFERENCE_PENDING_IDENTITY",
            "TV2 + TV1 facility ID mapping",
        )
        rule = "Use one explicit facility-ID namespace; distinguish gate and berth; KCN005 only II-C"
    if field in ("n20", "n40"):
        source, unit, rule = (
            "TV1 shipment fixture/input; CAPACITY fixtures are logic examples only",
            "container",
            "Strict nonnegative integer; positive total; split lots by equipment/price when 20/40 costs differ",
        )
    if field in ("ready_at", "cutoff_at"):
        source, unit = (
            "TV1 shipment ready and HICT CY-ready deadline; actual booking absent",
            "UTC datetime",
        )
        rule = "Explicit aware UTC and ready<cutoff; not vessel ETD; TV2 must not create real orders"
    if field in ("departure_at", "arrival_at"):
        source, availability, unit = (
            "SCHEDULE_TIME scenario selected_departure_utc/barge_arrival_utc; actual_schedule MISSING",
            "RESEARCH_SCENARIO_ONLY",
            "UTC datetime",
        )
        rule = "Select actual scenario/trip key; arrival before HICT handling; never infer sailing from frequency or count CY completion plus handling twice"
    if field == "capacity_teu":
        source, availability, owner, unit = (
            "CAPACITY.capacity_scenarios.available_teu",
            "RESEARCH_SCENARIO_ONLY; ACTUAL_MISSING",
            "TV2",
            "TEU/trip",
        )
        rule = "Available operational minus booked/hold, not nominal; one trip only; current F5 requires even TEU; mass constraints external"
    if field in ("drayage_h", "terminal_buffer_h"):
        source, availability, unit = (
            "SCHEDULE_TIME.time_components + selected case/trip milestones",
            "RESEARCH_SCENARIO_ONLY",
            "h integer",
        )
        rule = "Explicit duration boundary; drayage includes required predeparture processing/loading; terminal buffer includes HICT waiting/unload/reserve once. Fractional hours BLOCKED unless explicit conservative rounding assumption"
    if field in ("p_bps", "beta_bps"):
        source, unit = (
            "TV1 risk model/scenario and risk policy; not supplied by TV2 TIME",
            "basis_point",
        )
        rule = "Integer0..10000; probability*10000 only with declared rounding; missing probability is not0"
    if field in ("kgco2e", "truck_kgco2e", "emission_cap_kgco2e"):
        source, unit, rule = (
            "TV1 emissions inputs/policy; TV2 has no calibrated emissions dataset",
            "kgCO2e whole lot",
            "Integer whole-lot emissions, never multiply per-container values twice; missing not0",
        )
    if field in ("max_chartered_trips", "chartered", "locks", "option"):
        rule = "TV1 policy; chartered boolean; lock ROAD or explicit trip ID; no implicit policy zero"
    if field in (
        "contract_version",
        "data_status",
        "status",
        "reason",
        "scenario_id",
        "generation_method",
        "seed",
    ):
        source, availability = (
            "Existing F5 offline envelope and explicit TV1 generation metadata",
            "CONTRACT_CONSTANT_OR_REQUIRED_FIXTURE",
        )
        rule = "f5-offline.1 and synthetic only; generation_method/reason/seed required, no new target schema"
    if path.startswith(("road_costs", "multimodal_costs", "trip_costs")) and field in (
        "shipment",
        "trip",
        "code",
        "basis",
    ):
        source, rule = (
            "TV1 ID joins + TV2 event accounting ledger",
            "Exact shipment/trip linkage, unique component codes; exact units VND/container or VND/trip; invoice events unique per alternative",
        )
    rows.append(
        {
            "f5_path": path,
            "f5_type": node.get("type", json.dumps(node.get("anyOf", []))),
            "required": required,
            "constraints": json.dumps(
                {
                    k: v
                    for k, v in node.items()
                    if k in ("minimum", "maximum", "const", "enum", "format", "default")
                }
            ),
            "unit": unit,
            "source": source,
            "availability": availability,
            "verification_status": "MISSING_OR_UNVERIFIED_UNLESS_EXPLICIT_RESEARCH_FIXTURE",
            "owner": owner,
            "conversion_rule": rule,
        }
    )
stream = io.StringIO(newline="")
writer = csv.DictWriter(stream, fieldnames=list(rows[0]), lineterminator="\n")
writer.writeheader()
writer.writerows(rows)
body = stream.getvalue().encode("utf-8")
if "--check" in sys.argv:
    if (OUT / "mapping.csv").read_bytes() != body:
        raise ValueError("Mapping differs from actual F5 schema")
else:
    (OUT / "mapping.csv").write_bytes(body)
print("Mapped", len(rows), "actual F5 leaf fields")

# Forward inventory: every TV2 CSV column has an explicit destination or retain rule.
forward = []
for dataset in json.loads((OUT / "source_inventory.json").read_text()):
    for field in dataset["fields"].split(";"):
        target, rule, unit = (
            "SIDECAR_ONLY",
            "Preserve raw value/status/provenance; no implicit F5 coefficient",
            "source unit",
        )
        if field == "node_id":
            target, rule = (
                "model.industrial_parks[] / model.icd / model.terminal",
                "Filter role and explicit gate/berth-to-facility ID mapping; preserve II-C scope",
            )
        if field == "price_vnd":
            target, unit, rule = (
                "road_costs[] / multimodal_costs[].components[].amount_vnd (conditional transformation)",
                "VND/container",
                "Only with OD, direction, VAT, inclusion and event boundary resolved;32 ROAD prices MISSING remain blocked",
            )
        if field in ("candidate_value_usd", "msc_barge_usd"):
            target, unit, rule = (
                "multimodal_costs[].components[].amount_vnd (conditional)",
                "USD/container -> VND/container",
                "Explicit FX/rounding and MSC applicability/bundle assumptions; not fixed charter cost; never auto approve",
            )
        if field == "available_teu":
            target, unit, rule = (
                "model.trips[].capacity_teu",
                "TEU/trip",
                "Synthetic per-trip availability only; even TEU required; no nominal or fleet pooling",
            )
        if field == "selected_departure_utc":
            target, unit, rule = (
                "model.trips[].departure_at",
                "UTC",
                "Explicit fixture/trip binding; not a published sailing",
            )
        if field == "barge_arrival_utc":
            target, unit, rule = (
                "model.trips[].arrival_at",
                "UTC",
                "Arrival before HICT handling; buffer accounted separately once",
            )
        if field in ("ready_utc", "deadline_utc"):
            target, unit, rule = (
                "TV1 fixture linkage to model.shipments[].ready_at/cutoff_at",
                "UTC",
                "TV2 fixture is not a real order; shipment ownerTV1 must select/declare fixture",
            )
        if field in ("direct_total_vnd", "multimodal_total_vnd"):
            target, unit, rule = (
                "model shipment/pair VND coefficient (only complete scenario)",
                "VND/container",
                "Blank symbolic totals BLOCKED; no missing-price-as-zero; reconcile event components",
            )
        if field in ("distance_km", "original_distance_km", "alternative_distance_km"):
            unit, rule = (
                "km",
                "SIDECAR context only; never derive quote or observed time from distance",
            )
        if field in (
            "status",
            "verification_status",
            "logistics_ready",
            "f5_ready",
            "approved_for_model",
            "candidate_admissibility",
            "operational_status",
            "osm_path_classification",
        ):
            rule = "Preserve source flag exactly; use policy guard outside F5, never map into synthetic status to relabel source"
        forward.append(
            {
                "dataset": dataset["dataset"],
                "source_file": dataset["file"],
                "source_field": field,
                "target": target,
                "unit": unit,
                "rule": rule,
                "automatic_export": "false",
            }
        )
buffer = io.StringIO(newline="")
writer = csv.DictWriter(buffer, fieldnames=list(forward[0]), lineterminator="\n")
writer.writeheader()
writer.writerows(forward)
body = buffer.getvalue().encode("utf-8")
if "--check" in sys.argv:
    if (OUT / "source_field_mapping.csv").read_bytes() != body:
        raise ValueError("Forward TV2 field mapping differs")
else:
    (OUT / "source_field_mapping.csv").write_bytes(body)
print("Mapped", len(forward), "TV2 source columns")
