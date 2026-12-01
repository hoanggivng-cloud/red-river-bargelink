"""TV2 research dataset staging: fail closed without explicit TV1 inputs.

No MILP import/call, source mutation, invented coefficient or operational claim.
"""

import argparse
import copy
import json
from datetime import datetime, timedelta
from decimal import Decimal, InvalidOperation
from pathlib import Path

import data_contract as dc

ROOT = dc.ROOT
OUT = ROOT / "data/research/research-dataset-v1-2026-11-24"
CONTRACT = dc.OUT
DATASETS = {
    "IDENTITY": ("identity-routing-v1-2026-11-22", "nodes.csv"),
    "ROUTING": ("identity-routing-v1-2026-11-22", "routes.csv"),
    "ROAD_ACCESS": ("road-access-v1-2026-11-23", "alternative_routes.csv"),
    "HANDLING_PRICE": ("handling-price-v1-2026-11-22", "fees.csv"),
    "ROAD_PRICE": ("road-price-v1-2026-11-23", "prices.csv"),
    "BARGE_PRICE": ("barge-price-v1-2026-11-23", "scenario_candidates.csv"),
    "COST_MODEL": ("cost-model-v1-2026-11-23", "scenario_results.csv"),
    "SCHEDULE": ("schedule-time-v1-2026-11-23", "scenario_times.csv"),
    "CAPACITY": ("capacity-v1-2026-11-23", "capacity_scenarios.csv"),
}


def verify_contract():
    manifest = json.loads((CONTRACT / "manifest.json").read_text(encoding="utf-8"))
    for name, expected in manifest["source_inputs_sha256"].items():
        dc.require(
            dc.sha((ROOT / name).read_bytes()) == expected,
            "Contract source changed: " + name,
        )
    for name, expected in manifest["package_sha256"].items():
        dc.require(
            dc.sha((CONTRACT / name).read_bytes()) == expected,
            "Contract artifact changed: " + name,
        )
    for name, expected in json.loads((CONTRACT / "f5_source_lock.json").read_text())[
        "sha256"
    ].items():
        dc.require(
            dc.sha((ROOT / name).read_bytes()) == expected,
            "F5 source/fixture changed: " + name,
        )


def sources():
    verify_contract()
    snapshot = dc.Snapshot()
    tables = {key: snapshot.rows(*value) for key, value in DATASETS.items()}
    return tables, snapshot.used


def number(value):
    dc.require(
        type(value) in (int, float, str, Decimal), "Explicit numeric value required"
    )
    try:
        result = Decimal(str(value))
    except InvalidOperation as error:
        raise ValueError("Invalid numeric input") from error
    dc.require(result.is_finite() and result >= 0, "Finite nonnegative number required")
    return result


def utc(value):
    result = datetime.fromisoformat(value)
    dc.require(result.utcoffset() == timedelta(0), "UTC aware timestamp required")
    return result


def road_deadlines(model, records):
    result = []
    for shipment in model.shipments:
        row = records.get(shipment.id, {})
        if row.get("planned_elapsed_h") is None:
            result.append(
                {
                    "shipment": shipment.id,
                    "status": "BLOCKED",
                    "reason": "MISSING_ROAD_PLANNED_ELAPSED",
                }
            )
            continue
        try:
            dc.require(
                row.get("reason") and row.get("source_ref"),
                "Road duration reason/source required",
            )
            duration = number(row["planned_elapsed_h"])
            microseconds = duration * 3_600_000_000
            dc.require(
                microseconds == microseconds.to_integral_value(),
                "Duration precision exceeds microseconds",
            )
            ready = shipment.ready_at + timedelta(microseconds=int(microseconds))
            result.append(
                {
                    "shipment": shipment.id,
                    "planned_arrival_utc": ready.isoformat().replace("+00:00", "Z"),
                    "deadline_utc": shipment.cutoff_at.isoformat().replace(
                        "+00:00", "Z"
                    ),
                    "status": "PASS" if ready <= shipment.cutoff_at else "FAIL",
                    "reason": "ALL_RUN_WAIT_HANDLING_BUFFER_INCLUDED_ONCE",
                }
            )
        except (ValueError, OverflowError) as error:
            result.append(
                {"shipment": shipment.id, "status": "BLOCKED", "reason": str(error)}
            )
    return result


def eligible(model, pair):
    shipment = next(s for s in model.shipments if s.id == pair.shipment)
    trip = next(j for j in model.trips if j.id == pair.trip)
    return (
        shipment.terminal == trip.terminal
        and shipment.ready_at + timedelta(hours=pair.drayage_h) <= trip.departure_at
        and trip.arrival_at + timedelta(hours=pair.terminal_buffer_h)
        <= shipment.cutoff_at
        and pair.p_bps <= model.beta_bps
    )


def weight_precheck(model, gross, budgets):
    """Conservative sufficient test for every allocation F5 can choose.

    Whole-lot container gross includes tare+cargo; never vehicle-combination
    weight. Failure does not prove no feasible plan exists: MILP has no kg R2.
    """
    result = []
    for trip in model.trips:
        rows = [
            pair
            for pair in model.pairs
            if pair.trip == trip.id and eligible(model, pair)
        ]
        ids = [pair.shipment for pair in rows]
        budget = budgets.get(trip.id, {})
        missing = [key for key in ids if gross.get(key, {}).get("kg_per_lot") is None]
        if budget.get("available_container_gross_kg") is None or missing:
            result.append(
                {
                    "trip": trip.id,
                    "status": "BLOCKED",
                    "reason": "MISSING_GROSS_OR_AVAILABLE_WEIGHT",
                    "missing_shipments": missing,
                }
            )
            continue
        try:
            dc.require(
                budget.get("source_ref") and budget.get("reason"),
                "Weight budget source/reason required",
            )
            limit = number(budget["available_container_gross_kg"])
            used = Decimal(0)
            for key in ids:
                row = gross[key]
                dc.require(
                    row.get("reason") and row.get("source_ref"),
                    "Lot gross source/reason required",
                )
                amount = number(row["kg_per_lot"])
                dc.require(amount > 0, "Loaded lot gross must be positive")
                used += amount
            result.append(
                {
                    "trip": trip.id,
                    "all_eligible_lots_gross_kg": str(used),
                    "available_container_gross_kg": str(limit),
                    "status": "PASS" if used <= limit else "BLOCKED",
                    "reason": "CONSERVATIVE_ALL_ELIGIBLE_LOTS_TEST"
                    if used <= limit
                    else "CANNOT_GUARANTEE_WEIGHT_FOR_ALL_F5_ALLOCATIONS_NOT_PROOF_OF_INFEASIBILITY",
                }
            )
        except ValueError as error:
            result.append({"trip": trip.id, "status": "BLOCKED", "reason": str(error)})
    return result


def assign(payload, pointer, value):
    dc.require(pointer.startswith("/"), "JSON pointer required")
    keys = pointer.strip("/").split("/")
    node = payload
    for key in keys[:-1]:
        node = node[int(key)] if isinstance(node, list) else node[key]
    key = int(keys[-1]) if isinstance(node, list) else keys[-1]
    node[key] = value


def convert(request, tables):
    payload = copy.deepcopy(request.get("f5_input"))
    dc.require(isinstance(payload, dict), "TV1 must supply the F5 input template")
    lineage = []
    seen = set()
    for binding in request.get("source_bindings", []):
        dataset = binding["dataset"]
        dc.require(
            dataset in tables and binding.get("key"),
            "Explicit dataset and unique row key required",
        )
        matches = [
            row
            for row in tables[dataset]
            if all(row.get(k) == str(v) for k, v in binding["key"].items())
        ]
        dc.require(len(matches) == 1, "Ambiguous/missing source row")
        row = matches[0]
        value = row[binding["field"]]
        dc.require(value not in (None, ""), "MISSING source value; no zero fallback")
        pointer = binding["target"]
        allowed = {
            ("CAPACITY", "available_teu"): "capacity_teu",
            ("SCHEDULE", "selected_departure_utc"): "departure_at",
            ("SCHEDULE", "barge_arrival_utc"): "arrival_at",
            ("IDENTITY", "node_id"): None,
            ("COST_MODEL", "direct_total_vnd"): "truck_vnd_per_container",
            ("COST_MODEL", "multimodal_total_vnd"): "multimodal_vnd_per_container",
        }
        dc.require(
            (dataset, binding["field"]) in allowed,
            "Raw charges/distances cannot become a complete F5 coefficient",
        )
        suffix = allowed[(dataset, binding["field"])]
        dc.require(
            suffix is None or pointer.endswith("/" + suffix),
            "Source field/target unit mismatch",
        )
        dc.require(pointer not in seen, "Duplicate target binding")
        seen.add(pointer)
        # No implicit price/time/USD conversion; require existing integer or UTC.
        transform = binding["conversion"]
        if transform == "integer_exact":
            amount = number(value)
            dc.require(
                amount == amount.to_integral_value(),
                "Fractional source needs explicit TV1 conversion",
            )
            value = int(amount)
        elif transform == "utc_exact":
            value = utc(value).isoformat().replace("+00:00", "Z")
        else:
            dc.require(
                transform == "identifier_exact", "Unsupported or implicit conversion"
            )
        joint = request.get("scenario_id")
        dc.require(
            binding.get("joint_scenario_id") == joint and joint,
            "Binding scenario mismatch",
        )
        if dataset in ("COST_MODEL", "CAPACITY", "SCHEDULE"):
            dc.require(
                "scenario" in binding["key"], "Scenario axis must be part of row key"
            )
        dc.require(
            dataset != "ROAD_PRICE",
            "Actual ROAD_PRICE remains MISSING; TV1 scenario assumption required",
        )
        if "cost" in pointer or "vnd" in pointer:
            dc.require(
                binding.get("accounting_reason")
                and binding.get("tv1_approved_conversion"),
                "Cost boundary/FX/VAT approval required",
            )
        assign(payload, pointer, value)
        lineage.append({**binding, "resolved_value": value})
    return payload, lineage


def prepare(request, tables):
    blocked = []
    if request.get("mode") != "RESEARCH_SCENARIO":
        blocked.append("SOURCE_DATA_NOT_EXPORTABLE_TO_SYNTHETIC_ONLY_F5")
    provision = request.get("tv1_provision", {})
    if not (
        provision.get("provided_by")
        and provision.get("source_ref")
        and provision.get("research_approved") is True
    ):
        blocked.append("TV1_PROVISION_AND_RESEARCH_APPROVAL_REQUIRED")
    if not request.get("f5_input"):
        blocked.append("SHIPMENTS_DEADLINES_COST_RISK_CO2_POLICY_FIXTURE_REQUIRED")
    if blocked:
        return {"status": "BLOCKED", "blockers": blocked, "f5_payload": None}
    try:
        payload, lineage = convert(request, tables)
        dc.require(
            payload["scenario_id"] == request["scenario_id"],
            "Request/payload scenario mismatch",
        )
        model = dc.F5Input.model_validate(payload)
        external = request.get("external_checks", {})
        roads = road_deadlines(model.model, external.get("road_times", {}))
        weights = weight_precheck(
            model.model,
            external.get("shipment_gross", {}),
            external.get("trip_weight_budgets", {}),
        )
        dc.require(
            all(row["status"] == "PASS" for row in roads),
            "ROAD deadline check BLOCKED/FAIL",
        )
        dc.require(
            all(row["status"] == "PASS" for row in weights), "Weight precheck BLOCKED"
        )
        sidecar = copy.deepcopy(request.get("sidecar", {}))
        for axis, group in (
            ("cost", "COST_MODEL"),
            ("time", "SCHEDULE"),
            ("capacity", "CAPACITY"),
            ("route", "ROAD_ACCESS"),
        ):
            dc.require(
                sidecar.get("scenario_bindings", {}).get(axis, {}).get("source_version")
                == DATASETS[group][0],
                "Source version binding mismatch",
            )
        for trip_index, trip in enumerate(model.model.trips):
            for field, dataset, axis in (
                ("capacity_teu", "CAPACITY", "capacity"),
                ("departure_at", "SCHEDULE", "time"),
                ("arrival_at", "SCHEDULE", "time"),
            ):
                record = next(
                    (
                        row
                        for row in lineage
                        if row["target"] == f"/model/trips/{trip_index}/{field}"
                        and row["dataset"] == dataset
                    ),
                    None,
                )
                dc.require(
                    record is not None,
                    "Trip requires capacity/time source-row bindings",
                )
                dc.require(
                    record["key"]["scenario"]
                    == sidecar["scenario_bindings"][axis]["source_scenario_id"],
                    "Scenario axis/source row mismatch",
                )
                if dataset == "CAPACITY":
                    caprow = next(
                        row
                        for row in tables[dataset]
                        if all(row.get(k) == str(v) for k, v in record["key"].items())
                    )
                    dc.require(
                        caprow["departure_utc"]
                        == trip.departure_at.isoformat().replace("+00:00", "Z"),
                        "Capacity trip and schedule departure differ",
                    )
        # Derive these assertions from actual independent arithmetic, not user flags.
        sidecar["road_time_eligible_shipments"] = [row["shipment"] for row in roads]
        sidecar["gross_weight_precheck"] = "PASS_RESEARCH_PRECHECK"
        routes = {
            (row["route_id"], row["profile_id"]): row for row in tables["ROAD_ACCESS"]
        }
        selections = sidecar.get("routes", [])
        dc.require(selections, "Explicit source route selection required")
        for selected in selections:
            row = routes.get((selected["id"], selected.get("profile_id")))
            dc.require(row is not None, "Unknown route/profile")
            dc.require(
                row["routing_status"] == "CANDIDATE_FOUND", "UNROUTABLE source route"
            )
            dc.require(
                selected["status"] == row["osm_path_classification"],
                "Cannot relabel source route",
            )
        used_parks = {s.park for s in model.model.shipments}
        required_routes = {
            f"ROAD_{park}_{dest}"
            for park in used_parks
            for dest in ("ICD001_GATE", "PORT001_GATE")
        }
        dc.require(
            required_routes <= {row["id"] for row in selections},
            "Both road legs require explicit route policy",
        )
        required_profiles = {
            (f"ROAD_{s.park}_{dest}", f"CONTAINER_{size}FT_UNKNOWN")
            for s in model.model.shipments
            for size, count in ((20, s.n20), (40, s.n40))
            if count
            for dest in ("ICD001_GATE", "PORT001_GATE")
        }
        dc.require(
            required_profiles
            <= {(row["id"], row.get("profile_id")) for row in selections},
            "Equipment-specific route profile missing",
        )
        dc.validate_research(payload, sidecar)
        return {
            "status": "PASS_RESEARCH_ONLY",
            "f5_payload": payload,
            "sidecar": sidecar,
            "lineage": lineage,
            "road_checks": roads,
            "weight_checks": weights,
            "logistics_ready": False,
        }
    except (ValueError, KeyError, TypeError) as error:
        return {"status": "BLOCKED", "blockers": [str(error)], "f5_payload": None}


def artifacts(request):
    tables, used = sources()
    prepared = prepare(request, tables)
    fixtures = []
    for path in sorted((dc.TV1 / "tests/fixtures/f5").glob("*.json")):
        model = dc.F5Input.model_validate_json(path.read_bytes())
        fixtures.append(
            {
                "fixture": path.name,
                "sha256": dc.sha(path.read_bytes()),
                "schema_status": "PASS",
                "data_status": model.data_status,
                "milp_executed": False,
                "approved_tv2_dataset": False,
            }
        )
    output = {
        "source_catalog.json": tables,
        "source_lock.json": used,
        "fixture_compatibility.json": fixtures,
        "preparation.json": prepared,
    }
    if prepared["status"] == "PASS_RESEARCH_ONLY":
        output["f5_input.json"] = prepared["f5_payload"]
    files = {
        name: (json.dumps(body, indent=2, ensure_ascii=False) + "\n").encode("utf-8")
        for name, body in output.items()
    }
    run = {
        "version": "RESEARCH_DATASET_V1",
        "status": prepared["status"],
        "request_canonical_json_sha256": dc.sha(
            json.dumps(request, sort_keys=True, ensure_ascii=False).encode("utf-8")
        ),
        "code_sha256": dc.sha(Path(__file__).read_bytes()),
        "contract_manifest_sha256": dc.sha((CONTRACT / "manifest.json").read_bytes()),
        "source_lock": used,
        "output_sha256": {name: dc.sha(body) for name, body in files.items()},
        "logistics_ready": False,
        "milp_executed": False,
    }
    files["run_manifest.json"] = (json.dumps(run, indent=2) + "\n").encode()
    return files


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", type=Path, default=OUT / "tv1_input.template.json")
    parser.add_argument("--check", action="store_true")
    parser.add_argument("--output", type=Path, default=OUT)
    args = parser.parse_args()
    output = args.output.resolve()
    dc.require(
        output.is_relative_to(OUT.resolve()),
        "Write only inside new research dataset version",
    )
    output.mkdir(parents=True, exist_ok=True)
    request = json.loads(args.input.read_text(encoding="utf-8"))
    files = artifacts(request)
    dc.require(
        not ((output / "f5_input.json").exists() and "f5_input.json" not in files),
        "Stale payload exists; use new output folder",
    )
    for name, body in files.items():
        path = output / name
        if args.check:
            dc.require(path.read_bytes() == body, "Artifact differs: " + name)
        else:
            path.write_bytes(body)
    print(
        json.dumps(
            {
                "artifacts": len(files),
                "status": json.loads(files["preparation.json"])["status"],
                "milp_executed": False,
            }
        )
    )


if __name__ == "__main__":
    main()
