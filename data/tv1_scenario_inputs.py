"""Build reviewable TV1 synthetic proposals; never approve or solve them."""

import argparse
import copy
import csv
import io
import json
import random
from datetime import timedelta
from decimal import Decimal

import research_dataset as rd

ROOT = rd.ROOT
OUT = ROOT / "data/research/tv1-scenario-inputs-v1-2026-11-24"
VERSION = OUT.name
SEED = 20261124


def rationale(path):
    """Attach the actual method, rather than an approval assertion, to each number."""
    field = path.rsplit("/", 1)[-1]
    return {
        "seed": "Fixed author seed20261124; shuffle five deadline classes and draw1/2 boxes per homogeneous lot.",
        "n20": "Seeded1/2 containers if20ft lot, otherwise absent0; no real shipment.",
        "n40": "Seeded1/2 containers if40ft lot, otherwise absent0; no real shipment.",
        "truck_vnd_per_container": "Author gross linehaul4.5m/5m plus exact BASE ROAD incremental charges; reference_prices_context is context only, not exact OD quotes.",
        "multimodal_vnd_per_container": "Author feeder2m/3.2m plus exact BASE MULTIMODAL incremental charges; MSC70/100USD at synthetic FX26000, VAT inclusive; bundled lifts not charged twice.",
        "penalty_vnd_per_container": "Author stress penalty1500000VND/container for p-weighted expected penalty; not measured missed-vessel loss.",
        "p_bps": "Author slack heuristic:>=24h:200bps;>=6h:800bps;otherwise1400bps. Slack=cutoff-bargearrival-6h; not calibrated probabilities or TIME pass rate.",
        "beta_bps": "Author maximum missed-vessel risk1000bps=10%; R4 rejects p>beta, not objective weight.",
        "max_chartered_trips": "K0: purchase per-container slots, no separate chartered vessel candidates.",
        "fixed_vnd": "Fixed0: no extra charter event; MSC per-container slot charges already in pairs, not free transportation.",
        "emission_cap_kgco2e": "Author epsilon=ceil(80% of all-road whole-lot emissions); stress constraint, not a verified carbon target.",
        "truck_kgco2e": "Author120/180kgCO2e per20/40 box multiplied by lot boxes once; no measured/GLEC claim.",
        "kgco2e": "Author60/90kgCO2e per20/40 box multiplied by lot boxes once; no measured/GLEC claim.",
        "capacity_teu": "Exact CAPACITY BASE48TEU per synthetic distinct trip; not nominal capacity or live booking availability.",
        "drayage_h": "Exact ETD-ready:27/11h includes factory+feeder+ICD handling+waiting+loading; not road running time; no rounding.",
        "terminal_buffer_h": "BASE HICT queue3h+unload2h+reserve1h=6h after bargearrival, counted once.",
        "amount_vnd": "Exact component amount from cost_provenance.csv or explicit truck/charter assumption; gross VND, see code and cost boundary in report.",
    }.get(
        field, "Explicit derived synthetic coefficient; consult source_lock and report."
    )


def field_values(value, path):
    """Expand the existing contract's dotted [] paths, including text fields."""
    if not path:
        return [value]
    head, *tail = path
    many = head.endswith("[]")
    selected = value[head[:-2] if many else head]
    if many:
        return [item for row in selected for item in field_values(row, tail)]
    return field_values(selected, tail)


def money(value):
    amount = Decimal(value)
    rd.dc.require(
        amount >= 0 and amount == amount.to_integral_value(), "Exact VND required"
    )
    return int(amount)


def generate():
    tables, used = rd.sources()
    snapshot = rd.dc.Snapshot()
    breakdown = snapshot.rows("cost-model-v1-2026-11-23", "cost_breakdown.csv")
    references = snapshot.rows("road-price-v1-2026-11-23", "reference_prices.csv")
    used.update(snapshot.used)
    rng = random.Random(SEED)
    sid = "TV1_BASE_REVIEW_20261124"
    ref = "local-research://" + VERSION
    request = json.loads((rd.OUT / "tv1_input.template.json").read_text())
    request.update(
        scenario_id=sid,
        tv1_provision={
            "provided_by": "TV1_SYNTHETIC_PROPOSAL_GENERATOR_AT_USER_REQUEST",
            "source_ref": ref,
            "research_approved": False,
        },
    )
    payload = {
        "contract_version": "f5-offline.1",
        "scenario_id": sid,
        "data_status": "synthetic",
        "seed": SEED,
        "generation_method": "Fixed seed Random20261124;16 homogeneous synthetic lots across8KCN; TV2 BASE source references; pending human parameter decision",
        "model": {
            "status": "synthetic",
            "reason": "Research stress proposal only; no real shipments, quotes, schedules or available bookings. Common equal fees excluded from both cost alternatives by study boundary.",
            "industrial_parks": [f"KCN{i:03}" for i in range(1, 9)],
            "icd": "ICD001",
            "terminal": "PORT001",
            "beta_bps": 1000,
            "max_chartered_trips": 0,
            "emission_cap_kgco2e": None,
            "shipments": [],
            "trips": [],
            "pairs": [],
            "locks": [],
        },
        "road_costs": [],
        "multimodal_costs": [],
        "trip_costs": [],
    }
    request["f5_input"] = payload
    sidecar = request["sidecar"]
    sidecar.update(
        scenario_id=sid,
        route_policy_reason="PROPOSED research-only use of these32 exact candidate/profile records. No legal clearance; known bans removed, UNKNOWN preserved; whole proposal pending approval.",
        barge_price_basis="PER_CONTAINER_BUNDLE",
    )
    for axis, choice in (
        ("cost", "BASE"),
        ("time", "BASE"),
        ("capacity", "BASE"),
        ("route", "KNOWN_BANS_AND_SIMPLE_TURNS_CANDIDATES"),
    ):
        sidecar["scenario_bindings"][axis].update(
            joint_scenario_id=sid, source_scenario_id=choice
        )
    for row in tables["ROAD_ACCESS"]:
        rd.dc.require(
            row["routing_status"] == "CANDIDATE_FOUND"
            and row["osm_path_classification"] != "OSM_RESTRICTED",
            "Do not propose a forbidden/unroutable route",
        )
        sidecar["routes"].append(
            {
                "id": row["route_id"],
                "profile_id": row["profile_id"],
                "status": row["osm_path_classification"],
            }
        )
    sidecar["allow_unverified_route_ids"] = sorted({r["id"] for r in sidecar["routes"]})
    capacities = [r for r in tables["CAPACITY"] if r["scenario"] == "BASE"]
    time = next(
        r
        for r in tables["SCHEDULE"]
        if r["case_id"] == "KCN001_20_BASE_EARLY_STANDARD_MULTIMODAL"
    )
    for index, cap in enumerate(capacities):
        trip = {
            "id": cap["voyage_id"],
            "icd": "ICD001",
            "terminal": "PORT001",
            "departure_at": time["selected_departure_utc"],
            "arrival_at": time["barge_arrival_utc"],
            "capacity_teu": int(cap["available_teu"]),
            "fixed_vnd": 0,
            "chartered": False,
        }
        payload["model"]["trips"].append(trip)
        sidecar["trips"][trip["id"]] = {
            "capacity_kind": "SYNTHETIC_AVAILABLE_NOT_BOOKING",
            "available_teu": trip["capacity_teu"],
            "departure_utc": trip["departure_at"],
            "arrival_utc": trip["arrival_at"],
        }
        request["external_checks"]["trip_weight_budgets"][trip["id"]] = {
            "available_container_gross_kg": int(cap["available_container_gross_kg"]),
            "reason": "TV2 BASE synthetic remaining container-gross budget, not DWT or booking inventory",
            "source_ref": "CAPACITY/BASE/" + trip["id"],
        }
        for field, dataset, key, source, conversion in (
            (
                "capacity_teu",
                "CAPACITY",
                {"scenario": "BASE", "voyage_id": trip["id"]},
                "available_teu",
                "integer_exact",
            ),
            (
                "departure_at",
                "SCHEDULE",
                {"scenario": "BASE", "case_id": time["case_id"]},
                "selected_departure_utc",
                "utc_exact",
            ),
            (
                "arrival_at",
                "SCHEDULE",
                {"scenario": "BASE", "case_id": time["case_id"]},
                "barge_arrival_utc",
                "utc_exact",
            ),
        ):
            request["source_bindings"].append(
                {
                    "dataset": dataset,
                    "key": key,
                    "field": source,
                    "target": f"/model/trips/{index}/{field}",
                    "conversion": conversion,
                    "joint_scenario_id": sid,
                }
            )
        payload["trip_costs"].append(
            {
                "trip": trip["id"],
                "basis": "VND/trip",
                "components": [{"code": "NO_CHARTER_FIXED", "amount_vnd": 0}],
            }
        )
    patterns = [
        "EARLY_TIGHT",
        "SHORT_CY_WINDOW",
        "EARLY_STANDARD",
        "LATE_STANDARD",
        "LONG_CY_WINDOW",
    ]
    order = [patterns[i % len(patterns)] for i in range(16)]
    rng.shuffle(order)
    rows, ledger, assumptions = [], [], []
    for index, (park, size) in enumerate(
        (f"KCN{i:03}", size) for i in range(1, 9) for size in (20, 40)
    ):
        count = rng.choice([1, 2])
        pattern = order[index]
        time_fixture = (
            "LATE_STANDARD"
            if pattern == "LATE_STANDARD"
            else "EARLY_TIGHT"
            if pattern == "EARLY_TIGHT"
            else "EARLY_STANDARD"
        )
        t = next(
            r
            for r in tables["SCHEDULE"]
            if r["case_id"] == f"{park}_{size}_BASE_{time_fixture}_MULTIMODAL"
        )
        ready, cutoff = t["ready_utc"], t["deadline_utc"]
        if pattern == "SHORT_CY_WINDOW":
            cutoff = "2026-11-25T00:00:00Z"
        if pattern == "LONG_CY_WINDOW":
            cutoff = "2026-11-26T05:00:00Z"
        ident = f"SYN_{park}_{size}"
        direct, feeder = (4500000, 2000000) if size == 20 else (5000000, 3200000)
        charges = [
            r
            for r in breakdown
            if r["origin_id"] == park
            and r["container_ft"] == str(size)
            and r["scenario"] == "BASE"
        ]
        road_components = [{"code": "ASSUMED_DIRECT_TRUCK_GROSS", "amount_vnd": direct}]
        multi_components = [
            {"code": "ASSUMED_FEEDER_TRUCK_GROSS", "amount_vnd": feeder}
        ]
        for row in charges:
            if row["incremental_gross_vnd"] != "" and row["mode"] in (
                "ROAD",
                "MULTIMODAL",
            ):
                amount = money(row["incremental_gross_vnd"])
                ledger.append(
                    {
                        "shipment": ident,
                        "event": row["event"],
                        "mode": row["mode"],
                        "source_result_id": row["result_id"],
                        "source_id": row["source_id"],
                        "incremental_vnd": amount,
                        "treatment": row["treatment"],
                    }
                )
                if amount:
                    (
                        road_components if row["mode"] == "ROAD" else multi_components
                    ).append({"code": row["event"], "amount_vnd": amount})
        road_total, multi_total = (
            sum(r["amount_vnd"] for r in road_components),
            sum(r["amount_vnd"] for r in multi_components),
        )
        shipment = {
            "id": ident,
            "park": park,
            "terminal": "PORT001",
            "n20": count if size == 20 else 0,
            "n40": count if size == 40 else 0,
            "ready_at": ready,
            "cutoff_at": cutoff,
            "truck_vnd_per_container": road_total,
            "penalty_vnd_per_container": 1500000,
            "truck_kgco2e": count * (120 if size == 20 else 180),
        }
        payload["model"]["shipments"].append(shipment)
        payload["road_costs"].append(
            {"shipment": ident, "basis": "VND/container", "components": road_components}
        )
        road_t = next(
            r
            for r in tables["SCHEDULE"]
            if r["case_id"] == f"{park}_{size}_BASE_{time_fixture}_ROAD"
        )
        request["external_checks"]["road_times"][ident] = {
            "planned_elapsed_h": int(Decimal(road_t["planned_elapsed_h"])),
            "reason": "BASE synthetic full ROAD elapsed incl factory/run/queue/drop/buffer exactly once",
            "source_ref": road_t["case_id"],
        }
        request["external_checks"]["shipment_gross"][ident] = {
            "kg_per_lot": count * (18000 if size == 20 else 26000),
            "reason": "Author synthetic container gross18t/26t per box incl tare, not verified VGM or tractor gross",
            "source_ref": ref + "/gross",
        }
        for trip in payload["model"]["trips"]:
            lead = (rd.utc(trip["departure_at"]) - rd.utc(ready)).total_seconds() / 3600
            rd.dc.require(
                lead.is_integer(), "Do not round predeparture duration silently"
            )
            slack = (
                rd.utc(cutoff) - rd.utc(trip["arrival_at"]) - timedelta(hours=6)
            ).total_seconds() / 3600
            p = 200 if slack >= 24 else 800 if slack >= 6 else 1400
            pair = {
                "shipment": ident,
                "trip": trip["id"],
                "multimodal_vnd_per_container": multi_total,
                "p_bps": p,
                "drayage_h": int(lead),
                "terminal_buffer_h": 6,
                "kgco2e": count * (60 if size == 20 else 90),
            }
            payload["model"]["pairs"].append(pair)
            payload["multimodal_costs"].append(
                {
                    "shipment": ident,
                    "trip": trip["id"],
                    "basis": "VND/container",
                    "components": copy.deepcopy(multi_components),
                }
            )
        rows.append(
            {
                "shipment": ident,
                "park": park,
                "container_ft": size,
                "containers": count,
                "pattern": pattern,
                "ready_utc": ready,
                "cutoff_utc": cutoff,
                "direct_truck_assumed_vnd": direct,
                "feeder_truck_assumed_vnd": feeder,
                "road_total_vnd_per_container": road_total,
                "multimodal_total_vnd_per_container": multi_total,
                "gross_kg_per_lot": request["external_checks"]["shipment_gross"][ident][
                    "kg_per_lot"
                ],
            }
        )
    road_emissions = sum(r["truck_kgco2e"] for r in payload["model"]["shipments"])
    payload["model"]["emission_cap_kgco2e"] = (road_emissions * 8 + 9) // 10
    for kind, records in (
        ("ROAD", payload["road_costs"]),
        ("MULTIMODAL", payload["multimodal_costs"]),
        ("TRIP", payload["trip_costs"]),
    ):
        for record in records:
            for component in record["components"]:
                sidecar["cost_events"].append(
                    {
                        "alternative": kind,
                        "shipment": record.get("shipment"),
                        "trip": record.get("trip"),
                        "event": component["code"],
                        "component_code": component["code"],
                        "amount_vnd": component["amount_vnd"],
                    }
                )
    for path, value in rd.dc.numeric_paths(payload).items():
        reason = rationale(path)
        zero_reason = (
            "Other size absent in homogeneous lot"
            if path.endswith(("n20", "n40"))
            else "Per-container slot purchase, no separately hired charter; K0/fixed0 excludes charter model, not free vessel"
        )
        sidecar["assumptions"][path] = {
            "value": value,
            "reason": reason,
            **({"zero_reason": zero_reason} if value == 0 else {}),
        }
        assumptions.append(
            {
                "path": path,
                "value": value,
                "status": "SYNTHETIC_PROPOSED_PENDING_DECISION",
                "reason": reason,
                "zero_reason": zero_reason if value == 0 else "",
            }
        )
    f5 = rd.dc.F5Input.model_validate(payload)
    roads = rd.road_deadlines(f5.model, request["external_checks"]["road_times"])
    weights = rd.weight_precheck(
        f5.model,
        request["external_checks"]["shipment_gross"],
        request["external_checks"]["trip_weight_budgets"],
    )
    icd = [
        {
            "shipment": s["id"],
            "icd_accept_utc": (
                rd.utc(s["ready_at"]) + timedelta(hours=4.5)
            ).isoformat(),
            "cutoff_utc": "2026-11-24T01:00:00Z",
            "status": "PASS"
            if rd.utc(s["ready_at"]) + timedelta(hours=4.5)
            <= rd.utc("2026-11-24T01:00:00Z")
            else "FAIL",
        }
        for s in payload["model"]["shipments"]
    ]
    review_probe = copy.deepcopy(request)
    review_probe["tv1_provision"]["research_approved"] = True
    probe = rd.prepare(review_probe, tables)
    # Probe never persists an approved request/payload and never calls a solver.
    summary = {
        "schema": "PASS",
        "shipments": 16,
        "pairs": 32,
        "trips": 2,
        "seed": SEED,
        "approval": "PENDING_PARAMETER_DECISION",
        "production_prepare": rd.prepare(request, tables)["status"],
        "hypothetical_approval_technical_probe": probe["status"],
        "probe_blockers": probe.get("blockers", []),
        "road_checks": roads,
        "weight_checks": weights,
        "icd_checks": icd,
        "road_emissions_kgco2e": road_emissions,
        "epsilon_kgco2e": payload["model"]["emission_cap_kgco2e"],
        "milp_run": False,
        "logistics_ready": False,
    }
    parameters = list(
        csv.DictReader(
            (rd.OUT / "tv1_parameters_to_fill.csv")
            .read_text(encoding="utf-8")
            .splitlines()
        )
    )
    for parameter in parameters:
        parameter.update(
            tv1_value=json.dumps(
                field_values(payload, parameter["f5_path"].split("."))
            ),
            reason="Concrete values in proposal; numeric methods in assumptions.csv; pending parameter decision",
            source_ref=ref + "/tv1_inputs.proposed.json",
            status="PROPOSED_PENDING_DECISION",
        )
    route_policy = [
        {
            **row,
            "decision": "PROPOSED_ALLOW_RESEARCH_ONLY",
            "reason": "Exact candidate/profile from frozen ROAD ACCESS; remaining unknown access/vehicle/time/turn restrictions accepted only as an explicit simulation hypothesis, never legal permission",
            "approval": "PENDING_PARAMETER_DECISION",
        }
        for row in sidecar["routes"]
    ]

    def j(value):
        return (json.dumps(value, indent=2, ensure_ascii=False) + "\n").encode("utf-8")

    def c(items):
        stream = io.StringIO(newline="")
        writer = csv.DictWriter(stream, fieldnames=list(items[0]), lineterminator="\n")
        writer.writeheader()
        writer.writerows(items)
        return stream.getvalue().encode("utf-8")

    return {
        "tv1_inputs.proposed.json": j(request),
        "validation.json": j(summary),
        "shipments.csv": c(rows),
        "assumptions.csv": c(assumptions),
        "cost_provenance.csv": c(ledger),
        "reference_prices_context.json": j(references),
        "source_lock.json": j(used),
        "tv1_parameters.proposed.csv": c(parameters),
        "route_allowlist.proposed.csv": c(route_policy),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    files = generate()
    for name, body in files.items():
        if args.check:
            rd.dc.require(
                (OUT / name).read_bytes() == body, "Proposal differs: " + name
            )
        else:
            (OUT / name).write_bytes(body)
    print(files["validation.json"].decode()[:650])


if __name__ == "__main__":
    main()
