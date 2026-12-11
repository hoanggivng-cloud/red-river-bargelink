"""ROAD_PRICE v1: preserve missing OD prices; keep public reference prices separate.

Offline reconstruction from acquired HTML. No distance-to-price calculation,
carrier contact, production integration, or writes to older datasets.
"""

import argparse
import csv
import gzip
import hashlib
import importlib.util
import io
import json
import re
from decimal import Decimal
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "data/research/road-price-v1-2026-11-23"
ROUTING = ROOT / "data/research/identity-routing-v1-2026-11-22"


def require(ok, message):
    if not ok:
        raise ValueError(message)


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def read_csv(path):
    with path.open(encoding="utf-8-sig", newline="") as stream:
        return list(csv.DictReader(stream))


def jbytes(obj):
    return (
        json.dumps(obj, ensure_ascii=False, sort_keys=True, indent=2) + "\n"
    ).encode("utf-8")


def csvbytes(rows, fields=None):
    stream = io.StringIO(newline="")
    writer = csv.DictWriter(
        stream, fieldnames=fields or list(rows[0]), lineterminator="\n"
    )
    writer.writeheader()
    writer.writerows(rows)
    return stream.getvalue().encode("utf-8")


class SourceHTML(HTMLParser):
    """Read visible text and individual table cells, excluding executable content."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.blocked = None
        self.parts = []
        self.row = None
        self.cell = None
        self.rows = []

    def handle_starttag(self, tag, attrs):
        if tag in {"script", "style"} and self.blocked is None:
            self.blocked = tag
        if self.blocked:
            return
        if tag == "tr":
            self.row = []
        if tag in {"td", "th"}:
            self.cell = []

    def handle_endtag(self, tag):
        if tag == self.blocked:
            self.blocked = None
            return
        if self.blocked:
            return
        if tag in {"td", "th"} and self.cell is not None:
            if self.row is not None:
                self.row.append(" ".join(" ".join(self.cell).split()))
            self.cell = None
        if tag == "tr" and self.row is not None:
            self.rows.append(self.row)
            self.row = None

    def handle_data(self, data):
        if not self.blocked:
            self.parts.append(data)
            if self.cell is not None:
                self.cell.append(data)

    @property
    def text(self):
        return " ".join(" ".join(self.parts).split())


def parse_source(path):
    raw = path.read_bytes()
    if raw.startswith(b"\x1f\x8b"):
        raw = gzip.decompress(raw)
    text = raw.decode("utf-8-sig")
    parsed = SourceHTML()
    parsed.feed(text)
    return parsed, text


def money(token, style="VND"):
    if style == "MILLION_VND_DECIMAL_COMMA":
        amount = Decimal(token.replace(",", ".")) * 1000000
    else:
        amount = Decimal(token.replace(",", "").replace(".", ""))
    require(
        amount >= 0 and amount == amount.to_integral_value(),
        "Nonintegral or negative money",
    )
    return int(amount)


def source_row(parsed, label, column):
    matches = [
        (i + 1, row)
        for i, row in enumerate(parsed.rows)
        if len(row) > column and row[column] == label
    ]
    require(len(matches) == 1, "Ambiguous or absent source row: " + label)
    return matches[0]


def verify_protected():
    """Source Lock v2 (TV2-DATA-13L): the historical snapshot is verified by data/source_lock.py."""
    spec = importlib.util.spec_from_file_location("source_lock", ROOT / "data/source_lock.py")
    lock = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(lock)
    return len(lock.verify_historical_lock(OUT / "protected_inputs.json", ROOT))


def read_sources(observations):
    acquired = read_json(OUT / "acquisition.json")
    success = {Path(r["evidence_file"]).name: r for r in acquired if "sha256" in r}
    parsed, source_rows = {}, []
    for record in success.values():
        require(
            record["http_status"] == 200 and record["robots_allowed"],
            "Source not actually acquired",
        )
        require(
            digest(ROOT / record["evidence_file"]) == record["sha256"],
            "Acquired source hash mismatch",
        )
        require(
            re.fullmatch(
                r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z", record["accessed_at"]
            ),
            "Missing real UTC",
        )
    for key, doc in observations["documents"].items():
        require(doc["file"] in success, "Missing source file: " + key)
        record = success[doc["file"]]
        parser, raw = parse_source(ROOT / record["evidence_file"])
        require(doc["scope_quote"] in parser.text, "Scope quote absent: " + key)
        if doc["published_at"]:
            dates = re.findall(r'"datePublished"\s*:\s*"([^" ]+)"', raw)
            require(
                any(d.startswith(doc["published_at"]) for d in dates),
                "Publication date metadata mismatch: " + key,
            )
        parsed[key] = parser
        source_rows.append(
            {
                "doc_id": key,
                **doc,
                "source_url": record["url"],
                "accessed_at": record["accessed_at"],
                "evidence_file": record["evidence_file"],
                "sha256": record["sha256"],
                "source_type": "company_web",
                "status": "estimated",
                "confidence_level": "low" if key == "HL" else "medium",
                "valid_in_2026": "UNVERIFIED",
                "publisher_verification": "PUBLIC_COMPANY_BRANDED_SITE_NOT_BINDING_QUOTE",
            }
        )
    return parsed, {r["doc_id"]: r for r in source_rows}


def references(observations, parsed, sources):
    refs = []
    require(
        parsed["TTL"].rows[0][3:] == ["Đơn vị tính", "20DC (VNĐ)", "40DC/HC (VNĐ)"],
        "TTL table unit/size headers changed",
    )
    require(
        parsed["ANT"].rows[0]
        == [
            "Địa điểm",
            "Container 20’ (triệu đồng/cont)",
            "Container 40’ (triệu đồng/cont)",
        ],
        "ANT source unit no longer million VND/container",
    )

    def add(ref_id, doc_id, quote, locator, size, values, tokens, **fields):
        source = sources[doc_id]
        require(
            quote in parsed[doc_id].text,
            "Price quote absent from acquired HTML: " + ref_id,
        )
        require(
            len(values) in {1, 2} and len(values) == len(tokens), "Price cardinality"
        )
        factor = fields.pop("conversion", "VND")
        for value, token in zip(values, tokens, strict=True):
            require(
                token in quote and money(token, factor) == value,
                "Numeric provenance mismatch: " + ref_id,
            )
        refs.append(
            {
                "ref_id": ref_id,
                "doc_id": doc_id,
                "provider": source["provider"],
                "component": fields.pop("kind", "LINEHAUL"),
                "container_ft": str(size),
                "container_type": "DRY_DC_HC_COMBINED"
                if doc_id == "TTL" and str(size) == "40"
                else "DRY_OR_STANDARD_AS_SOURCE",
                "loaded_status": "LOADED_IN_SIMULATION_ONLY"
                if doc_id == "HL"
                else "UNVERIFIED",
                "source_origin": fields.pop("source_origin", "Bac Ninh regional scope"),
                "source_destination": fields.pop(
                    "source_destination", "Hai Phong port, terminal unspecified"
                ),
                "dest_candidate": fields.pop("dest_candidate", "PORT001_GATE"),
                "origin_candidates": fields.pop("origin_candidates", "ALL"),
                "origin_match": fields.pop("origin_match", "REGIONAL_NOT_EXACT"),
                "direction": "EXPORT_SIMULATION"
                if doc_id == "HL"
                else "PORT_TO_KCN_OR_UNVERIFIED",
                "price_vnd": values[0] if len(values) == 1 else "",
                "price_min_vnd": values[0] if len(values) == 2 else "",
                "price_max_vnd": values[1] if len(values) == 2 else "",
                "unit": fields.pop("unit", "VND/container"),
                "conversion": factor,
                "vat": source["vat"],
                "vat_percent": "UNVERIFIED",
                "tolls": fields.pop("tolls", source["tolls"]),
                "surcharges": "UNVERIFIED; see separately sourced accessorial rows, never mix providers",
                "includes": fields.pop("includes", source["includes"]),
                "excludes": source["excludes"],
                "conditions": source["conditions"],
                "classification": fields.pop(
                    "classification", source["classification"]
                ),
                "effective_at": source["effective_at"],
                "effective_until": source["effective_until"],
                "validity_status": "UNVERIFIED",
                "published_at": source["published_at"],
                "source_url": source["source_url"],
                "accessed_at": source["accessed_at"],
                "evidence_file": source["evidence_file"],
                "quote": quote,
                "locator": locator,
                "source_ids": ";".join(
                    "SRC_" + ref_id + "." + field
                    for field in (
                        ["price_vnd"]
                        if len(values) == 1
                        else ["price_min_vnd", "price_max_vnd"]
                    )
                ),
                "applicability": "REFERENCE_ONLY",
                "auto_include": "false",
                "logistics_ready": "false",
            }
        )
        require(not fields, "Unknown reference fields: " + str(fields))

    for spec in observations["ttl_rows"]:
        index, row = source_row(parsed["TTL"], spec["label"], 2)
        require(row[3] == "Vnđ / cont", "TTL row unit mismatch")
        for size, col in [(20, 4), (40, 5)]:
            add(
                f"TTL_{spec['origin_id']}_{size}",
                "TTL",
                " ".join(row),
                f"HTML table row {index}, columns 20DC/40DC-HC; original STT={row[0]}",
                size,
                [money(row[col])],
                [row[col]],
                origin_candidates=spec["origin_id"],
                origin_match=spec["origin_match"],
                source_origin=spec["label"],
            )
    for size in (20, 40):
        index, row = source_row(parsed["VTM"], f"Container {size}' khô", 0)
        tokens = re.findall(r"\d[\d.]*", row[1])
        add(
            f"VTM_BACNINH_{size}",
            "VTM",
            " ".join(row),
            f"§2 table row {index}, price column",
            size,
            [money(t) for t in tokens],
            tokens,
            unit="VND/UNVERIFIED_BASIS",
        )
    index, row = source_row(parsed["ANT"], "Bắc Ninh", 0)
    for size, col in [(20, 1), (40, 2)]:
        tokens = re.findall(r"\d+,\d+", row[col])
        add(
            f"ANT_BACNINH_{size}",
            "ANT",
            " ".join(row),
            f"Reference table row {index}; header million VND/container; column {col + 1}",
            size,
            [money(t, "MILLION_VND_DECIMAL_COMMA") for t in tokens],
            tokens,
            conversion="MILLION_VND_DECIMAL_COMMA",
        )
    for spec in observations["paragraph_prices"]:
        fields = {
            k: v
            for k, v in spec.items()
            if k not in {"ref_id", "doc", "quote", "values", "tokens", "container_ft"}
        }
        add(
            spec["ref_id"],
            spec["doc"],
            spec["quote"],
            "Body paragraph exact normalized quote; "
            + (
                "HL simulation section for 40ft"
                if spec["doc"] == "HL"
                else "ANT notes following reference-rate table"
            ),
            spec["container_ft"],
            spec["values"],
            spec["tokens"],
            **fields,
        )
    require(len({r["ref_id"] for r in refs}) == len(refs), "Duplicate reference key")
    return refs


def rejection_reasons(ref, origin_id, dest_id, size):
    reasons = []
    if ref["component"] != "LINEHAUL":
        reasons.append("ACCESSORIAL_NOT_LINEHAUL")
    if ref["classification"] == "ILLUSTRATIVE_CASE_NOT_QUOTATION":
        reasons.append("SIMULATION_NOT_OFFER")
    if ref["origin_match"] != "EXACT_RESEARCH_POINT":
        reasons.append("ORIGIN_GATE_OR_SUBDIVISION_UNVERIFIED")
    if ref.get("source_destination_id") != dest_id:
        reasons.append("EXACT_DESTINATION_UNVERIFIED")
    if ref.get("source_origin_id") != origin_id:
        reasons.append("EXACT_ORIGIN_UNVERIFIED")
    if ref["direction"] != "EXPORT":
        reasons.append("EXPORT_DIRECTION_UNVERIFIED")
    if str(ref["container_ft"]) != str(size):
        reasons.append("SIZE_UNVERIFIED")
    if ref["loaded_status"] != "LOADED_DRY":
        reasons.append("LOADED_DRY_SCOPE_UNVERIFIED")
    if not ref["effective_at"] or ref["validity_status"] != "CONFIRMED_IN_2026":
        reasons.append("2026_VALIDITY_UNVERIFIED")
    if ref["price_vnd"] == "":
        reasons.append("RANGE_NOT_POINT_PRICE")
    if ref["unit"] != "VND/container":
        reasons.append("UNIT_BASIS_UNVERIFIED")
    if ref["vat"] == "UNVERIFIED" or ref["vat_percent"] == "UNVERIFIED":
        reasons.append("VAT_UNVERIFIED")
    if "UNVERIFIED" in ref["tolls"] or "UNVERIFIED" in ref["includes"]:
        reasons.append("COST_BOUNDARY_UNVERIFIED")
    return reasons


def build_prices(nodes, routes, refs):
    by_id = {n["node_id"]: n for n in nodes}
    rows = []
    for route in routes:
        origin, dest = route["origin_id"], route["dest_id"]
        require(
            origin in by_id and dest in by_id,
            "Route endpoint absent from routing-v1 nodes",
        )
        for size in (20, 40):
            candidates = [
                r
                for r in refs
                if r["dest_candidate"] == dest
                and r["component"] == "LINEHAUL"
                and str(r["container_ft"]) == str(size)
                and (
                    r["origin_candidates"] == "ALL"
                    or origin in r["origin_candidates"].split(";")
                )
            ]
            rejection = {
                r["ref_id"]: rejection_reasons(r, origin, dest, size)
                for r in candidates
            }
            require(
                all(rejection.values()),
                "This v1 must be reviewed before admitting any quote",
            )
            rows.append(
                {
                    "price_id": f"RP1_{origin}_{dest}_{size}",
                    "route_id": route["route_id"],
                    "origin_id": origin,
                    "origin_name": by_id[origin]["name"],
                    "dest_id": dest,
                    "dest_name": by_id[dest]["name"],
                    "container_ft": size,
                    "cargo": "LOADED_DRY",
                    "direction": "EXPORT_KCN_TO_GATE",
                    "price_vnd": "",
                    "price_min_vnd": "",
                    "price_max_vnd": "",
                    "unit": "VND/container",
                    "price_status": "MISSING",
                    "vat": "UNVERIFIED",
                    "vat_percent": "",
                    "surcharges": "UNVERIFIED",
                    "tolls": "UNVERIFIED",
                    "includes": "UNVERIFIED",
                    "excludes": "UNVERIFIED",
                    "effective_at": "",
                    "effective_until": "",
                    "source_url": "",
                    "accessed_at": "",
                    "source_id": "",
                    "candidate_ref_ids": ";".join(rejection),
                    "rejection_reasons": json.dumps(
                        rejection, ensure_ascii=False, sort_keys=True
                    ),
                    "missing_information": "Exact OD/export/loaded20-40 price; unit; validity; VAT; empty depot/return; tolls and all-in boundaries",
                    "coverage_reason": "ONLY_UNACCEPTED_REFERENCES"
                    if candidates
                    else "NO_RELEVANT_PUBLIC_REFERENCE_FOUND_IN_SEARCH",
                    "auto_include": "false",
                    "logistics_ready": "false",
                    "f5_ready": "false",
                }
            )
    require(
        len(rows) == 32 and len({r["price_id"] for r in rows}) == 32,
        "Expected 32 unique OD-size slots",
    )
    return rows


def validate_prices(rows):
    require(len(rows) == 32, "Incomplete required OD-size coverage")
    for row in rows:
        require(row["price_status"] == "MISSING", "Unsupported acceptance")
        require(
            all(
                row[key] == ""
                for key in [
                    "price_vnd",
                    "price_min_vnd",
                    "price_max_vnd",
                    "source_url",
                    "accessed_at",
                ]
            ),
            "MISSING must remain blank, not zero, a borrowed quote or invented access",
        )
        require(
            all(
                row[key] == "false"
                for key in ["auto_include", "logistics_ready", "f5_ready"]
            ),
            "Unsupported F5 readiness",
        )


def registry_rows(refs, observations, parsed, sources):
    fields = list(read_csv(ROOT / "data/source_registry.csv")[0])
    registry, catalog = [], []

    def add(param, value, unit, quote, source, note):
        require(quote in parsed[source["doc_id"]].text, "Registry quote absent")
        row = dict.fromkeys(fields, "")
        row.update(
            source_id="SRC_" + param,
            param_id="ROAD_PRICE_V1." + param,
            node_id="ROAD_PRICE_REFERENCE",
            field=param,
            value=value,
            unit=unit,
            source_url=source["source_url"],
            accessed_at=source["accessed_at"],
            published_at=source["published_at"],
            effective_at=source["effective_at"],
            quote=quote,
            evidence_file=source["evidence_file"],
            source_type="company_web",
            status="estimated",
            confidence_level=source["confidence_level"],
            owner="TV2",
            note=note,
        )
        registry.append(row)
        catalog.append(
            {
                "param_id": row["param_id"],
                "name": param,
                "node_id": row["node_id"],
                "unit": unit,
                "data_type": "number",
                "priority": "P0",
                "owner": "TV2",
            }
        )

    for ref in refs:
        for price_field in ["price_vnd", "price_min_vnd", "price_max_vnd"]:
            if ref[price_field] != "":
                add(
                    ref["ref_id"] + "." + price_field,
                    ref[price_field],
                    ref["unit"],
                    ref["quote"],
                    sources[ref["doc_id"]],
                    f"{ref['locator']}; {ref['classification']}; conversion={ref['conversion']}; REFERENCE_ONLY, not a required OD quote",
                )
    for condition in observations["condition_numbers"]:
        require(
            condition["token"] in condition["quote"]
            and money(condition["token"]) == condition["value"],
            "Condition number mismatch",
        )
        add(
            condition["id"],
            condition["value"],
            condition["unit"],
            condition["quote"],
            sources[condition["doc"]],
            "Source condition only; not a model price or lawful vehicle-access determination",
        )
    require(
        len({r["param_id"] for r in registry}) == len(registry),
        "Duplicate registry parameter",
    )
    return registry, catalog, fields


def artifacts():
    protection_count = verify_protected()
    observations = read_json(OUT / "observations.json")
    parsed, sources = read_sources(observations)
    refs = references(observations, parsed, sources)
    nodes = read_csv(ROUTING / "nodes.csv")
    routes = read_csv(ROUTING / "routes.csv")
    require(
        len(routes) == 16 and len({r["origin_id"] for r in routes}) == 8,
        "Routing-v1 scope drift",
    )
    require(
        {r["dest_id"] for r in routes} == {"ICD001_GATE", "PORT001_GATE"},
        "Wrong destination, e.g. berth instead of gate",
    )
    prices = build_prices(nodes, routes, refs)
    validate_prices(prices)
    registry, catalog, registry_fields = registry_rows(
        refs, observations, parsed, sources
    )
    source_ids = {r["source_id"] for r in registry}
    require(
        all(set(r["source_ids"].split(";")) <= source_ids for r in refs),
        "Reference source link absent",
    )
    gaps = [
        {
            "gap_id": row["price_id"],
            "work_id": "ROAD_PRICE",
            "origin_id": row["origin_id"],
            "dest_id": row["dest_id"],
            "container_ft": row["container_ft"],
            "status": "MISSING",
            "price_vnd": "",
            "required_information": row["missing_information"],
            "candidate_ref_ids": row["candidate_ref_ids"],
            "questionnaire": "questions_for_carrier.md",
            "contact_status": "NOT_CONTACTED",
        }
        for row in prices
    ]
    scope = {
        "schema_version": "road-price.1",
        "as_of_local": observations["as_of_local"],
        "routing_version": observations["routing_version"],
        "origin_ids": sorted({r["origin_id"] for r in routes}),
        "destination_ids": sorted({r["dest_id"] for r in routes}),
        "container_sizes_ft": [20, 40],
        "required_prices": 32,
        "missing_prices": 32,
        "accepted_prices": 0,
        "reference_records": len(refs),
        "linehaul_reference_records": sum(r["component"] == "LINEHAUL" for r in refs),
        "accessorial_reference_records": sum(
            r["component"] == "SURCHARGE" for r in refs
        ),
        "logistics_ready": False,
        "f5_ready": False,
        "status": "MISSING_EXACT_OD_PRICES",
        "no_price_from_distance": True,
        "not_contacted_carriers": True,
        "dates": "accessed_at is actual acquisition UTC; publication/update does not establish effective validity",
        "references": "Keep regional rates, old rates, aliases and illustrative cases outside prices.csv; no midpoint or provider mixing",
        "registry": "Separate versioned same-column registry; production main registry/catalog unchanged to preserve old hashes",
    }
    result = {
        "prices.csv": csvbytes(prices),
        "reference_prices.csv": csvbytes(refs),
        "source_registry.csv": csvbytes(registry, registry_fields),
        "param_catalog.csv": csvbytes(catalog),
        "sources.csv": csvbytes(list(sources.values())),
        "data_gaps.csv": csvbytes(gaps),
        "schema.json": jbytes(scope),
        "validation.json": jbytes(
            {
                "result": "PASS_WITH_MISSING_DATA",
                "scope": "structure, 32-slot completeness, source quotes/numbers/units, original source hashes, protection and reproducibility",
                "source_documents": len(sources),
                "reference_records": len(refs),
                "registry_parameters": len(registry),
                "required_prices": 32,
                "accepted_prices": 0,
                "missing_prices": 32,
                "protected_files": protection_count,
                "f5_ready": False,
                "logistics_ready": False,
                "source_fidelity": "HTML row and paragraph matches only; commercial validity/endpoint/payer not established",
            }
        ),
    }
    inputs = [
        Path(__file__),
        ROOT / "data/tests/test_road_price.py",
        OUT / "observations.json",
        OUT / "acquisition.json",
        OUT / "fetch_sources.py",
        OUT / "protected_inputs.json",
        OUT / "search_log.md",
        OUT / "report.md",
        OUT / "questions_for_carrier.md",
    ] + sorted((OUT / "evidence").iterdir())
    result["manifest.json"] = jbytes(
        {
            "schema_version": "road-price.1",
            "as_of_local": observations["as_of_local"],
            "input_sha256": {p.relative_to(ROOT).as_posix(): digest(p) for p in inputs},
            "output_sha256": {
                name: hashlib.sha256(body).hexdigest() for name, body in result.items()
            },
            "protected_files": protection_count,
            "routing_manifest_sha256": digest(ROUTING / "manifest.json"),
            "handling_manifest_sha256": digest(
                ROOT / "data/research/handling-price-v1-2026-11-22/manifest.json"
            ),
            "f5_ready": False,
            "logistics_ready": False,
            "reproduce": ".tools/road-routing/Scripts/python.exe data/road_price.py --check",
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
        f"PASS: {len(result)} reproducible ROAD_PRICE artifacts; 0 accepted / 32 MISSING; F5 NOT READY"
    )


if __name__ == "__main__":
    main()
