"""Rebuild BARGE_PRICE v1 from explicit official-document web extracts.

Stored JSON is evidence of a web-tool PDF reading, not original PDF bytes.
No VND conversion, vessel schedule, capacity, charter cost or bundle assumption.
"""

import argparse
import csv
import hashlib
import importlib.util
import io
import json
import re
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "data/research/barge-price-v1-2026-11-23"


def require(ok, message):
    if not ok:
        raise ValueError(message)


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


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


def extract_text(payload):
    result = payload["result"]
    text = (
        result
        if isinstance(result, str)
        else "\n".join(c.get("text", "") for c in result["content"])
    )
    require(
        "Internal Error" not in text and "not accessible via this tool" not in text,
        "Failed web extraction must not become evidence",
    )
    require(not payload.get("error"), "Failed evidence")
    text = re.sub(r"L\d+(?:@P\d+(?:-\d+)?)?:\s*", "", text)
    return " ".join(text.split())


def temporal_status(as_of, effective_at, effective_until):
    at, start, end = map(date.fromisoformat, (as_of, effective_at, effective_until))
    require(start <= end, "Invalid validity interval")
    if at > end:
        return "HISTORICAL_REFERENCE"
    if at < start:
        return "FUTURE_REFERENCE"
    return "WITHIN_PUBLISHED_VALIDITY"


def verify_protected():
    """Source Lock v2 (TV2-DATA-13L): the historical snapshot is verified by data/source_lock.py."""
    spec = importlib.util.spec_from_file_location("source_lock", ROOT / "data/source_lock.py")
    lock = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(lock)
    return len(lock.verify_historical_lock(OUT / "protected_inputs.json", ROOT))


def sources(facts):
    rows, texts = {}, {}
    for doc in facts["documents"]:
        path = OUT / "evidence" / doc["file"]
        record = read_json(path)
        text = extract_text(record)
        require(record["doc_id"] == doc["doc_id"], "Wrong document identifier")
        require(
            record["original_pdf_sha256"] is None
            and record["is_original_pdf"] is False,
            "Do not invent original PDF byte verification",
        )
        require(
            re.fullmatch(
                r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z", record["accessed_at"]
            ),
            "Missing actual access UTC",
        )
        require(
            record["requested_at_utc"] <= record["accessed_at"], "Access before request"
        )
        if doc["role"] == "OFFICIAL_CARRIER_TARIFF":
            require(
                "application/pdf" in text and "EXPORT BARGE FEE" in text,
                "Not the official export PDF extract",
            )
            require(
                "www.msc.com/-/media/" in record["source_url"],
                "Non-issuer tariff source",
            )
            for key in [
                "validity_quote",
                "route_quote",
                "origin_quote",
                "cargo_quote",
                "dry_quote",
            ]:
                require(doc[key] in text, "Tariff scope quote missing: " + key)
            # Check source date sentence, not merely the configured date fields.
            dates = "1st May 2026 to " + (
                "30th June 2026"
                if doc["effective_until"] == "2026-06-30"
                else "31st December 2026"
            )
            require(
                doc["effective_until"] in {"2026-06-30", "2026-12-31"}
                and doc["effective_at"] == "2026-05-01"
                and dates in doc["validity_quote"],
                "Validity date/source mismatch",
            )
        for quote in doc.get("context_quotes", []):
            require(quote in text, "Context quote absent: " + quote)
        texts[doc["doc_id"]] = text
        rows[doc["doc_id"]] = {
            "doc_id": doc["doc_id"],
            "source_role": doc["role"],
            "source_url": record["source_url"],
            "accessed_at": record["accessed_at"],
            "published_at": doc["published_at"],
            "effective_at": doc["effective_at"],
            "effective_until": doc["effective_until"],
            "evidence_file": path.relative_to(ROOT).as_posix(),
            "evidence_sha256": digest(path),
            "evidence_kind": "WEB_TOOL_EXTRACT_NOT_ORIGINAL_PDF",
            "original_pdf_sha256": "",
            "source_type": "company_web",
            "status": "estimated",
            "confidence_level": "medium",
            "version_hint": doc["version_hint"],
            "page": doc["page"],
            "locator": doc["locator"],
            "visual_pdf_review": "NOT_COMPLETED_TOOL_IMAGE_UNAVAILABLE",
            "raw_pdf_download": "NOT_STORED_SEE_ACQUISITION_LOG",
        }
    return rows, texts


def tariff_rows(facts, source_rows, texts):
    result = []
    for doc in facts["documents"]:
        if doc["role"] != "OFFICIAL_CARRIER_TARIFF":
            continue
        status = temporal_status(
            facts["as_of_local"], doc["effective_at"], doc["effective_until"]
        )
        for equipment in facts["equipment"]:
            quote = equipment["quote"]
            require(quote in texts[doc["doc_id"]], "Equipment quote absent")
            match = re.fullmatch(r"(20|40)’ (DV|DV/HC) USD (\d+)", quote)
            require(
                match
                and int(match[1]) == equipment["container_ft"]
                and match[2] == equipment["container_type"]
                and int(match[3]) == equipment["value_usd"],
                "Numeric/equipment transcription mismatch",
            )
            src = source_rows[doc["doc_id"]]
            result.append(
                {
                    "tariff_id": doc["doc_id"] + "_" + str(equipment["container_ft"]),
                    "doc_id": doc["doc_id"],
                    "carrier": "MSC",
                    "origin_facility": "ICD Tan Cang Que Vo",
                    "origin_node_id": "ICD001_BERTH",
                    "dest_facility": "TC-HICT (included in HAI PHONG terminal group)",
                    "dest_node_id": "PORT001_BERTH",
                    "node_coordinate_verification": "PENDING",
                    "terminal_scope": "NDV / HICT / HTIT / HHIT",
                    "direction": "EXPORT_ICD_TO_POL",
                    "cargo": "LADEN_DRY",
                    "container_ft": equipment["container_ft"],
                    "container_type": equipment["container_type"],
                    "price_usd": equipment["value_usd"],
                    "currency": "USD",
                    "unit": "USD/container",
                    "price_vnd": "",
                    "vat_basis": "INCLUSIVE_OF_TAX_AS_STATED",
                    "vat_percent": "",
                    "vat_breakdown": "UNVERIFIED",
                    "effective_at": doc["effective_at"],
                    "effective_until": doc["effective_until"],
                    "temporal_status": status,
                    "verification_status": "DOCUMENT_TEXT_CONFIRMED_APPLICABILITY_PENDING",
                    "operational_schedule_status": "UNVERIFIED",
                    "pricing_model": "PER_CONTAINER_CARRIER_FEE_NOT_VESSEL_CHARTER",
                    "handling_inclusion": "UNVERIFIED",
                    "thc_inclusion": "UNVERIFIED",
                    "empty_leg_inclusion": "UNVERIFIED",
                    "booking_applicability": "MSC_PUBLISHED_SCOPE_SHIPMENT_CONFIRMATION_MISSING",
                    "auto_include": "false",
                    "logistics_ready": "false",
                    "f5_ready": "false",
                    "source_url": src["source_url"],
                    "accessed_at": src["accessed_at"],
                    "quote": quote,
                    "page": 4,
                    "locator": doc["locator"],
                    "evidence_file": src["evidence_file"],
                    "source_id": "BP1_"
                    + doc["doc_id"]
                    + "_"
                    + str(equipment["container_ft"]),
                }
            )
    require(
        len(result) == 4 and len({r["tariff_id"] for r in result}) == 4,
        "Expected four distinct historical/current tariff rows",
    )
    return result


def scenario_candidates(rows, as_of, selected_doc):
    result = []
    for row in rows:
        state = temporal_status(as_of, row["effective_at"], row["effective_until"])
        if row["doc_id"] != selected_doc or state != "WITHIN_PUBLISHED_VALIDITY":
            continue
        result.append(
            {
                "scenario_param_id": "BARGE_MSC_" + str(row["container_ft"]),
                "tariff_id": row["tariff_id"],
                "container_ft": row["container_ft"],
                "container_type": row["container_type"],
                "candidate_value_usd": row["price_usd"],
                "unit": "USD/container",
                "candidate_value_vnd": "",
                "as_of": as_of,
                "effective_at": row["effective_at"],
                "effective_until": row["effective_until"],
                "scenario_use": "CONDITIONAL_USD_SOURCE_PARAMETER",
                "approved_for_model": "false",
                "auto_include": "false",
                "f5_ready": "false",
                "fx_usd_vnd": "",
                "charter_fixed_cost_vnd": "",
                "source_id": row["source_id"],
                "conditions": "Explicit MSC service assumption and date; resolve FX/billing overlap/booking applicability; no implied schedule or capacity",
            }
        )
    return result


def validate(rows, scenarios, facts):
    for row in rows:
        require(
            row["temporal_status"]
            == temporal_status(
                facts["as_of_local"], row["effective_at"], row["effective_until"]
            ),
            "Expired tariff mislabeled current",
        )
        require(
            row["direction"] == "EXPORT_ICD_TO_POL" and row["cargo"] == "LADEN_DRY",
            "Wrong route/cargo direction",
        )
        require(
            row["price_vnd"] == "" and row["vat_percent"] == "",
            "Invented FX or tax rate",
        )
        require(
            all(
                row[k] == "false"
                for k in ["auto_include", "logistics_ready", "f5_ready"]
            ),
            "Unapproved operational application",
        )
        require(
            all(
                row[k] == "UNVERIFIED"
                for k in [
                    "handling_inclusion",
                    "thc_inclusion",
                    "empty_leg_inclusion",
                    "operational_schedule_status",
                ]
            ),
            "Invented bundle or schedule",
        )
    ids = {r["tariff_id"]: r for r in rows}
    for scenario in scenarios:
        row = ids[scenario["tariff_id"]]
        require(
            row["temporal_status"] == "WITHIN_PUBLISHED_VALIDITY",
            "Historical tariff in current scenario",
        )
        require(
            scenario["candidate_value_usd"] == row["price_usd"],
            "Not a per-container source fee",
        )
        require(
            scenario["fx_usd_vnd"] == ""
            and scenario["charter_fixed_cost_vnd"] == ""
            and scenario["candidate_value_vnd"] == "",
            "Fabricated conversion/charter cost",
        )
        require(
            scenario["approved_for_model"] == "false"
            and scenario["auto_include"] == "false",
            "Unapproved model use",
        )


GAPS = [
    (
        "APPLICABLE_CURRENT_BOOKING",
        "UNVERIFIED",
        "Confirm MSC service/booking accepts laden drop-off ICD Que Vo and transfer to HICT at the intended shipment date; not universal market freight",
    ),
    (
        "HANDLING_THC_BOUNDARY",
        "UNVERIFIED",
        "Itemized payer and bundle coverage for ICD lifts/HICT barge-yard lift/MSC THC; do not automatically add or exclude any component",
    ),
    (
        "FX_FOR_VND_MODEL",
        "MISSING",
        "Sourced USD/VND rate, date, buy/sell/accounting basis and valuation policy before using a VND optimizer",
    ),
    (
        "TAX_RATE_BREAKDOWN",
        "UNVERIFIED",
        "Inclusive TAX statement does not provide a VAT percentage or net-of-tax amount",
    ),
    (
        "FIXED_TRIP_CHARTER_PRICE",
        "MISSING",
        "Public vessel-charter model/fixed-trip quote; per-container MSC fees are not F_j, and overlapping cost cannot be charged twice",
    ),
    (
        "EMPTY_DEPOT_LEG",
        "UNVERIFIED",
        "Empty repositioning, depot/one-way/round-trip coverage not itemized",
    ),
    (
        "CURRENT_SCHEDULE_CAPACITY",
        "MISSING",
        "Published actual departures, cutoff, available capacity and season/vessel conditions; tariff proves neither schedule nor berth availability",
    ),
    (
        "PHYSICAL_ROUTE_AND_NODES",
        "UNVERIFIED",
        "Existing berth coordinates remain PENDING; need navigable route/vessel/season and current port access evidence",
    ),
    (
        "ORIGINAL_PDF_BYTES_VISUAL_REVIEW",
        "MISSING",
        "Direct downloads HTTP403; retain verified web text extracts and links, but do not claim original PDF hash or completed image/layout QA",
    ),
]


def artifacts():
    protected_count = verify_protected()
    facts = read_json(OUT / "facts.json")
    src, texts = sources(facts)
    rows = tariff_rows(facts, src, texts)
    scenarios = scenario_candidates(
        rows, facts["as_of_local"], facts["selected_document"]
    )
    validate(rows, scenarios, facts)
    require(
        len(scenarios) == 2,
        "Expected two within-window USD scenario candidates at frozen as-of date",
    )
    with (ROOT / "data/source_registry.csv").open(
        encoding="utf-8-sig", newline=""
    ) as stream:
        registry_fields = next(csv.reader(stream))
    registry, catalog = [], []
    for row in rows:
        record = dict.fromkeys(registry_fields, "")
        param = "BARGE_PRICE_V1." + row["tariff_id"]
        record.update(
            source_id=row["source_id"],
            param_id=param,
            node_id="ICD001_BERTH",
            field="barge_export_price",
            value=row["price_usd"],
            unit=row["unit"],
            source_url=row["source_url"],
            accessed_at=row["accessed_at"],
            effective_at=row["effective_at"],
            quote=row["quote"],
            evidence_file=row["evidence_file"],
            source_type="company_web",
            status="estimated",
            confidence_level="medium",
            owner="TV2",
            note=f"Official carrier document; p4 §4–5; to HICT group; TAX included, rate unspecified; until {row['effective_until']}; {row['temporal_status']}; web extract, no original-PDF hash; no FX/charter inference",
        )
        registry.append(record)
        catalog.append(
            {
                "param_id": param,
                "name": row["tariff_id"],
                "node_id": "ICD001_BERTH",
                "unit": row["unit"],
                "data_type": "number",
                "priority": "P0",
                "owner": "TV2",
            }
        )
    gaps = [
        {
            "gap_id": gid,
            "work_id": "BARGE_PRICE",
            "status": state,
            "value": "",
            "required_information": description,
        }
        for gid, state, description in GAPS
    ]
    boundaries = [dict(item, auto_include="false") for item in facts["cost_boundaries"]]
    schema = {
        "schema_version": facts["schema_version"],
        "as_of_local": facts["as_of_local"],
        "historical_rows": 2,
        "within_published_validity_rows": 2,
        "scenario_candidates": 2,
        "status": "DOCUMENT_TEXT_CONFIRMED_SCENARIO_CONDITIONAL",
        "f5_ready": False,
        "logistics_ready": False,
        "selected_document": facts["selected_document"],
        "scenario_approved": False,
        "currency": "USD source fee preserved; VND conversion MISSING",
        "unit": "USD/container, not USD/TEU or USD/vessel-trip",
        "tax": "Inclusive TAX as stated; VAT percentage/structure unspecified",
        "scope": "MSC export, laden dry20DV/40DV-HC, ICD Que Vo→Hai Phong terminals including HICT",
        "evidence": "Official PDF text via web tool, original PDF bytes not saved; extracted-evidence SHA only; visual review incomplete",
        "registry": "Versioned registry/catalog, same columns as TV2; main registry and prior datasets unchanged",
    }
    result = {
        "tariffs.csv": csvbytes(rows),
        "scenario_candidates.csv": csvbytes(scenarios),
        "source_registry.csv": csvbytes(registry, registry_fields),
        "param_catalog.csv": csvbytes(catalog),
        "sources.csv": csvbytes(list(src.values())),
        "cost_boundaries.csv": csvbytes(boundaries),
        "data_gaps.csv": csvbytes(gaps),
        "schema.json": jbytes(schema),
        "validation.json": jbytes(
            {
                "result": "PASS_WITH_LIMITATIONS",
                "tariff_rows": len(rows),
                "registry_rows": len(registry),
                "source_extracts": len(src),
                "historical_rows": 2,
                "within_published_validity_rows": 2,
                "protected_files": protected_count,
                "scenario_candidates": len(scenarios),
                "gaps": len(gaps),
                "scope": "Source text/date/equipment/quote/price links and hash preservation; not original-PDF byte/layout verification or actual booking approval",
                "raw_pdf_hash_verified": False,
                "visual_review_completed": False,
                "f5_ready": False,
                "logistics_ready": False,
            }
        ),
    }
    inputs = [
        Path(__file__),
        ROOT / "data/tests/test_barge_price.py",
        OUT / "facts.json",
        OUT / "protected_inputs.json",
        OUT / "fetch_sources.py",
        OUT / "acquisition.json",
        OUT / "search_log.md",
        OUT / "report.md",
    ]
    inputs += sorted((OUT / "evidence").iterdir())
    result["manifest.json"] = jbytes(
        {
            "schema_version": facts["schema_version"],
            "as_of_local": facts["as_of_local"],
            "input_sha256": {p.relative_to(ROOT).as_posix(): digest(p) for p in inputs},
            "output_sha256": {
                name: hashlib.sha256(body).hexdigest() for name, body in result.items()
            },
            "original_pdf_sha256": None,
            "protected_files": protected_count,
            "f5_ready": False,
            "reproduce": ".tools/road-routing/Scripts/python.exe data/barge_price.py --check",
        }
    )
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--build", action="store_true")
    group.add_argument("--check", action="store_true")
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
        f"PASS WITH LIMITATIONS: {len(result)} artifacts; 2 historical / 2 within published validity; USD scenario conditional, F5 NOT READY"
    )


if __name__ == "__main__":
    main()
