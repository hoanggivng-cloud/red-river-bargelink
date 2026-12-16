"""Conditional COST_MODEL v1: symbolic road costs, gross cash thresholds and stress tests.

All outputs go to a new version. Decimal arithmetic, no road-price calibration
from km, no source approval changes, no optimizer integration.
"""

import argparse
import csv
import hashlib
import importlib.util
import io
import json
from datetime import date
from decimal import ROUND_HALF_UP, Decimal
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BASE = ROOT / "data/research"
OUT = BASE / "cost-model-v1-2026-11-23"
VERSIONS = {
    "routing": "identity-routing-v1-2026-11-22",
    "road": "road-price-v1-2026-11-23",
    "handling": "handling-price-v1-2026-11-22",
    "barge": "barge-price-v1-2026-11-23",
}
D = Decimal


def require(ok, message):
    if not ok:
        raise ValueError(message)


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def jbytes(value):
    return (
        json.dumps(value, ensure_ascii=False, sort_keys=True, indent=2) + "\n"
    ).encode("utf-8")


def csvbytes(rows, fields=None):
    stream = io.StringIO(newline="")
    writer = csv.DictWriter(
        stream, fieldnames=fields or list(rows[0]), lineterminator="\n"
    )
    writer.writeheader()
    writer.writerows(rows)
    return stream.getvalue().encode("utf-8")


def number(value, places=2):
    return str(D(value).quantize(D(1).scaleb(-places), rounding=ROUND_HALF_UP))


def verify_protected():
    """Source Lock v2 (TV2-DATA-13L): the historical snapshot is verified by data/source_lock.py."""
    spec = importlib.util.spec_from_file_location("source_lock", ROOT / "data/source_lock.py")
    lock = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(lock)
    return len(lock.verify_historical_lock(OUT / "protected_inputs.json", ROOT))


def load_sources():
    audit = []

    def load(group, name, required):
        path = BASE / VERSIONS[group] / name
        with path.open(encoding="utf-8-sig", newline="") as stream:
            reader = csv.DictReader(stream)
            headers = reader.fieldnames
            rows = list(reader)
        require(set(required) <= set(headers), "Source schema mismatch: " + name)
        audit.append(
            {
                "dataset": group,
                "file": path.relative_to(ROOT).as_posix(),
                "row_count": len(rows),
                "columns": ";".join(headers),
                "sha256": digest(path),
                "check": "REQUIRED_COLUMNS_AND_STATE_CHECKED",
            }
        )
        return rows

    schemas = {
        key: read_json(BASE / value / "schema.json") for key, value in VERSIONS.items()
    }
    nodes = load(
        "routing",
        "nodes.csv",
        ["node_id", "name", "verification_status", "logistics_ready", "spatial_scope"],
    )
    raw = load(
        "routing",
        "routes.csv",
        [
            "route_id",
            "origin_id",
            "dest_id",
            "no_private_edge_count",
            "restriction_summary",
        ],
    )
    filtered = load(
        "routing",
        "routes_exclude_explicit_no_private.csv",
        ["route_id", "truck_access_status", "restriction_summary", "distance_km"],
    )
    road = load(
        "road",
        "prices.csv",
        [
            "price_id",
            "origin_id",
            "dest_id",
            "container_ft",
            "price_status",
            "price_vnd",
        ],
    )
    refs = load(
        "road",
        "reference_prices.csv",
        ["ref_id", "classification", "applicability", "auto_include"],
    )
    fees = load(
        "handling",
        "fees.csv",
        [
            "fee_id",
            "fact_id",
            "container_ft",
            "price_vnd",
            "vat_basis",
            "vat_percent",
            "source_id",
        ],
    )
    tariffs = load(
        "barge",
        "tariffs.csv",
        [
            "tariff_id",
            "price_usd",
            "temporal_status",
            "effective_at",
            "effective_until",
            "source_id",
        ],
    )
    candidates = load(
        "barge",
        "scenario_candidates.csv",
        [
            "tariff_id",
            "candidate_value_usd",
            "container_ft",
            "approved_for_model",
            "auto_include",
        ],
    )
    require(
        len(road) == 32
        and all(r["price_status"] == "MISSING" and r["price_vnd"] == "" for r in road),
        "Road prices no longer uniformly missing; new model review needed",
    )
    require(
        len(raw) == 16 and len(filtered) == 16 and len(nodes) == 12,
        "Routing scope mismatch",
    )
    require(
        all(
            r["approved_for_model"] == "false" and r["auto_include"] == "false"
            for r in candidates
        ),
        "Source MSC approval state changed",
    )
    require(
        all(r["applicability"] == "REFERENCE_ONLY" for r in refs),
        "Road references promoted",
    )
    require(
        schemas["barge"]["f5_ready"] is False and schemas["road"]["f5_ready"] is False,
        "Source readiness drift",
    )
    registries = {
        key: load(
            key,
            "source_registry.csv",
            [
                "source_id",
                "param_id",
                "unit",
                "quote",
                "source_url",
                "accessed_at",
                "evidence_file",
            ],
        )
        for key in VERSIONS
    }
    return {
        "nodes": nodes,
        "raw": raw,
        "filtered": filtered,
        "road": road,
        "fees": fees,
        "tariffs": tariffs,
        "candidates": candidates,
        "registries": registries,
        "schemas": schemas,
        "audit": audit,
    }


def fee(data, fact, size, vat=None):
    matches = [
        r
        for r in data["fees"]
        if r["fact_id"] == fact
        and r["container_ft"] == str(size)
        and (vat is None or r["vat_percent"] == str(vat))
    ]
    require(len(matches) == 1, "Ambiguous fee/VAT variant: " + fact)
    return matches[0]


def cash_parts(row, assumed_vat):
    amount = D(row["price_vnd"])
    require(row["unit"] == "VND/container", "Unsupported handling unit")
    if row["vat_basis"] == "INCLUSIVE":
        rate = D(row["vat_percent"]) / 100
        net = amount / (1 + rate)
        return net, amount - net, amount, "SOURCE_INCLUSIVE_COLUMN_NO_SECOND_VAT"
    require(row["vat_basis"] == "EXCLUSIVE", "Unknown tax basis")
    rate = D(str(assumed_vat)) / 100
    require(rate >= 0, "Negative VAT assumption")
    return (
        amount,
        amount * rate,
        amount * (1 + rate),
        "SYNTHETIC_VAT_ON_SOURCE_EXCLUSIVE_AMOUNT",
    )


def evaluate(data, scenario, size, config, fx=None):
    rate = D(str(fx if fx is not None else scenario["fx_vnd_per_usd"]))
    require(rate > 0, "FX must be positive")
    matches = [r for r in data["candidates"] if r["container_ft"] == str(size)]
    require(len(matches) == 1, "MSC equipment candidate missing")
    candidate = matches[0]
    source = next(
        r for r in data["tariffs"] if r["tariff_id"] == candidate["tariff_id"]
    )
    at = date.fromisoformat(config["as_of_local"])
    require(
        date.fromisoformat(source["effective_at"])
        <= at
        <= date.fromisoformat(source["effective_until"]),
        "MSC tariff expired/not effective for model date",
    )
    require(
        source["temporal_status"] == "WITHIN_PUBLISHED_VALIDITY"
        and source["direction"] == "EXPORT_ICD_TO_POL",
        "Wrong MSC tariff",
    )
    require(
        source["vat_basis"] == "INCLUSIVE_OF_TAX_AS_STATED", "MSC tax basis changed"
    )
    require(
        candidate["approved_for_model"] == "false",
        "Do not mutate or infer original approval",
    )
    v = scenario["hict_vat_column"]
    events = []
    for mode, event, fact, bundled in [
        ("ROAD", "HICT_TRUCK_RECEIPT", "H_TRUCK", False),
        ("ROAD", "HICT_YARD_TRUCK_FUEL", config["source_fuel_tier_fact_id"], False),
        ("MULTIMODAL", "ICD_TRUCK_RECEIPT", "QV_YARD", scenario["icd_receipt_bundled"]),
        ("MULTIMODAL", "ICD_BARGE_LOADING", "QV_BARGE", scenario["icd_load_bundled"]),
        (
            "MULTIMODAL",
            "HICT_BARGE_UNLOADING",
            "H_BARGE",
            scenario["hict_unload_bundled"],
        ),
    ]:
        row = fee(data, fact, size, v if fact.startswith("H_") else None)
        net, tax, gross, tax_status = cash_parts(
            row, scenario["exclusive_service_vat_percent"]
        )
        events.append(
            {
                "mode": mode,
                "event": event,
                "source_id": row["source_id"],
                "source_fee_id": row["fee_id"],
                "source_price_vnd": row["price_vnd"],
                "source_price_usd": "",
                "source_vat_basis": row["vat_basis"],
                "source_vat_percent": row["vat_percent"],
                "vat_assumption_percent": scenario["exclusive_service_vat_percent"]
                if row["vat_basis"] == "EXCLUSIVE"
                else "",
                "reference_net_vnd": number(net),
                "reference_vat_vnd": number(tax),
                "reference_gross_vnd": number(gross),
                "incremental_net_vnd": number(0 if bundled else net),
                "incremental_known_vat_vnd": number(0 if bundled else tax),
                "incremental_gross_vnd": number(0 if bundled else gross),
                "bundled_in_msc_assumption": str(bundled).lower(),
                "treatment": "ASSUMED_ALREADY_IN_MSC_NOT_EXTRA_CHARGED"
                if bundled
                else "ASSUMED_SEPARATELY_CHARGED",
                "tax_status": tax_status,
                "source_applicability": "UNVERIFIED_OR_CONDITIONAL_SOURCE_NOT_APPROVED",
            }
        )
    gross = D(candidate["candidate_value_usd"]) * rate
    events.append(
        {
            "mode": "MULTIMODAL",
            "event": "MSC_BARGE",
            "source_id": candidate["source_id"],
            "source_fee_id": source["tariff_id"],
            "source_price_vnd": "",
            "source_price_usd": candidate["candidate_value_usd"],
            "source_vat_basis": source["vat_basis"],
            "source_vat_percent": "",
            "vat_assumption_percent": "",
            "reference_net_vnd": "",
            "reference_vat_vnd": "",
            "reference_gross_vnd": number(gross),
            "incremental_net_vnd": "",
            "incremental_known_vat_vnd": "",
            "incremental_gross_vnd": number(gross),
            "bundled_in_msc_assumption": "false",
            "treatment": "CONDITIONAL_MSC_FEE_AT_SYNTHETIC_FX",
            "tax_status": "TAX_INCLUDED_UNKNOWN_BREAKDOWN_NO_ADDITIONAL_VAT",
            "source_applicability": "CONDITIONAL_USD_SCENARIO_ONLY",
        }
    )
    for event in events:
        event["cost_symbol"] = ""
        dataset = "barge" if event["event"] == "MSC_BARGE" else "handling"
        event["source_registry_file"] = (
            (BASE / VERSIONS[dataset] / "source_registry.csv")
            .relative_to(ROOT)
            .as_posix()
        )
    validate_events(events)
    ad = sum(
        (D(r["incremental_gross_vnd"]) for r in events if r["mode"] == "ROAD"), D(0)
    )
    am = sum(
        (D(r["incremental_gross_vnd"]) for r in events if r["mode"] == "MULTIMODAL"),
        D(0),
    )
    known_tax = {
        mode: sum(
            (
                D(r["incremental_known_vat_vnd"])
                for r in events
                if r["mode"] == mode and r["incremental_known_vat_vnd"] != ""
            ),
            D(0),
        )
        for mode in ["ROAD", "MULTIMODAL"]
    }
    return {
        "events": events,
        "ad": ad,
        "am": am,
        "k": am - ad,
        "barge_usd": D(candidate["candidate_value_usd"]),
        "external_handling": am - gross,
        "fx": rate,
        "known_tax": known_tax,
    }


def validate_events(events):
    keys = set()
    for event in events:
        key = (event["mode"], event["event"])
        require(key not in keys, "Duplicate physical event charged")
        keys.add(key)
        require(D(event["incremental_gross_vnd"]) >= 0, "Negative charged event")
        if event["bundled_in_msc_assumption"] == "true":
            require(
                D(event["incremental_gross_vnd"]) == 0, "Bundled event charged twice"
            )


def delta(k, truck_gap, unmodelled_delta=0):
    return D(k) - D(truck_gap) + D(unmodelled_delta)


def outcome(value):
    return (
        "MULTIMODAL_LOWER_SCENARIO_ONLY"
        if value < 0
        else "ROAD_LOWER_SCENARIO_ONLY"
        if value > 0
        else "BREAK_EVEN_SCENARIO_ONLY"
    )


def break_even_barge_usd(calc, gap, u=0):
    return (D(gap) + calc["ad"] - calc["external_handling"] - D(u)) / calc["fx"]


def assumptions(config, data):
    rows = []
    creation = read_json(OUT / "creation.json")
    keys = [
        "fx_vnd_per_usd",
        "exclusive_service_vat_percent",
        "hict_vat_column",
        "icd_receipt_bundled",
        "icd_load_bundled",
        "hict_unload_bundled",
    ]
    units = {
        "fx_vnd_per_usd": "VND/USD",
        "exclusive_service_vat_percent": "percent",
        "hict_vat_column": "percent",
    }
    for scenario in config["scenarios"]:
        for key in keys:
            value = (
                int(scenario[key]) if isinstance(scenario[key], bool) else scenario[key]
            )
            rows.append(
                {
                    "assumption_id": scenario["scenario"] + "." + key,
                    "scenario": scenario["scenario"],
                    "parameter": key,
                    "value": value,
                    "unit": units.get(key, "selector"),
                    "status": "synthetic",
                    "source_type": "synthetic",
                    "source_ref": "model_config.json",
                    "evidence_file": (OUT / "model_config.json")
                    .relative_to(ROOT)
                    .as_posix(),
                    "created_at_utc": creation["created_at_utc"],
                    "rationale": scenario["description"]
                    + "; "
                    + config["assumption_evidence"],
                }
            )
    for key, value, unit in [
        (
            "illustrative_truck_gap_vnd",
            config["illustrative_truck_gap_vnd"],
            "VND/container",
        ),
        ("unmodelled_delta_vnd", config["unmodelled_delta_vnd"], "VND/container"),
        ("shared_costs_cancel_assumption", 1, "selector"),
        ("direct_hict_receipt_and_fuel_separately_charged_assumption", 1, "selector"),
    ]:
        rows.append(
            {
                "assumption_id": "ALL." + key,
                "scenario": "ALL",
                "parameter": key,
                "value": value,
                "unit": unit,
                "status": "synthetic",
                "source_type": "synthetic",
                "source_ref": "model_config.json",
                "evidence_file": (OUT / "model_config.json")
                .relative_to(ROOT)
                .as_posix(),
                "created_at_utc": creation["created_at_utc"],
                "rationale": config["assumption_evidence"],
            }
        )
    for axis, values in config["sensitivity"].items():
        for index, value in enumerate(values):
            rows.append(
                {
                    "assumption_id": f"SENS.{axis}.{index}",
                    "scenario": "SENSITIVITY",
                    "parameter": axis,
                    "value": value,
                    "unit": "VND/USD" if axis == "fx_vnd_per_usd" else "VND/container",
                    "status": "synthetic",
                    "source_type": "synthetic",
                    "source_ref": "model_config.json",
                    "evidence_file": (OUT / "model_config.json")
                    .relative_to(ROOT)
                    .as_posix(),
                    "created_at_utc": creation["created_at_utc"],
                    "rationale": "Deterministic one-at-a-time stress axis, not a probability interval or public quote",
                }
            )
    return rows


def generate(config, data):
    require(
        config["shared_costs_cancel_assumption"]
        and config["direct_hict_receipt_and_fuel_separately_charged_assumption"],
        "This model requires explicit scope assumptions",
    )
    nodes = {r["node_id"]: r for r in data["nodes"]}
    raw = {(r["origin_id"], r["dest_id"]): r for r in data["raw"]}
    filtered = {(r["origin_id"], r["dest_id"]): r for r in data["filtered"]}
    origins = sorted({r["origin_id"] for r in data["road"]})
    results = []
    breakdown = []
    sensitivity = []
    route_audit = []
    for (origin, dest), route in filtered.items():
        route_audit.append(
            {
                "origin_id": origin,
                "dest_id": dest,
                "route_id": route["route_id"],
                "distance_km_context_only": route["distance_km"],
                "raw_explicit_no_private_count": raw[(origin, dest)][
                    "no_private_edge_count"
                ],
                "raw_restrictions": raw[(origin, dest)]["restriction_summary"],
                "filtered_restrictions": route["restriction_summary"],
                "truck_access_status": route["truck_access_status"],
                "interpretation": "FILTERED_SENSITIVITY_NOT_CONTAINER_ACCESS_APPROVAL",
                "logistics_ready": "false",
            }
        )
    for origin in origins:
        for size in [20, 40]:
            for s in config["scenarios"]:
                calc = evaluate(data, s, size, config)
                rid = f"CM1_{origin}_{size}_{s['scenario']}"
                common = {
                    "result_id": rid,
                    "origin_id": origin,
                    "origin_name": nodes[origin]["name"],
                    "container_ft": size,
                    "scenario": s["scenario"],
                }
                for event in calc["events"]:
                    breakdown.append(
                        dict(
                            common,
                            **event,
                            scenario_only="true",
                            logistics_ready="false",
                        )
                    )
                # Unknown costs stay blank. Shared symbols cancel only by explicit assumption.
                for mode, event, symbol in [
                    ("ROAD", "TRUCK_DIRECT_UNKNOWN", "T_D"),
                    ("MULTIMODAL", "TRUCK_FEEDER_UNKNOWN", "T_I"),
                    ("COMMON", "SEA_LOADING_OR_THC_COMMON", "C_common_THC"),
                    ("COMMON", "PUBLIC_INFRASTRUCTURE_COMMON", "C_common_INFRA"),
                    ("COMMON", "SEAL_DOC_OCEAN_OTHER_COMMON", "C_common_other"),
                ]:
                    empty = {key: "" for key in calc["events"][0]}
                    empty.update(
                        mode=mode,
                        event=event,
                        treatment="MISSING_SYMBOLIC_ROAD_COST"
                        if mode != "COMMON"
                        else "UNKNOWN_SHARED_COST_EQUALITY_ASSUMED",
                        source_applicability="MISSING_OR_UNVERIFIED_NOT_ZERO",
                        tax_status="UNVERIFIED",
                        bundled_in_msc_assumption="false",
                        cost_symbol=symbol,
                    )
                    breakdown.append(
                        dict(
                            common,
                            **empty,
                            scenario_only="true",
                            logistics_ready="false",
                        )
                    )
                gap = D(str(config["illustrative_truck_gap_vnd"]))
                u = D(str(config["unmodelled_delta_vnd"]))
                premium = calc["k"]
                results.append(
                    dict(
                        common,
                        direct_truck_price_vnd="",
                        feeder_truck_price_vnd="",
                        direct_total_vnd="",
                        multimodal_total_vnd="",
                        actual_delta_vnd="",
                        direct_nonroad_gross_vnd=number(calc["ad"]),
                        multimodal_nonroad_gross_vnd=number(calc["am"]),
                        msc_barge_usd=number(calc["barge_usd"]),
                        synthetic_fx_vnd_per_usd=number(calc["fx"]),
                        direct_separately_modelled_vat_vnd=number(
                            calc["known_tax"]["ROAD"]
                        ),
                        multimodal_separately_modelled_vat_vnd=number(
                            calc["known_tax"]["MULTIMODAL"]
                        ),
                        msc_tax_breakdown_vnd="",
                        truck_gap_break_even_vnd_at_u0=number(premium),
                        illustrative_truck_gap_vnd=number(gap),
                        illustrative_unmodelled_delta_vnd=number(u),
                        illustrative_delta_vnd=number(delta(premium, gap, u)),
                        barge_fee_break_even_usd_at_illustrative_gap=number(
                            break_even_barge_usd(calc, gap, u), 6
                        ),
                        illustrative_outcome=outcome(delta(premium, gap, u)),
                        actual_outcome="UNDETERMINED_MISSING_ROAD_PRICE",
                        direct_formula="T_D + A_D + C_common",
                        multimodal_formula="T_I + A_M + C_common + U",
                        delta_formula="K - (T_D-T_I) + U",
                        cheaper_condition="T_D-T_I > K+U",
                        icd_route_restrictions=filtered[(origin, "ICD001_GATE")][
                            "restriction_summary"
                        ],
                        port_route_restrictions=filtered[(origin, "PORT001_GATE")][
                            "restriction_summary"
                        ],
                        truck_access_status="UNVERIFIED",
                        scenario_only="true",
                        contains_synthetic_assumptions="true",
                        logistics_ready="false",
                        f5_ready="false",
                    )
                )
                for axis, values in config["sensitivity"].items():
                    for value in values:
                        sub = (
                            evaluate(data, s, size, config, fx=value)
                            if axis == "fx_vnd_per_usd"
                            else calc
                        )
                        g = D(str(value)) if axis == "truck_gap_vnd" else gap
                        ud = D(str(value)) if axis == "unmodelled_delta_vnd" else u
                        sensitivity.append(
                            dict(
                                common,
                                axis=axis,
                                axis_value=value,
                                axis_unit="VND/USD"
                                if axis == "fx_vnd_per_usd"
                                else "VND/container",
                                threshold_truck_gap_vnd=number(sub["k"] + ud),
                                illustrative_truck_gap_vnd=number(g),
                                delta_vnd=number(delta(sub["k"], g, ud)),
                                outcome=outcome(delta(sub["k"], g, ud)),
                                evaluation="ONE_AT_A_TIME_SYNTHETIC_STRESS_NOT_QUOTE",
                                scenario_only="true",
                                logistics_ready="false",
                            )
                        )
    require(len(results) == 48, "Expected 8 origins x 2 sizes x 3 scenarios")
    return results, breakdown, sensitivity, route_audit


def artifacts():
    protected = verify_protected()
    config = read_json(OUT / "model_config.json")
    data = load_sources()
    a = assumptions(config, data)
    results, breakdown, sensitivity, route_audit = generate(config, data)
    result = {
        "assumptions.csv": csvbytes(a),
        "cost_breakdown.csv": csvbytes(breakdown),
        "scenario_results.csv": csvbytes(results),
        "sensitivity.csv": csvbytes(sensitivity),
        "route_audit.csv": csvbytes(route_audit),
        "input_schema_audit.csv": csvbytes(data["audit"]),
    }
    # Numeric model parameters and calculated values have local, explicitly labelled provenance.
    creation = read_json(OUT / "creation.json")
    build_context = read_json(OUT / "calculation_context.json")
    proof = {}
    registry = []
    catalog = []
    with (ROOT / "data/source_registry.csv").open(
        encoding="utf-8-sig", newline=""
    ) as stream:
        headers = next(csv.reader(stream))

    def register(param, value, unit, status, explanation):
        quote = f"{param} = {value}; {explanation}"
        proof[param] = {
            "value": str(value),
            "unit": unit,
            "quote": quote,
            "status": status,
            "inputs_sha256": digest(OUT / "protected_inputs.json"),
        }
        record = dict.fromkeys(headers, "")
        record.update(
            source_id="CM1_" + param,
            param_id="COST_MODEL_V1." + param,
            node_id="COST_MODEL",
            field=param,
            value=value,
            unit=unit,
            source_url="local-calculation://cost-model-v1-2026-11-23/" + param,
            accessed_at=build_context["build_started_at_utc"],
            quote=quote,
            evidence_file=(OUT / "calculation_evidence.json")
            .relative_to(ROOT)
            .as_posix(),
            source_type=status,
            status=status if status == "synthetic" else "estimated",
            confidence_level="low",
            owner="TV2",
            note="UTC is frozen actual local build-start event, not external source access; local computation/assumption, not a carrier quote; deterministic, no RNG; "
            + explanation,
        )
        registry.append(record)
        catalog.append(
            {
                "param_id": record["param_id"],
                "name": param,
                "node_id": "COST_MODEL",
                "unit": unit,
                "data_type": "number",
                "priority": "P0",
                "owner": "TV2",
            }
        )

    for row in a:
        register(
            "ASSUMPTION." + row["assumption_id"],
            row["value"],
            row["unit"],
            "synthetic",
            row["rationale"],
        )
    for filename, rows in [
        ("scenario_results", results),
        ("sensitivity", sensitivity),
        ("cost_breakdown", breakdown),
    ]:
        for index, row in enumerate(rows):
            for field, value in row.items():
                if value != "" and (
                    "_vnd" in field or "_usd" in field or field == "axis_value"
                ):
                    unit = (
                        "VND/USD"
                        if "fx_" in field
                        or (
                            field == "axis_value"
                            and row.get("axis") == "fx_vnd_per_usd"
                        )
                        else "USD/container"
                        if "_usd" in field
                        else "VND/container"
                    )
                    register(
                        f"{filename}.{index}.{field}",
                        value,
                        unit,
                        "derived",
                        "Conditional scenario calculation; see cost_model.py, model_config.json and protected source IDs; never an actual shipment quote",
                    )
    result.update(
        {
            "source_registry.csv": csvbytes(registry, headers),
            "param_catalog.csv": csvbytes(catalog),
            "calculation_evidence.json": jbytes(proof),
            "schema.json": jbytes(
                {
                    "schema_version": "cost-model.1",
                    "source_versions": VERSIONS,
                    "as_of_local": config["as_of_local"],
                    "status": "SYNTHETIC_SCENARIOS_AND_SYMBOLIC_ROAD_GAP",
                    "logistics_ready": False,
                    "f5_ready": False,
                    "source_road_missing_count": 32,
                    "actual_price_totals_available": False,
                    "scenario_results": 48,
                    "cost_boundary": "Gross cash cost, not net-of-recoverable-VAT; unknown common costs symbolic; tax inside MSC not split",
                    "source_approval_unchanged": True,
                    "no_truck_price_from_km": True,
                    "delta_sign": "multimodal minus direct road; negative means multimodal cheaper only under displayed assumptions",
                }
            ),
            "validation.json": jbytes(
                {
                    "result": "PASS_SCENARIO_CALCULATION_ONLY",
                    "protected_files": protected,
                    "source_schemas": len(data["audit"]),
                    "assumptions": len(a),
                    "scenario_rows": len(results),
                    "breakdown_rows": len(breakdown),
                    "sensitivity_rows": len(sensitivity),
                    "route_rows": len(route_audit),
                    "registry_rows": len(registry),
                    "road_missing_unchanged": 32,
                    "logistics_ready": False,
                    "f5_ready": False,
                    "operational_feasibility_verified": False,
                }
            ),
        }
    )
    paths = [
        Path(__file__),
        ROOT / "data/tests/test_cost_model.py",
        OUT / "model_config.json",
        OUT / "creation.json",
        OUT / "calculation_context.json",
        OUT / "protected_inputs.json",
        OUT / "report.md",
        OUT / "event_mapping.csv",
    ]
    result["manifest.json"] = jbytes(
        {
            "schema_version": "cost-model.1",
            "created_at_utc": creation["created_at_utc"],
            "input_sha256": {p.relative_to(ROOT).as_posix(): digest(p) for p in paths},
            "output_sha256": {
                name: hashlib.sha256(body).hexdigest() for name, body in result.items()
            },
            "protected_files": protected,
            "reproduce": ".tools/road-routing/Scripts/python.exe data/cost_model.py --check",
            "logistics_ready": False,
            "f5_ready": False,
        }
    )
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    g = parser.add_mutually_exclusive_group(required=True)
    g.add_argument("--build", action="store_true")
    g.add_argument("--check", action="store_true")
    args = parser.parse_args()
    result = artifacts()
    for name, body in result.items():
        path = OUT / name
        if args.check:
            require(
                path.is_file() and path.read_bytes() == body,
                "Not reproducible: " + name,
            )
        else:
            path.write_bytes(body)
    print(
        f"PASS: {len(result)} COST_MODEL artifacts; 48 conditional scenarios; original 32 road prices MISSING; logistics_ready=false"
    )


if __name__ == "__main__":
    main()
