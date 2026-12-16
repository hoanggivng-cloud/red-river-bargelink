"""TV2 CAPACITY v1: per-voyage aggregate constraints, not a stowage approval.

Stdlib; no network on build; reads completed TV2 bundles without modifying them.
"""

from __future__ import annotations

import argparse
import gzip
import hashlib
import importlib.util
import json
import re
from collections import Counter
from decimal import Decimal

from schedule_time import (
    REGISTRY,
    ROOT,
    Text,
    csv_bytes,
    json_bytes,
    normal,
    parse,
    read_csv,
    read_json,
    require,
    sha,
)

OUT = ROOT / "data/research/capacity-v1-2026-11-23"
TIME = ROOT / "data/research/schedule-time-v1-2026-11-23"


def amount(value, *, integer=False, optional=False):
    if optional and value in (None, ""):
        return None
    require(not isinstance(value, bool), "Boolean is not a numeric quantity")
    result = Decimal(str(value))
    require(result.is_finite() and result >= 0, "Finite nonnegative amount required")
    require(
        not integer or result == result.to_integral_value(),
        "Whole container/TEU count required",
    )
    return result


def fmt(value):
    return "" if value is None else format(value, "f")


def teu_factor(container_ft):
    size = amount(container_ft, integer=True)
    require(size in (20, 40), "Only dry 20ft/40ft in scope")
    return int(size / 20)


def derive_available(parameters):
    """Used for explicit synthetic scenarios only; no actual nominal fallback."""
    nominal = amount(parameters.get("assumed_nominal_teu"), integer=True, optional=True)
    operational = amount(
        parameters.get("assumed_operational_teu"), integer=True, optional=True
    )
    booked = amount(parameters.get("previous_booked_teu"), integer=True, optional=True)
    held = amount(parameters.get("operator_hold_teu"), integer=True, optional=True)
    if nominal is not None and operational is not None:
        require(
            operational <= nominal, "Operational TEU cannot exceed nominal reference"
        )
    available_teu = None
    if all(value is not None for value in (operational, booked, held)):
        available_teu = operational - booked - held
        require(
            available_teu >= 0,
            "Existing commitments exceed operational TEU; do not clip to zero",
        )
    weight = [
        amount(parameters.get(key), optional=True)
        for key in (
            "assumed_operational_container_gross_kg",
            "previous_booked_container_gross_kg",
            "operator_hold_container_gross_kg",
        )
    ]
    available_gross = None
    if all(value is not None for value in weight):
        available_gross = weight[0] - weight[1] - weight[2]
        require(
            available_gross >= 0, "Existing mass commitments exceed operational budget"
        )
    return {
        "available_teu": available_teu,
        "available_container_gross_kg": available_gross,
    }


def check_trip(capacity, loads):
    """No pooling between trips. Unknown weights/capacities never count as zero.

    Optional per-box/layout limits are honored when supplied. Even complete
    aggregate checks leave unmodelled stability/draft/stowage UNVERIFIED.
    """
    n20 = n40 = 0
    known_gross = Decimal(0)
    missing_weight = 0
    failures = []
    for load in loads:
        quantity = amount(load["quantity"], integer=True)
        require(quantity > 0, "Allocation quantity must be positive")
        factor = teu_factor(load["container_ft"])
        if factor == 1:
            n20 += int(quantity)
        else:
            n40 += int(quantity)
        gross = amount(load.get("gross_kg_per_container"), optional=True)
        if gross is None:
            missing_weight += int(quantity)
        else:
            require(gross > 0, "Loaded container gross must be positive")
            known_gross += gross * quantity
            maximum = amount(
                capacity.get(f"max_{factor * 20}ft_gross_kg"), optional=True
            )
            if maximum is not None and gross > maximum:
                failures.append("PER_CONTAINER_GROSS_LIMIT")
    total_teu = Decimal(n20 + 2 * n40)
    limit_teu = amount(capacity.get("available_teu"), integer=True, optional=True)
    limit_weight = amount(capacity.get("available_container_gross_kg"), optional=True)
    teu_result = (
        "UNDETERMINED"
        if limit_teu is None
        else "FAIL"
        if total_teu > limit_teu
        else "PASS"
    )
    weight_result = "UNDETERMINED"
    if limit_weight is not None:
        if known_gross > limit_weight:
            weight_result = "FAIL"
        elif not missing_weight:
            weight_result = "PASS"
    if teu_result == "FAIL":
        failures.append("INSUFFICIENT_TEU")
    if weight_result == "FAIL":
        failures.append("GROSS_WEIGHT_OVER_BUDGET")
    for size, count in ((20, n20), (40, n40)):
        limit = amount(
            capacity.get(f"available_{size}ft_positions"), integer=True, optional=True
        )
        if limit is not None and count > limit:
            failures.append(f"{size}FT_POSITION_LIMIT")
    result = (
        "FAIL"
        if failures
        else "INCOMPLETE"
        if "UNDETERMINED" in (teu_result, weight_result)
        else "AGGREGATE_LIMITS_PASS"
    )
    return {
        "allocated_20ft": n20,
        "allocated_40ft": n40,
        "allocated_teu": fmt(total_teu),
        "allocated_container_gross_kg": "" if missing_weight else fmt(known_gross),
        "known_gross_lower_bound_kg": fmt(known_gross),
        "containers_missing_gross": missing_weight,
        "available_teu": fmt(limit_teu),
        "available_container_gross_kg": fmt(limit_weight),
        "remaining_teu": "" if limit_teu is None else fmt(limit_teu - total_teu),
        "remaining_container_gross_kg": ""
        if limit_weight is None or missing_weight
        else fmt(limit_weight - known_gross),
        "teu_result": teu_result,
        "weight_result": weight_result,
        "capacity_result": result,
        "capacity_failure_reasons": ";".join(dict.fromkeys(failures)),
        "stowage_stability_draft_status": "UNVERIFIED",
        "per_container_certification_status": "MISSING",
        "actual_capacity_result": "UNDETERMINED",
        "logistics_ready": "false",
        "f5_ready": "false",
    }


def validate_case(case, voyage_ids):
    lots = {lot["lot_id"]: lot for lot in case["lots"]}
    require(len(lots) == len(case["lots"]), "Duplicate lot ID")
    totals, pairs = Counter(), set()
    for lot in lots.values():
        teu_factor(lot["container_ft"])
        require(
            amount(lot["quantity"], integer=True) > 0, "Positive lot count required"
        )
        gross = amount(lot.get("gross_kg_per_container"), optional=True)
        require(gross is None or gross > 0, "Positive loaded gross required")
    for row in case["allocations"]:
        require(
            row["voyage_id"] in voyage_ids, "Unknown voyage; no implicit trip creation"
        )
        require(row["lot_id"] in lots, "Unknown lot")
        pair = row["lot_id"], row["voyage_id"]
        require(pair not in pairs, "Duplicate lot-voyage allocation")
        pairs.add(pair)
        quantity = amount(row["quantity"], integer=True)
        require(quantity > 0, "Positive whole allocation required")
        totals[row["lot_id"]] += int(quantity)
    require(
        all(
            totals[key] <= int(amount(lot["quantity"], integer=True))
            for key, lot in lots.items()
        ),
        "Lot allocated more than available across voyages",
    )
    return lots, totals


def source_facts():
    acquisitions = {
        row["evidence_file"].split("/")[-1]: row
        for row in read_json(OUT / "acquisition.json")
        if "evidence_file" in row
    }
    facts = []
    for raw_fact in read_json(OUT / "source_facts.json"):
        fact = dict(raw_fact)
        meta = acquisitions[fact["evidence"]]
        path = ROOT / meta["evidence_file"]
        require(
            meta["http_status"] == 200 and sha(path) == meta["sha256"],
            "Source bytes not confirmed",
        )
        raw = path.read_bytes()
        if raw[:2] == b"\x1f\x8b":
            raw = gzip.decompress(raw)
        parser = Text()
        parser.feed(raw.decode("utf-8"))
        require(
            normal(fact["quote"]) in normal(" ".join(parser.parts)),
            "Quote missing from source: " + fact["fact_id"],
        )
        tokens = []
        for token in re.findall(r"\d+(?:[.,]\d+)*", fact["quote"]):
            if "," in token:
                token = token.replace(".", "").replace(",", ".")
            elif "." in token and all(len(part) == 3 for part in token.split(".")[1:]):
                token = token.replace(".", "")
            tokens.append(Decimal(token))
        require(
            amount(fact["value"]) in tokens,
            "Quoted numeric value differs: " + fact["fact_id"],
        )
        parse(meta["accessed_at"])
        fact.update(
            source_id="CP1_" + fact["fact_id"],
            source_url=meta["url"],
            accessed_at=meta["accessed_at"],
            evidence_file=meta["evidence_file"],
            evidence_sha256=meta["sha256"],
            approved_as_actual_booking_capacity="false",
            logistics_ready="false",
        )
        facts.append(fact)
    return facts


def generate():
    # Source Lock v2 (TV2-DATA-13L): the historical snapshot is verified by data/source_lock.py.
    spec = importlib.util.spec_from_file_location("source_lock", ROOT / "data/source_lock.py")
    lock = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(lock)
    protected = lock.verify_historical_lock(OUT / "protected_inputs.json", ROOT)
    config, cases = (
        read_json(OUT / "model_config.json"),
        read_json(OUT / "fixture_cases.json"),
    )
    facts = source_facts()
    by_fact = {fact["fact_id"]: fact for fact in facts}
    created = read_json(OUT / "creation.json")["created_at_utc"]
    time_config = read_json(TIME / "model_config.json")
    time_rows = read_csv(TIME / "scenario_times.csv")
    time_index = {row["case_id"]: row for row in time_rows}
    actual_schedule = read_csv(TIME / "actual_schedule.csv")[0]
    require(
        actual_schedule["status"] == "MISSING" and not actual_schedule["departure_utc"],
        "Actual schedule changed; review before linking",
    )
    audits = []
    for directory, filename in (
        ("identity-routing-v1-2026-11-22", "nodes.csv"),
        ("identity-routing-v1-2026-11-22", "routes.csv"),
        ("handling-price-v1-2026-11-22", "fees.csv"),
        ("road-price-v1-2026-11-23", "prices.csv"),
        ("barge-price-v1-2026-11-23", "tariffs.csv"),
        ("cost-model-v1-2026-11-23", "scenario_results.csv"),
        ("schedule-time-v1-2026-11-23", "scenario_times.csv"),
        ("schedule-time-v1-2026-11-23", "actual_schedule.csv"),
    ):
        path = ROOT / "data/research" / directory / filename
        records = read_csv(path)
        require(
            records and all(row["logistics_ready"] == "false" for row in records),
            "Source readiness drift",
        )
        audits.append(
            {
                "source_file": path.relative_to(ROOT).as_posix(),
                "rows": len(records),
                "columns": ";".join(records[0]),
                "sha256": sha(path),
                "read_only": "true",
            }
        )
    registry, catalog = [], []

    def register(field, value, unit, reason, source=None):
        sid = "CP1_" + field
        row = dict.fromkeys(REGISTRY, "")
        row.update(
            source_id=sid,
            param_id="CAPACITY_V1." + field,
            node_id=source["entity_id"] if source else "CAPACITY_MODEL",
            field=field,
            value=value,
            unit=unit,
            source_url=source["source_url"]
            if source
            else "local-calculation://capacity-v1-2026-11-23/" + field,
            accessed_at=source["accessed_at"] if source else created,
            published_at=source["published_at"] if source else "",
            quote=source["quote"]
            if source
            else field + " = " + str(value) + "; " + reason,
            evidence_file=source["evidence_file"]
            if source
            else (OUT / "calculation_evidence.json").relative_to(ROOT).as_posix(),
            source_type=source["source_type"] if source else "synthetic",
            status=source["status"] if source else "synthetic",
            confidence_level=source["confidence_level"] if source else "low",
            owner="TV2",
            note=reason,
        )
        registry.append(row)
        catalog.append(
            {
                "param_id": row["param_id"],
                "name": field,
                "node_id": row["node_id"],
                "unit": unit,
                "data_type": "number" if unit != "UTC" else "datetime",
                "priority": "P0",
                "owner": "TV2",
            }
        )
        return sid

    for fact in facts:
        register(
            fact["fact_id"],
            fact["value"],
            fact["unit"],
            fact["note"] + " " + fact["source_location"],
            fact,
        )
    for size in (20, 40):
        register(
            "TEU_FACTOR_" + str(size),
            teu_factor(size),
            "TEU/container",
            "User/AGENTS project accounting convention, not a physical stowage guarantee; 20ft=1TEU and40ft=2TEU.",
        )
    vessels = []
    for entity in ("TAN_CANG_011", "TAN_CANG_012", "NAM_DUONG_54", "NAM_DUONG_98"):
        items = [fact for fact in facts if fact["entity_id"] == entity]
        nominal = next(fact for fact in items if fact["field"] == "nominal_teu")
        weight = next(
            (fact for fact in items if fact["field"] == "published_deadweight_t"), None
        )
        vessels.append(
            {
                "vessel_reference_id": entity,
                "nominal_teu": nominal["value"],
                "published_deadweight_t": weight["value"] if weight else "",
                "operational_teu": "",
                "bookable_teu": "",
                "bookable_container_gross_kg": "",
                "max_20ft_boxes": "",
                "max_40ft_boxes": "",
                "max_20ft_gross_kg": "",
                "max_40ft_gross_kg": "",
                "current_exact_od_voyage": "UNVERIFIED",
                "temporal_status": nominal["temporal_status"],
                "source_ids": ";".join(fact["source_id"] for fact in items),
                "logistics_ready": "false",
            }
        )
    voyages = []
    departure = time_config["synthetic_windows"]["departure"]
    for raw in config["voyages"]:
        voyages.append(
            {
                **raw,
                "origin_id": "ICD001_BERTH",
                "dest_id": "PORT001_BERTH",
                "departure_utc": departure,
                "actual_vessel_assignment": "MISSING",
                "schedule_evidence_file": (TIME / "model_config.json")
                .relative_to(ROOT)
                .as_posix(),
                "logistics_ready": "false",
            }
        )
        register(
            "VOYAGE." + raw["voyage_id"] + ".departure",
            departure,
            "UTC",
            "Explicit synthetic selected-departure fixture from SCHEDULE_TIME; distinct hypothetical boat, no frequency-based generation.",
        )
    require(
        len({row["voyage_id"] for row in voyages}) == len(voyages),
        "Duplicate voyage ID",
    )
    require(
        len({row["physical_vessel_id"] for row in voyages}) == len(voyages),
        "Same boat cannot represent simultaneous independent capacity",
    )
    caps, assumptions = [], []
    for scenario, values in config["scenarios"].items():
        require(
            amount(values["assumed_nominal_teu"])
            == amount(by_fact[config["nominal_reference_fact"]]["value"]),
            "Nominal reference mismatch",
        )
        require(
            amount(values["assumed_operational_container_gross_kg"])
            <= amount(by_fact[config["deadweight_reference_fact"]]["value"]) * 1000,
            "Synthetic cargo gross above published deadweight reference",
        )
        for key, value in values.items():
            unit = "kg" if key.endswith("kg") else "TEU"
            reason = "Author-selected capacity stress assumption, not measured season/current vessel limit/bookings. Nominal96TEU is a hypothetical type reference; other components independently synthetic. kg budget includes container tare and cargo but is not DWT minus a known noncargo inventory."
            sid = register("ASSUMPTION." + scenario + "." + key, value, unit, reason)
            assumptions.append(
                {
                    "scenario": scenario,
                    "parameter": key,
                    "value": value,
                    "unit": unit,
                    "source_id": sid,
                    "status": "synthetic",
                    "reason": reason,
                    "logistics_ready": "false",
                }
            )
        available = derive_available(values)
        for voyage in voyages:
            cap = {
                "scenario": scenario,
                "voyage_id": voyage["voyage_id"],
                "physical_vessel_id": voyage["physical_vessel_id"],
                "departure_utc": departure,
                **values,
                **{key: fmt(value) for key, value in available.items()},
                "available_20ft_positions": "",
                "available_40ft_positions": "",
                "max_20ft_gross_kg": "",
                "max_40ft_gross_kg": "",
                "status": "synthetic",
                "logistics_ready": "false",
                "f5_ready": "false",
            }
            caps.append(cap)
            for key, value in available.items():
                register(
                    "CAPACITY." + scenario + "." + voyage["voyage_id"] + "." + key,
                    fmt(value),
                    "kg" if key.endswith("kg") else "TEU",
                    "Operational budget minus previous booking minus operator hold, within this synthetic trip only.",
                )
    cap_index = {(row["scenario"], row["voyage_id"]): row for row in caps}
    lots_out, allocations, reconciliation, time_checks, checks = [], [], [], [], []
    for case in cases:
        lots, totals = validate_case(case, {row["voyage_id"] for row in voyages})
        for lot in case["lots"]:
            lots_out.append(
                {
                    "case_id": case["case_id"],
                    **{
                        key: "" if value is None else value
                        for key, value in lot.items()
                    },
                    "status": "synthetic",
                    "weight_basis": "CONTAINER_GROSS_CARGO_PLUS_TARE",
                    "logistics_ready": "false",
                }
            )
            reconciliation.append(
                {
                    "case_id": case["case_id"],
                    "lot_id": lot["lot_id"],
                    "lot_quantity": lot["quantity"],
                    "allocated_quantity": totals[lot["lot_id"]],
                    "unallocated_quantity": lot["quantity"] - totals[lot["lot_id"]],
                    "status": "synthetic",
                }
            )
            for key, value in lot.items():
                if (
                    key in ("container_ft", "quantity", "gross_kg_per_container")
                    and value is not None
                ):
                    register(
                        "LOT." + case["case_id"] + "." + lot["lot_id"] + "." + key,
                        value,
                        {
                            "container_ft": "ft",
                            "quantity": "container",
                            "gross_kg_per_container": "kg/container",
                        }[key],
                        "Author-defined dummy export shipment; no real customer, measured mass or booking.",
                    )
        for index, allocation in enumerate(case["allocations"]):
            allocations.append(
                {
                    "case_id": case["case_id"],
                    "allocation_id": case["case_id"] + "_" + str(index + 1),
                    **allocation,
                    "status": "synthetic",
                }
            )
            register(
                "ALLOCATION." + case["case_id"] + "." + str(index + 1),
                allocation["quantity"],
                "container",
                "Explicit lot quantity on selected synthetic voyage; experiments independent, not aggregated across scenarios/cases.",
            )
        for scenario in config["scenarios"]:
            for voyage in voyages:
                assigned, link_rows = [], []
                for allocation in case["allocations"]:
                    if allocation["voyage_id"] != voyage["voyage_id"]:
                        continue
                    lot = lots[allocation["lot_id"]]
                    source_case = f"{lot['origin_id']}_{lot['container_ft']}_{scenario}_{lot['time_fixture']}_MULTIMODAL"
                    source = time_index[source_case]
                    require(
                        source["selected_departure_utc"] == voyage["departure_utc"],
                        "Linked time fixture has different voyage departure",
                    )
                    assigned.append({**lot, "quantity": allocation["quantity"]})
                    link = {
                        "case_id": case["case_id"],
                        "scenario": scenario,
                        "voyage_id": voyage["voyage_id"],
                        "lot_id": lot["lot_id"],
                        "allocated_quantity": allocation["quantity"],
                        "schedule_time_case_id": source_case,
                        "ready_utc": source["ready_utc"],
                        "selected_departure_utc": source["selected_departure_utc"],
                        "deadline_utc": source["deadline_utc"],
                        "source_time_result": source["result"],
                        "source_failure_reasons": source["failure_reasons"],
                        "source_file": (TIME / "scenario_times.csv")
                        .relative_to(ROOT)
                        .as_posix(),
                        "status": "synthetic",
                        "logistics_ready": "false",
                    }
                    time_checks.append(link)
                    link_rows.append(link)
                result = check_trip(
                    cap_index[(scenario, voyage["voyage_id"])], assigned
                )
                time_result = (
                    "NOT_APPLICABLE_EMPTY_TRIP"
                    if not assigned
                    else "FAIL"
                    if any(
                        row["source_time_result"] != "SYNTHETIC_TIME_PASS"
                        for row in link_rows
                    )
                    else "PASS"
                )
                combined = (
                    "CAPACITY_FAIL"
                    if result["capacity_result"] == "FAIL"
                    else "TIME_FAIL"
                    if time_result == "FAIL"
                    else "INCOMPLETE"
                    if result["capacity_result"] == "INCOMPLETE"
                    else "EMPTY_TRIP"
                    if not assigned
                    else "SYNTHETIC_AGGREGATE_AND_TIME_CHECKS_PASS"
                )
                output = {
                    "case_id": case["case_id"],
                    "scenario": scenario,
                    "voyage_id": voyage["voyage_id"],
                    "departure_utc": voyage["departure_utc"],
                    "assigned_lots": len(assigned),
                    **result,
                    "time_result": time_result,
                    "combined_result": combined,
                    "status": "synthetic",
                }
                checks.append(output)
                for key, value in result.items():
                    if (
                        key.endswith(("_teu", "_kg"))
                        or key
                        in (
                            "allocated_20ft",
                            "allocated_40ft",
                            "containers_missing_gross",
                        )
                    ) and value != "":
                        register(
                            "CHECK."
                            + case["case_id"]
                            + "."
                            + scenario
                            + "."
                            + voyage["voyage_id"]
                            + "."
                            + key,
                            value,
                            "kg"
                            if key.endswith("_kg")
                            else "TEU"
                            if key.endswith("_teu")
                            else "container",
                            "Deterministic per-voyage synthetic constraint arithmetic, see calculation evidence and allocations; no operational approval.",
                        )
    actual = [
        {
            "origin_id": "ICD001_BERTH",
            "dest_id": "PORT001_BERTH",
            "voyage_id": "",
            "vessel_id": "",
            "departure_utc": "",
            "nominal_teu": "",
            "operational_teu": "",
            "bookable_teu": "",
            "bookable_container_gross_kg": "",
            "max_20ft_boxes": "",
            "max_40ft_boxes": "",
            "status": "MISSING",
            "exact_od_vessel_confirmation": "UNVERIFIED",
            "source_url": "",
            "accessed_at": "",
            "logistics_ready": "false",
            "f5_ready": "false",
        }
    ]
    require(
        len(checks) == len(cases) * len(config["scenarios"]) * len(voyages),
        "Incomplete case coverage",
    )
    require(
        len({row["source_id"] for row in registry}) == len(registry),
        "Duplicate registry parameter",
    )
    validation = {
        "validation_status": "PASS",
        "scope": "Internal schema/provenance/arithmetic/protected-input validation only; test-suite results in verification.md; not logistics verification",
        "protected_files": len(protected),
        "source_facts": len(facts),
        "vessel_references": len(vessels),
        "synthetic_voyages": len(voyages),
        "capacity_scenarios": len(caps),
        "fixture_cases": len(cases),
        "capacity_checks": len(checks),
        "allocation_time_links": len(time_checks),
        "capacity_status_counts": dict(
            Counter(row["capacity_result"] for row in checks)
        ),
        "combined_status_counts": dict(
            Counter(row["combined_result"] for row in checks)
        ),
        "actual_capacity": "MISSING",
        "logistics_ready": False,
        "f5_ready": False,
    }
    documents = [
        {
            "evidence_file": row["evidence_file"],
            "source_url": row["url"],
            "accessed_at": row["accessed_at"],
            "sha256": row["sha256"],
            "http_status": row["http_status"],
            "robots_allowed": row["robots_allowed"],
            "method": "HTTP_ORIGINAL_BYTES",
        }
        for row in read_json(OUT / "acquisition.json")
        if "evidence_file" in row
    ]
    files = {
        "source_parameters.csv": csv_bytes(facts),
        "source_documents.csv": csv_bytes(documents),
        "input_schema_audit.csv": csv_bytes(audits),
        "vessel_references.csv": csv_bytes(vessels),
        "actual_capacity.csv": csv_bytes(actual),
        "voyages.csv": csv_bytes(voyages),
        "assumptions.csv": csv_bytes(assumptions),
        "capacity_scenarios.csv": csv_bytes(caps),
        "shipment_fixtures.csv": csv_bytes(lots_out),
        "allocation_fixtures.csv": csv_bytes(allocations),
        "lot_reconciliation.csv": csv_bytes(reconciliation),
        "allocation_time_checks.csv": csv_bytes(time_checks),
        "capacity_checks.csv": csv_bytes(checks),
        "source_registry.csv": csv_bytes(registry, REGISTRY),
        "param_catalog.csv": csv_bytes(catalog),
        "validation.json": json_bytes(validation),
        "calculation_evidence.json": json_bytes(
            {
                "local_creation_event_utc": created,
                "not_external_access": True,
                "config": config,
                "fixture_cases": cases,
                "capacity_scenarios": caps,
                "capacity_checks": checks,
                "time_links": time_checks,
            }
        ),
        "schema.json": json_bytes(
            {
                "version": "CAPACITY_V1",
                "registry_columns": REGISTRY,
                "blank_means": "MISSING not zero",
                "capacity_levels": [
                    "NOMINAL_REFERENCE",
                    "OPERATIONAL_LIMIT",
                    "BOOKABLE_AFTER_COMMITMENTS_AND_HOLDS",
                ],
                "units": {
                    "slots": "TEU",
                    "gross_mass": "kg including container tare",
                    "published_deadweight": "t, never directly bookable cargo",
                    "timestamps": "UTC",
                },
                "grouping_key": ["case_id", "scenario", "voyage_id"],
                "scope": config["unknowns"],
                "logistics_ready": False,
            }
        ),
    }
    inputs = [
        OUT / name
        for name in (
            "creation.json",
            "acquisition.json",
            "source_facts.json",
            "model_config.json",
            "fixture_cases.json",
            "protected_inputs.json",
            "report.md",
            "data_gaps.csv",
            "search_log.md",
            "fetch_sources.py",
        )
    ]
    inputs += sorted((OUT / "evidence").glob("*"))
    inputs += [
        ROOT / "data/capacity.py",
        ROOT / "data/tests/test_capacity.py",
        ROOT / "data/schedule_time.py",
        ROOT / "AGENTS.md",
    ]
    require(
        all(path.is_file() for path in inputs), "Missing versioned input/document/test"
    )
    files["manifest.json"] = json_bytes(
        {
            "version": "capacity-v1-2026-11-23",
            "created_at_utc": created,
            "input_sha256": {
                path.relative_to(ROOT).as_posix(): sha(path) for path in inputs
            },
            "output_sha256": {
                key: hashlib.sha256(value).hexdigest() for key, value in files.items()
            },
            "protected_files": len(protected),
            "protected_inputs_file": "protected_inputs.json",
            "reproduce": ".tools/road-routing/Scripts/python.exe data/capacity.py --check",
            "tests": ".tools/road-routing/Scripts/python.exe -m unittest discover -s data/tests -p test_capacity.py -v",
            "network_on_rebuild": False,
            "logistics_ready": False,
            "f5_ready": False,
        }
    )
    return files, validation


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    files, validation = generate()
    for name, content in files.items():
        path = OUT / name
        if args.check:
            require(
                path.is_file() and path.read_bytes() == content,
                "Artifact differs or missing: " + name,
            )
        else:
            path.write_bytes(content)
    print(
        json.dumps(
            {"check": args.check, "artifacts": len(files), **validation},
            ensure_ascii=True,
        )
    )


if __name__ == "__main__":
    main()
