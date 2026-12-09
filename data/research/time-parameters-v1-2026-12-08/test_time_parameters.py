"""Tests for TV2-DATA-19A/19B (time_parameters.csv, evidence_register.csv, season_boundaries.csv). stdlib only.

    python -m unittest discover -s data/research/time-parameters-v1-2026-12-08 -p test_time_parameters.py -v

The checks are plain functions returning problem strings. The real data must produce none, and
each check is shown to fire on a deliberately broken copy, so a green run is not vacuous.
Component names and family parameters mirror the TV1 contract `mc-time-model.v1` as read from
the (UNMERGED, uncommitted) TV1 worktree on 2026-12-08; re-verify them when TV1 commits it.
"""
from __future__ import annotations

import copy
import csv
import datetime as dt
import gzip
import hashlib
import importlib.util
import json
import os
import re
import subprocess
import sys
import tempfile
import unittest
from decimal import Decimal
from pathlib import Path
from urllib.parse import urlparse

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
_spec = importlib.util.spec_from_file_location("build_time_parameters", HERE / "build_time_parameters.py")
B = importlib.util.module_from_spec(_spec)
sys.modules["build_time_parameters"] = B
_spec.loader.exec_module(B)

CSV_PATH = HERE / "time_parameters.csv"
MANIFEST_PATH = HERE / "manifest.json"

COMPONENTS = {"road_transit_h", "icd_processing_h", "barge_departure_delay_h", "barge_transit_h", "terminal_wait_h"}
FAMILIES = {
    "constant": {"value_h"},
    "uniform": {"low_h", "high_h"},
    "triangular": {"low_h", "mode_h", "high_h"},
    "lognormal": {"median_h", "sigma", "shift_h"},
    "empirical": {"samples_h"},
}
EMPIRICAL_MIN_SAMPLES = 30
MAX_DURATION_H = 24 * 30
TV1_SEASONS = {"dry", "wet", "all_year"}
MC_STATUS = {"real", "estimated", "synthetic"}
DATA_STATUS = {"REAL_VERIFIED", "REAL_UNVERIFIED", "ESTIMATED", "SYNTHETIC", "MISSING"}
KINDS = {"DISTRIBUTION", "SUBCOMPONENT", "REFERENCE", "SCHEDULE", "RULE"}
READY = {"SYNTHETIC_ONLY", "NO_MISSING", "NO_PENDING_APPROVAL", "REFERENCE_ONLY", "NOT_APPLICABLE"}
REF_UNITS = {"h", "day", "calendar_day", "sailings/week"}
ID_RE = re.compile(r"^DATA19-T0[1-6]\.[A-Za-z0-9_]+(\.[A-Za-z0-9_*]+)*$")
DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}:\d{2}Z)?$")
PARKS = {f"KCN00{i}" for i in range(1, 9)}
SEASON_WORDS = ("dry", "flood", "wet")


def load_rows() -> list[dict]:
    with CSV_PATH.open(encoding="utf-8", newline="") as fh:
        return list(csv.DictReader(fh))


def read_csv(p: Path) -> list[dict]:
    with p.open(encoding="utf-8-sig", newline="") as fh:
        return list(csv.DictReader(fh))


def triple(value: str):
    """(low, mode, high) of a triangular value, or None when the value is not a complete triangular object."""
    try:
        d = json.loads(value, parse_float=Decimal, parse_int=Decimal)
        return d["low_h"], d["mode_h"], d["high_h"]
    except (ValueError, KeyError, TypeError):
        return None


# ---------------------------------------------------------------- checks (each returns problems)
def check_ids(rows):
    out, seen = [], set()
    for r in rows:
        pid = r["parameter_id"]
        if not ID_RE.match(pid):
            out.append(f"ID_FORMAT: {pid!r}")
        if pid in seen:
            out.append(f"ID_DUPLICATE: {pid}")
        seen.add(pid)
        if r["task_id"] != pid.split(".")[0]:
            out.append(f"ID_TASK: {pid} has task_id {r['task_id']!r}")
        if r["parameter_kind"] not in KINDS:
            out.append(f"KIND: {pid} kind {r['parameter_kind']!r}")
    return out


def check_status(rows):
    out = []
    for r in rows:
        pid, ds = r["parameter_id"], r["data_status"]
        if ds not in DATA_STATUS and not (ds == "N/A" and r["parameter_kind"] == "RULE"):
            out.append(f"STATUS: {pid} data_status {ds!r}")
        if ds == "REAL_VERIFIED":
            out.append(f"STATUS: {pid} claims REAL_VERIFIED; no time parameter has independent verification")
        if r["ready_for_mc"] not in READY:
            out.append(f"READY: {pid} ready_for_mc {r['ready_for_mc']!r}")
        if r["ready_for_mc"] == "SYNTHETIC_ONLY" and not (
            r["data_status"] == "SYNTHETIC" and r["mc_status"] == "synthetic" and r["parameter_kind"] == "DISTRIBUTION"
        ):
            out.append(f"READY: {pid} SYNTHETIC_ONLY requires a SYNTHETIC DISTRIBUTION row")
        if r["data_status"] == "MISSING" and r["ready_for_mc"] not in ("NO_MISSING", "NO_PENDING_APPROVAL"):
            out.append(f"READY: {pid} is MISSING but ready_for_mc={r['ready_for_mc']}")
        if r["data_status"] == "MISSING" and (r["parameter_value"] or r["distribution_family"] or r["mc_status"]):
            out.append(f"MISSING_FILLED: {pid} is MISSING but carries a value/family/status")
        if r["data_status"] == "SYNTHETIC" and r["verification_status"] != "UNVERIFIED_SCENARIO_ASSUMPTION":
            out.append(f"SYNTHETIC_LABEL: {pid} synthetic row has verification {r['verification_status']!r}")
        if r["data_status"] == "SYNTHETIC" and not (r["assumption"] and r["estimation_method"]):
            out.append(f"SYNTHETIC_REASON: {pid} synthetic row lacks assumption/estimation_method")
    return out


def check_units_values(rows):
    out = []
    for r in rows:
        pid, kind, val = r["parameter_id"], r["parameter_kind"], r["parameter_value"]
        if kind in ("DISTRIBUTION", "SUBCOMPONENT") and r["unit"] != "h":
            out.append(f"UNIT: {pid} time distribution unit {r['unit']!r} (must be h)")
        if kind == "REFERENCE" and r["unit"] not in REF_UNITS:
            out.append(f"UNIT: {pid} reference unit {r['unit']!r}")
        if not val:
            continue
        if r["distribution_family"]:
            try:
                nums = list(json.loads(val, parse_float=Decimal, parse_int=Decimal).values())
            except Exception:
                out.append(f"VALUE_JSON: {pid} unparsable parameter_value")
                continue
        else:
            try:
                nums = [Decimal(val)]
            except Exception:
                out.append(f"VALUE_NUMBER: {pid} parameter_value {val!r} is not a number")
                continue
        if any(isinstance(n, Decimal) and n < 0 for n in nums):
            out.append(f"NEGATIVE: {pid} has a negative value")
        if kind in ("DISTRIBUTION", "SUBCOMPONENT") and any(isinstance(n, Decimal) and n > MAX_DURATION_H for n in nums):
            out.append(f"MC_RANGE: {pid} exceeds the TV1 duration cap of {MAX_DURATION_H} h")
    return out


def check_mc_mapping(rows):
    out, seen = [], set()
    for r in rows:
        if r["parameter_kind"] != "DISTRIBUTION":
            continue
        pid, comp, key = r["parameter_id"], r["mc_component"], r["mc_key"]
        if comp not in COMPONENTS:
            out.append(f"MC_COMPONENT: {pid} component {comp!r}")
        slot = (comp, key, r["season"])
        if slot in seen:
            out.append(f"MC_DUPLICATE_SLOT: {pid} repeats {slot}")
        seen.add(slot)
        if comp == "road_transit_h" and not (key in PARKS and key == r["location_id"]):
            out.append(f"MC_KEY: {pid} road key {key!r} must be the park id")
        if comp == "icd_processing_h" and key != "ICD001":
            out.append(f"MC_KEY: {pid} icd key {key!r}")
        if comp in ("barge_departure_delay_h", "barge_transit_h") and key != "*":
            out.append(f"MC_KEY: {pid} trip key {key!r} (only explicit '*' is used; trips are synthetic ids)")
        if comp == "terminal_wait_h" and key != "PORT001":
            out.append(f"MC_KEY: {pid} terminal key {key!r}")
        if r["data_status"] == "MISSING":
            continue
        fam = r["distribution_family"]
        if fam not in FAMILIES:
            out.append(f"MC_FAMILY: {pid} family {fam!r}")
            continue
        if r["mc_status"] not in MC_STATUS:
            out.append(f"MC_STATUS: {pid} mc_status {r['mc_status']!r}")
        params = json.loads(r["parameter_value"], parse_float=Decimal, parse_int=Decimal)
        if set(params) != FAMILIES[fam]:
            out.append(f"MC_PARAMS: {pid} {fam} needs {sorted(FAMILIES[fam])}, has {sorted(params)}")
            continue
        if fam == "triangular" and not (params["low_h"] <= params["mode_h"] <= params["high_h"] and params["low_h"] < params["high_h"]):
            out.append(f"MC_ORDER: {pid} triangular needs low <= mode <= high and low < high")
        if fam == "uniform" and not params["low_h"] < params["high_h"]:
            out.append(f"MC_ORDER: {pid} uniform needs low < high")
        if fam == "empirical" and len(params["samples_h"]) < EMPIRICAL_MIN_SAMPLES:
            out.append(f"MC_EMPIRICAL: {pid} empirical needs >= {EMPIRICAL_MIN_SAMPLES} samples")
        if fam == "empirical" and r["data_status"] == "SYNTHETIC":
            out.append(f"MC_EMPIRICAL: {pid} a synthetic row must not be called empirical")
    comps = {r["mc_component"] for r in rows if r["parameter_kind"] == "DISTRIBUTION"}
    if comps != COMPONENTS:
        out.append(f"MC_COVERAGE: components present {sorted(comps)}")
    roads = sorted(r["mc_key"] for r in rows if r["mc_component"] == "road_transit_h")
    if roads != sorted(PARKS):
        out.append(f"MC_COVERAGE: road_transit_h parks {roads}")
    return out


def check_provenance(rows, root=ROOT):
    out = []
    for r in rows:
        pid, ds = r["parameter_id"], r["data_status"]
        if ds in ("MISSING", "N/A"):
            if not r["notes"]:
                out.append(f"PROVENANCE: {pid} MISSING/N/A row must say what is needed")
            continue
        if not r["source_ref"]:
            out.append(f"PROVENANCE: {pid} has no source_ref")
        if ds in ("REAL_VERIFIED", "REAL_UNVERIFIED", "ESTIMATED"):
            for f in ("source_url", "accessed_at", "evidence_file", "evidence_sha256", "observation_period", "confidence_level"):
                if not r[f]:
                    out.append(f"PROVENANCE: {pid} {ds} row lacks {f}")
            if r["source_url"] and not r["source_url"].startswith("https://"):
                out.append(f"PROVENANCE: {pid} source_url is not https")
            ev = root / r["evidence_file"] if r["evidence_file"] else None
            if ev is not None and not ev.is_file() and B.local_only(r["evidence_file"]):
                pass                                   # git-ignored full text (DATA-19F); hash kept in the register
            elif ev is None or not ev.is_file():
                out.append(f"PROVENANCE: {pid} evidence file missing: {r['evidence_file']!r}")
            elif B.sha256_file(ev) != r["evidence_sha256"]:
                out.append(f"PROVENANCE: {pid} evidence sha256 does not match the file")
            if r["confidence_level"] == "high":
                out.append(f"PROVENANCE: {pid} confidence 'high' is not allowed for secondary/unverified sources")
        if ds == "SYNTHETIC" and r["source_url"]:
            out.append(f"PROVENANCE: {pid} synthetic row must not carry an external source_url")
    return out


def check_utc(rows):
    out = []
    for r in rows:
        for f in ("accessed_at", "published_at", "effective_at"):
            v = r[f]
            if v and not DATE_RE.match(v):
                out.append(f"UTC: {r['parameter_id']} {f}={v!r} is not an ISO date or a Z instant")
        if r["unit"] == "UTC" and r["parameter_value"]:
            out.append(f"UTC: {r['parameter_id']} UTC-unit row holds a value")
    return out


def check_season(rows):
    out = []
    for r in rows:
        if r["season"] not in ("", "UNSPECIFIED"):
            out.append(f"SEASON_LABEL: {r['parameter_id']} uses season {r['season']!r}; labels are PENDING_APPROVAL")
        text = (r["parameter_id"] + " " + r["mc_key"]).lower()
        if any(re.search(rf"\b{w}\b", text) for w in SEASON_WORDS):
            out.append(f"SEASON_LABEL: {r['parameter_id']} embeds a season word")
        if r["season"] == "UNSPECIFIED" and r["season_status"] != "PENDING_APPROVAL":
            out.append(f"SEASON_STATUS: {r['parameter_id']} season_status {r['season_status']!r}")
    rules = {r["parameter_id"]: r for r in rows}
    for pid in ("DATA19-T06.season_enum", "DATA19-T06.season_boundary"):
        if pid not in rules or rules[pid]["data_status"] != "MISSING":
            out.append(f"SEASON_RULE: {pid} must exist and stay MISSING until approved")
    return out


def check_sums(rows, assumptions):
    """Aggregates must equal the bound-by-bound sum of recorded stress durations, counted once."""
    def a(param):
        got = {s: [x for x in assumptions if x["scenario"] == s and x["parameter"] == param] for s in ("LOW", "BASE", "HIGH")}
        return tuple(Decimal(got[s][0]["value"]) for s in ("LOW", "BASE", "HIGH"))

    def add(*ts):
        return tuple(sum(t[i] for t in ts) for i in range(3))

    by = {r["parameter_id"]: r for r in rows}
    out = []
    expect = {
        "DATA19-T01.sub.feeder_run_h": a("feeder_run"),
        "DATA19-T02.sub.gate_wait_outside_h": a("icd_queue"),
        "DATA19-T02.sub.receipt_bundle_h": a("icd_receipt"),
        "DATA19-T02.icd_processing_h.ICD001": a("icd_receipt"),
        "DATA19-T04.barge_transit_h.*": a("barge_run"),
        "DATA19-T05.sub.berth_wait_h": a("berth_queue"),
        "DATA19-T05.sub.discharge_cy_completion_h": a("barge_unload"),
        "DATA19-T05.terminal_wait_h.PORT001": add(a("berth_queue"), a("barge_unload")),
    }
    for park in PARKS:
        expect[f"DATA19-T01.road_transit_h.{park}"] = add(a("feeder_run"), a("icd_queue"))
    for pid, want in expect.items():
        if pid not in by:
            out.append(f"SUM_MISSING_ROW: {pid}")
        elif triple(by[pid]["parameter_value"]) != want:
            out.append(f"SUM_MISMATCH: {pid} {by[pid]['parameter_value']!r} != {want}")
    # no double counting: the ICD queue is in road_transit_h only
    if "DATA19-T02.icd_processing_h.ICD001" in by and "icd_queue" in by["DATA19-T02.icd_processing_h.ICD001"]["source_ref"]:
        out.append("DOUBLE_COUNT: icd_queue appears in icd_processing_h")
    for pid, r in by.items():
        if r["parameter_kind"] == "SUBCOMPONENT" and r["data_status"] == "SYNTHETIC":
            tgt = r["counted_in"]
            if not tgt:
                out.append(f"DOUBLE_COUNT: {pid} synthetic sub-row is not assigned to an aggregate")
            elif tgt.endswith("*"):
                if not any(k.startswith(tgt[:-1]) for k in by):
                    out.append(f"DOUBLE_COUNT: {pid} assigned to unknown aggregate {tgt}")
            elif tgt not in by:
                out.append(f"DOUBLE_COUNT: {pid} assigned to unknown aggregate {tgt}")
    return out


def check_scope(rows, nodes, road_times):
    out = []
    node_ids = {n["node_id"]: n for n in nodes}
    allowed_loc = set(node_ids) | {"ICD001", "PORT001", "ICD001_BERTH->PORT001_BERTH", "KCN001..KCN008->ICD001_GATE",
                                   "BAC_NINH-HAI_PHONG_CORRIDOR", "QUE_VO-HAI_PHONG_CORRIDOR", ""}
    for r in rows:
        if r["location_id"] not in allowed_loc:
            out.append(f"SCOPE: {r['parameter_id']} location {r['location_id']!r} is outside the locked scope")
        if re.search(r"ICD00[2-9]|PORT00[2-9]|KCN009", r["location_id"]):
            out.append(f"SCOPE: {r['parameter_id']} adds a facility")
        if r["parameter_kind"] == "DISTRIBUTION" and r["mc_component"] == "road_transit_h":
            m = re.match(r"route:(ROAD_(KCN\d{3})_ICD001_GATE)$", r["related_ref"])
            if not m or m.group(2) != r["location_id"]:
                out.append(f"ROUTE: {r['parameter_id']} related_ref {r['related_ref']!r} does not match its park")
                continue
            hit = [x for x in road_times if x["route_id"] == m.group(1) and x["origin_id"] == r["location_id"] and x["dest_id"] == "ICD001_GATE"]
            if len(hit) != 1:
                out.append(f"ROUTE: {r['parameter_id']} route {m.group(1)} is not an existing baseline route")
            elif hit[0]["truck_access_status"] != "UNVERIFIED" or "truck_access_status=UNVERIFIED" not in r["notes"]:
                out.append(f"ROUTE: {r['parameter_id']} must carry the UNVERIFIED truck-access status")
    for need in ("ICD001_BERTH", "PORT001_BERTH"):
        if need not in node_ids or node_ids[need]["type"] != "BERTH":
            out.append(f"SCOPE: node {need} missing or not a BERTH")
    return out


def all_problems(rows, assumptions=None, nodes=None, road_times=None):
    assumptions = assumptions or read_csv(B.ASSUMPTIONS)
    nodes = nodes or read_csv(ROOT / "data/research/identity-routing-v1-2026-11-22/nodes.csv")
    road_times = road_times or read_csv(B.ROAD_TIMES)
    out = []
    for fn in (check_ids, check_status, check_units_values, check_mc_mapping, check_provenance, check_utc, check_season):
        out += fn(rows)
    out += check_sums(rows, assumptions)
    out += check_scope(rows, nodes, road_times)
    return out


# ------------------------------------------------ DATA-19B: evidence register and season table
REG_PATH = HERE / "evidence_register.csv"
SEASON_PATH = HERE / "season_boundaries.csv"
ROBOTS_DIR = HERE / "evidence" / "robots"
EXTRACT_FILE = "web-extracts-2026-12-08.csv"
REG_REQUIRED = ["evidence_id", "source_name", "source_type", "source_url", "original_document", "accessed_at",
                "geographic_scope", "observed_period", "original_value", "unit", "quote", "interpretation",
                "retrieval_method", "robots_check", "evidence_file", "evidence_sha256", "quote_check", "data_status",
                "verification_status", "use_decision", "limitations"]
REG_OPTIONAL = ["task_ids", "topic", "publication_date", "effective_at", "original_sha256", "text_sidecar",
                "text_sidecar_sha256", "supporting_files"]
REG_LABELS = {"REAL_VERIFIED", "REAL_UNVERIFIED", "ESTIMATED"}
RETRIEVAL = {"HTTP_200_ORIGINAL_BYTES", "WEB_TOOL_PAGE_EXTRACT_NOT_ORIGINAL_BYTES", "WEB_SEARCH_EXCERPT_NOT_ORIGINAL_BYTES"}
VERIFIABLE_SOURCES = {"PRIMARY_OFFICIAL", "PRIMARY_OPERATOR_NOTICE"}
USE_VALUES = {"REFERENCE_ONLY", "SEASON_DEFINITION", "CONTEXT_ONLY", "CORROBORATION_ONLY", "HISTORICAL_REFERENCE",
              "NOT_USED_INSUFFICIENT"}
SEASON_COLUMNS = ["season_id", "season_name", "season_kind", "date_start_mmdd", "date_end_mmdd", "wraps_year",
                  "source_evidence_id", "source_document", "observation_period", "geographic_applicability",
                  "verification_status", "navigation_effect_status", "tv1_enum_label", "tv1_mapping_status", "notes"]
SEASON_KINDS = {"HYDROLOGIC_LEGAL_DEFINITION", "RESERVOIR_OPERATING_STAGE", "QUALITATIVE_NAVIGATION_NOTE"}
NAV_STATUS = {"NOT_ESTABLISHED", "QUALITATIVE_ONLY_NO_DURATION"}


def check_register(reg, rows):
    """Provenance rules for evidence_register.csv; `rows` are the time_parameters.csv rows that cite it."""
    out, seen = [], set()
    refs = " ".join(r["source_ref"] + " " + r["related_ref"] for r in rows)
    for r in reg:
        eid = r["evidence_id"]
        if not re.match(r"^EV19B_[A-Z0-9_]+$", eid):
            out.append(f"REG_ID: bad id {eid!r}")
        if eid in seen:
            out.append(f"REG_ID: duplicate {eid}")
        seen.add(eid)
        for f in REG_REQUIRED:
            if not r.get(f):
                out.append(f"REG_EMPTY: {eid} lacks {f}")
        if r["source_url"] and not r["source_url"].startswith("https://"):
            out.append(f"REG_URL: {eid} source_url is not https")
        for f in ("accessed_at", "publication_date", "effective_at"):
            if r.get(f) and not DATE_RE.match(r[f]):
                out.append(f"REG_UTC: {eid} {f}={r[f]!r}")
        if r["data_status"] not in REG_LABELS:
            out.append(f"REG_LABEL: {eid} data_status {r['data_status']!r}")
        if r["retrieval_method"] not in RETRIEVAL:
            out.append(f"REG_RETRIEVAL: {eid} retrieval_method {r['retrieval_method']!r}")
        if r["use_decision"] not in USE_VALUES:
            out.append(f"REG_USE: {eid} use_decision {r['use_decision']!r}")
        original = r["retrieval_method"] == "HTTP_200_ORIGINAL_BYTES"
        if r["data_status"] == "REAL_VERIFIED":
            if not (original and r["source_type"] in VERIFIABLE_SOURCES and r["quote_check"].startswith("PASS") and r["original_sha256"]):
                out.append(f"REG_VERIFIED: {eid} REAL_VERIFIED needs original bytes + a primary source + a passed quote check")
            if r["unit"] == "h":
                out.append(f"REG_VERIFIED: {eid} no duration may be REAL_VERIFIED")
        if r["retrieval_method"] == "WEB_SEARCH_EXCERPT_NOT_ORIGINAL_BYTES" and r["use_decision"] != "NOT_USED_INSUFFICIENT":
            out.append(f"REG_USE: {eid} a search excerpt must be NOT_USED_INSUFFICIENT")
        if r["source_type"] == "SOCIAL_POST_EXCERPT" and "NOT fetched" not in r["robots_check"]:
            out.append(f"REG_ROBOTS: {eid} social post must record that it was not fetched")
        if r["use_decision"] == "REFERENCE_ONLY" and eid not in refs:
            out.append(f"REG_USE: {eid} is REFERENCE_ONLY but no time_parameters row cites it")
        if r["use_decision"] == "NOT_USED_INSUFFICIENT" and eid in refs:
            out.append(f"REG_USE: {eid} is NOT_USED_INSUFFICIENT but a time_parameters row cites it")
        host = urlparse(r["source_url"]).hostname or ""
        if r["retrieval_method"] != "WEB_SEARCH_EXCERPT_NOT_ORIGINAL_BYTES" and not (ROBOTS_DIR / f"{host}.robots.txt.gz").is_file():
            out.append(f"REG_ROBOTS: {eid} no archived robots.txt for {host}")
        if not r["evidence_file"]:
            continue
        ev = ROOT / r["evidence_file"]
        if not ev.is_file() and B.local_only(r["evidence_file"]):
            continue                                   # git-ignored full text (DATA-19F): checked where it exists
        if not ev.is_file():
            out.append(f"REG_FILE: {eid} evidence file missing {r['evidence_file']!r}")
            continue
        if B.sha256_file(ev) != r["evidence_sha256"]:
            out.append(f"REG_FILE: {eid} evidence sha256 mismatch")
        if r["original_sha256"]:
            raw = gzip.decompress(ev.read_bytes()) if ev.suffix == ".gz" else ev.read_bytes()
            if hashlib.sha256(raw).hexdigest() != r["original_sha256"]:
                out.append(f"REG_FILE: {eid} original_sha256 mismatch")
        elif ev.suffix in (".gz", ".pdf"):
            out.append(f"REG_FILE: {eid} original_sha256 required for {ev.suffix}")
        side, side_absent = None, False
        if r["text_sidecar"]:
            side = ROOT / r["text_sidecar"]
            side_absent = not side.is_file() and B.local_only(r["text_sidecar"])
            if not side_absent and (not side.is_file() or B.sha256_file(side) != r["text_sidecar_sha256"]):
                out.append(f"REG_FILE: {eid} text sidecar missing or sha256 mismatch")
        for item in filter(None, r["supporting_files"].split(";")):
            path, _, digest = item.partition("#")
            if not (ROOT / path).is_file() and B.local_only(path):
                continue
            if not (ROOT / path).is_file() or B.sha256_file(ROOT / path) != digest:
                out.append(f"REG_FILE: {eid} supporting file missing or sha256 mismatch: {path}")
        if side_absent:
            pass                                       # quote is checked against the sidecar where it exists
        elif r["quote_check"].startswith("PASS"):
            src = side if side is not None and side.is_file() else ev
            if B.norm_text(r["quote"]) not in B.norm_text(B.evidence_text(src)):
                out.append(f"REG_QUOTE: {eid} quote not found in the archived text")
        elif ev.name == EXTRACT_FILE:
            if B.norm_text(r["quote"]) not in B.norm_text(B.evidence_text(ev)):
                out.append(f"REG_QUOTE: {eid} quote not found in the transcribed extract")
        else:
            out.append(f"REG_QUOTE: {eid} quote_check {r['quote_check']!r} is neither a pass nor an extract transcription")
    return out


def doy(mmdd):
    month, day = (int(x) for x in mmdd.split("-"))
    return dt.date(2024, month, day).timetuple().tm_yday      # 2024 = leap year, 366 days


def season_days(s):
    a, b = doy(s["date_start_mmdd"]), doy(s["date_end_mmdd"])
    return set(range(a, b + 1)) if a <= b else set(range(a, 367)) | set(range(1, b + 1))


def check_seasons(seasons, reg):
    out, seen = [], set()
    by_reg = {x["evidence_id"]: x for x in reg}
    days = {}
    for s in seasons:
        sid = s["season_id"]
        if sid in seen:
            out.append(f"SEASON_ID: duplicate {sid}")
        seen.add(sid)
        for f in SEASON_COLUMNS:
            if f not in s:
                out.append(f"SEASON_COLUMNS: {sid} lacks {f}")
        try:
            days[sid] = season_days(s)
            wraps = doy(s["date_start_mmdd"]) > doy(s["date_end_mmdd"])
            if (s["wraps_year"] == "true") != wraps:
                out.append(f"SEASON_DATE: {sid} wraps_year={s['wraps_year']!r} contradicts its dates")
        except (ValueError, KeyError):
            out.append(f"SEASON_DATE: {sid} has an invalid MM-DD date")
        src = by_reg.get(s["source_evidence_id"])
        if src is None:
            out.append(f"SEASON_SOURCE: {sid} cites unknown evidence {s['source_evidence_id']!r}")
        elif s["verification_status"] != src["data_status"]:
            out.append(f"SEASON_STATUS_MISMATCH: {sid} says {s['verification_status']} but its evidence is {src['data_status']}")
        if s["navigation_effect_status"] not in NAV_STATUS:
            out.append(f"SEASON_NAV: {sid} navigation_effect_status {s['navigation_effect_status']!r}")
        if s["tv1_enum_label"] or s["tv1_mapping_status"] != "PENDING_APPROVAL":
            out.append(f"SEASON_LABEL_ASSIGNED: {sid} takes a TV1 label before approval")
        if s["season_kind"] not in SEASON_KINDS:
            out.append(f"SEASON_KIND: {sid} season_kind {s['season_kind']!r}")
    need = {"S1_FLOOD_OPERATING", "S2_DRY_OPERATING", "S1A_FLOOD_STAGE_1", "S1B_FLOOD_STAGE_2", "S1C_FLOOD_STAGE_3"}
    if not need <= set(days):
        out.append(f"SEASON_MISSING: rows {sorted(need - set(days))}")
    else:
        flood, dry = days["S1_FLOOD_OPERATING"], days["S2_DRY_OPERATING"]
        if flood & dry or (flood | dry) != set(range(1, 367)):
            out.append("SEASON_PARTITION: flood and dry seasons must tile the year exactly once")
        stages = [days[k] for k in ("S1A_FLOOD_STAGE_1", "S1B_FLOOD_STAGE_2", "S1C_FLOOD_STAGE_3")]
        if sum(len(x) for x in stages) != len(flood) or set().union(*stages) != flood:
            out.append("SEASON_PARTITION: the three flood stages must tile the flood season exactly once")
    return out


def load_register():
    return read_csv(REG_PATH)


def load_seasons():
    return read_csv(SEASON_PATH)


class RealDataTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.rows = load_rows()
        cls.by = {r["parameter_id"]: r for r in cls.rows}

    def test_no_problems_in_committed_data(self):
        self.assertEqual(all_problems(self.rows), [])

    def test_reproducible_from_recorded_inputs(self):
        rows = B.build_rows()
        csv_bytes = B.render_csv(rows)
        self.assertEqual(CSV_PATH.read_bytes(), csv_bytes, "time_parameters.csv no longer matches its inputs")
        self.assertEqual(MANIFEST_PATH.read_bytes(), B.render_manifest(rows, csv_bytes))

    def test_builder_check_cli(self):
        env = dict(os.environ, PYTHONDONTWRITEBYTECODE="1", PYTHONIOENCODING="utf-8")
        p = subprocess.run([sys.executable, "-X", "utf8", str(HERE / "build_time_parameters.py"), "--check"],
                           capture_output=True, text=True, env=env)
        self.assertEqual(p.returncode, 0, p.stdout + p.stderr)
        self.assertIn("CHECK PASS", p.stdout)

    def test_manifest_flags_and_hashes(self):
        m = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
        self.assertIs(m["approved"], False)
        self.assertIs(m["activated_on_backend"], False)
        self.assertIs(m["logistics_ready"], False)
        self.assertEqual(m["package_status"], "CANDIDATE_PENDING_REVIEW")
        self.assertEqual(m["real_verified_values"], sum(r["data_status"] == "REAL_VERIFIED" for r in self.rows))
        self.assertEqual(m["mc_contract"]["status"], "COMMITTED_AND_PUSHED_ON_FEATURE_BRANCH_NOT_MERGED_TO_MAIN")
        self.assertIs(m["mc_contract"]["git_state_2026_12_10"]["merged_to_origin_main"], False)
        self.assertIs(m["operational_mc_ready"], False)
        self.assertTrue((ROOT / m["tv1_handoff"]).is_file())
        self.assertEqual(set(m["mc_contract"]["valid_season_labels_in_tv1_contract"]), TV1_SEASONS)
        self.assertIn("PENDING_APPROVAL", m["mc_contract"]["season_labels_status"])
        self.assertTrue(all(r["season"] in ("", "UNSPECIFIED") for r in self.rows), "no row may take a season label before approval")
        for path, digest in m["inputs_sha256"].items():
            self.assertEqual(B.sha256_file(ROOT / path), digest, path)
        self.assertEqual(m["outputs_sha256"], {B.rel(CSV_PATH): B.sha256_file(CSV_PATH)})

    def test_no_value_is_labelled_verified(self):
        self.assertFalse([r for r in self.rows if r["data_status"] == "REAL_VERIFIED"])
        self.assertFalse([r for r in self.rows if r["ready_for_mc"].startswith("YES")])

    def test_synthetic_stays_synthetic_and_traces_to_assumptions(self):
        rec = {(a["scenario"], a["parameter"]): a for a in read_csv(B.ASSUMPTIONS)}
        for r in self.rows:
            if r["data_status"] != "SYNTHETIC":
                continue
            params = re.search(r"assumptions\.csv#([a-z_+]+)$", r["source_ref"])
            self.assertIsNotNone(params, r["parameter_id"])
            for p in params.group(1).split("+"):
                for s in ("LOW", "BASE", "HIGH"):
                    self.assertEqual(rec[(s, p)]["status"], "synthetic", f"{s}/{p}")

    def test_misleading_inputs_stay_out(self):
        by = self.by
        self.assertEqual(by["DATA19-T04.ref.cma_transit_2day"]["unit"], "day")
        self.assertNotEqual(by["DATA19-T04.barge_transit_h.*"]["parameter_value"], '{"low_h":48,"mode_h":48,"high_h":48}')
        self.assertEqual(by["DATA19-T03.barge_departure_delay_h.*"]["data_status"], "MISSING")
        self.assertEqual(by["DATA19-T06.barge_trip_schedule"]["data_status"], "MISSING")
        self.assertEqual(by["DATA19-T06.icd_cutoff"]["data_status"], "MISSING")
        self.assertNotIn("168", by["DATA19-T06.hict_early_receiving_window"]["parameter_value"])
        self.assertEqual(by["DATA19-T06.hict_early_receiving_window"]["unit"], "calendar_day")

    def test_builder_never_derives_time_from_distance(self):
        src = (HERE / "build_time_parameters.py").read_text(encoding="utf-8")
        for banned in ("routes.csv", "distance_km", "import math", "random", "radians"):
            self.assertNotIn(banned, src)

    def test_builder_writes_only_inside_its_folder(self):
        self.assertEqual(B.OUT_CSV.parent, HERE)
        self.assertEqual(B.OUT_MANIFEST.parent, HERE)

    def test_carrier_cutoff_reference_matches_its_extract(self):
        ext = read_csv(B.CUTOFF_EXTRACT)
        self.assertEqual(len(ext), 5)
        for e in ext:
            self.assertIn("HAIPHONG INTL CONT TERMINAL", e["terminal_as_published"])
            delta = B.parse_ts(e["eta_berth_as_published"]) - B.parse_ts(e["port_cutoff_as_published"])
            self.assertEqual(delta.total_seconds(), 24 * 3600)
        ref = self.by["DATA19-T06.vessel_port_cutoff_before_eta"]
        self.assertEqual((ref["parameter_value"], ref["sample_n"], ref["data_status"], ref["ready_for_mc"]),
                         ("24", "5", "REAL_UNVERIFIED", "NO_PENDING_APPROVAL"))
        self.assertIn("TERMINAL_IDENTITY_INFERRED", ref["verification_status"])

    def test_quotes_exist_in_archived_evidence(self):
        for r in self.rows:
            if r["parameter_id"] in ("DATA19-T04.ref.namduong_running_h", "DATA19-T04.ref.cma_transit_2day",
                                     "DATA19-T06.barge_frequency_advertised", "DATA19-T06.hict_early_receiving_window"):
                quote = r["notes"].split("quote: ", 1)[1]
                self.assertIn(quote, (ROOT / r["evidence_file"]).read_bytes().decode("utf-8", "replace"), r["parameter_id"])


class CheckersFireTests(unittest.TestCase):
    """Each check must catch a deliberately broken copy (guards against vacuous green runs)."""

    @classmethod
    def setUpClass(cls):
        cls.rows = load_rows()
        cls.assumptions = read_csv(B.ASSUMPTIONS)

    def mutated(self, pid, **changes):
        rows = copy.deepcopy(self.rows)
        for r in rows:
            if r["parameter_id"] == pid:
                r.update(changes)
        return rows

    def codes(self, rows):
        return {p.split(":", 1)[0] for p in all_problems(rows, assumptions=self.assumptions)}

    def test_baseline_is_clean(self):
        self.assertEqual(self.codes(self.rows), set())

    def test_detects_defects(self):
        park = "DATA19-T01.road_transit_h.KCN001"
        cases = {
            "UNIT": self.mutated(park, unit="min"),
            "NEGATIVE": self.mutated(park, parameter_value='{"low_h":-1,"mode_h":2.5,"high_h":6}'),
            "MC_RANGE": self.mutated(park, parameter_value='{"low_h":1.5,"mode_h":2.5,"high_h":721}'),
            "MC_PARAMS": self.mutated(park, parameter_value='{"low_h":1,"high_h":6}'),
            "MC_ORDER": self.mutated(park, parameter_value='{"low_h":3,"mode_h":2,"high_h":6}'),
            "MC_FAMILY": self.mutated(park, distribution_family="gamma"),
            "MC_EMPIRICAL": self.mutated(park, distribution_family="empirical", parameter_value='{"samples_h":[1,2,3]}'),
            "ID_DUPLICATE": self.rows + [copy.deepcopy(self.rows[1])],
            "ID_FORMAT": self.mutated(park, parameter_id="road transit"),
            "STATUS": self.mutated(park, data_status="REAL_VERIFIED"),
            "SYNTHETIC_LABEL": self.mutated(park, verification_status="VERIFIED"),
            "MISSING_FILLED": self.mutated("DATA19-T03.barge_departure_delay_h.*", parameter_value="2"),
            "READY": self.mutated("DATA19-T03.barge_departure_delay_h.*", ready_for_mc="SYNTHETIC_ONLY"),
            "PROVENANCE": self.mutated("DATA19-T04.ref.namduong_running_h", evidence_sha256="0" * 64),
            "UTC": self.mutated("DATA19-T04.ref.namduong_running_h", accessed_at="2026-11-23 14:09:19+07:00"),
            "SEASON_LABEL": self.mutated(park, season="dry"),
            "SUM_MISMATCH": self.mutated(park, parameter_value='{"low_h":1.5,"mode_h":2.5,"high_h":7}'),
            "DOUBLE_COUNT": self.mutated("DATA19-T02.icd_processing_h.ICD001", source_ref="x/assumptions.csv#icd_queue+icd_receipt"),
            "SCOPE": self.mutated(park, location_id="PORT002"),
            "ROUTE": self.mutated(park, related_ref="route:ROAD_KCN002_ICD001_GATE"),
            "MC_KEY": self.mutated(park, mc_key="KCN999"),
            "MC_COMPONENT": self.mutated(park, mc_component="road_run"),
        }
        for code, rows in cases.items():
            with self.subTest(code=code):
                self.assertIn(code, self.codes(rows))

    def test_detects_missing_coverage_and_season_rule_removal(self):
        no_road = [r for r in self.rows if r["parameter_id"] != "DATA19-T01.road_transit_h.KCN008"]
        self.assertIn("MC_COVERAGE", self.codes(no_road))
        no_season = [r for r in self.rows if r["parameter_id"] != "DATA19-T06.season_enum"]
        self.assertIn("SEASON_RULE", self.codes(no_season))


class BuilderGuardTests(unittest.TestCase):
    def test_bounds_rejects_incomplete_or_non_synthetic_inputs(self):
        good = read_csv(B.ASSUMPTIONS)
        with self.assertRaises(SystemExit):
            B.bounds([r for r in good if not (r["scenario"] == "HIGH" and r["parameter"] == "feeder_run")], "feeder_run")
        tampered = copy.deepcopy(good)
        for r in tampered:
            if r["scenario"] == "BASE" and r["parameter"] == "feeder_run":
                r["status"] = "real"
        with self.assertRaises(SystemExit):
            B.bounds(tampered, "feeder_run")

    def test_evidence_check_rejects_a_missing_quote(self):
        with tempfile.TemporaryDirectory() as td:
            f = Path(td) / "evidence.html"
            f.write_bytes("<p>other text</p>".encode("utf-8"))
            reg = {"source_id": "X", "evidence_file": str(f), "quote": "thời gian chạy chừng 10 giờ"}
            with self.assertRaises(SystemExit):
                B.evidence_for([], reg)

    def test_evidence_check_rejects_a_hash_mismatch(self):
        with tempfile.TemporaryDirectory() as td:
            f = Path(td) / "evidence.html"
            f.write_bytes(b"quote here")
            reg = {"source_id": "X", "evidence_file": str(f), "quote": "quote here"}
            with self.assertRaises(SystemExit):
                B.evidence_for([{"evidence_file": str(f), "evidence_sha256": "0" * 64}], reg)


class EvidenceRegisterTests(unittest.TestCase):
    """DATA-19B: provenance of the evidence found, and the season table, checked against the archived files."""

    VERIFIED = {"EV19B_SEASON_FLOOD_QD1936", "EV19B_SEASON_FLOOD_SUBPERIODS_QD1936", "EV19B_SEASON_DRY_QD1936",
                "EV19B_QD1936_EFFECTIVE_REPLACES", "EV19B_HICT_RECEIVING_2023"}
    NOT_USED = {"EV19B_FB_ICDTCQV_TRANSIT_9_10H", "EV19B_FB_TCMB_SUSPEND_20250720", "EV19B_THILOGI_CUTOFF_4H_BEFORE_ETD"}

    @classmethod
    def setUpClass(cls):
        cls.rows = load_rows()
        cls.by = {r["parameter_id"]: r for r in cls.rows}
        cls.reg = load_register()
        cls.reg_by = {r["evidence_id"]: r for r in cls.reg}
        cls.seasons = load_seasons()

    def test_register_and_season_table_are_clean(self):
        self.assertEqual(check_register(self.reg, self.rows), [])
        self.assertEqual(check_seasons(self.seasons, self.reg), [])

    def test_columns_are_exactly_the_documented_ones(self):
        with REG_PATH.open(encoding="utf-8", newline="") as fh:
            self.assertEqual(sorted(next(csv.reader(fh))), sorted(REG_REQUIRED + REG_OPTIONAL))
        with SEASON_PATH.open(encoding="utf-8", newline="") as fh:
            self.assertEqual(next(csv.reader(fh)), SEASON_COLUMNS)

    def test_only_primary_non_duration_facts_are_verified(self):
        verified = {r["evidence_id"] for r in self.reg if r["data_status"] == "REAL_VERIFIED"}
        self.assertEqual(verified, self.VERIFIED, "a new REAL_VERIFIED item needs a conscious update of this test")
        for eid in verified:
            self.assertIn(self.reg_by[eid]["unit"], {"date_range", "calendar_day", "text"}, eid)
            self.assertIn(self.reg_by[eid]["source_type"], VERIFIABLE_SOURCES, eid)

    def test_duration_references_match_the_register_and_stay_references(self):
        expect = {
            "DATA19-T05.ref.hp_inland_wait_typical_low_h": ("EV19B_DDDN_HP_INLAND_WAIT_12_20H", "12"),
            "DATA19-T05.ref.hp_inland_wait_typical_high_h": ("EV19B_DDDN_HP_INLAND_WAIT_12_20H", "20"),
            "DATA19-T05.ref.hp_inland_wait_occasional_max_h": ("EV19B_TCCT_HP_INLAND_WAIT_UP_TO_15H", "15"),
        }
        self.assertEqual(self.reg_by["EV19B_DDDN_HP_INLAND_WAIT_12_20H"]["original_value"], "12 - 20")
        for pid, (eid, value) in expect.items():
            r, g = self.by[pid], self.reg_by[eid]
            self.assertEqual((r["parameter_value"], r["unit"], r["data_status"], r["ready_for_mc"], r["mc_component"], r["location_id"]),
                             (value, "h", "REAL_UNVERIFIED", "REFERENCE_ONLY", "", ""), pid)
            self.assertEqual((r["evidence_file"], r["evidence_sha256"]), (g["evidence_file"], g["evidence_sha256"]), pid)
            self.assertTrue(r["source_ref"].endswith("#" + eid), pid)
            self.assertEqual(r["notes"], "quote: " + g["quote"], pid)

    def test_season_table_matches_the_primary_text(self):
        side = ROOT / self.reg_by["EV19B_SEASON_FLOOD_QD1936"]["text_sidecar"]
        text = B.norm_text(B.evidence_text(side))
        flood = re.search(r"Thờigianvậnhànhmùalũtừngày(\d+)tháng(\d+)đếnngày(\d+)tháng(\d+)", text)
        dry = re.search(r"Thờigianvậnhànhmùacạn:từngày(\d+)tháng(\d+)đếnngày(\d+)tháng(\d+)nămsau", text)
        self.assertTrue(flood and dry)
        as_mmdd = lambda day, month: f"{int(month):02d}-{int(day):02d}"
        by = {s["season_id"]: s for s in self.seasons}
        self.assertEqual((by["S1_FLOOD_OPERATING"]["date_start_mmdd"], by["S1_FLOOD_OPERATING"]["date_end_mmdd"]),
                         (as_mmdd(flood[1], flood[2]), as_mmdd(flood[3], flood[4])))
        self.assertEqual((by["S2_DRY_OPERATING"]["date_start_mmdd"], by["S2_DRY_OPERATING"]["date_end_mmdd"]),
                         (as_mmdd(dry[1], dry[2]), as_mmdd(dry[3], dry[4])))

    def test_no_season_label_is_assigned_anywhere(self):
        self.assertTrue(all(r["season"] in ("", "UNSPECIFIED") for r in self.rows))
        self.assertTrue(all(s["tv1_enum_label"] == "" and s["tv1_mapping_status"] == "PENDING_APPROVAL" for s in self.seasons))
        self.assertTrue(all(s["navigation_effect_status"] != "ESTABLISHED" for s in self.seasons))

    def test_hict_2023_notice_is_historical_only(self):
        g = self.reg_by["EV19B_HICT_RECEIVING_2023"]
        self.assertEqual((g["use_decision"], g["original_value"], g["unit"]), ("HISTORICAL_REFERENCE", "5", "calendar_day"))
        self.assertIn("CURRENCY_NOT_CONFIRMED", g["verification_status"])
        hict = self.by["DATA19-T06.hict_early_receiving_window"]
        self.assertEqual((hict["parameter_value"], hict["data_status"]), ("7", "REAL_UNVERIFIED"))
        self.assertIn("EV19B_HICT_RECEIVING_2023", hict["related_ref"])

    def test_unusable_leads_stay_out_of_the_parameters(self):
        for eid in self.NOT_USED:
            self.assertEqual(self.reg_by[eid]["use_decision"], "NOT_USED_INSUFFICIENT", eid)
            self.assertFalse([r["parameter_id"] for r in self.rows if eid in r["source_ref"] or eid in r["related_ref"]], eid)
        self.assertEqual(self.by["DATA19-T04.barge_transit_h.*"]["parameter_value"], '{"low_h":10,"mode_h":14,"high_h":20}')
        t03 = self.by["DATA19-T03.barge_departure_delay_h.*"]
        self.assertEqual((t03["data_status"], t03["parameter_value"], t03["distribution_family"]), ("MISSING", "", ""))
        self.assertEqual(self.by["DATA19-T06.season_boundary"]["data_status"], "MISSING")

    def test_manifest_records_the_register_and_does_not_pin_the_tv1_contract(self):
        m = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
        self.assertNotIn("files_sha256", m["mc_contract"])
        self.assertIn("read_time_fingerprint_sha256_not_a_pin", m["mc_contract"])
        self.assertEqual(m["evidence_register"]["rows"], len(self.reg))
        self.assertEqual(m["evidence_register"]["real_verified_items"], len(self.VERIFIED))
        self.assertEqual(m["real_verified_values"], 0)
        for f in (REG_PATH, SEASON_PATH, ROBOTS_DIR / "hict.net.vn.robots.txt.gz"):
            self.assertEqual(m["inputs_sha256"][B.rel(f)], B.sha256_file(f), f.name)


class RegisterCheckersFireTests(unittest.TestCase):
    """Every register/season check must catch a deliberately broken copy."""

    @classmethod
    def setUpClass(cls):
        cls.rows = load_rows()
        cls.reg = load_register()
        cls.seasons = load_seasons()

    def reg_mut(self, eid, **changes):
        reg = copy.deepcopy(self.reg)
        for r in reg:
            if r["evidence_id"] == eid:
                r.update(changes)
        return reg

    def season_mut(self, sid, **changes):
        seasons = copy.deepcopy(self.seasons)
        for s in seasons:
            if s["season_id"] == sid:
                s.update(changes)
        return seasons

    @staticmethod
    def codes(problems):
        return {p.split(":", 1)[0] for p in problems}

    def test_baseline_is_clean(self):
        self.assertEqual(check_register(self.reg, self.rows), [])
        self.assertEqual(check_seasons(self.seasons, self.reg), [])

    def test_register_defects_are_detected(self):
        hict, bcp = "EV19B_HICT_RECEIVING_2023", "EV19B_BCP_SEASON_NEWS"
        qd = "EV19B_SEASON_FLOOD_QD1936"        # tracked in Git, so byte checks run in a clean checkout too
        extract_ref, snippet = "EV19B_DDDN_HP_INLAND_WAIT_12_20H", "EV19B_FB_ICDTCQV_TRANSIT_9_10H"
        no_refs = [r for r in self.rows if not r["parameter_id"].startswith("DATA19-T05.ref.")]
        cites_unused = copy.deepcopy(self.rows)
        cites_unused[0]["source_ref"] += " evidence_register.csv#" + snippet
        cases = [
            ("REG_FILE", self.reg_mut(qd, evidence_sha256="0" * 64), self.rows),
            ("REG_FILE", self.reg_mut(hict, evidence_file="data/research/time-parameters-v1-2026-12-08/evidence/missing.pdf"), self.rows),
            ("REG_FILE", self.reg_mut(qd, original_sha256="0" * 64), self.rows),
            ("REG_FILE", self.reg_mut(qd, text_sidecar="data/research/time-parameters-v1-2026-12-08/evidence/missing.txt", text_sidecar_sha256="0" * 64), self.rows),
            ("REG_FILE", self.reg_mut(qd, supporting_files="data/research/time-parameters-v1-2026-12-08/evidence/missing.pdf#" + "0" * 64), self.rows),
            ("REG_QUOTE", self.reg_mut("EV19B_SEASON_DRY_QD1936", quote="Thời gian vận hành mùa cạn: từ ngày 02 tháng 11 đến ngày 14 tháng 6 năm sau"), self.rows),
            ("REG_QUOTE", self.reg_mut(extract_ref, quote="thường kéo dài từ 1 - 2 giờ"), self.rows),
            ("REG_VERIFIED", self.reg_mut(bcp, data_status="REAL_VERIFIED"), self.rows),          # secondary source
            ("REG_VERIFIED", self.reg_mut(extract_ref, data_status="REAL_VERIFIED"), self.rows),  # not original bytes
            ("REG_VERIFIED", self.reg_mut(hict, unit="h"), self.rows),                            # a duration
            ("REG_USE", self.reg_mut(snippet, use_decision="REFERENCE_ONLY"), self.rows),
            ("REG_USE", self.reg_mut(snippet, use_decision="SOMETHING"), self.rows),
            ("REG_USE", self.reg, no_refs),                                                       # REFERENCE_ONLY not cited
            ("REG_USE", self.reg, cites_unused),                                                  # unusable lead cited
            ("REG_RETRIEVAL", self.reg_mut(hict, retrieval_method="CURL_PROBABLY"), self.rows),
            ("REG_UTC", self.reg_mut(hict, accessed_at="08/12/2026"), self.rows),
            ("REG_EMPTY", self.reg_mut(hict, limitations=""), self.rows),
            ("REG_ID", self.reg + [copy.deepcopy(self.reg[0])], self.rows),
            ("REG_LABEL", self.reg_mut(hict, data_status="SYNTHETIC"), self.rows),
            ("REG_ROBOTS", self.reg_mut(snippet, robots_check="allowed"), self.rows),
            ("REG_ROBOTS", self.reg_mut(hict, source_url="https://no-robots-archived.example/page"), self.rows),
            ("REG_URL", self.reg_mut(hict, source_url="http://hict.net.vn/x"), self.rows),
        ]
        for code, reg, rows in cases:
            with self.subTest(code=code):
                self.assertIn(code, self.codes(check_register(reg, rows)))

    def test_season_defects_are_detected(self):
        cases = [
            ("SEASON_LABEL_ASSIGNED", self.season_mut("S1_FLOOD_OPERATING", tv1_enum_label="wet")),
            ("SEASON_LABEL_ASSIGNED", self.season_mut("S1_FLOOD_OPERATING", tv1_mapping_status="APPROVED")),
            ("SEASON_STATUS_MISMATCH", self.season_mut("S3_BAC_BO_FLOOD_GENERAL", verification_status="REAL_VERIFIED")),
            ("SEASON_PARTITION", self.season_mut("S1_FLOOD_OPERATING", date_end_mmdd="10-30")),
            ("SEASON_PARTITION", self.season_mut("S1B_FLOOD_STAGE_2", date_start_mmdd="07-21")),
            ("SEASON_NAV", self.season_mut("S1_FLOOD_OPERATING", navigation_effect_status="ESTABLISHED")),
            ("SEASON_SOURCE", self.season_mut("S1_FLOOD_OPERATING", source_evidence_id="EV19B_NOPE")),
            ("SEASON_DATE", self.season_mut("S1_FLOOD_OPERATING", date_start_mmdd="02-30")),
            ("SEASON_DATE", self.season_mut("S2_DRY_OPERATING", wraps_year="false")),
            ("SEASON_KIND", self.season_mut("S1_FLOOD_OPERATING", season_kind="NAVIGATION_SEASON")),
            ("SEASON_MISSING", [s for s in self.seasons if s["season_id"] != "S2_DRY_OPERATING"]),
            ("SEASON_ID", self.seasons + [copy.deepcopy(self.seasons[0])]),
        ]
        for code, seasons in cases:
            with self.subTest(code=code):
                self.assertIn(code, self.codes(check_seasons(seasons, self.reg)))

    def test_register_evidence_rejects_a_missing_quote_and_a_hash_mismatch(self):
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            (root / "page.html.gz").write_bytes(gzip.compress("<p>mùa lũ từ ngày 15/6</p>".encode("utf-8"), mtime=0))
            digest = B.sha256_file(root / "page.html.gz")
            reg = {"evidence_id": "X", "evidence_file": "page.html.gz", "evidence_sha256": digest, "quote_check": "PASS_ORIGINAL_BYTES",
                   "text_sidecar": "", "quote": "mùa lũ từ ngày 15/6"}
            self.assertEqual(B.register_evidence(reg, root), ("page.html.gz", digest))
            with self.assertRaises(SystemExit):
                B.register_evidence(dict(reg, quote="mùa lũ từ ngày 16/6"), root)
            with self.assertRaises(SystemExit):
                B.register_evidence(dict(reg, evidence_sha256="0" * 64), root)


class LocalOnlyEvidenceTests(unittest.TestCase):
    """DATA-19F: full texts without a verified redistribution right stay out of Git but keep their provenance."""

    EXPECTED = {
        "evidence/tapchicongthuong-bac-ninh-hai-phong-so14-2025.pdf",
        "evidence/tapchicongthuong-bac-ninh-hai-phong-so14-2025.pdftotext.txt",
        "evidence/baochinhphu-qd1936-season-news-2026-10-15.html.gz",
        "evidence/hict-notice-export-receiving-2023-12-11.html.gz",
        "evidence/hict-notice-export-receiving-2023-12-08.pdf",
    }

    @classmethod
    def setUpClass(cls):
        cls.manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
        cls.reg = load_register()

    def test_the_local_only_list_is_exactly_the_unlicensed_full_texts(self):
        self.assertEqual(set(B.LOCAL_ONLY_EVIDENCE), self.EXPECTED)
        for name, info in B.LOCAL_ONLY_EVIDENCE.items():
            self.assertTrue(info["publisher"] and info["rights_evidence"], name)
        for kept in ("evidence/chinhphu-qd1936-quy-trinh-2026-10-06.pdf", "evidence/web-extracts-2026-12-08.csv"):
            self.assertFalse(B.local_only(B.rel(HERE) + "/" + kept), kept)

    def test_gitignore_lists_every_local_only_file(self):
        lines = {ln.strip() for ln in (HERE / ".gitignore").read_text(encoding="utf-8").splitlines()}
        self.assertTrue({"/" + p for p in self.EXPECTED} <= lines)

    def test_manifest_keeps_recorded_hashes_and_excludes_them_from_inputs(self):
        lo = self.manifest["local_only_evidence"]
        prefix = B.rel(HERE) + "/"
        self.assertEqual({p[len(prefix):] for p in lo["files"]}, self.EXPECTED)
        recorded = {}
        for r in self.reg:
            recorded[r["evidence_file"]] = r["evidence_sha256"]
            if r["text_sidecar"]:
                recorded[r["text_sidecar"]] = r["text_sidecar_sha256"]
            for item in filter(None, r["supporting_files"].split(";")):
                path, _, digest = item.partition("#")
                recorded[path] = digest
        for path, info in lo["files"].items():
            self.assertEqual(info["sha256_recorded"], recorded[path], path)
            self.assertNotIn(path, self.manifest["inputs_sha256"], path)
            if (ROOT / path).is_file():                       # verified on the machine that holds the file
                self.assertEqual(B.sha256_file(ROOT / path), info["sha256_recorded"], path)

    def test_register_rows_keep_url_time_hash_and_quote(self):
        for r in self.reg:
            if B.local_only(r["evidence_file"]):
                for f in ("source_url", "accessed_at", "evidence_sha256", "quote"):
                    self.assertTrue(r[f], (r["evidence_id"], f))
                self.assertIn("LOCAL_ONLY", r["limitations"], r["evidence_id"])

    def test_absent_local_only_file_is_tolerated_but_no_other_file_is(self):
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            lo = B.rel(HERE) + "/evidence/hict-notice-export-receiving-2023-12-11.html.gz"
            reg = {"evidence_id": "X", "evidence_file": lo, "evidence_sha256": "a" * 64, "quote_check": "PASS_ORIGINAL_BYTES",
                   "text_sidecar": "", "quote": "q"}
            self.assertEqual(B.register_evidence(reg, root), (lo, "a" * 64))
            with self.assertRaises(OSError):
                B.register_evidence(dict(reg, evidence_file=B.rel(HERE) + "/evidence/not-listed.pdf"), root)

    def test_no_local_only_file_is_tracked_by_git(self):
        try:
            p = subprocess.run(["git", "ls-files", "--", "."], cwd=HERE, capture_output=True, text=True)
        except OSError:
            self.skipTest("git not available")
        if p.returncode != 0:
            self.skipTest("not a git checkout")
        tracked = {ln.strip() for ln in p.stdout.splitlines()}
        self.assertFalse(tracked & self.EXPECTED, "a local-only full text is tracked")


if __name__ == "__main__":
    unittest.main()
