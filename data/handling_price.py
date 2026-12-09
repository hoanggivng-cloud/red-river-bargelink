"""Offline, versioned HANDLING_PRICE extraction; no production data writes.

Scans are manually transcribed with a PDF page/column locator. Validation proves
integrity and referential consistency, not OCR accuracy or invoice applicability.
"""

import argparse
import csv
import gzip
import hashlib
import html
import importlib.util
import io
import json
import re
from decimal import Decimal
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "data/research/handling-price-v1-2026-11-22"
ROUTING = ROOT / "data/research/identity-routing-v1-2026-11-22"


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def jbytes(value):
    return (
        json.dumps(value, ensure_ascii=False, indent=2, sort_keys=True) + "\n"
    ).encode("utf-8")


def csvbytes(rows, fields=None):
    stream = io.StringIO(newline="")
    writer = csv.DictWriter(
        stream, fieldnames=fields or list(rows[0]), lineterminator="\n"
    )
    writer.writeheader()
    writer.writerows(rows)
    return stream.getvalue().encode("utf-8")


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def html_text(path):
    body = path.read_bytes()
    if body.startswith(b"\x1f\x8b"):
        body = gzip.decompress(body)
    text = re.sub(r"<[^>]*>", " ", body.decode("utf-8-sig"))
    return " ".join(html.unescape(text).split())


def require(condition, message):
    if not condition:
        raise ValueError(message)


def verify_routing():
    # Source Lock v2 (TV2-DATA-13L): the historical snapshot is verified by data/source_lock.py.
    spec = importlib.util.spec_from_file_location("source_lock", ROOT / "data/source_lock.py")
    lock = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(lock)
    protected = lock.verify_historical_lock(ROUTING / "protected_inputs.json", ROOT)
    manifest = read_json(ROUTING / "manifest.json")
    for path, expected in manifest["output_sha256"].items():
        require(digest(ROUTING / path) == expected, f"Routing v1 changed: {path}")
    require(
        manifest["route_counts"]
        == {"raw_shortest": 16, "exclude_explicit_no_private": 16},
        "Routing counts",
    )
    return {
        "protected_inputs": len(protected),
        "routing_outputs": len(manifest["output_sha256"]),
        "routing_manifest_sha256": digest(ROUTING / "manifest.json"),
    }


def validate_facts(data, acquisition):
    successful = {
        Path(r["evidence_file"]).name: r for r in acquisition if "sha256" in r
    }
    for record in successful.values():
        require(
            digest(ROOT / record["evidence_file"]) == record["sha256"],
            "Acquired source bytes changed",
        )
    ids = set()
    for doc in data["documents"].values():
        require(doc["file"] in successful, "Document not actually acquired")
        record = successful[doc["file"]]
        require(
            record["http_status"] == 200 and record["robots_allowed"],
            "Unusable acquisition",
        )
        require(
            re.fullmatch(r"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ", record["accessed_at"]),
            "Missing real UTC",
        )
        require(
            digest(ROOT / record["evidence_file"]) == record["sha256"],
            "Source bytes changed",
        )
        if doc["source_type"] == "company_web":
            require(
                doc["status"] == "estimated" and doc["confidence_level"] == "medium",
                "Operator source confidence",
            )
    for fact in data["facts"]:
        require(fact["id"] not in ids, "Duplicate fact")
        ids.add(fact["id"])
        require(
            fact["doc"] in data["documents"] and fact["locator"],
            "Missing document locator",
        )
        require(
            fact["review"] in {"VISUALLY_READ", "HTML_READ"}, "Unreviewed transcription"
        )
        for cell in fact["cells"].values():
            require(
                cell["token"] in fact["quote"],
                "Price token absent from transcribed row",
            )
            require(
                Decimal(cell["token"].replace(".", "")) == Decimal(str(cell["value"])),
                "Numeric transcription mismatch",
            )
        if fact["review"] == "HTML_READ":
            source = (
                ROOT
                / successful[data["documents"][fact["doc"]]["file"]]["evidence_file"]
            )
            require(
                " ".join(fact["quote"].split()) in html_text(source),
                "Quote absent from acquired HTML: " + fact["id"],
            )
    return successful


def fuel_tier(facts, price):
    require(
        isinstance(price, int) and price >= 0,
        "Fuel index must be a nonnegative whole VND/litre",
    )
    for index in range(1, 9):
        cells = facts[f"HF{index}"]["cells"]
        if (
            cells.get("lower", {"value": 0})["value"]
            <= price
            <= cells["upper"]["value"]
        ):
            return f"HF{index}"
    raise ValueError(
        "Fuel price outside published tiers; keep MISSING, never extrapolate"
    )


def build_fee_rows(data):
    facts = {fact["id"]: fact for fact in data["facts"]}
    rows = []

    def add(
        fact_id,
        node,
        event,
        direction,
        condition,
        inclusions,
        exclusions,
        vat_basis="EXCLUSIVE",
        applicability="CONDITIONAL",
        group="TERMINAL",
    ):
        fact = facts[fact_id]
        for size in (20, 40):
            keys = (
                [(str(size), "UNVERIFIED")]
                if str(size) in fact["cells"]
                else [
                    (f"{size}_v8" if f"{size}_v8" in fact["cells"] else "v8", "8"),
                    (f"{size}_v10" if f"{size}_v10" in fact["cells"] else "v10", "10"),
                ]
            )
            for key, vat in keys:
                cell = fact["cells"][key]
                rows.append(
                    {
                        "fee_id": f"{fact_id}.{size}.{vat}",
                        "node_id": node,
                        "event": event,
                        "direction": direction,
                        "container_ft": size,
                        "cargo": "LOADED_DRY",
                        "price_vnd": cell["value"],
                        "unit": fact["unit"],
                        "vat_basis": vat_basis,
                        "vat_percent": vat,
                        "price_status": "PUBLISHED",
                        "applicability": applicability,
                        "fee_group": group,
                        "effective_at": data["documents"][fact["doc"]]["effective_at"],
                        "conditions": condition,
                        "includes": inclusions,
                        "excludes": exclusions,
                        "payer": "UNVERIFIED",
                        "all_in_inclusion": "UNVERIFIED",
                        "auto_include": "false",
                        "logistics_ready": "false",
                        "fact_id": fact_id,
                        "cell": key,
                        "source_id": f"HP1_{fact_id}_{key}",
                        "locator": fact["locator"],
                    }
                )

    add(
        "QV_BARGE",
        "ICD001",
        "BARGE_YARD_OR_TRUCK",
        "PUBLISHED_LABEL_ONLY",
        "Sà lan - Bãi/Xe khách hàng; reverse loading direction not expressly confirmed; contract takes precedence",
        "Published quay handling operation",
        "VAT; separate yard lift only if actually performed; road/barge linehaul",
        applicability="UNVERIFIED_DIRECTION",
    )
    add(
        "QV_YARD",
        "ICD001",
        "YARD_TRUCK",
        "PUBLISHED_LABEL_ONLY",
        "Bãi - Xe khách hàng; export receiving direction/payer and all-in coverage UNVERIFIED",
        "One yard/truck handling operation",
        "VAT; quay handling; linehaul",
        applicability="UNVERIFIED_DIRECTION",
    )
    add(
        "QV_TRUCK_TRUCK",
        "ICD001",
        "TRUCK_TRUCK",
        "CUSTOMER_TRUCK_TO_CUSTOMER_TRUCK",
        "Only actual truck-to-truck transfer; alternative operation, not routine addition",
        "One truck-to-truck transfer",
        "VAT; linehaul; unrelated yard event",
    )
    add(
        "QV_STORAGE",
        "ICD001",
        "STORAGE",
        "YARD",
        "After dry-export free time in QV_FREE_EXPORT; daily billing denominator not explicit in source, UNVERIFIED",
        "Storage tariff amount only",
        "VAT; lifting; unverified time multiplier",
        applicability="UNVERIFIED_BILLING_PERIOD",
    )
    for fid, event, direction, condition, included in [
        (
            "H_BARGE",
            "SHIP_OR_BARGE_YARD",
            "BIDIRECTIONAL_PER_OPERATION",
            "Domestic tariff scope and payer must match shipment; barge unload and sea-vessel load are separate events, each only if borne by this payer",
            "One ship(barge)-yard loading OR unloading operation",
        ),
        (
            "H_TRUCK",
            "YARD_TRUCK",
            "BIDIRECTIONAL_PER_OPERATION",
            "Road delivery or actual truck operation; add fuel supplement only when applicable; choose one VAT column",
            "One yard-truck loading OR unloading operation",
        ),
        (
            "H_TRANSFER",
            "INTERNAL_TRANSFER",
            "YARD_TO_YARD",
            "Only additional actual internal move; not presumed needed in standard export flow",
            "Lift to terminal truck + transfer + drop to yard",
        ),
        (
            "H_STORAGE_1",
            "STORAGE_DAYS_1_7",
            "YARD",
            "Actual dwell minus free time; free entitlement and tier clock UNVERIFIED",
            "Storage days in tier1",
        ),
        (
            "H_STORAGE_2",
            "STORAGE_DAYS_8_14",
            "YARD",
            "Actual dwell minus free time; free entitlement and tier clock UNVERIFIED",
            "Storage days in tier2",
        ),
        (
            "H_STORAGE_3",
            "STORAGE_DAYS_15_PLUS",
            "YARD",
            "Actual dwell minus free time; free entitlement and tier clock UNVERIFIED",
            "Storage days in tier3",
        ),
        (
            "H_WEIGH_CUSTOMER",
            "WEIGH_CUSTOMER_TRUCK",
            "SCALE",
            "Only requested/required actual weighing using customer truck; alternatives mutually exclusive for the same weighing",
            "Weighing with customer truck",
        ),
        (
            "H_WEIGH_PORT",
            "WEIGH_PORT_COMBINED",
            "SCALE",
            "Port truck combined with export/drop; alternatives mutually exclusive for the same weighing",
            "Combined weighing with terminal truck",
        ),
        (
            "H_WEIGH_REHANDLE",
            "WEIGH_PORT_REHANDLE",
            "SCALE",
            "Already in yard, port truck to scale and back at owner's request; alternatives mutually exclusive",
            "Terminal truck movement to weigh and return to yard",
        ),
    ]:
        add(
            fid,
            "PORT001",
            event,
            direction,
            condition,
            included,
            "Other handling events; public infrastructure fee; linehaul; services already in an all-in quote",
            vat_basis="INCLUSIVE",
        )
    selected = fuel_tier(facts, facts["DO_REGION1"]["cells"]["price"]["value"])
    add(
        selected,
        "PORT001",
        "FUEL_SURCHARGE_YARD_TRUCK",
        "YARD_TRUCK_ONLY",
        "Reference tier derived from PLX region1 DO0.05S-II release; HICT daily09:00 and invoice applicability unconfirmed; not barge-yard supplement",
        "Fuel supplement for matching yard-truck operation",
        "VAT; base yard-truck charge; barge-yard operation",
    )
    add(
        "HP_BASE",
        "PORT001",
        "PUBLIC_INFRASTRUCTURE",
        "PORT_CROSSING",
        "Historical government article; operative full NQ148/NQ24 not acquired; current assessment and exemptions UNVERIFIED",
        "Public infrastructure fee only",
        "Terminal handling; carrier THC; linehaul",
        vat_basis="NOT_STATED",
        applicability="UNVERIFIED",
        group="PUBLIC_INFRASTRUCTURE",
    )
    return rows


GAPS = [
    (
        "ICD_EXPORT_LOADING",
        "ICD001",
        "UNVERIFIED",
        "Confirm published Sà lan - Bãi/Xe covers yard/truck→barge export direction, payer and number of lifts",
    ),
    (
        "ICD_EXPORT_RECEIVING",
        "ICD001",
        "UNVERIFIED",
        "Confirm Bãi - Xe includes truck→yard export receiving rather than assume reverse direction",
    ),
    (
        "ICD_VAT_RATE",
        "ICD001",
        "MISSING",
        "Exact VAT rate at invoice date; published rates exclude VAT",
    ),
    (
        "CURRENT_CONTRACT_ALL_IN",
        "BOTH",
        "MISSING",
        "Public contract/service description or public all-in tariff itemizing terminal events and payer; do not request confidential quotes",
    ),
    (
        "HICT_SCOPE_PAYER_THC",
        "PORT001",
        "UNVERIFIED",
        "Domestic VND tariff scope for actual barge service and sea-vessel loading payer; avoid duplicating carrier THC",
    ),
    (
        "HICT_VAT_COLUMN",
        "PORT001",
        "UNVERIFIED",
        "Which published 8% or 10% column applies to service and invoice date; do not silently select",
    ),
    (
        "FUEL_DAILY_APPLICATION",
        "PORT001",
        "UNVERIFIED",
        "HICT daily09:00 application and surcharge VAT; reference tier obtained, not actual invoice confirmation",
    ),
    (
        "HICT_FREE_STORAGE",
        "PORT001",
        "MISSING",
        "Free days, tier clock, cutoff/ETD and actual dwell; do not assume zero or ICD free days",
    ),
    (
        "ICD_STORAGE_PERIOD",
        "ICD001",
        "UNVERIFIED",
        "Storage table header says VND/container, billing period not explicit; no daily total inferred",
    ),
    (
        "INFRA_PRIMARY_CONSOLIDATED",
        "PORT001",
        "MISSING",
        "Full operative NQ148/2016 and amendments including NQ24/2017; VBPL DNS/access failed; article amount remains historical reference",
    ),
    (
        "INFRA_REDUCTION_ELIGIBILITY",
        "PORT001",
        "UNVERIFIED",
        "Original NQ21/2022 and documentary eligibility/procedure for inland-waterway reduction; no automatic discounted amount exported",
    ),
    (
        "ACTUAL_EXTRA_SERVICES",
        "BOTH",
        "MISSING",
        "Actual weighing, storage, inspection, transfers, stuffing or seal requirements; only charge if event exists",
    ),
    (
        "VESSEL_CHARGES_ALLOCATION",
        "PORT001",
        "UNVERIFIED",
        "Berthing/tug/lines are vessel-level, need GT/time and public charter inclusions; do not divide into container handling without basis",
    ),
]


def event_mapping():
    entries = [
        (
            "ROAD",
            "HICT_RECEIVE_TRUCK",
            "H_TRUCK",
            "CONDITIONAL",
            "One truck→yard operation; base plus conditional fuel supplement",
        ),
        (
            "ROAD",
            "HICT_TRUCK_FUEL",
            "HF2",
            "CONDITIONAL",
            "Derived reference tier; only if separately charged for same truck event",
        ),
        (
            "BARGE",
            "ICD_RECEIVE_TRUCK",
            "QV_YARD",
            "UNVERIFIED",
            "Direction not expressly confirmed; candidate amount, not accepted cost",
        ),
        (
            "BARGE",
            "ICD_LOAD_BARGE",
            "QV_BARGE",
            "UNVERIFIED",
            "Loading direction and truck-direct vs yard flow unconfirmed; never add both flows",
        ),
        (
            "BARGE",
            "HICT_UNLOAD_BARGE",
            "H_BARGE",
            "CONDITIONAL",
            "One barge→yard operation, subject to payer/contract scope",
        ),
        (
            "BOTH",
            "HICT_LOAD_SEA_VESSEL",
            "H_BARGE",
            "UNVERIFIED",
            "Separate physical event, but payer and carrier THC inclusion missing; not automatic duplicate handling",
        ),
        (
            "BOTH",
            "PUBLIC_INFRASTRUCTURE",
            "HP_BASE",
            "UNVERIFIED",
            "One public fee assessment, separate from terminal; reduction not automatically applied",
        ),
        (
            "BOTH",
            "EXTRA_WEIGHING",
            "H_WEIGH_CUSTOMER;H_WEIGH_PORT;H_WEIGH_REHANDLE",
            "CONDITIONAL",
            "Alternative methods for one weighing; do not add all three",
        ),
        (
            "BOTH",
            "STORAGE",
            "QV_STORAGE;H_STORAGE_1;H_STORAGE_2;H_STORAGE_3",
            "UNVERIFIED",
            "Actual dwell and free days needed; progressive tiers are not a flat sum",
        ),
        (
            "BOTH",
            "EXTRA_INTERNAL_TRANSFER",
            "H_TRANSFER",
            "CONDITIONAL",
            "Includes lift/transport/drop; no additional lift for the same event",
        ),
        (
            "BOTH",
            "SHIP_SUPPLIER_ACCESS",
            "",
            "EXCLUDED",
            "HICT §14 concerns suppliers servicing ships, not ordinary export container handling",
        ),
        (
            "BOTH",
            "STUFFING_INSPECTION_REEFER_DG",
            "",
            "EXCLUDED_UNLESS_REQUESTED",
            "Outside sealed ordinary dry FCL default; actual event/cargo needed",
        ),
    ]
    return [
        dict(
            zip(
                ["scenario", "event_id", "candidate_facts", "applicability", "rule"], e
            ),
            auto_include="false",
            amount_vnd="",
            amount_status="UNVERIFIED",
        )
        for e in entries
    ]


def validate_fees(rows, data):
    facts = {f["id"]: f for f in data["facts"]}
    keys = set()
    for row in rows:
        require(row["fee_id"] not in keys, "Duplicate fee")
        keys.add(row["fee_id"])
        require(
            row["auto_include"] == "false" and row["logistics_ready"] == "false",
            "Unconfirmed fees must not enter model",
        )
        require(
            row["all_in_inclusion"] == "UNVERIFIED" and row["payer"] == "UNVERIFIED",
            "Unsupported commercial claim",
        )
        require(
            row["price_vnd"] == facts[row["fact_id"]]["cells"][row["cell"]]["value"],
            "Fee price differs from evidence",
        )
        require(row["unit"] == facts[row["fact_id"]]["unit"], "Unit mismatch")
        require(row["fee_group"] in {"TERMINAL", "PUBLIC_INFRASTRUCTURE"}, "Fee class")
        if row["vat_basis"] == "INCLUSIVE":
            require(row["vat_percent"] in {"8", "10"}, "HICT VAT column missing")
    return len(rows)


def artifacts():
    data = read_json(OUT / "facts.json")
    acquisition = read_json(OUT / "acquisition.json")
    acquired = validate_facts(data, acquisition)
    routing = verify_routing()
    rows = build_fee_rows(data)
    validate_fees(rows, data)
    registry, catalog, sources = [], [], []
    headers = next(
        csv.reader(
            (ROOT / "data/source_registry.csv")
            .read_text(encoding="utf-8-sig")
            .splitlines()
        )
    )
    for doc_id, doc in data["documents"].items():
        rec = acquired[doc["file"]]
        sources.append(
            dict(
                doc_id=doc_id,
                **doc,
                source_url=rec["url"],
                accessed_at=rec["accessed_at"],
                evidence_file=rec["evidence_file"],
                sha256=rec["sha256"],
            )
        )
    for fact in data["facts"]:
        doc = data["documents"][fact["doc"]]
        rec = acquired[doc["file"]]
        node = "ICD001" if fact["doc"].startswith("QV") else "PORT001"
        for key, cell in fact["cells"].items():
            field = fact["id"] + "_" + key
            param = "HANDLING_V1." + field
            unit = cell.get("unit", fact["unit"])
            record = dict.fromkeys(headers, "")
            record.update(
                source_id="HP1_" + field,
                param_id=param,
                node_id=node,
                field=field,
                value=cell["value"],
                unit=unit,
                source_url=rec["url"],
                accessed_at=rec["accessed_at"],
                published_at=doc["published_at"],
                effective_at=doc["effective_at"],
                quote=fact["quote"],
                evidence_file=rec["evidence_file"],
                source_type=doc["source_type"],
                status=doc["status"],
                confidence_level=doc["confidence_level"],
                owner="TV2",
                note=f"{doc['title']}; PDF page {fact['page']} (0=HTML); {fact['locator']}; {fact['review']}; table transcription, not OCR; applicability UNVERIFIED/CONDITIONAL; {doc['validity']}",
            )
            registry.append(record)
            catalog.append(
                {
                    "param_id": param,
                    "name": field,
                    "node_id": node,
                    "unit": unit,
                    "data_type": "number",
                    "priority": "P0",
                    "owner": "TV2",
                }
            )
    ids = {r["source_id"] for r in registry}
    require(all(r["source_id"] in ids for r in rows), "Fee has no registry provenance")
    tiers = []
    for fact in data["facts"]:
        if re.fullmatch("HF[1-8]", fact["id"]):
            c = fact["cells"]
            tiers.append(
                {
                    "fact_id": fact["id"],
                    "fuel_lower_vnd_litre": c.get("lower", {}).get("value", ""),
                    "fuel_upper_vnd_litre": c["upper"]["value"],
                    "price_20_vnd": c["20"]["value"],
                    "price_40_vnd": c["40"]["value"],
                    "vat_basis": "EXCLUSIVE",
                    "unit": "VND/container",
                }
            )
    gaps = [
        {
            "gap_id": g,
            "work_id": "HANDLING_PRICE",
            "node_id": n,
            "status": s,
            "price_vnd": "",
            "resolution": d,
        }
        for g, n, s, d in GAPS
    ]
    result = {
        "fees.csv": csvbytes(rows),
        "source_registry.csv": csvbytes(registry, headers),
        "param_catalog.csv": csvbytes(catalog),
        "sources.csv": csvbytes(sources),
        "fuel_tiers.csv": csvbytes(tiers),
        "event_mapping.csv": csvbytes(event_mapping()),
        "data_gaps.csv": csvbytes(gaps),
        "schema.json": jbytes(
            {
                "version": data["schema_version"],
                "status": "PARTIAL_UNVERIFIED",
                "logistics_ready": False,
                "production_integration": False,
                "price_status": "PUBLISHED means a source tariff cell, not a shipment cost",
                "fees": "Loaded dry 20/40; one row per tariff/VAT variant; all auto_include=false",
                "registry": "Same columns as main registry, independent HANDLING_V1 namespace; original PDF evidence + facts.json transcription/locator",
                "units": "Do not convert VND/container to /TEU; QV storage billing interval unverified",
                "quotes": "Table row excerpts normalized for whitespace; manually read scans, not independently OCR-verified",
                "context": "facts.json context quotes/locators record tax, scope, validity and inclusions; metadata are not fabricated accessed_at",
            }
        ),
        "validation.json": jbytes(
            {
                "result": "PASS",
                "scope": "offline integrity/provenance/units/event guards; not commercial or legal verification",
                "fee_rows": len(rows),
                "registry_rows": len(registry),
                "quote_verification": {
                    "html_cells_matched_to_acquired_body": sum(
                        len(f["cells"])
                        for f in data["facts"]
                        if f["review"] == "HTML_READ"
                    ),
                    "manually_read_pdf_or_image_cells": sum(
                        len(f["cells"])
                        for f in data["facts"]
                        if f["review"] == "VISUALLY_READ"
                    ),
                    "independent_scan_transcription_review": "NOT_RUN",
                    "scope": "Hashes and numeric tokens checked; scan quotation fidelity is a manual reading, not an automatic raw-PDF text-match PASS",
                },
                "documents": len(sources),
                "fuel_tiers": len(tiers),
                "gaps": len(gaps),
                "event_rows": len(event_mapping()),
                "readiness": "PARTIAL_UNVERIFIED",
                "logistics_ready": False,
                "routing_v1": routing,
            }
        ),
    }
    inputs = [
        OUT / "facts.json",
        OUT / "acquisition.json",
        OUT / "fetch_sources.py",
        Path(__file__),
        OUT / "report.md",
        OUT / "search_log.md",
        ROOT / "data/tests/test_handling_price.py",
    ]
    inputs += sorted((OUT / "evidence").iterdir())
    manifest = {
        "schema_version": data["schema_version"],
        "as_of": data["as_of"],
        "readiness": "PARTIAL_UNVERIFIED",
        "logistics_ready": False,
        "inputs_sha256": {p.relative_to(ROOT).as_posix(): digest(p) for p in inputs},
        "outputs_sha256": {
            name: hashlib.sha256(body).hexdigest() for name, body in result.items()
        },
        "routing_v1": routing,
        "reproduction": ".tools/road-routing/Scripts/python.exe data/handling_price.py --check",
        "limitations": "Manual scan transcription; no invoice, payer/all-in confirmation, or authoritative consolidated infrastructure fee verification",
    }
    result["manifest.json"] = jbytes(manifest)
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--build", action="store_true")
    group.add_argument("--check", action="store_true")
    args = parser.parse_args()
    result = artifacts()
    for name, body in result.items():
        target = OUT / name
        if args.check:
            require(
                target.is_file() and target.read_bytes() == body,
                "Not reproducible: " + name,
            )
        else:
            target.write_bytes(body)
    print(
        f"PASS: {len(result)} versioned artifacts; provenance and routing-v1 integrity checked; PARTIAL_UNVERIFIED, logistics_ready=false"
    )


if __name__ == "__main__":
    main()
