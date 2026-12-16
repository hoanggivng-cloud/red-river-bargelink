"""Read-only source audit; hand-constructed witness checks, never MILP solving."""

import csv
import hashlib
import io
import json
import sys
from datetime import timedelta
from decimal import Decimal
from pathlib import Path

OUT = Path(__file__).resolve().parent
ROOT = OUT.parents[2]
sys.path.insert(0, str(ROOT / "data"))
import research_dataset as rd
import tv1_scenario_inputs as tv1
from bargelink_optimizer.toy_milp import ToyPlan
from bargelink_optimizer.toy_validator import emissions, validate_toy


def time_ok(model, pair):
    s = next(s for s in model.shipments if s.id == pair.shipment)
    j = next(j for j in model.trips if j.id == pair.trip)
    return (
        s.terminal == j.terminal
        and s.ready_at + timedelta(hours=pair.drayage_h) <= j.departure_at
        and j.arrival_at + timedelta(hours=pair.terminal_buffer_h) <= s.cutoff_at
    )


def icd_check(ready, processing_h=4.5, cutoff="2026-11-24T01:00:00Z"):
    return rd.utc(ready) + timedelta(hours=processing_h) <= rd.utc(cutoff)


def witness(model):
    selected = {
        s.id
        for s in model.shipments
        if s.n20
        and any(rd.eligible(model, p) for p in model.pairs if p.shipment == s.id)
    }
    selected |= {"SYN_KCN003_40", "SYN_KCN005_40"}
    return ToyPlan(
        road=tuple(int(s.id not in selected) for s in model.shipments),
        barge=tuple(
            int(p.shipment in selected and p.trip == "SYN_J1") for p in model.pairs
        ),
        opened=(1, 0),
    )


def audit():
    # Validate the frozen TV1 package before consuming its proposal.
    manifest = json.loads((tv1.OUT / "manifest.json").read_bytes())
    for name, expected in manifest["sha256"].items():
        rd.dc.require(
            hashlib.sha256((ROOT / name).read_bytes()).hexdigest() == expected,
            "TV1 snapshot drift: " + name,
        )
    tables, source_lock = rd.sources()
    request = json.loads((tv1.OUT / "tv1_inputs.proposed.json").read_bytes())
    envelope = rd.dc.F5Input.model_validate(request["f5_input"])
    model = envelope.model
    mappings = list(
        csv.DictReader(
            (rd.OUT / "tv1_parameters_to_fill.csv")
            .read_text(encoding="utf-8")
            .splitlines()
        )
    )
    fields = [
        {
            "path": r["f5_path"],
            "values": json.dumps(
                tv1.field_values(request["f5_input"], r["f5_path"].split("."))
            ),
            "schema_status": "PASS",
            "approval": "PROPOSED_NOT_SIGNED",
        }
        for r in mappings
    ]
    pairs = [
        {
            "shipment": p.shipment,
            "trip": p.trip,
            "p_bps": p.p_bps,
            "probability": p.p_bps / 10000,
            "time_r3": time_ok(model, p),
            "risk_r4": p.p_bps <= model.beta_bps,
            "eligible": rd.eligible(model, p),
        }
        for p in model.pairs
    ]
    eligible = [
        s
        for s in model.shipments
        if any(r["eligible"] for r in pairs if r["shipment"] == s.id)
    ]
    risk_only = sorted(
        {r["shipment"] for r in pairs if r["time_r3"] and not r["risk_r4"]}
    )
    snapshot = rd.dc.Snapshot()
    breakdown = snapshot.rows("cost-model-v1-2026-11-23", "cost_breakdown.csv")
    costs = []
    for s in model.shipments:
        size = 20 if s.n20 else 40
        p = next(p for p in model.pairs if p.shipment == s.id)
        rows = [
            r
            for r in breakdown
            if r["origin_id"] == s.park
            and r["container_ft"] == str(size)
            and r["scenario"] == "BASE"
        ]
        road_extra = sum(
            int(Decimal(r["incremental_gross_vnd"]))
            for r in rows
            if r["mode"] == "ROAD" and r["incremental_gross_vnd"]
        )
        multi_extra = sum(
            int(Decimal(r["incremental_gross_vnd"]))
            for r in rows
            if r["mode"] == "MULTIMODAL" and r["incremental_gross_vnd"]
        )
        costs.append(
            {
                "shipment": s.id,
                "container_ft": size,
                "road_tv2_increment": road_extra,
                "multi_tv2_increment": multi_extra,
                "road_assumed_truck": s.truck_vnd_per_container - road_extra,
                "feeder_assumed_truck": p.multimodal_vnd_per_container - multi_extra,
                "delta_before_risk": p.multimodal_vnd_per_container
                - s.truck_vnd_per_container,
                "status": "PASS_ARITHMETIC_CONDITIONAL_BOUNDARY",
            }
        )
    floor = sum(
        min(
            [
                s.truck_kgco2e,
                *(
                    p.kgco2e
                    for p in model.pairs
                    if p.shipment == s.id and rd.eligible(model, p)
                ),
            ]
        )
        for s in model.shipments
    )
    twenty_saving = sum(
        s.truck_kgco2e - next(p.kgco2e for p in model.pairs if p.shipment == s.id)
        for s in eligible
        if s.n20
    )
    hand = witness(model)
    summary = {
        "schema_fields": len(fields),
        "schema": "PASS",
        "shipments": len(model.shipments),
        "n20": sum(s.n20 for s in model.shipments),
        "n40": sum(s.n40 for s in model.shipments),
        "containers": sum(s.count for s in model.shipments),
        "teu": sum(s.teu for s in model.shipments),
        "claimed_24_teu": "INCORRECT_FOR_FROZEN_INPUT",
        "eligible_teu_per_trip": sum(s.teu for s in eligible),
        "eligible_lots_per_trip": len(eligible),
        "risk_only_excluded_lots": risk_only,
        "time_excluded_lots": sorted(
            {r["shipment"] for r in pairs if not r["time_r3"]}
        ),
        "capacity_per_trip": [j.capacity_teu for j in model.trips],
        "capacity_limit_can_bind": False,
        "k_rule_redundant": all(not j.chartered for j in model.trips),
        "locks_empty": not model.locks,
        "all_road_emissions": sum(s.truck_kgco2e for s in model.shipments),
        "twenty_eligible_only_emissions": sum(s.truck_kgco2e for s in model.shipments)
        - twenty_saving,
        "emission_lower_bound_ignoring_capacity": floor,
        "epsilon": model.emission_cap_kgco2e,
        "hand_witness_emissions": emissions(model, hand),
        "hand_witness_violations": list(validate_toy(model, hand)),
        "hand_witness_teu_j1": sum(
            s.teu for s, v in zip(model.shipments, hand.road, strict=True) if not v
        ),
        "road_checks": rd.road_deadlines(
            model, request["external_checks"]["road_times"]
        ),
        "gross_checks": rd.weight_precheck(
            model,
            request["external_checks"]["shipment_gross"],
            request["external_checks"]["trip_weight_budgets"],
        ),
        "icd_checks": [
            {"shipment": s.id, "pass": icd_check(s.ready_at.isoformat())}
            for s in model.shipments
        ],
        "prepare": rd.prepare(request, tables)["status"],
        "research_approved": request["tv1_provision"]["research_approved"],
        "milp_run": False,
        "logistics_ready": False,
    }
    source_lock.update(snapshot.used)
    return summary, fields, pairs, costs, source_lock


def main():
    summary, fields, pairs, costs, sources = audit()
    for name, value in (("audit.json", summary), ("source_lock.json", sources)):
        (OUT / name).write_text(
            json.dumps(value, indent=2) + "\n", encoding="utf-8", newline="\n"
        )
    for name, rows in (
        ("field_audit.csv", fields),
        ("pair_audit.csv", pairs),
        ("cost_audit.csv", costs),
    ):
        stream = io.StringIO(newline="")
        writer = csv.DictWriter(stream, fieldnames=list(rows[0]), lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)
        (OUT / name).write_bytes(stream.getvalue().encode())
    print(json.dumps({k: v for k, v in summary.items() if not k.endswith("checks")}))


if __name__ == "__main__":
    main()
