"""TV2 deterministic SCHEDULE & TIME v1. Stdlib only; never infer actual time.

Run from repo: python data/schedule_time.py [--check]. All timestamps persisted UTC.
Scenario arithmetic is physical CY-ready timing, not an operational approval.
"""

from __future__ import annotations

import argparse
import csv
import gzip
import hashlib
import importlib.util
import io
import json
import re
from collections import Counter
from datetime import UTC, datetime, timedelta, timezone
from decimal import Decimal
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "data/research/schedule-time-v1-2026-11-23"
ROUTING = ROOT / "data/research/identity-routing-v1-2026-11-22"
LOCAL = timezone(timedelta(hours=7))
REGISTRY = [
    "source_id",
    "param_id",
    "node_id",
    "field",
    "value",
    "min",
    "mode",
    "max",
    "unit",
    "source_url",
    "accessed_at",
    "published_at",
    "effective_at",
    "quote",
    "evidence_file",
    "source_type",
    "status",
    "confidence_level",
    "owner",
    "note",
]


def require(condition, message):
    if not condition:
        raise ValueError(message)


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def read_csv(path):
    with path.open(encoding="utf-8-sig", newline="") as handle:
        return list(csv.DictReader(handle))


def sha(path):
    with path.open("rb") as handle:
        return hashlib.file_digest(handle, "sha256").hexdigest()


def json_bytes(value):
    return (
        json.dumps(value, indent=2, ensure_ascii=False, sort_keys=True) + "\n"
    ).encode("utf-8")


def csv_bytes(rows, fields=None):
    stream = io.StringIO(newline="")
    # LF explicit: Git stores current CSVs with LF (.gitattributes eol=lf);
    # csv's default "\r\n" made Windows/Linux builds disagree with Git blobs.
    writer = csv.DictWriter(stream, fieldnames=fields or list(rows[0]), lineterminator="\n")
    writer.writeheader()
    writer.writerows(rows)
    return stream.getvalue().encode("utf-8")


def parse(value):
    result = datetime.fromisoformat(value)
    require(result.tzinfo is not None, "Timezone required; naive timestamps rejected")
    return result.astimezone(UTC)


def stamp(value):
    return value.astimezone(UTC).isoformat(timespec="seconds").replace("+00:00", "Z")


def hours(value):
    amount = Decimal(str(value))
    require(
        amount.is_finite() and amount >= 0, "Duration must be finite and nonnegative"
    )
    micros = amount * 3_600_000_000
    require(
        micros == micros.to_integral_value(), "Sub-microsecond duration unsupported"
    )
    return timedelta(microseconds=int(micros))


def elapsed(start, end):
    difference = end - start
    micros = (
        difference.days * 86400 + difference.seconds
    ) * 1_000_000 + difference.microseconds
    return str(Decimal(micros) / Decimal(3_600_000_000))


def actual_check(values):
    """No synthetic fallback and no missing-as-zero in actual data."""
    required = ("ready", "departure", "arrival", "cutoff", "deadline", "road_run_h")
    if any(values.get(key) in (None, "") for key in required):
        return "UNDETERMINED"
    return "REQUIRES_BOOKING_AND_COMPONENT_VALIDATION"


def evaluate(config, fixture, windows, mode):
    """Non-overlapping event ledger; each scenario parameter is a hypothesis."""
    require(mode in ("ROAD", "MULTIMODAL"), "Unknown mode")
    for value in config.values():
        hours(value)  # Validate even unused mode parameters.
    ready, deadline = parse(fixture["ready"]), parse(fixture["deadline"])
    w = {key: parse(value) for key, value in windows.items()}
    for prefix in ("road", "icd", "barge"):
        require(
            w[prefix + "_open"] <= w[prefix + "_close"], "Inverted reception window"
        )
    require(w["icd_cutoff"] <= w["departure"], "ICD cutoff after departure")
    ledger, failures = [], []
    clock = ready

    def add(event, kind, duration):
        nonlocal clock
        start = clock
        clock += hours(duration)
        ledger.append(
            {
                "event": event,
                "kind": kind,
                "start_utc": stamp(start),
                "end_utc": stamp(clock),
                "duration_h": elapsed(start, clock),
            }
        )

    def wait_until(event, target):
        add(event, "WAIT", elapsed(clock, max(clock, target)))

    def reception(prefix, queue, process):
        wait_until(prefix + "_window_wait", w[prefix + "_open"])
        add(prefix + "_queue", "WAIT", config[queue])
        process_start = clock
        add(prefix + "_process", "PROCESS", config[process])
        if process_start > w[prefix + "_close"]:
            failures.append(prefix.upper() + "_RECEIVING_CLOSED")

    add("factory_load", "PROCESS", config["factory_load"])
    add(
        "road_run" if mode == "ROAD" else "feeder_run",
        "RUN",
        config["road_run" if mode == "ROAD" else "feeder_run"],
    )
    selected_departure = icd_accept = barge_arrival = ""
    latest_departure_ready = ""
    if mode == "ROAD":
        reception("road", "road_queue", "road_drop")
    else:
        selected_departure = stamp(w["departure"])
        reception("icd", "icd_queue", "icd_receipt")
        icd_accept = stamp(clock)
        if clock > min(w["icd_close"], w["icd_cutoff"]):
            failures.append("ICD_ACCEPTANCE_AFTER_CUTOFF")
        latest_accept = min(
            w["icd_close"],
            w["icd_cutoff"],
            w["departure"] - hours(config["barge_load"]),
        )
        latest = latest_accept - sum(
            (
                hours(config[key])
                for key in ("factory_load", "feeder_run", "icd_queue", "icd_receipt")
            ),
            timedelta(),
        )
        earliest_accept = (
            w["icd_open"] + hours(config["icd_queue"]) + hours(config["icd_receipt"])
        )
        if earliest_accept <= latest_accept:
            latest_departure_ready = stamp(latest)
        wait_until(
            "wait_for_selected_barge_loading",
            w["departure"] - hours(config["barge_load"]),
        )
        add("barge_load", "PROCESS", config["barge_load"])
        if clock > w["departure"] or failures:
            failures.append("MISSED_SELECTED_BARGE")
        else:
            require(
                clock == w["departure"], "Loading must finish at selected departure"
            )
            add("barge_run", "RUN", config["barge_run"])
            barge_arrival = stamp(clock)
            reception("barge", "berth_queue", "barge_unload")
    missed = "MISSED_SELECTED_BARGE" in failures
    complete = None if missed else clock
    planned = None if missed else clock + hours(config["buffer"])
    if complete and complete > deadline:
        failures.append("CY_READY_AFTER_DEADLINE")
    elif planned and planned > deadline:
        failures.append("BUFFER_AFTER_DEADLINE")
    if complete:
        require(
            sum((Decimal(row["duration_h"]) for row in ledger), Decimal(0))
            == Decimal(elapsed(ready, complete)),
            "Time counted twice or event missing",
        )
    latest_end_to_end = ""
    if mode == "MULTIMODAL" and complete and planned <= deadline and not failures:
        latest_end_to_end = latest_departure_ready
    if mode == "ROAD":
        lead_to_start = sum(
            (hours(config[key]) for key in ("factory_load", "road_run", "road_queue")),
            timedelta(),
        )
        latest_start = min(
            w["road_close"],
            deadline - hours(config["road_drop"]) - hours(config["buffer"]),
        )
        if w["road_open"] + hours(config["road_queue"]) <= latest_start:
            latest_end_to_end = stamp(latest_start - lead_to_start)
    result = {
        "mode": mode,
        "ready_utc": stamp(ready),
        "deadline_utc": stamp(deadline),
        "selected_departure_utc": selected_departure,
        "icd_accept_complete_utc": icd_accept,
        "barge_arrival_utc": barge_arrival,
        "cy_ready_utc": stamp(complete) if complete else "",
        "cy_ready_local_utc_plus_7": complete.astimezone(LOCAL).isoformat()
        if complete
        else "",
        "planned_ready_utc": stamp(planned) if planned else "",
        "physical_elapsed_h": elapsed(ready, complete) if complete else "",
        "planned_elapsed_h": elapsed(ready, planned) if planned else "",
        "deadline_slack_h": elapsed(planned, deadline) if planned else "",
        "latest_ready_for_selected_departure_utc": latest_departure_ready,
        "latest_ready_for_end_to_end_deadline_utc": latest_end_to_end,
        "result": "SYNTHETIC_TIME_FAIL" if failures else "SYNTHETIC_TIME_PASS",
        "failure_reasons": ";".join(dict.fromkeys(failures)),
        "actual_time_result": "UNDETERMINED",
        "truck_access_status": "UNVERIFIED",
        "documentation_status": "MISSING",
        "capacity_status": "MISSING",
        "status": "synthetic",
        "logistics_ready": "false",
        "f5_ready": "false",
    }
    return result, ledger


class Text(HTMLParser):
    def __init__(self):
        super().__init__()
        self.blocked = 0
        self.parts = []

    def handle_starttag(self, tag, attrs):
        if tag in ("script", "style"):
            self.blocked += 1

    def handle_endtag(self, tag):
        if tag in ("script", "style"):
            self.blocked = max(0, self.blocked - 1)

    def handle_data(self, value):
        if not self.blocked:
            self.parts.append(value)


def normal(value):
    return " ".join(value.split()).casefold()


def source_records():
    acquisition = read_json(OUT / "acquisition.json")
    records, evidence = [], {}
    for note in read_json(OUT / "source_notes.json"):
        path = OUT / note["file"]
        require(path.is_file(), "Missing source artifact " + str(path))
        if path.suffix == ".json":
            payload = read_json(path)
            require(
                "accessed_at" in payload and not payload.get("error"),
                "Failed retrieval cannot count as evidence",
            )
            url, accessed = payload["source_url"], payload["accessed_at"]
            body = re.sub(r"L\d+(?:@P\d+)?:\s*", " ", str(payload["result"]))
            method = payload["method"]
        else:
            meta = next(
                item
                for item in acquisition
                if item.get("evidence_file") == path.relative_to(ROOT).as_posix()
            )
            require(meta["sha256"] == sha(path), "Raw evidence changed")
            url, accessed, method = (
                meta["url"],
                meta["accessed_at"],
                "HTTP_200_ORIGINAL_BYTES",
            )
            raw = path.read_bytes()
            if raw[:2] == b"\x1f\x8b":
                raw = gzip.decompress(raw)
            parser = Text()
            parser.feed(
                raw.decode("utf-8", errors="replace") if path.suffix == ".html" else ""
            )
            body = " ".join(parser.parts)
        parse(accessed)
        if note["quote"]:
            require(
                normal(note["quote"]) in normal(body),
                "Quote not present: " + note["id"],
            )
        records.append(
            {
                "source_id": "ST1_" + note["id"],
                "source_url": url,
                "accessed_at": accessed,
                "role": note["role"],
                "scope": note["scope"],
                "source_location": note["location"],
                "quote": note["quote"],
                "evidence_file": path.relative_to(ROOT).as_posix(),
                "evidence_sha256": sha(path),
                "retrieval_method": method,
                "confidence_level": note["confidence"],
                "approved_as_actual_schedule": "false",
                "logistics_ready": "false",
                "note": note["note"],
            }
        )
        evidence[note["id"]] = records[-1]
    return records, evidence


def generate():
    # Source Lock v2 (TV2-DATA-13L): the historical snapshot is verified by data/source_lock.py.
    spec = importlib.util.spec_from_file_location("source_lock", ROOT / "data/source_lock.py")
    lock = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(lock)
    protected = lock.verify_historical_lock(OUT / "protected_inputs.json", ROOT)
    config = read_json(OUT / "model_config.json")
    sources, evidence = source_records()
    audit = []
    for group, filename, expected, status_field in (
        ("identity-routing-v1-2026-11-22", "nodes.csv", 12, "verification_status"),
        ("road-price-v1-2026-11-23", "prices.csv", 32, "price_status"),
        ("handling-price-v1-2026-11-22", "fees.csv", 48, "price_status"),
        ("barge-price-v1-2026-11-23", "tariffs.csv", 4, "operational_schedule_status"),
        (
            "barge-price-v1-2026-11-23",
            "scenario_candidates.csv",
            2,
            "approved_for_model",
        ),
        ("cost-model-v1-2026-11-23", "scenario_results.csv", 48, "actual_outcome"),
    ):
        path = ROOT / "data/research" / group / filename
        records = read_csv(path)
        require(
            len(records) == expected, "Source dataset coverage changed: " + filename
        )
        require(
            all(
                row.get("logistics_ready", row.get("f5_ready")) == "false"
                for row in records
            ),
            "Source readiness changed; review required",
        )
        if filename == "prices.csv":
            require(
                all(
                    row[status_field] == "MISSING" and not row["price_vnd"]
                    for row in records
                ),
                "Do not silently use incomplete road quotes",
            )
        if filename == "scenario_candidates.csv":
            require(
                all(row[status_field] == "false" for row in records),
                "Source model approvals changed; review required",
            )
        audit.append(
            {
                "source_file": path.relative_to(ROOT).as_posix(),
                "sha256": sha(path),
                "rows": len(records),
                "columns": ";".join(records[0]),
                "status_counts": json.dumps(
                    dict(Counter(row[status_field] for row in records)), sort_keys=True
                ),
                "read_only": "true",
            }
        )
    nodes = read_csv(ROUTING / "nodes.csv")
    routes = read_csv(ROUTING / "routes_exclude_explicit_no_private.csv")
    audits = {
        row["route_id"]: row
        for row in read_csv(
            ROOT / "data/research/cost-model-v1-2026-11-23/route_audit.csv"
        )
    }
    require(len(routes) == 16, "Expected 16 OSM route contexts")
    require(
        all(not row["duration_h"] for row in routes),
        "Actual duration unexpectedly populated; re-audit source",
    )
    road = []
    for row in routes:
        road.append(
            {
                "route_id": row["route_id"],
                "origin_id": row["origin_id"],
                "dest_id": row["dest_id"],
                "road_run_h": "",
                "queue_h": "",
                "handling_h": "",
                "observation_date": "",
                "status": "MISSING",
                "actual_time_result": "UNDETERMINED",
                "source_file": (ROUTING / "routes_exclude_explicit_no_private.csv")
                .relative_to(ROOT)
                .as_posix(),
                "raw_restrictions": audits[row["route_id"]]["raw_restrictions"],
                "filtered_restrictions": audits[row["route_id"]][
                    "filtered_restrictions"
                ],
                "truck_access_status": "UNVERIFIED",
                "logistics_ready": "false",
                "note": "OSM distance is context only; no measured traffic/speed/queue/vehicle permission. Filtered route not container approval.",
            }
        )
    schedule = [
        {
            "origin_id": "ICD001_BERTH",
            "dest_id": "PORT001_BERTH",
            "service_id": "",
            "voyage_id": "",
            "departure_utc": "",
            "arrival_utc": "",
            "frequency_per_week": "",
            "running_h": "",
            "icd_receiving_open_utc": "",
            "icd_receiving_close_utc": "",
            "icd_cutoff_utc": "",
            "hict_receiving_open_utc": "",
            "hict_cy_cutoff_utc": "",
            "si_cutoff_utc": "",
            "vgm_cutoff_utc": "",
            "mother_vessel_eta_utc": "",
            "capacity_available_teu": "",
            "status": "MISSING",
            "actual_time_result": actual_check({}),
            "service_existence": "ADVERTISED_CORRIDOR_NOT_DATED_OD_OPERATION_CONFIRMATION",
            "source_url": "",
            "accessed_at": "",
            "logistics_ready": "false",
        }
    ]
    parameters, registry = [], []
    creation = read_json(OUT / "creation.json")["created_at_utc"]

    def register(field, value, unit, status, explanation, source=None):
        sid = "ST1_" + field
        row = dict.fromkeys(REGISTRY, "")
        row.update(
            {
                "source_id": sid,
                "param_id": "SCHEDULE_TIME_V1." + field,
                "node_id": "SCHEDULE_TIME_MODEL",
                "field": field,
                "value": value,
                "unit": unit,
                "status": status,
                "source_url": source["source_url"]
                if source
                else "local-calculation://schedule-time-v1-2026-11-23/" + field,
                "accessed_at": source["accessed_at"] if source else creation,
                "quote": source["quote"]
                if source
                else field + " = " + str(value) + "; " + explanation,
                "evidence_file": source["evidence_file"]
                if source
                else (OUT / "calculation_evidence.json").relative_to(ROOT).as_posix(),
                "source_type": "official"
                if source and field.startswith(("CMA", "HICT"))
                else "company_web"
                if source
                else "synthetic",
                "confidence_level": source["confidence_level"] if source else "low",
                "owner": "TV2",
                "note": explanation,
            }
        )
        if field.startswith("HICT"):
            row["effective_at"] = "2025-02-20"
        registry.append(row)
        return sid

    for field, value, unit, source, boundary in (
        (
            "CMA_ADVERTISED_FREQUENCY",
            "2",
            "sailings/week",
            "CMA_CAMPAIGN",
            "Advertised, both directions wording; no weekdays, exact terminal or dated voyage.",
        ),
        (
            "CMA_ADVERTISED_TRANSIT",
            "2",
            "day",
            "CMA_CAMPAIGN",
            "Advertised bundled/unknown boundary, not running-only. 48h is unit conversion only, never additive to decomposed model.",
        ),
        (
            "NAMDUONG_APPROX_RUNNING",
            "10",
            "h",
            "NAMDUONG_RUN",
            "Approximate generic corridor running excludes loading/unloading; not measured exact Que Vo-HICT time.",
        ),
        (
            "HICT_MAX_EARLY_RECEIVING",
            "7",
            "calendar_day",
            "HICT_RECEIVING",
            "Earliest receiving relative to ocean-vessel ETA; calendar/time granularity and booking applicability need query; not cutoff/free storage.",
        ),
    ):
        src = evidence[source]
        sid = register(
            field,
            value,
            unit,
            "real" if source != "NAMDUONG_RUN" else "estimated",
            boundary,
            src,
        )
        parameters.append(
            {
                "param_id": field,
                "value": value,
                "unit": unit,
                "source_id": sid,
                "verification_status": "REFERENCE_ONLY_NOT_ACTUAL_TRIP",
                "auto_include": "false",
                "approved_for_model": "false",
                "boundary": boundary,
                "logistics_ready": "false",
            }
        )
    assumptions = []
    for scenario, durations in config["scenarios"].items():
        for key, value in durations.items():
            reason = "Author-defined stress duration; no empirical calibration. Same for all KCN/20ft/40ft; no distance/speed derivation."
            if key == "barge_run":
                reason += " LOW 10h loosely references operator corridor claim; BASE/HIGH stress increases are synthetic. CMA 2-day transit is not added."
            sid = register(
                "ASSUMPTION." + scenario + "." + key, value, "h", "synthetic", reason
            )
            assumptions.append(
                {
                    "scenario": scenario,
                    "parameter": key,
                    "value": value,
                    "unit": "h",
                    "status": "synthetic",
                    "source_id": sid,
                    "rationale": reason,
                    "logistics_ready": "false",
                }
            )
    for fixture, values in config["fixtures"].items():
        for key, value in values.items():
            register(
                "FIXTURE." + fixture + "." + key,
                value,
                "UTC",
                "synthetic",
                "Dummy shipment fixture, not real booking or schedule.",
            )
    for key, value in config["synthetic_windows"].items():
        register(
            "WINDOW." + key,
            value,
            "UTC",
            "synthetic",
            "Author-selected dummy window/departure; not inferred from frequency, ETA policy or actual sailing.",
        )
    results, components = [], []
    for node in nodes:
        if not node["node_id"].startswith("KCN"):
            continue
        for size in (20, 40):
            for scenario, durations in config["scenarios"].items():
                for fixture, values in config["fixtures"].items():
                    for mode in ("ROAD", "MULTIMODAL"):
                        identifier = (
                            f"{node['node_id']}_{size}_{scenario}_{fixture}_{mode}"
                        )
                        result, ledger = evaluate(
                            durations, values, config["synthetic_windows"], mode
                        )
                        result = {
                            "case_id": identifier,
                            "origin_id": node["node_id"],
                            "origin_name": node["name"],
                            "container_ft": size,
                            "scenario": scenario,
                            "fixture": fixture,
                            **result,
                        }
                        result["road_route_id"] = (
                            "ROAD_"
                            + node["node_id"]
                            + ("_PORT001_GATE" if mode == "ROAD" else "_ICD001_GATE")
                        )
                        result["route_evidence_file"] = next(
                            row["evidence_file"]
                            for row in routes
                            if row["route_id"] == result["road_route_id"]
                        )
                        results.append(result)
                        for index, item in enumerate(ledger):
                            components.append(
                                {
                                    "case_id": identifier,
                                    "sequence": index + 1,
                                    **item,
                                    "status": "synthetic",
                                    "logistics_ready": "false",
                                }
                            )
                        for key, value in result.items():
                            if (
                                key.endswith(("_utc", "_h")) or key == "container_ft"
                            ) and value != "":
                                register(
                                    "RESULT." + identifier + "." + key,
                                    value,
                                    "h"
                                    if key.endswith("_h")
                                    else "ft"
                                    if key == "container_ft"
                                    else "UTC",
                                    "synthetic",
                                    "Deterministic fixture result; see event ledger and code; not actual movement.",
                                )
                        for index, item in enumerate(ledger):
                            register(
                                f"COMPONENT.{identifier}.{index + 1}",
                                item["duration_h"],
                                "h",
                                "synthetic",
                                item["event"]
                                + "; computed calendar wait or explicit process/run hypothesis; no overlaps.",
                            )
    counts = Counter(row["result"] for row in results)
    require(len(results) == 288 and len(road) == 16, "Coverage incomplete")
    validation = {
        "validation_status": "PASS",
        "scope": "Schema, source-quote alignment, provenance, time arithmetic and protected-input hashes; not operational validation or test-suite status",
        "source_documents": len(sources),
        "actual_road_time_missing": len(road),
        "actual_schedule_missing": len(schedule),
        "scenario_cases": len(results),
        "scenario_counts": dict(counts),
        "protected_files": len(protected),
        "source_parameters": len(parameters),
        "synthetic_duration_assumptions": len(assumptions),
        "actual_time_result": "UNDETERMINED",
        "logistics_ready": False,
        "f5_ready": False,
    }
    files = {
        "input_schema_audit.csv": csv_bytes(audit),
        "sources.csv": csv_bytes(sources),
        "source_parameters.csv": csv_bytes(parameters),
        "road_times.csv": csv_bytes(road),
        "actual_schedule.csv": csv_bytes(schedule),
        "assumptions.csv": csv_bytes(assumptions),
        "scenario_times.csv": csv_bytes(results),
        "time_components.csv": csv_bytes(components),
        "source_registry.csv": csv_bytes(registry, REGISTRY),
        "calculation_evidence.json": json_bytes(
            {
                "local_model_created_at_utc": creation,
                "event_not_external_access": True,
                "config": config,
                "results": results,
                "components": components,
            }
        ),
        "validation.json": json_bytes(validation),
        "schema.json": json_bytes(
            {
                "version": "SCHEDULE_TIME_V1",
                "units": {
                    "durations": "h",
                    "stored_timestamps": "UTC",
                    "display": "UTC+07:00",
                },
                "null_policy": "CSV empty means MISSING, never zero",
                "actual_time_status": ["MISSING", "UNDETERMINED"],
                "scenario_status": "synthetic",
                "cutoff_semantics": config["cutoff_semantics"],
                "source_registry_columns": REGISTRY,
                "logistics_ready": False,
            }
        ),
    }
    inputs = [
        OUT / name
        for name in (
            "creation.json",
            "model_config.json",
            "source_notes.json",
            "protected_inputs.json",
            "acquisition.json",
            "report.md",
            "data_gaps.csv",
            "search_log.md",
        )
    ]
    inputs += [
        ROOT / "data/schedule_time.py",
        ROOT / "data/tests/test_schedule_time.py",
        OUT / "fetch_sources.py",
    ]
    inputs += sorted((OUT / "evidence").glob("*"))
    manifest = {
        "version": "schedule-time-v1-2026-11-23",
        "created_at_utc": creation,
        "logistics_ready": False,
        "f5_ready": False,
        "input_sha256": {
            path.relative_to(ROOT).as_posix(): sha(path)
            for path in inputs
            if path.is_file()
        },
        "output_sha256": {
            name: hashlib.sha256(content).hexdigest() for name, content in files.items()
        },
        "protected_inputs_file": "protected_inputs.json",
        "protected_files": len(protected),
        "reproduce": ".tools/road-routing/Scripts/python.exe data/schedule_time.py --check",
        "tests": ".tools/road-routing/Scripts/python.exe -m unittest discover -s data/tests -p test_schedule_time.py -v",
        "no_network_on_rebuild": True,
    }
    files["manifest.json"] = json_bytes(manifest)
    return files, validation


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--check",
        action="store_true",
        help="Recompute in memory and compare every generated artifact; no writes/network",
    )
    args = parser.parse_args()
    files, validation = generate()
    for filename, content in files.items():
        path = OUT / filename
        if args.check:
            require(
                path.is_file() and path.read_bytes() == content,
                "Artifact differs or missing: " + filename,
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
