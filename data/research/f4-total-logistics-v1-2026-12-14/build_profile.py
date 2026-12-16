"""Build an additive F4 research overlay. Never edit Hybrid/F5 inputs or contracts."""

import argparse
import csv
import hashlib
import io
import json
from datetime import UTC, datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
OUT = Path(__file__).resolve().parent
PACKAGE = OUT.name


def rows(relative):
    with (ROOT / relative).open(encoding="utf-8-sig", newline="") as stream:
        return list(csv.DictReader(stream))


def build(register=False):
    handling = "data/research/handling-price-v1-2026-11-22"
    barge = "data/research/barge-price-v1-2026-11-23"
    road = "data/research/road-price-v1-2026-11-23"
    hybrid = "data/research/hybrid-scenarios-v1-2026-12-11"
    cost = "data/research/cost-model-v1-2026-11-23"
    paths = [
        f"{handling}/fees.csv",
        f"{handling}/fuel_tiers.csv",
        f"{handling}/source_registry.csv",
        f"{barge}/tariffs.csv",
        f"{barge}/source_registry.csv",
        f"{road}/reference_prices.csv",
        f"{road}/source_registry.csv",
        f"{hybrid}/parameters.csv",
        f"{hybrid}/hybrid_config.json",
        f"{cost}/model_config.json",
        f"{cost}/source_registry.csv",
    ]
    fees = {r["fee_id"]: r for r in rows(paths[0])}
    references = {r["ref_id"]: r for r in rows(f"{road}/reference_prices.csv")}
    sources = {
        r["source_id"]: r
        for prefix in [handling, barge, road, cost]
        for r in rows(f"{prefix}/source_registry.csv")
    }
    assumptions = [
        (
            "ROAD_SCOPE",
            (
                "TTL proxy is treated as a gross export KCN-to-HICT "
                "transport quote including tolls and normal truck "
                "waiting; direction, VAT and terminal applicability are"
                " ASSUMED, not confirmed"
            ),
            "ASSUMED",
        ),
        (
            "SEPARATE_EVENTS",
            (
                "One ICD truck receipt, one ICD barge load and one HICT"
                " barge discharge are separate billable events, not "
                "already in MSC slot fee; source inclusion is "
                "UNRESOLVED; compare bundled sensitivity"
            ),
            "ASSUMED",
        ),
        ("ICD_VAT_PERCENT", 8, "ASSUMED"),
        ("HICT_VAT_COLUMN", 8, "ASSUMED"),
        ("ICD_STORAGE_UNITS", 1, "ASSUMED"),
        ("HICT_BILLED_DAYS", 1, "ASSUMED"),
        ("FX_VND_USD", 26000, "ASSUMED"),
        ("FX_LOW", 24000, "ASSUMED"),
        ("FX_HIGH", 28000, "ASSUMED"),
        ("TOLL_STRESS_VND_PER_CONTAINER", 500000, "ASSUMED"),
        ("EXTRA_EVENTS_COUNT", 0, "ASSUMED"),
        ("CHARTER_LOW_SLOT_EQUIVALENTS", 48, "ASSUMED"),
        ("CHARTER_HIGH_SLOT_EQUIVALENTS", 72, "ASSUMED"),
        (
            "INFRA_SCOPE",
            (
                "Historical published full public infrastructure tariff"
                " is used for both modes, no automatic reduction; 2027 "
                "applicability is ASSUMED, not legal verification"
            ),
            "ASSUMED",
        ),
        (
            "TIME_SCOPE",
            (
                "Reuse historical 2024-2026 tariffs for 2027 Hybrid "
                "weeks without escalation, not valid operational quotes"
            ),
            "ASSUMED",
        ),
        (
            "STORAGE_SCOPE",
            (
                "ICD charge is one published billing amount; source "
                "daily denominator remains MISSING, so this is one "
                "assumed billing block, not a validated daily rate. "
                "HICT is one billed tier-1 day, no free-day credit "
                "assumed"
            ),
            "ASSUMED",
        ),
        (
            "EVENT_SCOPE",
            (
                "Loaded sealed dry container at KCN gate to "
                "received/stored HICT yard. Customs, pre-KCN empty "
                "repositioning, ocean freight/THC after this boundary "
                "are excluded. No extra "
                "inspection/weighing/rehandling/transfer requested; "
                "these are event-count assumptions, not zero missing "
                "prices"
            ),
            "ASSUMED",
        ),
        (
            "RISK_SCOPE",
            (
                "Cohort uses maximum precomputed pair p_bps and common "
                "penalty as a conservative research envelope; not an "
                "average or a newly simulated probability"
            ),
            "DERIVED",
        ),
        (
            "CHARTER_SCOPE",
            (
                "Whole cohort buys a charter; use Hybrid fixed_vnd once"
                " per required trip, no MSC per-container sailing fee. "
                "No allocation to individual lots. Capacity repetitions"
                " outside the chosen sailing are hypothetical "
                "sensitivity only"
            ),
            "ASSUMED",
        ),
        (
            "MAPPING_SCOPE",
            (
                "ROAD receipt/fuel are included in a model-built "
                "KCN-to-yard transport bundle, not claimed to be "
                "bundled by carrier; ICD receipt/load/storage form ICD "
                "handling bundle. Each ledger line is folded once into "
                "an existing f4.1 code; COMMON is HICT storage only"
            ),
            "ASSUMED",
        ),
    ]
    reasons = {
        "ICD_VAT_PERCENT": (
            "Existing cost-model BASE scenario VAT hypothesis, not a tax ruling."
        ),
        "HICT_VAT_COLUMN": (
            "Select exactly one published gross column; not a "
            "ruling on shipment eligibility."
        ),
        "ICD_STORAGE_UNITS": (
            "One billing block chosen to avoid presuming missing "
            "storage free; stress two blocks. Not observed dwell."
        ),
        "HICT_BILLED_DAYS": (
            "One gross tier-1 billable day, no assumed free "
            "entitlement; stress two days. Not observed dwell."
        ),
        "FX_VND_USD": "Reuse Hybrid FX hypothesis.",
        "FX_LOW": "Existing cost-model LOW design stress, not market FX bound.",
        "FX_HIGH": "Existing cost-model HIGH design stress, not market FX bound.",
        "TOLL_STRESS_VND_PER_CONTAINER": (
            "Existing cost-model unmodelled-delta stress 500000, "
            "here tested as unbundled toll allowance, not a BOT "
            "tariff."
        ),
        "EXTRA_EVENTS_COUNT": (
            "No extra event requested inside the sealed dry-FCL "
            "example. Additional actual events require a new "
            "scenario; unknown charges are not set to zero."
        ),
        "CHARTER_LOW_SLOT_EQUIVALENTS": (
            "Stress fixed fee using 48 twenty-foot slot equivalents"
            " (Hybrid bookable TEU design reference), not a charter"
            " quote."
        ),
        "CHARTER_HIGH_SLOT_EQUIVALENTS": (
            "Stress fixed fee using 72 twenty-foot slot equivalents"
            " (Hybrid nominal TEU reference), not a charter quote."
        ),
    }
    existing = OUT / "profile.json"
    stamp = (
        json.loads(existing.read_text(encoding="utf-8"))["sources"]["TLC1_ROAD_SCOPE"][
            "accessed_at"
        ]
        if existing.exists()
        else datetime.now(UTC).isoformat()
    )
    registry = []
    for name, value, label in assumptions:
        registry.append(
            dict(
                source_id=f"TLC1_{name}",
                param_id=f"F4_TLC.{name}",
                node_id="F4_RESEARCH",
                field=name,
                value=str(value),
                min="",
                mode="",
                max="",
                unit="research_assumption",
                source_url=f"local-calculation://{PACKAGE}/{name}",
                accessed_at=stamp,
                published_at="",
                effective_at="",
                quote=f"{name} = {value}; {reasons.get(name, str(value))}",
                evidence_file=f"data/research/{PACKAGE}/profile.json",
                source_type="synthetic" if label == "ASSUMED" else "derived",
                status="synthetic" if label == "ASSUMED" else "estimated",
                confidence_level="low",
                owner="TV2",
                note=(
                    "User-authorized explicit research hypothesis; no "
                    "operational approval"
                ),
            )
        )
    wanted = set()
    for size in (20, 40):
        for key in [
            f"H_TRUCK.{size}.8",
            f"H_BARGE.{size}.8",
            f"H_STORAGE_1.{size}.8",
            f"QV_YARD.{size}.UNVERIFIED",
            f"QV_BARGE.{size}.UNVERIFIED",
            f"QV_STORAGE.{size}.UNVERIFIED",
            f"HP_BASE.{size}.UNVERIFIED",
            f"H_TRANSFER.{size}.8",
            f"H_WEIGH_CUSTOMER.{size}.8",
        ]:
            wanted.add(fees[key]["source_id"])
        wanted.update([f"HP1_HF2_{size}", f"BP1_MSC_EXPORT_AUG_{size}"])
    for r in references.values():
        if r["ref_id"].startswith("TTL_KCN"):
            wanted.update(r["source_ids"].split(";"))
    missing = wanted - sources.keys()
    if missing:
        raise ValueError(f"Missing source records: {missing}")
    registry.extend(sources[sid] for sid in sorted(wanted))
    calculations = []
    for size in [20, 40]:
        for name in ["QV_YARD", "QV_BARGE", "QV_STORAGE"]:
            fee = fees[f"{name}.{size}.UNVERIFIED"]
            base = int(fee["price_vnd"])
            amount = base * 108 // 100
            calculations.append(
                dict(
                    id=f"{name}_{size}_GROSS",
                    value=amount,
                    formula=f"{base} * (100 + 8) / 100 = {amount}",
                    parents=[fee["source_id"], "TLC1_ICD_VAT_PERCENT"],
                )
            )
        base = int(rows(f"{handling}/fuel_tiers.csv")[1][f"price_{size}_vnd"])
        calculations.append(
            dict(
                id=f"HICT_FUEL_{size}_GROSS",
                value=base * 108 // 100,
                formula=f"{base} * (100 + 8) / 100 = {base * 108 // 100}",
                parents=[f"HP1_HF2_{size}", "TLC1_ICD_VAT_PERCENT"],
            )
        )
        base = 70 if size == 20 else 100
        for fx in [24000, 26000, 28000]:
            calculations.append(
                dict(
                    id=f"MSC_{size}_FX_{fx}",
                    value=base * fx,
                    formula=f"{base} USD/container * {fx} VND/USD = {base * fx}",
                    parents=[
                        f"BP1_MSC_EXPORT_AUG_{size}",
                        "TLC1_FX_LOW"
                        if fx == 24000
                        else "TLC1_FX_HIGH"
                        if fx == 28000
                        else "TLC1_FX_VND_USD",
                    ],
                )
            )
    (OUT / "calculation_evidence.json").write_text(
        json.dumps(calculations, indent=2) + "\n", encoding="utf-8"
    )
    for calculation in calculations:
        registry.append(
            dict(
                registry[0],
                source_id=f"TLC1_DERIVED_{calculation['id']}",
                param_id=calculation["id"],
                field=calculation["id"],
                value=str(calculation["value"]),
                unit="VND/container",
                source_url=f"local-calculation://{PACKAGE}/{calculation['id']}",
                quote=(
                    f"{calculation['formula']}; derived with explicit research "
                    "VAT/FX assumptions, not confirmed applicability"
                ),
                evidence_file=f"data/research/{PACKAGE}/calculation_evidence.json",
                source_type="derived",
                status="estimated",
                note="Parents: " + ";".join(calculation["parents"]),
            )
        )
    # Register original Hybrid policy/feeder parameters, without changing them.
    for row in rows(f"{hybrid}/parameters.csv"):
        if any(
            token in row["parameter_id"]
            for token in [
                "FEEDER_",
                "CHARTER_FIXED",
                "PENALTY_",
                "BETA_",
                "FX_",
                "SCHEDULE_",
            ]
        ):
            name = row["parameter_id"]
            registry.append(
                dict(
                    registry[0],
                    source_id=f"TLC1_HYBRID_{name}",
                    param_id=name,
                    field=name,
                    value=row["value"],
                    unit=row["unit"],
                    source_url=f"local-calculation://{hybrid.split('/')[-1]}/{name}",
                    quote=f"{name} = {row['value']}; {row['basis']}",
                    evidence_file=f"{hybrid}/parameters.csv",
                    note=f"Preserved Hybrid {row['label']}; {row['source_ref']}",
                )
            )
    profile = {
        "profile_id": "TLC_RESEARCH_SEPARATE_V1",
        "package_id": PACKAGE,
        "status": "RESEARCH_ASSUMED_NOT_VERIFIED",
        "contract": "f4.1",
        "boundary": (
            "Loaded sealed dry container at KCN gate → TC-HICT yard"
            " receipt plus declared storage; gross cash cost incl "
            "modelled expected risk"
        ),
        "assumptions": [
            {
                "id": f"TLC1_{n}",
                "value": v,
                "status": label,
                "reason": reasons.get(n, str(v)),
            }
            for n, v, label in assumptions
        ],
        "fees": fees,
        "road_references": references,
        "fuel_tier": rows(f"{handling}/fuel_tiers.csv")[1],
        "barge_tariffs": {
            r["tariff_id"]: r
            for r in rows(f"{barge}/tariffs.csv")
            if r["doc_id"] == "MSC_EXPORT_AUG"
        },
        "sources": {r["source_id"]: r for r in registry},
        "source_gaps": [
            (
                "TTL direction/VAT/toll inclusions and exact export "
                "HICT applicability UNVERIFIED."
            ),
            "MSC handling/THC inclusion and actual booking applicability UNVERIFIED.",
            (
                "ICD storage billing time denominator MISSING; one "
                "block only is an explicit hypothesis."
            ),
            (
                "Applicable public infrastructure tariff/exemptions for"
                " scenario year UNVERIFIED."
            ),
            "Fixed charter quote MISSING: Hybrid proxy, not a supplier offer.",
            (
                "Actual waiting, storage, inspections and detention "
                "conditions MISSING; event profile is assumed."
            ),
            (
                "Historical tariffs rolled to 2027 by assumption, not "
                "verified current quotes."
            ),
        ],
    }
    (OUT / "profile.json").write_text(
        json.dumps(profile, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    fields = list(rows("data/source_registry.csv")[0])
    with (OUT / "source_registry.csv").open(
        "w", encoding="utf-8", newline=""
    ) as stream:
        writer = csv.DictWriter(stream, fieldnames=fields, extrasaction="ignore")
        writer.writeheader()
        writer.writerows(registry)

    def digest(p):
        return hashlib.sha256(p.read_bytes()).hexdigest()

    manifest = {
        "package_id": PACKAGE,
        "status": "RESEARCH_ASSUMED_NOT_VERIFIED",
        "contract": "f4.1",
        "inputs": {p: digest(ROOT / p) for p in paths},
        "builder_sha256": digest(Path(__file__)),
        "outputs": {
            n: digest(OUT / n)
            for n in [
                "profile.json",
                "source_registry.csv",
                "calculation_evidence.json",
            ]
        },
    }
    (OUT / "manifest.json").write_text(
        json.dumps(manifest, indent=2) + "\n", encoding="utf-8"
    )
    if register:
        target = ROOT / "data/source_registry.csv"
        known = {r["source_id"] for r in rows("data/source_registry.csv")}
        buffer = io.StringIO(newline="")
        writer = csv.DictWriter(buffer, fieldnames=fields, extrasaction="ignore")
        writer.writerows(r for r in registry if r["source_id"] not in known)
        with target.open("ab") as stream:
            stream.write(buffer.getvalue().encode("utf-8"))
    print(
        json.dumps(
            {"manifest_sha256": digest(OUT / "manifest.json"), "sources": len(registry)}
        )
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--register", action="store_true")
    build(parser.parse_args().register)
