#!/usr/bin/env python3
"""TV2-DATA-19A/19B: build time_parameters.csv and manifest.json (stdlib only, deterministic).

Maps the time data TV2 already holds (schedule-time-v1-2026-11-23, one carrier cut-off sample and
the DATA-19B evidence register, both archived under this folder) onto the TV1 `mc-time-model.v1`
components. It invents no number: every value is read from a recorded input, summed with exact
decimals, and labelled with its true status. Nothing is approved, activated or written outside
this folder.

    python build_time_parameters.py            # write missing outputs; never overwrite a different file
    python build_time_parameters.py --check    # recompute in memory and compare bytes (no writes)
    python build_time_parameters.py --force    # overwrite outputs (deliberate; review the diff)
"""
from __future__ import annotations

import argparse
import csv
import datetime as dt
import gzip
import hashlib
import html
import io
import json
import re
import sys
from decimal import Decimal
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
ST = ROOT / "data" / "research" / "schedule-time-v1-2026-11-23"
OUT_CSV = HERE / "time_parameters.csv"
OUT_MANIFEST = HERE / "manifest.json"
CUTOFF_EXTRACT = HERE / "evidence" / "carrier-port-cutoff-extract-2026-12-08.csv"
REGISTER = HERE / "evidence_register.csv"          # DATA-19B provenance, authored (hash recorded in the manifest)
SEASON_TABLE = HERE / "season_boundaries.csv"      # DATA-19B season definitions, authored
EVIDENCE_DIR = HERE / "evidence"

# DATA-19F (2026-12-10): full-text copies whose redistribution right is NOT verified. Each page
# shows only a copyright line and an attribution request for republication, no licence that
# permits a full-text copy in a public or shared Git repository. They stay on the machine that
# fetched them (git-ignored) and are verified there; a clean checkout keeps URL, access time,
# sha256 and quote in evidence_register.csv and skips the byte check for these paths only.
LOCAL_ONLY_REASON = (
    "redistribution right not verified: the publisher page shows only a copyright line and an attribution "
    "request ('ghi rõ nguồn ... khi phát hành'), no licence for a full-text copy in a Git repository"
)
LOCAL_ONLY_EVIDENCE = {
    "evidence/tapchicongthuong-bac-ninh-hai-phong-so14-2025.pdf": {
        "publisher": "Tạp chí Công Thương - Các kết quả nghiên cứu (Bộ Công Thương)",
        "rights_evidence": "article page https://nckh.tapchicongthuong.vn/j/nckh/articles/2247 (read 2026-12-10): "
                           "'Chủ sở hữu bản quyền 2025 Tạp chí Công Thương - Các kết quả nghiên cứu'; meta DC.Rights "
                           "'Copyright 2025 Tạp chí Công Thương - Các kết quả nghiên cứu'; footer 'Ghi rõ nguồn \"Tạp chí "
                           "Công Thương\" khi phát hành từ Website này.'; policies page lists no open licence",
    },
    "evidence/tapchicongthuong-bac-ninh-hai-phong-so14-2025.pdftotext.txt": {
        "publisher": "derived full text of the Tạp chí Công Thương PDF (pdftotext -raw)",
        "rights_evidence": "same as the PDF: a full-text derivative carries the same restriction",
    },
    "evidence/baochinhphu-qd1936-season-news-2026-10-15.html.gz": {
        "publisher": "Báo Điện tử Chính phủ - Cục Thông tin và Truyền thông Chính phủ",
        "rights_evidence": "footer of the archived page: 'Bản quyền thuộc Báo Điện tử Chính phủ - Cục Thông tin và "
                           "Truyền thông Chính phủ. Ghi rõ nguồn ... khi phát hành lại thông tin từ các nguồn này.' "
                           "(an attribution condition for republishing information, not a licence for a full-page copy)",
    },
    "evidence/hict-notice-export-receiving-2023-12-11.html.gz": {
        "publisher": "Công ty TNHH Cảng Công-ten-nơ Quốc tế Hải Phòng (HICT)",
        "rights_evidence": "footer of the archived page: '© Copyright 2018 – Công ty TNHH Cảng Công-ten-nơ Quốc tế "
                           "Hải Phòng (HICT)'; no terms of use or licence found",
    },
    "evidence/hict-notice-export-receiving-2023-12-08.pdf": {
        "publisher": "Công ty TNHH Cảng Công-ten-nơ Quốc tế Hải Phòng (HICT)",
        "rights_evidence": "signed notice PDF linked from the HICT page above; same copyright line, no licence",
    },
}


def local_only(relpath: str) -> bool:
    """True for a ROOT-relative path that is kept out of Git for lack of a verified redistribution right."""
    prefix = HERE.relative_to(HERE.parents[2]).as_posix() + "/"
    return relpath.startswith(prefix) and relpath[len(prefix):] in LOCAL_ONLY_EVIDENCE

ASSUMPTIONS = ST / "assumptions.csv"
SOURCES = ST / "sources.csv"
SOURCE_REGISTRY = ST / "source_registry.csv"
ROAD_TIMES = ST / "road_times.csv"
ACTUAL_SCHEDULE = ST / "actual_schedule.csv"

PARKS = [f"KCN00{i}" for i in range(1, 9)]

FIELDS = [
    "parameter_id", "task_id", "parameter_kind", "field_name", "location_id", "season",
    "season_status", "distribution_family", "parameter_value", "unit", "data_status",
    "observed_data_status", "source_ref", "source_url", "accessed_at", "published_at",
    "effective_at", "observation_period", "sample_n", "estimation_method", "assumption",
    "verification_status", "confidence_level", "mc_component", "mc_key", "mc_status",
    "ready_for_mc", "counted_in", "related_ref", "evidence_file", "evidence_sha256", "notes",
]

# Interface facts of the TV1 contract. First READ on 2026-12-08 from the then-uncommitted TV1
# worktree; re-checked on 2026-12-10 (DATA-19F) against Git: the three files are byte-identical in
# commit 4c27f3f (pushed on origin/feature/tv1-postmerge-integration) and in the later local-only
# TV1 commits 75050cc / 2197e02. None of them is on origin/main. Recorded for traceability only.
MC_CONTRACT_SNAPSHOT = {
    "schema": "mc-time-model.v1",
    "status": "COMMITTED_AND_PUSHED_ON_FEATURE_BRANCH_NOT_MERGED_TO_MAIN",
    "read_on": "2026-12-08",
    "rechecked_on": "2026-12-10",
    "read_from": ".cache/worktrees/tv1-postmerge/services/optimizer (2026-12-08, files then uncommitted)",
    "git_state_2026_12_10": {
        "committed_in": "4c27f3f feat(optimizer): implement Monte Carlo v1 risk simulation and tests",
        "pushed_branch": "origin/feature/tv1-postmerge-integration (head 4c27f3f)",
        "merged_to_origin_main": False,
        "origin_main_checked": "e7c6887 (MONTE_CARLO_V1.md and tests/fixtures/mc/time_model.json absent; simulation.py differs)",
        "later_local_unpushed_tv1_commits_same_bytes": ["75050cc (F5 v2 contract freeze)", "2197e02 (F5 HTTP v2 endpoint)"],
        "http_v2_time_model_admission": "2197e02 http_v2.py APPROVED_TIME_MODEL_SHA256 = frozenset(): every monte_carlo request is refused (PROVENANCE_NOT_ALLOWED); DATA-19 adds no hash there",
    },
    "note": "The three files read on 2026-12-08 are byte-identical to the fingerprints below and to the committed blobs listed above. The fingerprints are NOT an official pin of the contract: it is not merged and may still change.",
    "read_time_fingerprint_sha256_not_a_pin": {
        "services/optimizer/MONTE_CARLO_V1.md": "db1fdd01eec653a8c6623072e2d93f1283f82c001426ff14eae2d8ee0865e847",
        "services/optimizer/tests/fixtures/mc/time_model.json": "8974022e57a795549a55c2c64e8d0f7b242eeadb3ec70ba271916b1c1e320e48",
        "services/optimizer/src/bargelink_optimizer/simulation.py": "7821a995dc777c27fb891732c88747b52d66d6118c53746353527debd47df92c",
    },
    "valid_season_labels_in_tv1_contract": ["dry", "wet", "all_year"],
    "season_labels_rejected_by_tv1": ["flood", "monsoon", "Dry"],
    "season_labels_status": "PENDING_APPROVAL: the label set equals the Prisma enum Season, but which label applies to which date or trip, and the day->season rule, are PENDING_TV5_APPROVAL; no navigation-condition boundary has a source (a legal reservoir-operation definition exists in season_boundaries.csv, adoption pending)",
    "max_duration_h": 720,
}


def rel(p: Path) -> str:
    return p.relative_to(ROOT).as_posix()


def sha256_file(p: Path) -> str:
    return hashlib.sha256(p.read_bytes()).hexdigest()


def read_csv(p: Path) -> list[dict]:
    with p.open(encoding="utf-8-sig", newline="") as fh:
        return list(csv.DictReader(fh))


def fmt(d: Decimal) -> str:
    return format(d.normalize(), "f")


def bounds(assumptions: list[dict], *params: str) -> tuple[Decimal, Decimal, Decimal]:
    """Bound-by-bound sum of recorded LOW/BASE/HIGH stress durations (hours)."""
    totals = [Decimal(0), Decimal(0), Decimal(0)]
    for param in params:
        for i, scenario in enumerate(("LOW", "BASE", "HIGH")):
            found = [r for r in assumptions if r["scenario"] == scenario and r["parameter"] == param]
            if len(found) != 1:
                raise SystemExit(f"assumptions.csv: expected exactly one {scenario}/{param}, got {len(found)}")
            r = found[0]
            if r["unit"] != "h" or r["status"] != "synthetic":
                raise SystemExit(f"assumptions.csv: {scenario}/{param} is not synthetic hours")
            totals[i] += Decimal(r["value"])
    return totals[0], totals[1], totals[2]


def tri(b: tuple[Decimal, Decimal, Decimal]) -> str:
    return '{"low_h":%s,"mode_h":%s,"high_h":%s}' % (fmt(b[0]), fmt(b[1]), fmt(b[2]))


def row(**kw) -> dict:
    unknown = set(kw) - set(FIELDS)
    if unknown:
        raise SystemExit(f"unknown field(s) {sorted(unknown)}")
    return {f: kw.get(f, "") for f in FIELDS}


def registry_row(registry: list[dict], source_id: str) -> dict:
    found = [r for r in registry if r["source_id"] == source_id]
    if len(found) != 1:
        raise SystemExit(f"source_registry.csv: expected one {source_id}, got {len(found)}")
    return found[0]


def evidence_for(sources: list[dict], reg: dict) -> tuple[str, str]:
    """Return (evidence_file, sha256) after re-hashing the archived file and checking the quote."""
    ev = reg["evidence_file"]
    path = ROOT / ev
    actual = sha256_file(path)
    recorded = [s["evidence_sha256"] for s in sources if s["evidence_file"] == ev]
    if recorded and actual != recorded[0]:
        raise SystemExit(f"{ev}: sha256 differs from sources.csv ({actual} != {recorded[0]})")
    text = path.read_bytes().decode("utf-8", "replace")
    if reg["quote"] not in text:
        raise SystemExit(f"{ev}: quote of {reg['source_id']} not found verbatim in the archived bytes")
    return ev, actual


def norm_text(s: str) -> str:
    """Whitespace/zero-width-insensitive form used to compare a quote with extracted text."""
    return re.sub(r"[\s​﻿]+", "", s)


def evidence_text(path: Path) -> str:
    """Searchable text of an archived evidence file: .gz = decompressed HTML with tags stripped."""
    data = path.read_bytes()
    if path.suffix == ".gz":
        return html.unescape(re.sub(r"<[^>]+>", "", gzip.decompress(data).decode("utf-8", "replace")))
    return data.decode("utf-8", "replace")


def register_row(register: list[dict], evidence_id: str) -> dict:
    found = [r for r in register if r["evidence_id"] == evidence_id]
    if len(found) != 1:
        raise SystemExit(f"evidence_register.csv: expected one {evidence_id}, got {len(found)}")
    return found[0]


def register_evidence(reg: dict, root: Path = ROOT) -> tuple[str, str]:
    """Re-hash the archived file of a register row and check its quote where the evidence allows it.

    A local-only file (LOCAL_ONLY_EVIDENCE) that is absent, as in a clean Git checkout, returns the
    recorded hash unchecked; when present it is checked exactly like any other file.
    """
    path = root / reg["evidence_file"]
    if not path.is_file() and local_only(reg["evidence_file"]):
        return reg["evidence_file"], reg["evidence_sha256"]
    actual = sha256_file(path)
    if actual != reg["evidence_sha256"]:
        raise SystemExit(f"{reg['evidence_id']}: sha256 differs from evidence_register.csv")
    if reg["quote_check"].startswith("PASS"):
        side_absent = bool(reg["text_sidecar"]) and not (root / reg["text_sidecar"]).is_file() and local_only(reg["text_sidecar"])
        src = root / reg["text_sidecar"] if reg["text_sidecar"] else path
        if reg["text_sidecar"] and not side_absent and sha256_file(src) != reg["text_sidecar_sha256"]:
            raise SystemExit(f"{reg['evidence_id']}: text sidecar sha256 differs from evidence_register.csv")
        if not side_absent and norm_text(reg["quote"]) not in norm_text(evidence_text(src)):
            raise SystemExit(f"{reg['evidence_id']}: quote not found in the archived text")
    elif reg["evidence_file"].endswith("web-extracts-2026-12-08.csv"):
        if norm_text(reg["quote"]) not in norm_text(evidence_text(path)):
            raise SystemExit(f"{reg['evidence_id']}: quote not found in the transcribed extract")
    return reg["evidence_file"], actual


def published_from_html(ev: str) -> str:
    m = re.search(r'"datePublished"\s*:\s*"(\d{4}-\d{2}-\d{2})"', (ROOT / ev).read_bytes().decode("utf-8", "replace"))
    return m.group(1) if m else ""


def parse_ts(s: str) -> dt.datetime:
    return dt.datetime.strptime(s, "%m/%d/%Y %I:%M:%S %p")


def build_rows() -> list[dict]:
    assumptions = read_csv(ASSUMPTIONS)
    sources = read_csv(SOURCES)
    registry = read_csv(SOURCE_REGISTRY)
    road_times = read_csv(ROAD_TIMES)
    schedule = read_csv(ACTUAL_SCHEDULE)
    cutoffs = read_csv(CUTOFF_EXTRACT)
    register = read_csv(REGISTER)

    A = rel(ASSUMPTIONS)
    syn = dict(
        data_status="SYNTHETIC", observed_data_status="MISSING", confidence_level="low",
        verification_status="UNVERIFIED_SCENARIO_ASSUMPTION", unit="h",
    )
    stress_note = (
        "Author-defined stress durations of schedule-time-v1 (LOW/BASE/HIGH), not measurements; "
        "mapped to triangular low/mode/high only to fit the mc-time-model.v1 family list; "
        "this is a scenario assumption, not an observed or empirical distribution."
    )
    rows: list[dict] = []

    # ---- T01 road_transit_h[park] -------------------------------------------------------------
    feeder = bounds(assumptions, "feeder_run")
    gate_wait = bounds(assumptions, "icd_queue")
    road_b = bounds(assumptions, "feeder_run", "icd_queue")
    rows.append(row(
        parameter_id="DATA19-T01.sub.feeder_run_h", task_id="DATA19-T01", parameter_kind="SUBCOMPONENT",
        field_name="feeder_run_h", location_id="KCN001..KCN008->ICD001_GATE", season="UNSPECIFIED",
        season_status="PENDING_APPROVAL", distribution_family="triangular", parameter_value=tri(feeder),
        source_ref=f"{rel(ASSUMPTIONS)}#feeder_run", estimation_method="LOW/BASE/HIGH -> low/mode/high, unchanged",
        assumption=stress_note + " Driving time only; the wait before ICD receipt is a separate row.",
        counted_in="DATA19-T01.road_transit_h.*", ready_for_mc="NOT_APPLICABLE", **syn))
    for park in PARKS:
        rt = [r for r in road_times if r["origin_id"] == park and r["dest_id"] == "ICD001_GATE"]
        if len(rt) != 1:
            raise SystemExit(f"road_times.csv: expected one {park}->ICD001_GATE route")
        rt = rt[0]
        access = f"truck_access_status={rt['truck_access_status']}; measured road time status={rt['status']}"
        if "access=no" in rt["raw_restrictions"]:
            access += "; raw OSM route holds access=no segments, the filtered route is not a container-access certification"
        rows.append(row(
            parameter_id=f"DATA19-T01.road_transit_h.{park}", task_id="DATA19-T01", parameter_kind="DISTRIBUTION",
            field_name="road_transit_h", location_id=park, season="UNSPECIFIED", season_status="PENDING_APPROVAL",
            distribution_family="triangular", parameter_value=tri(road_b),
            source_ref=f"{A}#feeder_run+icd_queue",
            estimation_method="Bound-by-bound sum of DATA19-T01.sub.feeder_run_h and DATA19-T02.sub.gate_wait_outside_h (exact decimals); no distance/speed used",
            assumption=stress_note + " Same value for all 8 parks (not calibrated per location); components summed with perfectly correlated bounds; "
                       "the wait before ICD receipt is placed here (outside-gate wait per the TV1 road_transit_h definition) and excluded from icd_processing_h; "
                       "factory_load and wait_open are not included (decision needed from TV1/TV5).",
            mc_component="road_transit_h", mc_key=park, mc_status="synthetic", ready_for_mc="SYNTHETIC_ONLY",
            related_ref=f"route:{rt['route_id']}",
            notes=access + ". No Haversine; no new route; truck access to the container is not concluded.", **syn))

    # ---- T02 icd_processing_h[icd] ------------------------------------------------------------
    receipt = bounds(assumptions, "icd_receipt")
    rows.append(row(
        parameter_id="DATA19-T02.sub.gate_wait_outside_h", task_id="DATA19-T02", parameter_kind="SUBCOMPONENT",
        field_name="gate_wait_outside_h", location_id="ICD001", season="UNSPECIFIED", season_status="PENDING_APPROVAL",
        distribution_family="triangular", parameter_value=tri(gate_wait), source_ref=f"{A}#icd_queue",
        estimation_method="LOW/BASE/HIGH -> low/mode/high, unchanged",
        assumption=stress_note + " TV2 v1 calls it 'ICD wait' and does not state whether it is outside or inside the gate; "
                   "it is counted in road_transit_h, so it must not be added to icd_processing_h.",
        counted_in="DATA19-T01.road_transit_h.*", ready_for_mc="NOT_APPLICABLE", **syn))
    for sub, name, why in (
        ("procedures_h", "procedures", "customs/document procedures at ICD: no TV2 component and no observation"),
        ("handling_lifting_h", "handling_lifting", "lifting/handling is only available bundled inside icd_receipt"),
        ("completion_handover_h", "completion_handover", "handover/completion is only available bundled inside icd_receipt"),
    ):
        rows.append(row(
            parameter_id=f"DATA19-T02.sub.{sub}", task_id="DATA19-T02", parameter_kind="SUBCOMPONENT", field_name=sub,
            location_id="ICD001", data_status="MISSING", observed_data_status="MISSING", unit="h",
            verification_status="NOT_COLLECTED", confidence_level="", ready_for_mc="NO_MISSING",
            source_ref=f"{rel(ACTUAL_SCHEDULE.parent / 'data_gaps.csv')}#ST_G08",
            notes=f"No timestamped observation ({why}). Needs timestamped ICD receipt logs with defined boundaries."))
    rows.append(row(
        parameter_id="DATA19-T02.sub.receipt_bundle_h", task_id="DATA19-T02", parameter_kind="SUBCOMPONENT",
        field_name="receipt_bundle_h", location_id="ICD001", season="UNSPECIFIED", season_status="PENDING_APPROVAL",
        distribution_family="triangular", parameter_value=tri(receipt), source_ref=f"{A}#icd_receipt",
        estimation_method="LOW/BASE/HIGH -> low/mode/high, unchanged",
        assumption=stress_note + " TV2 v1 'ICD receipt' bundles procedures + handling/lifting + handover; the boundary is not defined, so they cannot be separated.",
        counted_in="DATA19-T02.icd_processing_h.ICD001", ready_for_mc="NOT_APPLICABLE", **syn))
    rows.append(row(
        parameter_id="DATA19-T02.icd_processing_h.ICD001", task_id="DATA19-T02", parameter_kind="DISTRIBUTION",
        field_name="icd_processing_h", location_id="ICD001", season="UNSPECIFIED", season_status="PENDING_APPROVAL",
        distribution_family="triangular", parameter_value=tri(receipt), source_ref=f"{A}#icd_receipt",
        estimation_method="Equal to DATA19-T02.sub.receipt_bundle_h; the outside-gate wait is NOT added (counted in road_transit_h)",
        assumption=stress_note + " One ICD only; no season split; barge loading (barge_load) is not included because the TV1 ICD cut-off rule already covers it.",
        mc_component="icd_processing_h", mc_key="ICD001", mc_status="synthetic", ready_for_mc="SYNTHETIC_ONLY",
        notes="TV1 definition: from entering the ICD gate until receipt is complete, separate from the wait before the gate.", **syn))

    # ---- T03 barge_departure_delay_h ---------------------------------------------------------
    rows.append(row(
        parameter_id="DATA19-T03.barge_departure_delay_h.*", task_id="DATA19-T03", parameter_kind="DISTRIBUTION",
        field_name="barge_departure_delay_h", location_id="ICD001_BERTH->PORT001_BERTH", data_status="MISSING",
        observed_data_status="MISSING", unit="h", mc_component="barge_departure_delay_h", mc_key="*",
        verification_status="NOT_COLLECTED", ready_for_mc="NO_MISSING",
        source_ref=f"{rel(ACTUAL_SCHEDULE)}",
        notes="No planned-vs-actual departure observation exists (actual_schedule.csv is MISSING; gap ST_G02/ST_G07). "
              "Needs dated planned and actual departure timestamps in UTC, cause, season and sample size. TV2 v1 has no delay component and none is invented; "
              "TV1 must pass an explicit labelled assumption if it wants to run without it (value >= 0 required). "
              "DATA-19B: a search title (operator Facebook post, not fetched) shows ICD barge operations were suspended from 22:00 on 2025-07-20 for weather, "
              "so stoppages occur, but it gives no duration or trips (evidence_register.csv#EV19B_FB_TCMB_SUSPEND_20250720, NOT_USED_INSUFFICIENT); the value stays MISSING and is never 0."))

    # ---- T04 barge_transit_h ---------------------------------------------------------------
    barge = bounds(assumptions, "barge_run")
    nd_reg = registry_row(registry, "ST1_NAMDUONG_APPROX_RUNNING")
    nd_ev, nd_sha = evidence_for(sources, nd_reg)
    cma_t = registry_row(registry, "ST1_CMA_ADVERTISED_TRANSIT")
    cma_ev, cma_sha = evidence_for(sources, cma_t)
    rows.append(row(
        parameter_id="DATA19-T04.barge_transit_h.*", task_id="DATA19-T04", parameter_kind="DISTRIBUTION",
        field_name="barge_transit_h", location_id="ICD001_BERTH->PORT001_BERTH", season="UNSPECIFIED",
        season_status="PENDING_APPROVAL", distribution_family="triangular", parameter_value=tri(barge),
        source_ref=f"{A}#barge_run", estimation_method="LOW/BASE/HIGH -> low/mode/high, unchanged",
        assumption=stress_note + " Only LOW (10 h) loosely follows the operator corridor claim in DATA19-T04.ref.namduong_running_h; BASE/HIGH are uncalibrated stress values. "
                   "Scope fixed to ICD Tan Cang Que Vo -> TC-HICT, export direction; the 2-day CMA transit is not added.",
        mc_component="barge_transit_h", mc_key="*", mc_status="synthetic", ready_for_mc="SYNTHETIC_ONLY",
        notes="No season-specific evidence. Operator survey (Saigon Newport, 2022-01-06, scraped 2026-12-08, not archived) states barges up to 3,000 DWT / 160 TEU can run the channel year-round independent of seasonal hydrology: "
              "a capacity statement, not a time statement.", **syn))
    rows.append(row(
        parameter_id="DATA19-T04.ref.namduong_running_h", task_id="DATA19-T04", parameter_kind="REFERENCE",
        field_name="barge_running_reference_h", location_id="BAC_NINH-HAI_PHONG_CORRIDOR", unit=nd_reg["unit"],
        parameter_value=nd_reg["value"], data_status="ESTIMATED", observed_data_status="ESTIMATED",
        source_ref=f"{rel(SOURCE_REGISTRY)}#{nd_reg['source_id']}", source_url=nd_reg["source_url"],
        accessed_at=nd_reg["accessed_at"], published_at=published_from_html(nd_ev), observation_period="not stated",
        estimation_method="Single approximate figure quoted from an operator's FAQ (~100 km corridor); no sample",
        assumption="Generic Bac Ninh -> Hai Phong corridor, running time only (excludes loading/unloading at both ends); not the exact ICD001 -> TC-HICT OD; no season or direction.",
        verification_status="QUOTE_FOUND_IN_ARCHIVED_ORIGINAL_BYTES; VALUE_NOT_INDEPENDENTLY_MEASURED",
        confidence_level=nd_reg["confidence_level"], ready_for_mc="REFERENCE_ONLY", evidence_file=nd_ev,
        evidence_sha256=nd_sha, notes=f"quote: {nd_reg['quote']}"))
    rows.append(row(
        parameter_id="DATA19-T04.ref.cma_transit_2day", task_id="DATA19-T04", parameter_kind="REFERENCE",
        field_name="advertised_transit", location_id="QUE_VO-HAI_PHONG_CORRIDOR", unit=cma_t["unit"],
        parameter_value=cma_t["value"], data_status="REAL_UNVERIFIED", observed_data_status="REAL_UNVERIFIED",
        source_ref=f"{rel(SOURCE_REGISTRY)}#{cma_t['source_id']}", source_url=cma_t["source_url"],
        accessed_at=cma_t["accessed_at"], observation_period="2026 sales campaign (no dated voyage)",
        estimation_method="Advertised figure; no sample",
        assumption="Boundary unknown (probably bundled with handling/waiting); both directions; terminal not stated. 2 days = 48 h is a unit conversion only and must never be added to the decomposed components.",
        verification_status="REFERENCE_ONLY_NOT_ACTUAL_TRIP; EXTRACT_NOT_ORIGINAL_BYTES",
        confidence_level=cma_t["confidence_level"], ready_for_mc="REFERENCE_ONLY", evidence_file=cma_ev,
        evidence_sha256=cma_sha, notes=f"quote: {cma_t['quote']}"))

    # ---- T05 terminal_wait_h[terminal] -----------------------------------------------------
    berth = bounds(assumptions, "berth_queue")
    unload = bounds(assumptions, "barge_unload")
    term_b = bounds(assumptions, "berth_queue", "barge_unload")
    rows.append(row(
        parameter_id="DATA19-T05.sub.wait_to_enter_port_h", task_id="DATA19-T05", parameter_kind="SUBCOMPONENT",
        field_name="wait_to_enter_port_h", location_id="PORT001", data_status="MISSING", observed_data_status="MISSING",
        unit="h", verification_status="NOT_COLLECTED", ready_for_mc="NO_MISSING",
        source_ref=f"{rel(ST / 'data_gaps.csv')}#ST_G08",
        notes="No TV2 component and no observation; whether it applies to a barge arrival is not established."))
    rows.append(row(
        parameter_id="DATA19-T05.sub.berth_wait_h", task_id="DATA19-T05", parameter_kind="SUBCOMPONENT",
        field_name="berth_wait_h", location_id="PORT001", season="UNSPECIFIED", season_status="PENDING_APPROVAL",
        distribution_family="triangular", parameter_value=tri(berth), source_ref=f"{A}#berth_queue",
        estimation_method="LOW/BASE/HIGH -> low/mode/high, unchanged", assumption=stress_note,
        counted_in="DATA19-T05.terminal_wait_h.PORT001", ready_for_mc="NOT_APPLICABLE", **syn))
    rows.append(row(
        parameter_id="DATA19-T05.sub.discharge_cy_completion_h", task_id="DATA19-T05", parameter_kind="SUBCOMPONENT",
        field_name="discharge_cy_completion_h", location_id="PORT001", season="UNSPECIFIED", season_status="PENDING_APPROVAL",
        distribution_family="triangular", parameter_value=tri(unload), source_ref=f"{A}#barge_unload",
        estimation_method="LOW/BASE/HIGH -> low/mode/high, unchanged",
        assumption=stress_note + " TV2 v1 'unload/complete CY' bundles discharge and CY completion; the boundary is not defined, so discharge and post-discharge processing cannot be separated.",
        counted_in="DATA19-T05.terminal_wait_h.PORT001", ready_for_mc="NOT_APPLICABLE", **syn))
    rows.append(row(
        parameter_id="DATA19-T05.sub.post_discharge_processing_h", task_id="DATA19-T05", parameter_kind="SUBCOMPONENT",
        field_name="post_discharge_processing_h", location_id="PORT001", data_status="MISSING", observed_data_status="MISSING",
        unit="h", verification_status="NOT_COLLECTED", ready_for_mc="NO_MISSING", source_ref=f"{rel(ST / 'data_gaps.csv')}#ST_G08",
        notes="Only available bundled inside the discharge row; no separate observation."))
    rows.append(row(
        parameter_id="DATA19-T05.terminal_wait_h.PORT001", task_id="DATA19-T05", parameter_kind="DISTRIBUTION",
        field_name="terminal_wait_h", location_id="PORT001", season="UNSPECIFIED", season_status="PENDING_APPROVAL",
        distribution_family="triangular", parameter_value=tri(term_b), source_ref=f"{A}#berth_queue+barge_unload",
        estimation_method="Bound-by-bound sum of DATA19-T05.sub.berth_wait_h and DATA19-T05.sub.discharge_cy_completion_h (exact decimals)",
        assumption=stress_note + " Aggregation rule follows the TV1 definition (wait + unload until the vessel cut-off can be met); the rule itself still needs TV1 confirmation. "
                   "Bounds summed as perfectly correlated; wait_open (a deterministic window) is not included.",
        mc_component="terminal_wait_h", mc_key="PORT001", mc_status="synthetic", ready_for_mc="SYNTHETIC_ONLY",
        notes="TC-HICT only; no other terminal added. Published port waiting figures held as REFERENCE rows below carry their year; none is TC-HICT-specific.", **syn))
    # DATA-19B reference figures (generic Hai Phong seaports, unverified): reference only, never a parameter
    ref_defs = (
        ("EV19B_DDDN_HP_INLAND_WAIT_12_20H", "DATA19-T05.ref.hp_inland_wait_typical_low_h", "reported_typical_wait_low", "12",
         "Lower bound of the single reported range '12 - 20 giờ' (usually, 'thường')"),
        ("EV19B_DDDN_HP_INLAND_WAIT_12_20H", "DATA19-T05.ref.hp_inland_wait_typical_high_h", "reported_typical_wait_high", "20",
         "Upper bound of the single reported range '12 - 20 giờ' (usually, 'thường')"),
        ("EV19B_TCCT_HP_INLAND_WAIT_UP_TO_15H", "DATA19-T05.ref.hp_inland_wait_occasional_max_h", "reported_occasional_max_wait", "15",
         "Reported occasional maximum ('có khi lên đến khoảng 15 giờ'), not a typical value"),
    )
    for eid, pid, fname, value, what in ref_defs:
        reg = register_row(register, eid)
        ev_file, ev_sha = register_evidence(reg)
        if reg["data_status"] != "REAL_UNVERIFIED" or reg["use_decision"] != "REFERENCE_ONLY" or reg["unit"] != "h":
            raise SystemExit(f"{eid}: register row is not a REAL_UNVERIFIED REFERENCE_ONLY hour figure")
        rows.append(row(
            parameter_id=pid, task_id="DATA19-T05", parameter_kind="REFERENCE", field_name=fname, location_id="",
            season="UNSPECIFIED", season_status="PENDING_APPROVAL", unit="h", parameter_value=value,
            data_status="REAL_UNVERIFIED", observed_data_status="REAL_UNVERIFIED",
            source_ref=f"{rel(REGISTER)}#{eid}", source_url=reg["source_url"], accessed_at=reg["accessed_at"],
            published_at=reg["publication_date"], observation_period=reg["observed_period"],
            estimation_method="Single reported figure; no sample, no method stated",
            assumption=what + ". Waiting at anchor for a berth by inland-waterway vessels at Hai Phong seaports in general; the terminal is not named, so it is not TC-HICT. "
                       "Report year 2022 / journal issue 2025 citing 2022 statistics, before or at the start of barge berths at TC-HICT. The two figures disagree and may share one source: do not average or merge. "
                       "Berth waiting only: not wait + unload + time-to-cut-off as in the TV1 terminal_wait_h definition.",
            verification_status=reg["verification_status"], confidence_level="low", ready_for_mc="REFERENCE_ONLY",
            evidence_file=ev_file, evidence_sha256=ev_sha, notes=f"quote: {reg['quote']}"))

    # ---- T06 schedule, cut-off, UTC, season ---------------------------------------------------
    sched = schedule[0]
    cma_f = registry_row(registry, "ST1_CMA_ADVERTISED_FREQUENCY")
    cma_f_ev, cma_f_sha = evidence_for(sources, cma_f)
    hict = registry_row(registry, "ST1_HICT_MAX_EARLY_RECEIVING")
    hict_ev, hict_sha = evidence_for(sources, hict)
    rows.append(row(
        parameter_id="DATA19-T06.barge_trip_schedule", task_id="DATA19-T06", parameter_kind="SCHEDULE",
        field_name="trips[].departure_at/arrival_at", location_id="ICD001_BERTH->PORT001_BERTH", data_status="MISSING",
        observed_data_status="MISSING", unit="UTC", verification_status="NOT_COLLECTED", ready_for_mc="NO_MISSING",
        source_ref=f"{rel(ACTUAL_SCHEDULE)}",
        notes=f"actual_schedule.csv status={sched['status']}, service_existence={sched['service_existence']}. Needs a dated public timetable (ETD/ETA, UTC, revision date). "
              "Synthetic trips of the BASE input must not be presented as an operating schedule."))
    rows.append(row(
        parameter_id="DATA19-T06.barge_frequency_advertised", task_id="DATA19-T06", parameter_kind="REFERENCE",
        field_name="advertised_frequency", location_id="QUE_VO-HAI_PHONG_CORRIDOR", unit=cma_f["unit"], parameter_value=cma_f["value"],
        data_status="REAL_UNVERIFIED", observed_data_status="REAL_UNVERIFIED",
        source_ref=f"{rel(SOURCE_REGISTRY)}#{cma_f['source_id']}", source_url=cma_f["source_url"], accessed_at=cma_f["accessed_at"],
        observation_period="2026 sales campaign (no dated voyage)", estimation_method="Advertised figure; no sample",
        assumption="Both directions; no weekdays or times; exact terminal not stated. Must not be turned into a weekday/time or an average wait.",
        verification_status="REFERENCE_ONLY_NOT_ACTUAL_TRIP; EXTRACT_NOT_ORIGINAL_BYTES", confidence_level=cma_f["confidence_level"],
        ready_for_mc="REFERENCE_ONLY", evidence_file=cma_f_ev, evidence_sha256=cma_f_sha, notes=f"quote: {cma_f['quote']}"))
    rows.append(row(
        parameter_id="DATA19-T06.icd_cutoff", task_id="DATA19-T06", parameter_kind="SCHEDULE",
        field_name="icd_loading_checks[].icd_cutoff_utc", location_id="ICD001", data_status="MISSING", observed_data_status="MISSING",
        unit="UTC", verification_status="NOT_COLLECTED", ready_for_mc="NO_MISSING", source_ref=f"{rel(ST / 'data_gaps.csv')}#ST_G03",
        notes="Needs the voyage-specific ICD receiving window and acceptance cut-off before ETD."))
    rows.append(row(
        parameter_id="DATA19-T06.hict_early_receiving_window", task_id="DATA19-T06", parameter_kind="REFERENCE",
        field_name="hict_max_early_receiving", location_id="PORT001", unit=hict["unit"], parameter_value=hict["value"],
        data_status="REAL_UNVERIFIED", observed_data_status="REAL_UNVERIFIED",
        source_ref=f"{rel(SOURCE_REGISTRY)}#{hict['source_id']}", source_url=hict["source_url"], accessed_at=hict["accessed_at"],
        effective_at=hict["effective_at"] or "2025-02-20", observation_period="policy in force at access date",
        estimation_method="Official notice quoted; no sample",
        assumption="Earliest receiving relative to the mother-vessel ETA. It is NOT a cut-off, a CY closing time or free storage; day rounding and booking applicability are unconfirmed, so it is not converted to ETA-168h. "
                   "DATA-19B: an earlier TC-HICT notice (08/12/2023, effective 01/01/2024, original bytes, REAL_VERIFIED in evidence_register.csv) said 5 days, so the window changed over time; "
                   "this 7-day value is the later record but its source is a web-tool extract, not original bytes.",
        related_ref=f"{rel(REGISTER)}#EV19B_HICT_RECEIVING_2023",
        verification_status="OFFICIAL_NOTICE_EXTRACT_NOT_ORIGINAL_BYTES", confidence_level=hict["confidence_level"],
        ready_for_mc="REFERENCE_ONLY", evidence_file=hict_ev, evidence_sha256=hict_sha, notes=f"quote: {hict['quote']}"))

    if not cutoffs:
        raise SystemExit("carrier cut-off extract is empty")
    deltas = []
    for r in cutoffs:
        deltas.append(Decimal(str((parse_ts(r["eta_berth_as_published"]) - parse_ts(r["port_cutoff_as_published"])).total_seconds())) / Decimal(3600))
    if len(set(deltas)) != 1:
        raise SystemExit(f"ETA - port cut-off offsets differ across the sample: {sorted(set(deltas))}; review the evidence before use")
    etas = sorted(parse_ts(r["eta_berth_as_published"]) for r in cutoffs)
    rows.append(row(
        parameter_id="DATA19-T06.vessel_port_cutoff_before_eta", task_id="DATA19-T06", parameter_kind="REFERENCE",
        field_name="port_cutoff_before_eta_berth", location_id="PORT001", unit="h", parameter_value=fmt(deltas[0]),
        data_status="REAL_UNVERIFIED", observed_data_status="REAL_UNVERIFIED",
        source_ref=rel(CUTOFF_EXTRACT), source_url=cutoffs[0]["source_url"], accessed_at=cutoffs[0]["accessed_at"],
        observation_period=f"ETA berth {etas[0].date().isoformat()}..{etas[-1].date().isoformat()} (source time zone not stated)",
        sample_n=str(len(cutoffs)),
        estimation_method="ETA berth minus Port Cut-off per voyage from a carrier port-schedule excerpt; all voyages give the same offset",
        assumption="One carrier group's schedule, 5 voyages, one terminal name that is only inferred to be HICT; says nothing about the barge acceptance rule or other terminals. "
                   "SI/VGM/booking cut-offs in the same rows vary and are not summarised here.",
        verification_status="WEB_SEARCH_EXCERPT_NOT_ORIGINAL_BYTES; LIVE_REFETCH_FAILED; TERMINAL_IDENTITY_INFERRED",
        confidence_level="low", ready_for_mc="NO_PENDING_APPROVAL", evidence_file=rel(CUTOFF_EXTRACT),
        evidence_sha256=sha256_file(CUTOFF_EXTRACT),
        notes="shipments[].cutoff_at is a per-shipment input owned by TV1/TV5; adopting an ETA-24h rule needs their decision and a confirmed source."))
    rows.append(row(
        parameter_id="DATA19-T06.utc_rule", task_id="DATA19-T06", parameter_kind="RULE", field_name="timestamp_convention",
        location_id="", data_status="N/A", observed_data_status="N/A", unit="UTC", source_ref="AGENTS.md#5",
        verification_status="PROJECT_DECISION", ready_for_mc="NOT_APPLICABLE",
        notes="Store UTC (ISO-8601, Z); display Asia/Ho_Chi_Minh (UTC+7). All timestamps in this package are UTC dates/instants; the carrier extract keeps the source's own unlabelled local format."))
    rows.append(row(
        parameter_id="DATA19-T06.season_enum", task_id="DATA19-T06", parameter_kind="RULE", field_name="season_labels",
        data_status="MISSING", observed_data_status="MISSING", verification_status="PENDING_APPROVAL", ready_for_mc="NO_PENDING_APPROVAL",
        source_ref="docs/api/optimizer-contract-decisions.md#D4; apps/backend/prisma/schema.prisma#enum Season",
        notes="Undecided. TV5 D4 proposed DRY/FLOOD (waiting on TV2 boundaries); dry/wet was also floated. The current TV1 contract accepts only the Prisma enum Season (dry, wet, all_year) and rejects flood. "
              "all_year would match the absence of seasonal evidence, but assigning any label is PENDING_APPROVAL (TV5), so every candidate row stays UNSPECIFIED and TV1 cannot load them until a label is approved."))
    for sid in ("EV19B_SEASON_FLOOD_QD1936", "EV19B_SEASON_DRY_QD1936"):
        register_evidence(register_row(register, sid))
    rows.append(row(
        parameter_id="DATA19-T06.season_boundary", task_id="DATA19-T06", parameter_kind="RULE", field_name="season_date_rule",
        data_status="MISSING", observed_data_status="MISSING", verification_status="PENDING_APPROVAL", ready_for_mc="NO_PENDING_APPROVAL",
        source_ref=f"docs/api/optimizer-contract-decisions.md#D4; {rel(SEASON_TABLE)}",
        notes="DATA-19B found a primary legal definition of the Red River reservoir-operation flood season (15/6-31/10) and dry season (01/11-14/6 next year) "
              "(season_boundaries.csv S1/S2, REAL_VERIFIED as a definition). It is a reservoir regime, no seasonal difference in any time component is evidenced, "
              "and adopting it as the TV1 season boundary, with a label from dry/wet/all_year, is PENDING_APPROVAL (TV5). The row stays MISSING and no time row carries a season."))
    return rows


def render_csv(rows: list[dict]) -> bytes:
    buf = io.StringIO(newline="")
    w = csv.DictWriter(buf, fieldnames=FIELDS, lineterminator="\n")
    w.writeheader()
    w.writerows(rows)
    return buf.getvalue().encode("utf-8")


def local_only_manifest(register: list[dict]) -> dict:
    """Recorded (not re-hashed) sha256 of each local-only file, taken from evidence_register.csv."""
    recorded: dict[str, set[str]] = {}
    users: dict[str, set[str]] = {}
    for r in register:
        pairs = [(r["evidence_file"], r["evidence_sha256"]), (r["text_sidecar"], r["text_sidecar_sha256"])]
        pairs += [tuple(x.partition("#")[::2]) for x in filter(None, r["supporting_files"].split(";"))]
        for path, digest in pairs:
            if path and local_only(path):
                recorded.setdefault(path, set()).add(digest)
                users.setdefault(path, set()).add(r["evidence_id"])
    prefix = rel(HERE) + "/"
    missing = sorted(set(LOCAL_ONLY_EVIDENCE) - {p[len(prefix):] for p in recorded})
    if missing:
        raise SystemExit(f"LOCAL_ONLY_EVIDENCE not cited by evidence_register.csv: {missing}")
    files = {}
    for path in sorted(recorded):
        if len(recorded[path]) != 1:
            raise SystemExit(f"{path}: evidence_register.csv records different sha256 values")
        files[path] = {
            "sha256_recorded": next(iter(recorded[path])),
            "evidence_ids": sorted(users[path]),
            **LOCAL_ONLY_EVIDENCE[path[len(prefix):]],
        }
    return {
        "reason": LOCAL_ONLY_REASON,
        "decided_on": "2026-12-10",
        "in_git": "not tracked from DATA-19F on (listed in the package .gitignore); still present in the pushed commit 751930f, history is not rewritten",
        "verification": "byte, original-hash and quote checks run where the file exists; a clean checkout keeps URL, access time, sha256 and quote only",
        "files": files,
    }


def render_manifest(rows: list[dict], csv_bytes: bytes) -> bytes:
    inputs = [ASSUMPTIONS, SOURCES, SOURCE_REGISTRY, ROAD_TIMES, ACTUAL_SCHEDULE, CUTOFF_EXTRACT, REGISTER, SEASON_TABLE]
    inputs += sorted({ROOT / r["evidence_file"] for r in rows if r["evidence_file"] and not r["evidence_file"].startswith(rel(HERE))})
    inputs += sorted(p for p in EVIDENCE_DIR.rglob("*") if p.is_file())      # every archived file, robots checks included
    inputs = [p for p in inputs if not local_only(rel(p))]                     # same manifest with or without them
    counts: dict[str, dict[str, int]] = {"data_status": {}, "ready_for_mc": {}}
    for r in rows:
        for k in counts:
            counts[k][r[k]] = counts[k].get(r[k], 0) + 1
    register = read_csv(REGISTER)
    reg_counts: dict[str, dict[str, int]] = {"data_status": {}, "use_decision": {}}
    for r in register:
        for k in reg_counts:
            reg_counts[k][r[k]] = reg_counts[k].get(r[k], 0) + 1
    manifest = {
        "package_id": "TIME_PARAMETERS_V1",
        "task": "TV2-DATA-19A",
        "extended_by": "TV2-DATA-19B (evidence verification, 2026-12-08); TV2-DATA-19F (evidence rights and TV1 handoff, 2026-12-10)",
        "created_on": "2026-12-08",
        "package_status": "CANDIDATE_PENDING_REVIEW",
        "approved": False,
        "activated_on_backend": False,
        "logistics_ready": False,
        "research_status": "RESEARCH_COMPLETE_NOT_SUFFICIENT_FOR_OPERATIONAL_MONTE_CARLO",
        "operational_mc_ready": False,
        "tv1_handoff": rel(HERE / "HANDOFF_TV1.md"),
        "real_verified_values": sum(r["data_status"] == "REAL_VERIFIED" for r in rows),
        "real_verified_values_scope": "rows of time_parameters.csv; no time duration is verified, so this stays 0",
        "evidence_register": {
            "file": rel(REGISTER),
            "rows": len(register),
            "real_verified_items": sum(r["data_status"] == "REAL_VERIFIED" for r in register),
            "real_verified_scope": "non-duration facts only: the legal season dates (primary text) and one superseded HICT receiving-window notice",
            "counts": reg_counts,
        },
        "season_table": rel(SEASON_TABLE),
        "local_only_evidence": local_only_manifest(register),
        "claims": "Prepared mapping and status labels only; no duration here is verified operational data. BASE control, registry, catalog and historical manifests are untouched.",
        "mc_contract": MC_CONTRACT_SNAPSHOT,
        "inputs_sha256": {rel(p): sha256_file(p) for p in sorted(set(inputs))},
        "outputs_sha256": {rel(OUT_CSV): hashlib.sha256(csv_bytes).hexdigest()},
        "row_counts": {"rows": len(rows), **counts},
        "pending_decisions": [
            "season label for these rows (TV1 now accepts only dry/wet/all_year, flood rejected) and the day->season rule: PENDING_APPROVAL (TV5); a legal reservoir-operation definition (flood 15/6-31/10, dry 01/11-14/6) exists in season_boundaries.csv but it is not a navigation-condition boundary and no time effect is evidenced",
            "TV1: which stress-test bundle belongs to which mc-time-model.v1 component (factory_load, wait_open, ICD queue placement)",
            "TV1/TV5: whether a synthetic LOW/BASE/HIGH triangular may be passed to the model at all, and how Backend would carry time_distributions",
            "TV1/TV5: whether shipments[].cutoff_at may follow a carrier port cut-off rule",
        ],
    }
    return (json.dumps(manifest, ensure_ascii=False, indent=2) + "\n").encode("utf-8")


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--check", action="store_true", help="recompute in memory and compare bytes; write nothing")
    ap.add_argument("--force", action="store_true", help="overwrite outputs that differ")
    args = ap.parse_args(argv)
    rows = build_rows()
    csv_bytes = render_csv(rows)
    outputs = {OUT_CSV: csv_bytes, OUT_MANIFEST: render_manifest(rows, csv_bytes)}
    bad = [p for p, data in outputs.items() if p.exists() and p.read_bytes() != data]
    if args.check:
        missing = [p for p in outputs if not p.exists()]
        for p in missing:
            print(f"MISSING {rel(p)}")
        for p in bad:
            print(f"DIFFERS {rel(p)}")
        print("CHECK", "FAIL" if bad or missing else "PASS", f"rows={len(rows)}")
        return 1 if bad or missing else 0
    if bad and not args.force:
        for p in bad:
            print(f"REFUSING to overwrite {rel(p)} (differs from recomputed bytes); review, then use --force")
        return 1
    for p, data in outputs.items():
        if not p.exists() or args.force:
            p.write_bytes(data)
            print("WROTE", rel(p))
        else:
            print("UNCHANGED", rel(p))
    return 0


if __name__ == "__main__":
    sys.exit(main())
