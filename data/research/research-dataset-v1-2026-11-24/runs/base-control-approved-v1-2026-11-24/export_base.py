"""Approve user-authorized synthetic BASE after checks; export through TV2, no solver."""

import argparse
import copy
import csv
import io
import json
import sys
from datetime import timedelta
from decimal import Decimal
from pathlib import Path

OUT = Path(__file__).resolve().parent
ROOT = next(p for p in OUT.parents if (p / "data/research_dataset.py").exists())
sys.path.insert(0, str(ROOT / "data"))
import research_dataset as rd
import tv1_scenario_inputs as tv1

SID = "TV1_BASE_CONTROL_APPROVED_20261124"
DECISION_ID = "USER_TV1_TV2_BASE_RESEARCH_SIGNOFF_20261124"
RECORDED_AT_UTC = (
    "2026-11-24T06:45:31Z"  # Real clock tool reading; local recording, not web access.
)
SIGNOFF = ROOT / "data/research/tv1-scenario-signoff-v1-2026-11-24"


def packed(value):
    return (json.dumps(value, indent=2, ensure_ascii=False) + "\n").encode("utf-8")


def csv_bytes(rows):
    stream = io.StringIO(newline="")
    writer = csv.DictWriter(stream, fieldnames=list(rows[0]), lineterminator="\n")
    writer.writeheader()
    writer.writerows(rows)
    return stream.getvalue().encode("utf-8")


def check_manifests():
    for folder in (tv1.OUT, SIGNOFF):
        for path, expected in json.loads((folder / "manifest.json").read_bytes())[
            "sha256"
        ].items():
            rd.dc.require(
                rd.dc.sha((ROOT / path).read_bytes()) == expected,
                "Historical package mismatch: " + path,
            )
    protected = json.loads(
        (
            ROOT / "data/research/road-access-v1-2026-11-23/protected_inputs.json"
        ).read_bytes()
    )
    for path, expected in protected.items():
        rd.dc.require(
            rd.dc.sha((ROOT / path).read_bytes()) == expected,
            "Protected bytes changed: " + path,
        )
    return len(protected)


def exact(value):
    number = Decimal(value)
    rd.dc.require(
        number.is_finite() and number >= 0 and number == number.to_integral_value(),
        "Exact nonnegative VND required",
    )
    return int(number)


def reconcile_costs(request, breakdown, config):
    """Fail on missing/duplicate source events, wrong VAT, bundle treatment or components."""
    base = next(s for s in config["scenarios"] if s["scenario"] == "BASE")
    rd.dc.require(
        base["fx_vnd_per_usd"] == 26000
        and base["exclusive_service_vat_percent"] == 8
        and base["hict_vat_column"] == 8,
        "BASE FX/VAT changed",
    )
    rd.dc.require(
        not base["icd_receipt_bundled"]
        and base["icd_load_bundled"]
        and base["hict_unload_bundled"],
        "BASE bundle policy changed",
    )
    rd.dc.require(
        config["shared_costs_cancel_assumption"]
        and config["unmodelled_delta_vnd"] == 0,
        "Shared cost hypothesis differs",
    )
    payload = request["f5_input"]
    ledger = []
    expected_events = {
        "HICT_TRUCK_RECEIPT",
        "HICT_YARD_TRUCK_FUEL",
        "ICD_TRUCK_RECEIPT",
        "ICD_BARGE_LOADING",
        "HICT_BARGE_UNLOADING",
        "MSC_BARGE",
        "TRUCK_DIRECT_UNKNOWN",
        "TRUCK_FEEDER_UNKNOWN",
        "SEA_LOADING_OR_THC_COMMON",
        "PUBLIC_INFRASTRUCTURE_COMMON",
        "SEAL_DOC_OCEAN_OTHER_COMMON",
    }
    for shipment in payload["model"]["shipments"]:
        size = 20 if shipment["n20"] else 40
        rows = [
            r
            for r in breakdown
            if r["scenario"] == "BASE"
            and r["origin_id"] == shipment["park"]
            and r["container_ft"] == str(size)
        ]
        rd.dc.require(
            len(rows) == 11 and {r["event"] for r in rows} == expected_events,
            "Incomplete/duplicate COST_MODEL BASE event set",
        )
        expected = {
            "ROAD": {"ASSUMED_DIRECT_TRUCK_GROSS": 4500000 if size == 20 else 5000000},
            "MULTIMODAL": {
                "ASSUMED_FEEDER_TRUCK_GROSS": 2000000 if size == 20 else 3200000
            },
        }
        for row in rows:
            amount = row["incremental_gross_vnd"]
            if row["reference_net_vnd"]:
                rd.dc.require(
                    Decimal(row["reference_net_vnd"])
                    + Decimal(row["reference_vat_vnd"])
                    == Decimal(row["reference_gross_vnd"]),
                    "Net+VAT does not equal gross",
                )
            if row["source_vat_basis"] == "EXCLUSIVE":
                rd.dc.require(
                    Decimal(row["source_price_vnd"]) * Decimal("1.08")
                    == Decimal(row["reference_gross_vnd"]),
                    "Exclusive fee VAT differs from BASE8percent",
                )
            if row["source_vat_basis"] == "INCLUSIVE":
                rd.dc.require(
                    Decimal(row["source_price_vnd"])
                    == Decimal(row["reference_gross_vnd"])
                    and row["source_vat_percent"] == "8",
                    "Inclusive HICT VAT counted incorrectly",
                )
            if row["event"] == "MSC_BARGE":
                rd.dc.require(
                    exact(amount) == exact(row["source_price_usd"]) * 26000
                    and row["source_vat_basis"] == "INCLUSIVE_OF_TAX_AS_STATED",
                    "MSC FX or inclusive tax mismatch",
                )
            if row["event"] in {"ICD_BARGE_LOADING", "HICT_BARGE_UNLOADING"}:
                rd.dc.require(
                    row["bundled_in_msc_assumption"] == "true" and exact(amount) == 0,
                    "Bundled lift charged again",
                )
            if amount and exact(amount):
                expected[row["mode"]][row["event"]] = exact(amount)
                disposition = "INCLUDED_ONCE_GROSS"
                model_amount = str(exact(amount))
            elif row["event"] in {"TRUCK_DIRECT_UNKNOWN", "TRUCK_FEEDER_UNKNOWN"}:
                disposition = (
                    "TV1_SYNTHETIC_REPLACES_SYMBOL_IN_SCENARIO_ONLY_SOURCE_MISSING"
                )
                model_amount = str(next(iter(expected[row["mode"]].values())))
            elif row["mode"] == "COMMON":
                rd.dc.require(
                    amount == "", "Unknown common fee must not be priced as zero"
                )
                disposition, model_amount = (
                    "EXCLUDED_BOTH_EQUALITY_HYPOTHESIS_ACTUAL_MISSING",
                    "",
                )
            else:
                disposition, model_amount = (
                    "IN_MSC_BUNDLE_NO_INCREMENT_NOT_FREE_SERVICE",
                    "0",
                )
            ledger.append(
                {
                    **row,
                    "shipment": shipment["id"],
                    "approved_scenario_amount_vnd": model_amount,
                    "decision": disposition,
                    "approval_scope": "SYNTHETIC_RESEARCH_NOT_SOURCE_VERIFICATION",
                }
            )
        road = next(r for r in payload["road_costs"] if r["shipment"] == shipment["id"])
        multi = [
            r for r in payload["multimodal_costs"] if r["shipment"] == shipment["id"]
        ]
        for mode, records in (("ROAD", [road]), ("MULTIMODAL", multi)):
            rd.dc.require(
                len(records) == (1 if mode == "ROAD" else 2), "Missing cost record"
            )
            for record in records:
                rd.dc.require(
                    {r["code"]: r["amount_vnd"] for r in record["components"]}
                    == expected[mode],
                    "COST_MODEL/TV1 component conflict: " + shipment["id"],
                )
        rd.dc.require(
            shipment["truck_vnd_per_container"] == sum(expected["ROAD"].values()),
            "ROAD total conflict",
        )
        for pair in (
            p for p in payload["model"]["pairs"] if p["shipment"] == shipment["id"]
        ):
            rd.dc.require(
                pair["multimodal_vnd_per_container"]
                == sum(expected["MULTIMODAL"].values()),
                "MULTIMODAL total conflict",
            )
    return ledger


def build():
    protected_count = check_manifests()
    tables, locks = rd.sources()
    snapshot = rd.dc.Snapshot()
    breakdown = snapshot.rows("cost-model-v1-2026-11-23", "cost_breakdown.csv")
    cost_config = json.loads(
        snapshot.read("data/research/cost-model-v1-2026-11-23/model_config.json")
    )
    schedule = json.loads(
        snapshot.read("data/research/schedule-time-v1-2026-11-23/model_config.json")
    )
    original = json.loads((tv1.OUT / "tv1_inputs.proposed.json").read_bytes())
    request = copy.deepcopy(original)
    ledger = reconcile_costs(request, breakdown, cost_config)
    model = rd.dc.F5Input.model_validate(request["f5_input"]).model
    rd.dc.require(
        (
            len(model.shipments),
            sum(s.count for s in model.shipments),
            sum(s.teu for s in model.shipments),
        )
        == (16, 25, 38),
        "BASE lot totals changed",
    )
    rd.dc.require(
        len(model.trips) == 2
        and all(
            t.capacity_teu == 48 and not t.chartered and t.fixed_vnd == 0
            for t in model.trips
        ),
        "BASE trip assumptions changed",
    )
    rd.dc.require(
        (model.beta_bps, model.max_chartered_trips, model.emission_cap_kgco2e)
        == (1000, 0, 3024)
        and {p.p_bps for p in model.pairs} == {200, 800, 1400},
        "BASE risk/policy changed",
    )
    roads = rd.road_deadlines(model, request["external_checks"]["road_times"])
    gross = rd.weight_precheck(
        model,
        request["external_checks"]["shipment_gross"],
        request["external_checks"]["trip_weight_budgets"],
    )
    t = schedule["scenarios"]["BASE"]
    w = schedule["synthetic_windows"]
    icd = []
    for s in model.shipments:
        receipt_start = max(
            s.ready_at + timedelta(hours=t["factory_load"] + t["feeder_run"]),
            rd.utc(w["icd_open"]),
        )
        accept = receipt_start + timedelta(hours=t["icd_queue"] + t["icd_receipt"])
        for j in model.trips:
            loading_complete = accept + timedelta(hours=t["barge_load"])
            passed = (
                accept <= min(rd.utc(w["icd_cutoff"]), rd.utc(w["icd_close"]))
                and loading_complete <= j.departure_at
            )
            icd.append(
                {
                    "shipment": s.id,
                    "trip": j.id,
                    "accept_complete_utc": accept.isoformat(),
                    "icd_cutoff_utc": w["icd_cutoff"],
                    "earliest_loading_complete_utc": loading_complete.isoformat(),
                    "departure_utc": j.departure_at.isoformat(),
                    "status": "PASS" if passed else "FAIL",
                    "basis": "SCHEDULE_BASE_SYNTHETIC_WINDOWS_NOT_REAL_CUTOFF",
                }
            )
    rd.dc.require(
        all(r["status"] == "PASS" for r in [*roads, *gross, *icd]),
        "ROAD/ICD/gross precheck failed",
    )
    rd.dc.require(
        len(request["sidecar"]["routes"]) == 32
        and all(r["status"] != "OSM_RESTRICTED" for r in request["sidecar"]["routes"]),
        "Forbidden ROAD ACCESS route",
    )
    rd.dc.require(
        all(
            r["price_status"] == "MISSING" and not r["price_vnd"]
            for r in tables["ROAD_PRICE"]
        ),
        "Historical ROAD_PRICE must stay missing",
    )
    # User explicitly authorized research sign-off conditional on these checks.
    request["scenario_id"] = SID
    request["f5_input"]["scenario_id"] = SID
    request["f5_input"]["generation_method"] = (
        "Approved BASE_CONTROL research; fixed seed20261124; numeric values unchanged from TV1 proposal; user-authorized conditional sign-off after cost and source checks."
    )
    request["tv1_provision"] = {
        "provided_by": "USER_RESPONSIBLE_FOR_TV1_AND_TV2",
        "source_ref": (OUT / "decision.json").relative_to(ROOT).as_posix(),
        "research_approved": True,
    }
    sidecar = request["sidecar"]
    sidecar["scenario_id"] = SID
    sidecar["route_policy_reason"] = (
        "USER_APPROVED_SYNTHETIC_SIMULATION_ONLY: these32 exact candidate/profile entries; preserve UNKNOWN; no OSM_RESTRICTED, no legal clearance, no operational permission."
    )
    for path, assumption in sidecar["assumptions"].items():
        assumption["reason"] = (
            tv1.rationale(path.rsplit(".", 1)[-1])
            + " Approved for synthetic BASE_CONTROL only; see decision.json."
        )
    for axis in sidecar["scenario_bindings"].values():
        axis["joint_scenario_id"] = SID
    for binding in request["source_bindings"]:
        binding["joint_scenario_id"] = SID
    rd.dc.require(
        rd.dc.numeric_paths(request["f5_input"])
        == rd.dc.numeric_paths(original["f5_input"]),
        "Numeric BASE changed during sign-off",
    )
    files = rd.artifacts(
        request
    )  # Unmodified TV2 pipeline reads recovered Snapshot again.
    prepared = json.loads(files["preparation.json"])
    rd.dc.require(
        prepared["status"] == "PASS_RESEARCH_ONLY" and "f5_input.json" in files,
        "TV2 pipeline blocked export: " + repr(prepared.get("blockers")),
    )
    exported = json.loads(files["f5_input.json"])
    rd.dc.F5Input.model_validate(exported)
    rd.dc.require(
        exported == request["f5_input"], "Pipeline unexpectedly changed approved input"
    )
    rd.dc.validate_research(exported, prepared["sidecar"])
    locks.update(snapshot.used)
    assumptions = [
        {
            "path": path,
            **record,
            "approval": "APPROVED_SYNTHETIC_RESEARCH_ONLY",
            "decision_id": DECISION_ID,
        }
        for path, record in sidecar["assumptions"].items()
    ]
    # Use a common CSV shape despite zero_reason being present only for explicit zeros.
    for row in assumptions:
        row.setdefault("zero_reason", "")
    fields = list(
        csv.DictReader(
            (rd.OUT / "tv1_parameters_to_fill.csv")
            .read_text(encoding="utf-8")
            .splitlines()
        )
    )
    rd.dc.require(len(fields) == 53, "F5 field mapping changed")
    for field in fields:
        field.update(
            tv1_value=json.dumps(
                tv1.field_values(exported, field["f5_path"].split("."))
            ),
            reason="Approved research BASE; see assumptions and cost reconciliation",
            source_ref="decision.json",
            status="APPROVED_RESEARCH_ONLY",
        )
    validation = {
        "status": "PASS_RESEARCH_ONLY",
        "schema": "f5-offline.1",
        "schema_validation": "PASS",
        "field_coverage": 53,
        "data_contract": "PASS",
        "cost_reconciliation": "PASS",
        "cost_source_events": len(ledger),
        "numeric_values_unchanged": True,
        "shipments": 16,
        "containers": 25,
        "teu": 38,
        "trips": 2,
        "capacity_teu_each": 48,
        "source_missing_road_prices_preserved": 32,
        "route_profiles": 32,
        "road_checks": roads,
        "gross_checks": gross,
        "icd_loading_checks": icd,
        "scenario_consistency": "PASS",
        "recovered_zip_members_verified": len(snapshot.recovered),
        "protected_files": protected_count,
        "research_approved": True,
        "logistics_ready": False,
        "milp_executed": False,
    }
    decision = {
        "decision_id": DECISION_ID,
        "scenario_id": SID,
        "status": "APPROVED_RESEARCH_ONLY",
        "recorded_at_utc": RECORDED_AT_UTC,
        "authority": "Explicit current user instruction as TV1 and TV2 owner, conditional on all validations passing",
        "recording_note": "UTC is actual clock reading during this session, not web accessed_at or a supplied historical approval time",
        "approved_scope": "BASE_CONTROL_SYNTHETIC_COST_RISK_EMISSIONS_COMPARISON_NOT_OPERATIONAL",
        "cost_boundary": {
            "gross_truck_includes": [
                "truck linehaul",
                "truck VAT assumed within gross",
                "fuel/tolls/ordinary surcharges",
                "empty/depot within assumed boundary",
            ],
            "truck_excludes": ["separately listed ICD/HICT terminal events"],
            "msc_assumptions": {
                "usd20": 70,
                "usd40": 100,
                "fx_vnd_per_usd": 26000,
                "tax_inclusive_no_second_vat": True,
                "bundled": ["ICD barge loading", "HICT barge unloading"],
                "outside_bundle": ["ICD truck receipt"],
            },
            "vat": "8percent hypothetical VAT on exclusive services; HICT gross8percent column; no legal/tax applicability claim",
            "common_costs": "THC/sea loading, infrastructure, seal/documents/ocean excluded symmetrically under equal-cost hypothesis; unknown amounts stay MISSING, never real zero",
            "unmodelled_differential": "U0 only research hypothesis for storage/weighing/inspection/other unequal fees; actual applicability and amount unknown",
            "penalty_extension": "TV1 expected-risk penalty is separate from TV2 transport cash-cost boundary; no duplicate embedded penalty",
            "no_charter": "fixed0/K0 because per-container slot purchase; no separate vessel charter charged",
            "source_approval_unchanged": True,
        },
        "route_policy": "Explicit candidate/profile allowlist only in synthetic; OSM_RESTRICTED forbidden; operational unknown retained",
        "experimental_limits": [
            "38TEU total; eligible21TEU per trip, capacity48 not congestion experiment",
            "K0 with no chartered candidates and empty locks do not exercise R5/R6",
            "Risk/CO2/time/gross all synthetic, not calibrated operational observations",
        ],
        "logistics_ready": False,
        "milp_executed": False,
    }
    files.update(
        {
            "tv1_input.approved.json": packed(request),
            "decision.json": packed(decision),
            "validation.json": packed(validation),
            "cost_reconciliation.csv": csv_bytes(ledger),
            "assumptions.csv": csv_bytes(assumptions),
            "tv1_parameters.approved.csv": csv_bytes(fields),
            "decision_source_lock.json": packed(locks),
            "f5_input.sha256": (
                rd.dc.sha(files["f5_input.json"]) + "  f5_input.json\n"
            ).encode(),
        }
    )
    return files


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    files = build()
    for name, body in files.items():
        path = OUT / name
        if args.check:
            rd.dc.require(path.read_bytes() == body, "Export artifact differs: " + name)
        else:
            path.write_bytes(body)
    print("PASS_RESEARCH_ONLY: approved BASE; exported through TV2; solver not called")


if __name__ == "__main__":
    main()
