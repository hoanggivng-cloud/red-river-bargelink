"""TV2-DATA-20A - CO2e emission factors and model-data preparation (candidate package, not approved).

Reads the authored evidence_register.csv (every row is re-hashed and its quote/table tokens re-checked
against the archived original bytes), then writes, deterministically:

  emission_parameters.csv     machine-readable parameters / method rules / missing inputs
  emission_boundaries.csv     what ROAD and BARGE include or exclude, and how double counting is avoided
  f5_field_mapping.csv        how the quantities land in the F5 input (f5-offline.1) and what it cannot hold
  tv1_emission_contract.json  proposed data contract for TV1-08 (formulas, modes, pending approvals, test vectors)
  manifest.json               input/output hashes, counts, claims, pending decisions

It creates no factor: every number is either a quotation of the archived primary text, or an arithmetic
derivation of two quotations (reported as ESTIMATED), or MISSING. The synthetic BASE_CONTROL values are
never edited and never relabelled.

  python build_emission_parameters.py --check   recompute in memory, compare bytes, write nothing
  python build_emission_parameters.py --force   overwrite outputs that differ
"""
from __future__ import annotations

import argparse
import csv
import gzip
import hashlib
import html
import io
import json
import re
import sys
from decimal import Decimal
from fractions import Fraction
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
EVIDENCE_DIR = HERE / "evidence"
REGISTER = HERE / "evidence_register.csv"
OUT_PARAMS = HERE / "emission_parameters.csv"
OUT_BOUNDARIES = HERE / "emission_boundaries.csv"
OUT_MAPPING = HERE / "f5_field_mapping.csv"
OUT_CONTRACT = HERE / "tv1_emission_contract.json"
OUT_MANIFEST = HERE / "manifest.json"

BASE_RUN = ROOT / "data/research/research-dataset-v1-2026-11-24/runs/base-control-approved-v1-2026-11-24"
F5_SCHEMA = ROOT / "services/optimizer/src/bargelink_optimizer/f5-input.schema.json"
ROUTES = ROOT / "data/processed/routes.csv"
WATERWAY = ROOT / "data/processed/waterway_research.csv"
SOURCE_REGISTRY = ROOT / "data/source_registry.csv"
GUARDED_INPUTS = [BASE_RUN / "f5_input.json", BASE_RUN / "assumptions.csv", BASE_RUN / "decision.json",
                  F5_SCHEMA, ROUTES, WATERWAY, SOURCE_REGISTRY]

REGISTER_COLUMNS = [
    "evidence_id", "task_ids", "topic", "source_name", "source_type", "source_url", "original_document",
    "accessed_at", "publication_date", "effective_at", "geographic_scope", "observed_period", "original_value",
    "unit", "quote", "interpretation", "retrieval_method", "robots_check", "evidence_file", "evidence_sha256",
    "original_sha256", "text_sidecar", "text_sidecar_sha256", "supporting_files", "source_page", "check_tokens",
    "quote_check", "visual_check", "data_status", "verification_status", "use_decision", "limitations"]

FIELDS = [
    "parameter_id", "row_kind", "transport_mode", "activity", "vehicle_or_asset", "fuel", "emission_factor", "unit",
    "wtt_component", "ttw_component", "scope_basis", "source_id", "related_evidence", "source_url",
    "publication_date", "accessed_at", "methodology", "boundary", "effective_period", "geographic_basis",
    "data_status", "verification_status", "assumptions", "limitations", "tv1_use", "approval_status", "f5_target"]

ROW_KINDS = {"SOURCE_FACT", "DERIVED_ESTIMATE", "METHOD_RULE", "MISSING_INPUT", "NOT_ESTABLISHED", "EXISTING_DATA_POINTER"}
DATA_STATUSES = {"REAL_VERIFIED", "REAL_UNVERIFIED", "ESTIMATED", "SYNTHETIC", "MISSING"}
TV1_USES = {"METHOD_ONLY", "REFERENCE_ONLY", "CANDIDATE_PENDING_APPROVAL", "BLOCKED_MISSING", "CROSS_CHECK_ONLY"}
ALLOWED_UNITS = {"g CO2e/t-km", "g CO2/t-km", "kg CO2e/kg", "kg CO2/TJ", "kg CO2e/container", "t/TEU", "multiplier",
                 "rule", ""}
PRIMARY_TYPES = {"PRIMARY_STANDARD_OWNER", "PRIMARY_OFFICIAL", "PRIMARY_OFFICIAL_HOSTED_COPY"}
SYNTHETIC_BASE = {"truck_kgco2e_per_20ft": 120, "truck_kgco2e_per_40ft": 180,
                  "multimodal_kgco2e_per_20ft": 60, "multimodal_kgco2e_per_40ft": 90, "emission_cap_kgco2e": 3024}


# ----------------------------------------------------------------------------- helpers
# Evidence archived locally but NOT redistributed in the repository (reuse licence not verified; DATA-20F, DATA-20C).
# The package .gitignore lists the same paths. URL, publisher, access time, SHA-256, source reference and the reason
# stay pinned here and in manifest.json (local_only_evidence); register-backed hashes must equal evidence_register.csv.
# Where the files are present they are re-hashed (and the quote re-checked) like any other evidence; in a clean
# checkout they are absent and accepted only through this metadata, reported as LOCAL_ONLY_ABSENT (never as PASS).
LOCAL_ONLY_REASON = "NOT_REDISTRIBUTED_LICENCE_NOT_VERIFIED"
_EV = "data/research/emission-factors-v1-2026-12-08/evidence/"
_WB_URL = ("https://documents1.worldbank.org/curated/en/804331554202696143/pdf/T%C4%83ng-c%C6%B0%E1%BB%9Dng-ng%C3%A0nh-"
           "V%E1%BA%ADn-t%E1%BA%A3i-h%C3%A0ng-h%C3%B3a-%C4%91%C6%B0%E1%BB%9Dng-b%E1%BB%99-Vi%E1%BB%87t-Nam-H%C6%B0%E1%BB%9Bng-"
           "%C4%91%E1%BA%BFn-gi%E1%BA%A3m-Chi-ph%C3%AD-Logistics-v%C3%A0-Ph%C3%A1t-th%E1%BA%A3i-kh%C3%AD-nh%C3%A0-k%C3%ADnh.pdf")
_SFC_NEWS_URL = "https://smartfreightcentre.org/news/13311209"
_SFC_CROSSWALK_URL = ("https://d1c2gz5q23tkk0.cloudfront.net/shrine_store/uploads/networks/3660/communication_news/13311209/"
                      "2c898072cd24b9d299d647e04808799f.pdf")
LOCAL_ONLY_META = {
    _EV + "worldbank-vn-road-freight-2019.pdf": {
        "sha256": "103a988a54909d24bf797c883b48f875f8536c00a9a1110e5eb94d09d3863530", "evidence_id": "EV20A_WB_VN_ROAD_143",
        "role": "evidence_file", "publisher": "World Bank", "source_url": _WB_URL, "accessed_at": "2026-12-08T04:43:22Z",
        "source_ref": "evidence_register.csv:EV20A_WB_VN_ROAD_143.evidence_file",
        "reason": LOCAL_ONLY_REASON + ": no reuse licence stated in the report (DATA-20F)"},
    _EV + "worldbank-vn-road-freight-2019.pdftotext.txt": {
        "sha256": "95b52010defb646e771b82e886c24d3d7e152892bd26b0de4b573da5a33272ac", "evidence_id": "EV20A_WB_VN_ROAD_143",
        "role": "text_sidecar", "publisher": "World Bank", "source_url": _WB_URL, "accessed_at": "2026-12-08T04:43:22Z",
        "source_ref": "evidence_register.csv:EV20A_WB_VN_ROAD_143.text_sidecar",
        "reason": LOCAL_ONLY_REASON + ": full-text extraction of a report without a reuse licence (DATA-20F)"},
    _EV + "sfc-glec-v3.3-news-13311209.html.gz": {
        "sha256": "9629b1e9d33a6ad26dd7e373741e3b977899ab57e4b745a230037454ed80e9a6", "evidence_id": "EV20A_GLEC_V33_PUBLISHED",
        "role": "evidence_file", "publisher": "Smart Freight Centre", "source_url": _SFC_NEWS_URL, "accessed_at": "2026-12-08T04:40:27Z",
        "source_ref": "evidence_register.csv:EV20A_GLEC_V33_PUBLISHED.evidence_file",
        "reason": LOCAL_ONLY_REASON + ": full web page; no reuse permission found on the page (DATA-20C)"},
    _EV + "sfc-glec-crosswalk-v3.3-vs-v3.2.pdf": {
        "sha256": "bbaf7e768646136dbffbb38d8e1ad9587cfcd55f720295610ba9f515222b54f4", "evidence_id": "EV20A_GLEC_V33_PUBLISHED",
        "role": "supporting_file", "publisher": "Smart Freight Centre", "source_url": _SFC_CROSSWALK_URL, "accessed_at": "2026-12-08",
        "source_ref": "evidence_register.csv:EV20A_GLEC_V33_PUBLISHED.supporting_files (sha256 as pinned by manifest 05455ef)",
        "reason": LOCAL_ONLY_REASON + ": crosswalk document (SFC-PRO-004-2 v05) carries no reproduction permission (DATA-20C)"},
    _EV + "sfc-glec-crosswalk-v3.3-vs-v3.2.pdftotext.txt": {
        "sha256": "a801ef0cb2bcbc1600e25182eef577a825ff81e0959e86ab07d73d4a56edf5ec", "evidence_id": "EV20A_GLEC_V33_PUBLISHED",
        "role": "supporting_file_text", "publisher": "Smart Freight Centre", "source_url": _SFC_CROSSWALK_URL, "accessed_at": "2026-12-08",
        "source_ref": "evidence_register.csv:EV20A_GLEC_V33_PUBLISHED.supporting_files (text extraction of the crosswalk PDF; sha256 as pinned by manifest 05455ef)",
        "reason": LOCAL_ONLY_REASON + ": full-text extraction of the crosswalk PDF (DATA-20C)"},
}
LOCAL_ONLY_EVIDENCE = set(LOCAL_ONLY_META)
# Register rows that stay REAL_VERIFIED although their archive is LOCAL_ONLY: version-currency facts only, never a
# numeric input. In a clean checkout they are reported REAL_VERIFIED_LOCAL_ONLY_NOT_VERIFIED_HERE, never PASS.
LOCAL_ONLY_VERIFIED_ROWS = {"EV20A_GLEC_V33_PUBLISHED": "VERSION_CURRENCY"}
LOCAL_ONLY_META_KEYS = ("sha256", "evidence_id", "role", "publisher", "source_url", "accessed_at", "source_ref", "reason")


def supporting_files(r: dict) -> dict[str, str]:
    """register supporting_files: 'path#sha256;path#sha256' (hash optional) -> {path: sha256 or ''}"""
    out = {}
    for item in filter(None, (x.strip() for x in r["supporting_files"].split(";"))):
        path, _, digest = item.partition("#")
        out[path] = digest
    return out


def check_local_only_meta(reg: list[dict], meta: dict | None = None) -> None:
    """Every LOCAL_ONLY declaration must be complete and consistent with the register; SystemExit otherwise."""
    meta = LOCAL_ONLY_META if meta is None else meta
    by_id = {r["evidence_id"]: r for r in reg}
    for f, m in meta.items():
        missing = [k for k in LOCAL_ONLY_META_KEYS if not str(m.get(k, "")).strip()]
        if missing:
            raise SystemExit(f"LOCAL_ONLY {f}: metadata missing {missing}")
        if not f.startswith(_EV) or ".." in f:
            raise SystemExit(f"LOCAL_ONLY {f}: path outside the package evidence directory")
        if not re.fullmatch(r"[0-9a-f]{64}", m["sha256"]):
            raise SystemExit(f"LOCAL_ONLY {f}: sha256 is not 64 hex")
        if not m["source_url"].startswith("https://"):
            raise SystemExit(f"LOCAL_ONLY {f}: source_url must be https")
        if not re.fullmatch(r"\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}:\d{2}Z)?", m["accessed_at"]):
            raise SystemExit(f"LOCAL_ONLY {f}: accessed_at must be an ISO date or UTC timestamp")
        r = by_id.get(m["evidence_id"])
        if r is None:
            raise SystemExit(f"LOCAL_ONLY {f}: evidence_id {m['evidence_id']} not in the register")
        refs = {r["evidence_file"]: r["evidence_sha256"], r["text_sidecar"]: r["text_sidecar_sha256"]}
        refs.update(supporting_files(r))
        if f not in refs:
            raise SystemExit(f"LOCAL_ONLY {f}: not referenced by register row {m['evidence_id']}")
        if refs[f] != m["sha256"]:
            raise SystemExit(f"LOCAL_ONLY {f}: sha256 differs from evidence_register.csv")


def local_only_status(root: Path) -> dict[str, str]:
    """LOCAL_ONLY_VERIFIED (present, hash equal), LOCAL_ONLY_ABSENT (accepted, not verified here); SystemExit on a wrong hash."""
    out = {}
    for f, m in sorted(LOCAL_ONLY_META.items()):
        p = root / f
        if not p.exists():
            out[f] = "LOCAL_ONLY_ABSENT"
        elif sha256_file(p) != m["sha256"]:
            raise SystemExit(f"LOCAL_ONLY {f}: present but sha256 differs from the pinned value")
        else:
            out[f] = "LOCAL_ONLY_VERIFIED"
    return out


def rel(p: Path) -> str:
    return p.relative_to(ROOT).as_posix()


def sha256_file(p: Path) -> str:
    return hashlib.sha256(p.read_bytes()).hexdigest()


def read_csv(p: Path) -> list[dict]:
    with p.open(encoding="utf-8-sig", newline="") as fh:
        return list(csv.DictReader(fh))


def norm_text(s: str) -> str:
    return re.sub(r"[\s​﻿]+", "", s)


def evidence_text(path: Path) -> str:
    data = path.read_bytes()
    if path.suffix == ".gz":
        return html.unescape(re.sub(r"<[^>]+>", "", gzip.decompress(data).decode("utf-8", "replace")))
    return data.decode("utf-8", "replace")


def fmt(d: Decimal) -> str:
    return format(d.normalize(), "f")


def verify_register_row(r: dict, root: Path = ROOT) -> None:
    """Re-hash the archived files of one register row and re-check its quote / table tokens. SystemExit on any failure."""
    eid = r["evidence_id"]
    if r["data_status"] == "REAL_VERIFIED":
        if (r["source_type"] not in PRIMARY_TYPES or r["retrieval_method"] != "HTTP_200_ORIGINAL_BYTES"
                or not r["quote_check"].startswith("PASS") or "NOT_REPRODUCIBLE" in r["quote_check"]
                or not r["evidence_file"]):
            raise SystemExit(f"{eid}: REAL_VERIFIED needs a primary source, original bytes and a reproducible passed quote check")
    if not r["evidence_file"]:
        if not r["retrieval_method"].startswith("HTTP_200_ORIGINAL_BYTES_NOT_ARCHIVED") or r["data_status"] == "REAL_VERIFIED":
            raise SystemExit(f"{eid}: no evidence file is only allowed for a non-archived, non-verified preview")
        return
    for f, digest in supporting_files(r).items():  # supporting archives: LOCAL_ONLY ones re-hashed where present
        if f in LOCAL_ONLY_EVIDENCE and (root / f).exists() and sha256_file(root / f) != (digest or LOCAL_ONLY_META[f]["sha256"]):
            raise SystemExit(f"{eid}: local-only supporting file {f} differs from its pinned sha256")
    local = [f for f in (r["evidence_file"], r["text_sidecar"]) if f in LOCAL_ONLY_EVIDENCE]
    if local:
        cross_check = r["data_status"] != "REAL_VERIFIED" and r["use_decision"] == "CROSS_CHECK_ONLY"
        currency = LOCAL_ONLY_VERIFIED_ROWS.get(eid) == r["use_decision"]
        if (not (cross_check or currency)
                or r["evidence_file"] not in LOCAL_ONLY_EVIDENCE or (r["text_sidecar"] and r["text_sidecar"] not in LOCAL_ONLY_EVIDENCE)):
            raise SystemExit(f"{eid}: local-only evidence is allowed only for a non-verified CROSS_CHECK_ONLY row or a declared "
                             "version-currency row, file and sidecar together")
        present = [(root / f).exists() for f in local]
        if not any(present):
            return  # not redistributed: hash, quote and page stay pinned; re-verified where the archive exists
        if not all(present):
            raise SystemExit(f"{eid}: local-only evidence is partially present; restore both files or neither")
    path = root / r["evidence_file"]
    for f in filter(None, (r["evidence_file"], r["text_sidecar"])):
        if not (root / f).exists():
            raise SystemExit(f"{eid}: evidence file missing: {f}")
    if sha256_file(path) != r["evidence_sha256"]:
        raise SystemExit(f"{eid}: evidence sha256 differs from evidence_register.csv")
    if r["text_sidecar"] and sha256_file(root / r["text_sidecar"]) != r["text_sidecar_sha256"]:
        raise SystemExit(f"{eid}: text sidecar sha256 differs from evidence_register.csv")
    qc = r["quote_check"]
    if qc.startswith("PASS_TEXT_SIDECAR"):
        pages = (root / r["text_sidecar"]).read_bytes().decode("utf-8").split("\f")
        if norm_text(r["quote"]) not in norm_text(pages[int(r["source_page"]) - 1]):
            raise SystemExit(f"{eid}: quote not found on page {r['source_page']} of the archived text")
    elif qc == "PASS_PAGE_TOKENS_ORIGINAL_BYTES":
        page = (root / r["text_sidecar"]).read_bytes().decode("utf-8").split("\f")[int(r["source_page"]) - 1]
        words = set(re.findall(r"\S+", page))
        for tok in r["check_tokens"].split(";"):
            if (tok not in words) if " " not in tok else (norm_text(tok) not in norm_text(page)):
                raise SystemExit(f"{eid}: token {tok!r} not on page {r['source_page']} of the archived text")
    elif qc == "PASS_ORIGINAL_BYTES" or qc.startswith("EXTRACT_"):
        if norm_text(r["quote"]) not in norm_text(evidence_text(path)):
            raise SystemExit(f"{eid}: quote not found in the archived bytes / transcription")
    else:
        raise SystemExit(f"{eid}: unknown quote_check {qc!r}")


def load_register(root: Path = ROOT) -> list[dict]:
    rows = read_csv(REGISTER if root == ROOT else root / rel(REGISTER))
    if rows and list(rows[0].keys()) != REGISTER_COLUMNS:
        raise SystemExit("evidence_register.csv: unexpected columns")
    ids = [r["evidence_id"] for r in rows]
    if len(ids) != len(set(ids)):
        raise SystemExit("evidence_register.csv: duplicate evidence_id")
    check_local_only_meta(rows)
    for r in rows:
        verify_register_row(r, root)
    return rows


def numbers(text: str) -> dict[str, Decimal]:
    """Parse 'WTT 23; TTW 78; WTW 101; ...' out of a register original_value."""
    return {k: Decimal(v) for k, v in re.findall(r"\b(WTT|TTW|WTW)\s+([0-9]+(?:\.[0-9]+)?)", text)}


# ----------------------------------------------------------------------------- formulas (exact, Fraction)
def road_lot_kg(mass_t, road_km, eps_g_tkm, boxes=0, hub_p_kg=0):
    """Whole-lot kgCO2e of a direct road delivery: M*d*eps/1000 + n*hP (hP only when the port hub is inside the boundary)."""
    return Fraction(mass_t) * Fraction(road_km) * Fraction(eps_g_tkm) / 1000 + Fraction(boxes) * Fraction(hub_p_kg)


def barge_lot_mode_a(mass_t, feeder_km, barge_km, eps_road, eps_barge, boxes=0, hub_i_kg=0, hub_p_kg=0):
    """Whole-lot kgCO2e of a feeder-truck + barge delivery with default (average-load) intensities, no trip term."""
    return (Fraction(mass_t) * (Fraction(feeder_km) * Fraction(eps_road) + Fraction(barge_km) * Fraction(eps_barge)) / 1000
            + Fraction(boxes) * (Fraction(hub_i_kg) + Fraction(hub_p_kg)))


def trip_physical_kg(fuel_kg, fuel_wtw_kg_per_kg):
    """Mode B: physical emission of one sailing, fuel x WTW fuel factor."""
    return Fraction(fuel_kg) * Fraction(fuel_wtw_kg_per_kg)


def trip_linear_kg(fixed_kg, marginal_kg_per_teu, teu_on_trip, opened=True):
    """Mode B linear form: F*z + k*sum(t*x). A trip that is not opened emits nothing."""
    return (Fraction(fixed_kg) + Fraction(marginal_kg_per_teu) * Fraction(teu_on_trip)) if opened else Fraction(0)


def allocated_share_kg(trip_total_kg, lot_teu, teu_on_trip):
    """Reporting-only allocation by TEU carried: depends on who else is on the trip, hence NOT a MILP coefficient."""
    return Fraction(trip_total_kg) * Fraction(lot_teu) / Fraction(teu_on_trip)


def test_vectors() -> list[dict]:
    """Abstract arithmetic checks. The inputs are NOT data and must never be fed to F5."""
    v1 = road_lot_kg(10, 100, 100)
    v2_road = road_lot_kg(10, 100, 100, boxes=1, hub_p_kg=5)
    v2_barge = barge_lot_mode_a(10, 10, 100, 100, 20, boxes=1, hub_i_kg=15, hub_p_kg=5)
    v3_total = trip_physical_kg(1000, 4)
    v3_lin = trip_linear_kg(3200, 20, 40)
    return [
        {"id": "TV-ROAD", "label": "SYNTHETIC_TEST_VECTOR", "inputs": "M=10 t, dR=100 km, eT=100 g/t-km, no hub",
         "expected_kgco2e": str(v1)},
        {"id": "TV-ROAD-VS-BARGE-MODE-A", "label": "SYNTHETIC_TEST_VECTOR",
         "inputs": "M=10 t, n=1, dR=100, dF=10, dB=100 km, eT=100, eB=20 g/t-km, hI=15, hP=5 kg/container",
         "expected_road_kgco2e": str(v2_road), "expected_barge_kgco2e": str(v2_barge)},
        {"id": "TV-MODE-B-IDENTITY", "label": "SYNTHETIC_TEST_VECTOR",
         "inputs": "Q=1000 kg fuel, fW=4 kg CO2e/kg, fixed F=3200 kg, marginal k=20 kg/TEU, TEU on trip=40 (10+30)",
         "expected_physical_kgco2e": str(v3_total), "expected_fixed_plus_marginal_kgco2e": str(v3_lin),
         "expected_allocated_lot_10_teu": str(allocated_share_kg(v3_total, 10, 40)),
         "expected_allocated_lot_30_teu": str(allocated_share_kg(v3_total, 30, 40))},
    ]


# ----------------------------------------------------------------------------- rows
def build_rows(reg: list[dict]) -> list[dict]:
    R = {r["evidence_id"]: r for r in reg}
    rows: list[dict] = []

    def add(pid, kind, mode, activity, *, src="", related=(), **kw):
        r = {f: "" for f in FIELDS}
        unknown = set(kw) - set(FIELDS)
        if unknown:
            raise SystemExit(f"unknown field(s) {sorted(unknown)}")
        r.update(parameter_id=pid, row_kind=kind, transport_mode=mode, activity=activity, related_evidence=";".join(related))
        if src:
            e = R.get(src)
            if e is None:
                raise SystemExit(f"{pid}: evidence {src} is not in the register")
            r.update(source_id=src, source_url=e["source_url"], publication_date=e["publication_date"], accessed_at=e["accessed_at"])
        for eid in related:
            if eid not in R:
                raise SystemExit(f"{pid}: related evidence {eid} is not in the register")
        r.update(kw)
        rows.append(r)

    # ---------------------------------------------------------------- ROAD
    t34 = numbers(R["EV20A_GLEC_ROAD_ARTIC_34_40T_CONTAINER"]["original_value"])
    t34b = numbers(R["EV20A_GLEC_ROAD_ARTIC_UP_TO_34T_CONTAINER"]["original_value"])
    uplift = Decimal(1) + Decimal(R["EV20A_GLEC_ASIA_UPLIFT_HEAVY"]["original_value"]) / 100
    road_common = dict(mode="ROAD", fuel="diesel", scope_basis="WTW",
                       methodology="GLEC Framework v3.3 default emission intensity, ISO 14083 transport operation category (tonne-km)",
                       effective_period="GLEC v3.3 (published 2026-10-27); no end date stated")
    add("EM20.ROAD.GLEC33.EUSA.ARTIC_34_40T_CONTAINER.WTW", "SOURCE_FACT", "ROAD", "truck linehaul, loaded container incl. empty running",
        src="EV20A_GLEC_ROAD_ARTIC_34_40T_CONTAINER", vehicle_or_asset="articulated truck 34-40 t GVW, container load (load factor 72%, empty running 30%)",
        fuel="diesel", emission_factor=fmt(t34["WTW"]), unit="g CO2e/t-km", wtt_component=fmt(t34["WTT"]), ttw_component=fmt(t34["TTW"]),
        scope_basis="WTW", methodology=road_common["methodology"],
        boundary="vehicle energy incl. energy provision; includes +5% distance allowance; excludes hubs and infrastructure",
        effective_period=road_common["effective_period"], geographic_basis="Europe and South America (GLEC Table 8)",
        data_status="REAL_VERIFIED", verification_status="PRIMARY_TABLE_VERIFIED; REGION_NOT_VIET_NAM",
        assumptions="Per tonne of cargo moved, loaded leg; return empty running is inside the figure.",
        limitations="Not a Viet Nam value; use only through the Asia uplift rule (see the derived row).",
        tv1_use="REFERENCE_ONLY", approval_status="NOT_APPLICABLE")
    add("EM20.ROAD.GLEC33.EUSA.ARTIC_UP_TO_34T_CONTAINER.WTW", "SOURCE_FACT", "ROAD", "truck linehaul, loaded container incl. empty running",
        src="EV20A_GLEC_ROAD_ARTIC_UP_TO_34T_CONTAINER", vehicle_or_asset="articulated truck up to 34 t GVW, container load (load factor 72%, empty running 30%)",
        fuel="diesel", emission_factor=fmt(t34b["WTW"]), unit="g CO2e/t-km", wtt_component=fmt(t34b["WTT"]), ttw_component=fmt(t34b["TTW"]),
        scope_basis="WTW", methodology=road_common["methodology"],
        boundary="vehicle energy incl. energy provision; includes +5% distance allowance; excludes hubs and infrastructure",
        effective_period=road_common["effective_period"], geographic_basis="Europe and South America (GLEC Table 8)",
        data_status="REAL_VERIFIED", verification_status="PRIMARY_TABLE_VERIFIED; REGION_NOT_VIET_NAM",
        assumptions="Printed WTW 123 differs from WTT+TTW 124 by rounding in the source.",
        limitations="Sensitivity row: the truck class moves the factor by about 22%.", tv1_use="REFERENCE_ONLY", approval_status="NOT_APPLICABLE")
    add("EM20.ROAD.GLEC33.ASIA_UPLIFT_HEAVY", "SOURCE_FACT", "ROAD", "regional uplift for vehicles above 3.5 t GVW",
        src="EV20A_GLEC_ASIA_UPLIFT_HEAVY", related=("EV20A_GLEC_ASIA_REGION",), emission_factor=fmt(uplift), unit="multiplier",
        methodology="GLEC Framework v3.3: regional uplift applied to the Europe/South America values", boundary="road defaults of Table 8 only",
        effective_period=road_common["effective_period"], geographic_basis="Asia except China and India, Africa",
        data_status="REAL_VERIFIED", verification_status="PRIMARY_TEXT_VERIFIED",
        assumptions="22% printed in the source = multiplier 1.22.", limitations="Rests on an NTM extrapolation of ICCT data, not on Viet Nam measurements.",
        tv1_use="METHOD_ONLY", approval_status="PENDING_APPROVAL")
    for tag, key, vals, cls in (("ARTIC_34_40T_CONTAINER", "EV20A_GLEC_ROAD_ARTIC_34_40T_CONTAINER", t34, "34-40 t GVW"),
                                ("ARTIC_UP_TO_34T_CONTAINER", "EV20A_GLEC_ROAD_ARTIC_UP_TO_34T_CONTAINER", t34b, "up to 34 t GVW")):
        main = tag == "ARTIC_34_40T_CONTAINER"
        add(f"EM20.ROAD.ASIA_DERIVED.{tag}.WTW", "DERIVED_ESTIMATE", "ROAD", "truck linehaul, loaded container incl. empty running",
            src=key, related=("EV20A_GLEC_ASIA_UPLIFT_HEAVY", "EV20A_GLEC_ASIA_REGION", "EV20A_GLEC_ROAD_DAF"),
            vehicle_or_asset=f"articulated truck {cls}, container load", fuel="diesel",
            emission_factor=fmt(vals["WTW"] * uplift), unit="g CO2e/t-km", wtt_component=fmt(vals["WTT"] * uplift),
            ttw_component=fmt(vals["TTW"] * uplift), scope_basis="WTW",
            methodology="derived: GLEC Table 8 printed value x GLEC Asia uplift 1.22 (exact decimal product, no other step)",
            boundary="as the source row; apply to the shortest feasible distance, no extra distance factor",
            effective_period=road_common["effective_period"], geographic_basis="Asia except China and India (Viet Nam assumed inside this region)",
            data_status="ESTIMATED", verification_status="DERIVED_FROM_VERIFIED_INPUTS; APPLICABILITY_NOT_ESTABLISHED",
            assumptions=("Viet Nam is read as 'Asia except China and India'; the uplift is applied to the rounded printed values; the truck class is "
                         f"{cls} (no source says which class the container tractors on the Bac Ninh corridor belong to); diesel as in GLEC."),
            limitations=("No Viet Nam fleet, load-factor or empty-running measurement behind it; the rounding of printed values leaves roughly 1% uncertainty. "
                         "The World Bank 2019 figure (TTW CO2 only, all trucks) is the same order of magnitude but is not a validation."),
            tv1_use="CANDIDATE_PENDING_APPROVAL" if main else "REFERENCE_ONLY", approval_status="PENDING_APPROVAL")
    add("EM20.ROAD.GLEC33.DIESEL.FUEL_WTW", "SOURCE_FACT", "ROAD", "fuel-based calculation of a road leg (alternative to the tonne-km default)",
        src="EV20A_GLEC_FUEL_DIESEL_EU", vehicle_or_asset="diesel road vehicle", fuel="diesel", emission_factor="4.19", unit="kg CO2e/kg",
        wtt_component="", ttw_component="3.22", scope_basis="WTW", methodology="GLEC Framework v3.3 fuel emission factor (WTW kg CO2e per kg diesel; density 0.83 kg/l, LHV 42.80 MJ/kg)",
        boundary="fuel production and combustion", effective_period=road_common["effective_period"], geographic_basis="Europe (ifeu, infras and Fraunhofer IML 2025)",
        data_status="REAL_VERIFIED", verification_status="PRIMARY_TABLE_VERIFIED; REGION_NOT_VIET_NAM",
        assumptions="WTT is not printed separately in the register quote; WTW minus TTW is 0.97 kg CO2e/kg.",
        limitations="European diesel; no road-fuel measurement exists for the project's trucks, so this path has no activity data.",
        tv1_use="REFERENCE_ONLY", approval_status="NOT_APPLICABLE")
    add("EM20.ROAD.VN.MONRE.DIESEL.CO2_TTW", "SOURCE_FACT", "ROAD", "national inventory factor, diesel in road transport",
        src="EV20A_MONRE_DIESEL_ROAD_CO2", vehicle_or_asset="road vehicles", fuel="diesel", emission_factor="74100", unit="kg CO2/TJ",
        scope_basis="TTW_CO2_ONLY", methodology="IPCC Tier 1 factor published by MONRE for the Viet Nam GHG inventory",
        boundary="combustion CO2 only; CH4 and N2O are separate rows of the decision", effective_period="decision of 2022-10-10; no end date stated in the row",
        geographic_basis="Viet Nam", data_status="REAL_VERIFIED", verification_status="PRIMARY_TABLE_VERIFIED; HOSTED_COPY_NOT_MONRE_SITE",
        assumptions="Printed '74.100' uses the Vietnamese thousands separator = 74,100.",
        limitations="TTW CO2 only: not WTW and not CO2e, no calorific value in this decision; cannot be used alone for the freight intensity.",
        tv1_use="REFERENCE_ONLY", approval_status="NOT_APPLICABLE")
    add("EM20.ROAD.VN.WB2019.FLEET_AVG.CO2_TTW", "SOURCE_FACT", "ROAD", "modelled Viet Nam average for road freight (cross-check only)",
        src="EV20A_WB_VN_ROAD_143", vehicle_or_asset="all commercial trucks", fuel="diesel", emission_factor="143", unit="g CO2/t-km",
        scope_basis="TTW_CO2_ONLY", methodology="World Bank / A.T. Kearney emission model, carbon burned in diesel, extrapolated to 2017",
        boundary="TTW CO2 of the trucking fleet", effective_period="2017 (extrapolated)", geographic_basis="Viet Nam",
        data_status="REAL_UNVERIFIED", verification_status="SECONDARY_STUDY_ORIGINAL_BYTES_ARCHIVED; MODEL_VALUE_NOT_OBSERVATION",
        assumptions="", limitations=("Not container-specific, TTW CO2 only, model output of 2019 with 2017 basis; do not mix with WTW defaults. "
                                     "Original PDF not redistributed in the repository (reuse licence not verified); URL, access time and SHA-256 are in the register."),
        tv1_use="CROSS_CHECK_ONLY", approval_status="NOT_APPLICABLE")

    # ---------------------------------------------------------------- BARGE
    b110 = numbers(R["EV20A_GLEC_IWW_CONTAINER_110M"]["original_value"])
    b135 = numbers(R["EV20A_GLEC_IWW_CONTAINER_135M"]["original_value"])
    barge_common = dict(methodology="GLEC Framework v3.3 default emission intensity for inland waterways (tonne-km, load factor and empty running combined 75%)",
                        boundary="vessel energy incl. energy provision, averaged on a round-trip basis; excludes hubs; no distance adjustment factor",
                        effective_period=road_common["effective_period"],
                        geographic_basis="proposed as global; data primarily European operational information")
    for tag, key, vals, cls in (("CONTAINER_VESSEL_110M", "EV20A_GLEC_IWW_CONTAINER_110M", b110, "container motor vessel 110 m"),
                                ("CONTAINER_VESSEL_135M", "EV20A_GLEC_IWW_CONTAINER_135M", b135, "container motor vessel 135 m")):
        add(f"EM20.BARGE.GLEC33.{tag}.WTW", "SOURCE_FACT", "BARGE", "barge linehaul, loaded container incl. empty running",
            src=key, related=("EV20A_GLEC_IWW_EUROPEAN_BASIS", "EV20A_GLEC_IWW_ROUND_TRIP", "EV20A_GLEC_IWW_NO_DAF"),
            vehicle_or_asset=cls + " (load factor and empty running combined 75%)", fuel="marine diesel oil (assumed by GLEC)",
            emission_factor=fmt(vals["WTW"]), unit="g CO2e/t-km", wtt_component=fmt(vals["WTT"]), ttw_component=fmt(vals["TTW"]),
            scope_basis="WTW", data_status="REAL_VERIFIED", verification_status="PRIMARY_TABLE_VERIFIED; VESSEL_CLASS_NOT_MAPPED_TO_PROJECT",
            assumptions="Average loading of 75% is embedded: a lightly loaded trip would emit more per tonne than this figure.",
            limitations=("European vessel class; no source states the class, capacity, engine or loading of barges on ICD Tan Cang Que Vo - TC-HICT, "
                         "so the figure is a reference for the order of magnitude and is not a proxy yet."),
            tv1_use="REFERENCE_ONLY", approval_status="PENDING_APPROVAL", **barge_common)
    add("EM20.BARGE.GLEC33.MDO_MGO.FUEL_WTW", "SOURCE_FACT", "BARGE", "fuel-based calculation of a sailing (alternative to the tonne-km default)",
        src="EV20A_GLEC_FUEL_MDO_MGO", related=("EV20A_GLEC_IWW_ENERGY_MDO",), vehicle_or_asset="inland vessel", fuel="marine diesel oil (MDO/MGO default)",
        emission_factor="4.01", unit="kg CO2e/kg", ttw_component="3.26", scope_basis="WTW",
        methodology="GLEC Framework v3.3 marine fuel factor (IMO MEPC 81), LHV 42.7 MJ/kg", boundary="fuel production and combustion",
        effective_period=road_common["effective_period"], geographic_basis="global (IMO)", data_status="REAL_VERIFIED",
        verification_status="PRIMARY_TABLE_VERIFIED", assumptions="Needs the fuel of a sailing in kg; no litre conversion is possible from this row.",
        limitations="No measured fuel per sailing exists for the project (see EM20.BARGE.INPUT.FUEL_PER_SAILING).", tv1_use="REFERENCE_ONLY",
        approval_status="NOT_APPLICABLE")
    add("EM20.BARGE.VN.MONRE.DIESEL.CO2_TTW", "SOURCE_FACT", "BARGE", "national inventory factor, diesel in inland waterway transport",
        src="EV20A_MONRE_DIESEL_IWW_CO2", vehicle_or_asset="inland vessels", fuel="diesel", emission_factor="74100", unit="kg CO2/TJ",
        scope_basis="TTW_CO2_ONLY", methodology="IPCC Tier 1 factor published by MONRE for the Viet Nam GHG inventory",
        boundary="combustion CO2 only; CH4 and N2O are separate rows of the decision", effective_period="decision of 2022-10-10; no end date stated in the row",
        geographic_basis="Viet Nam", data_status="REAL_VERIFIED", verification_status="PRIMARY_TABLE_VERIFIED; HOSTED_COPY_NOT_MONRE_SITE",
        assumptions="Printed '74.100' uses the Vietnamese thousands separator = 74,100.",
        limitations="TTW CO2 only; not WTW, not CO2e, no calorific value; no measured sailing fuel to apply it to.", tv1_use="REFERENCE_ONLY",
        approval_status="NOT_APPLICABLE")
    missing_barge = [
        ("VESSEL_CLASS", "class, size and engine of the barges serving ICD Tan Cang Que Vo - TC-HICT", "needed to choose between the 110 m / 135 m defaults or to demand primary data"),
        ("FUEL_PER_SAILING", "fuel per sailing, round trip, kg of marine diesel", "needed for the trip-fuel path (Mode B); no operator data exist (19/10/2026 decision: no interviews)"),
        ("FIXED_VS_MARGINAL_SPLIT", "split of a sailing's fuel into fixed (opening the trip) and per-TEU marginal parts", "needed for a linear fixed-plus-variable MILP term"),
        ("DISTANCE_ICD_HICT_KM", "waterway distance ICD Tan Cang Que Vo berth - TC-HICT berth", "data/processed/waterway_research.csv row WATERWAY_ICD001_BERTH_PORT001_BERTH has an empty distance and status PENDING_VERIFICATION; the 115 km route figure of DATA-19B is REAL_UNVERIFIED context and is not carried"),
        ("ACTUAL_TEU_PER_SAILING", "TEU actually carried per sailing", "load factor of a real sailing; F5 capacity_teu is a synthetic capacity, not a load"),
    ]
    for key, what, why in missing_barge:
        add(f"EM20.BARGE.INPUT.{key}", "MISSING_INPUT", "BARGE", what, data_status="MISSING", verification_status="NO_SOURCE_FOUND",
            assumptions="", limitations=why, tv1_use="BLOCKED_MISSING", approval_status="NOT_APPLICABLE")

    # ---------------------------------------------------------------- HANDLING
    hub = re.search(r"ambient\s+([0-9.]+)\s*\(sample\s+(\d+)\)", R["EV20A_GLEC_HUB_INTERMODAL_DEFAULT"]["original_value"])
    add("EM20.HANDLING.GLEC33.INTERMODAL_TERMINAL.AMBIENT", "SOURCE_FACT", "HANDLING", "terminal handling of one dry container (one aggregated figure)",
        src="EV20A_GLEC_HUB_INTERMODAL_DEFAULT", related=("EV20A_GLEC_HUB_BOUNDARY", "EV20A_GLEC_HUB_NO_TRANSPORT_ENERGY", "EV20A_GLEC_HUB_DEFAULT_LAST_RESORT"),
        vehicle_or_asset="intermodal terminal, sea and inland ports, ambient", fuel="electricity and fuels of terminal equipment",
        emission_factor=hub.group(1), unit="kg CO2e/container", scope_basis="HUB_TOTAL_AS_PUBLISHED",
        methodology="GLEC Framework v3.3 default for logistics hubs, median of a sample of %s terminals" % hub.group(2),
        boundary="from unloading off the inbound vehicle/vessel to reloading onto the outbound one; vehicle energy of the transport legs is excluded",
        effective_period=road_common["effective_period"], geographic_basis="terminals worldwide (no Viet Nam breakdown)",
        data_status="REAL_VERIFIED", verification_status="PRIMARY_TABLE_VERIFIED; APPLICABILITY_AND_UNIT_NOT_ESTABLISHED",
        assumptions="Applied per container (box) as printed; a lot has n20+n40 boxes. The 21.4 temperature-controlled value is out of scope (dry containers only).",
        limitations=("GLEC says the table is a last resort. 'Per container' is not defined against TEU, one lift versus the whole stay, or WTT inclusion; "
                     "the figure must not be split into lift-on, lift-off or yard moves; ICD Tan Cang Que Vo and TC-HICT are both only 'intermodal terminals'."),
        tv1_use="CANDIDATE_PENDING_APPROVAL", approval_status="PENDING_APPROVAL")
    for key, what, why in (
            ("ICD_TCQV_SPECIFIC", "handling intensity of ICD Tan Cang Que Vo", "no terminal energy or throughput data"),
            ("TC_HICT_SPECIFIC", "handling intensity of TC-HICT", "no terminal energy or throughput data"),
            ("OPERATION_SPLIT", "split of handling into lift-on-barge, lift-off-barge, yard moves", "the only published figure is aggregated; no basis to split, so it is not split"),
            ("CONTAINER_UNIT_DEFINITION", "definition of the 'container' unit of the GLEC hub default (box or TEU)", "decides whether a 40 ft box counts 1 or 2 against 18.2 kg CO2e")):
        add(f"EM20.HANDLING.INPUT.{key}", "MISSING_INPUT", "HANDLING", what, data_status="MISSING", verification_status="NO_SOURCE_FOUND",
            limitations=why, tv1_use="BLOCKED_MISSING", approval_status="NOT_APPLICABLE")

    # ---------------------------------------------------------------- MASS and DISTANCE inputs
    add("EM20.MASS.GLEC33.TEU_TO_T", "SOURCE_FACT", "ALL", "tonnes per TEU when only TEU is known", src="EV20A_GLEC_TEU_TONNES",
        related=("EV20A_GLEC_ROAD_MASS_FROM_TEU", "EV20A_GLEC_IWW_TEU_UNIT"), emission_factor="10", unit="t/TEU",
        methodology="GLEC Framework v3.3 standard conversion (average; 6 t light and 14.5 t heavy cargo are the alternatives)",
        boundary="mass basis (cargo or gross) not stated", effective_period=road_common["effective_period"], geographic_basis="global",
        data_status="REAL_VERIFIED", verification_status="PRIMARY_TEXT_VERIFIED; CONTEXT=HUB_ACTIVITY",
        assumptions="The 10 t/TEU figure belongs to the hub chapter; road and barge chapters only say 'standard conversion factors'.",
        limitations="The F5 gross container weight includes the tare, so it is not the cargo mass that the t-km defaults need.",
        tv1_use="REFERENCE_ONLY", approval_status="PENDING_APPROVAL")
    add("EM20.MASS.INPUT.LOT_NET_CARGO_MASS", "MISSING_INPUT", "ALL", "net cargo mass (tonnes) of each lot", data_status="MISSING",
        verification_status="NO_SOURCE_FOUND", limitations="Lots carry n20/n40 and a synthetic gross container weight, not a cargo mass; supply from the shipment or convert TEU through an approved factor.",
        tv1_use="BLOCKED_MISSING", approval_status="NOT_APPLICABLE")
    add("EM20.DISTANCE.EXISTING.ROAD_KCN_TO_TC_HICT_GATE", "EXISTING_DATA_POINTER", "ROAD", "road distance KCN gate - TC-HICT gate (route ids ROAD_KCNxxx_PORT001_GATE)",
        methodology="existing TV2 routing: OSM graph shortest path", boundary="data/processed/routes.csv distance_km, one value per KCN; not copied here",
        data_status="ESTIMATED", verification_status="UNVERIFIED; truck_access_status UNVERIFIED; routes verification_status PENDING",
        assumptions="GLEC wants the shortest feasible distance (SFD); an OSM shortest path is the nearest available proxy.",
        limitations="Gate versus berth and truck legality are unresolved; a second copy of the numbers would create a second source of truth.", tv1_use="REFERENCE_ONLY",
        approval_status="PENDING_APPROVAL")
    add("EM20.DISTANCE.EXISTING.ROAD_KCN_TO_ICD_GATE", "EXISTING_DATA_POINTER", "ROAD", "road distance KCN gate - ICD gate (route ids ROAD_KCNxxx_ICD001_GATE)",
        methodology="existing TV2 routing: OSM graph shortest path", boundary="data/processed/routes.csv distance_km, one value per KCN; not copied here",
        data_status="ESTIMATED", verification_status="UNVERIFIED; truck_access_status UNVERIFIED; routes verification_status PENDING",
        assumptions="Same as the TC-HICT route.", limitations="Same as the TC-HICT route; ICD001 is the ICD node of the identity-routing data (candidate, pending).",
        tv1_use="REFERENCE_ONLY", approval_status="PENDING_APPROVAL")

    # ---------------------------------------------------------------- METHOD rules
    for pid, mode, activity, src, rel_, text in (
            ("EM20.METHOD.WTW_BASIS", "ALL", "scope basis of every transport chain element", "EV20A_GLEC_WTW_REQUIRED", (), "report WTW (TTW + WTT); never compare a TTW figure with a WTW figure"),
            ("EM20.METHOD.ALLOCATION_MASS_DISTANCE", "ALL", "allocation of a transport operation to a consignment", "EV20A_GLEC_ALLOC_MASS_DISTANCE", ("EV20A_GLEC_ACTIVITY_TKM",), "mass x distance; a TEU count stands in for mass only through a documented conversion"),
            ("EM20.METHOD.ROAD_DISTANCE_SFD", "ROAD", "distance basis of the road defaults", "EV20A_GLEC_ROAD_DAF", (), "road defaults contain +5%: use the shortest feasible distance and add no extra distance factor"),
            ("EM20.METHOD.IWW_NO_DAF", "BARGE", "distance basis of the barge defaults", "EV20A_GLEC_IWW_NO_DAF", (), "waterway distance, no distance adjustment factor"),
            ("EM20.METHOD.IWW_ROUND_TRIP", "BARGE", "direction and current effects", "EV20A_GLEC_IWW_ROUND_TRIP", (), "calculate on a round-trip basis; GLEC gives no numeric water-level or season correction"),
            ("EM20.METHOD.HUB_NO_TRANSPORT_ENERGY", "HANDLING", "hub versus transport boundary", "EV20A_GLEC_HUB_NO_TRANSPORT_ENERGY", ("EV20A_GLEC_HUB_BOUNDARY",), "vehicle/vessel energy belongs to the transport leg and terminal equipment to the hub: legs and hubs add without overlap"),
            ("EM20.METHOD.ANNUAL_AGGREGATION", "ALL", "seasonal effects in operational data", "EV20A_GLEC_ROAD_ANNUAL", (), "seasonal effects are handled by aggregating a calendar year of operational data, not by a seasonal multiplier")):
        add(pid, "METHOD_RULE", mode, activity, src=src, related=rel_, methodology="GLEC Framework v3.3 (implements ISO 14083:2023)",
            unit="rule", data_status="REAL_VERIFIED", verification_status="PRIMARY_TEXT_VERIFIED", assumptions=text,
            limitations="Method rule, not a number.", tv1_use="METHOD_ONLY", approval_status="PENDING_APPROVAL")

    # ---------------------------------------------------------------- T05 seasonal effects
    for key, what in (
            ("DRY_WET_EFFECT", "effect of the dry/wet season on CO2e per TEU or per sailing"),
            ("WATER_LEVEL_EFFECT", "effect of water level on fuel per sailing"),
            ("PAYLOAD_CAPACITY_EFFECT", "effect of draught-limited payload on TEU per sailing and hence on CO2e per TEU"),
            ("FUEL_QUANTITY_EFFECT", "effect of season on fuel quantity per sailing"),
            ("ACTUAL_LOAD_EFFECT", "effect of season on the actual load factor of sailings")):
        add(f"EM20.SEASON.{key}", "NOT_ESTABLISHED", "BARGE", what, src="EV20A_GLEC_ROAD_ANNUAL", related=("EV20A_GLEC_IWW_ROUND_TRIP",),
            data_status="MISSING", verification_status="NOT_ESTABLISHED",
            assumptions="No assumption is made that the flood season raises or lowers CO2e.",
            limitations=("No quantitative source found. GLEC publishes no seasonal multiplier (annual aggregation, round-trip basis). The legal flood/dry dates of DATA-19B "
                         "(season_boundaries.csv in worktree tv2-data19a, uncommitted) are reservoir-operation regimes with no evidenced navigation or fuel effect."),
            tv1_use="BLOCKED_MISSING", approval_status="NOT_APPLICABLE")
    return rows


# ----------------------------------------------------------------------------- boundaries / mapping / contract
BOUNDARY_FIELDS = ["boundary_id", "option", "activity", "proposed_status", "emission_scope", "parameter_ids", "double_count_guard",
                   "f5_target", "approval_status", "note"]


def build_boundaries() -> list[dict]:
    ROAD_F = "EM20.ROAD.ASIA_DERIVED.ARTIC_34_40T_CONTAINER.WTW"
    HUB = "EM20.HANDLING.GLEC33.INTERMODAL_TERMINAL.AMBIENT"
    spec = [
        ("B.ROAD.01", "ROAD", "truck KCN gate -> TC-HICT gate, loaded; empty running inside the default", "INCLUDED", "WTW transport", ROAD_F,
         "empty running is already in the default load factor; add no separate empty-leg term", "model.shipments[].truck_kgco2e",
         "one value per lot, whole lot, once"),
        ("B.ROAD.02", "ROAD", "TC-HICT handling of the truck-delivered container", "INCLUDED_COMMON_TO_BOTH_OPTIONS", "hub", HUB,
         "same convention as B.BARGE.04: counted in both options or in neither", "inside truck_kgco2e if included",
         "constant offset between options; changes E (and so the cap epsilon) but not the ROAD-versus-BARGE ranking"),
        ("B.ROAD.03", "ROAD", "gate queue, idling and waiting time", "EXCLUDED", "not in the default", "", "no link between DATA-19 durations and fuel exists, so no overlap and no value",
         "not represented", "listed so that nobody adds waiting emissions on top of the default"),
        ("B.ROAD.04", "ROAD", "empty container pick-up, depot return and stuffing at the KCN", "PENDING_BOUNDARY", "unknown",
         "", "the BASE cost boundary puts empty/depot inside its assumed cash cost; the emission-side boundary is not stated anywhere found", "not represented", "needs the approved boundary"),
        ("B.BARGE.01", "BARGE", "truck KCN gate -> ICD Tan Cang Que Vo gate, loaded", "INCLUDED", "WTW transport", ROAD_F,
         "same truck intensity as B.ROAD.01 with the (shorter) feeder distance", "model.pairs[].kgco2e", "distance differs per KCN"),
        ("B.BARGE.02", "BARGE", "ICD handling: receive from truck, yard, load onto the barge (one aggregated hub operation)", "INCLUDED", "hub", HUB,
         "GLEC excludes vehicle energy from the hub, so B.BARGE.01/03 do not overlap; the hub figure is not split into sub-operations", "model.pairs[].kgco2e",
         "container-based; unit definition pending"),
        ("B.BARGE.03", "BARGE", "barge ICD -> TC-HICT, round-trip basis, no distance factor", "INCLUDED", "WTW transport",
         "EM20.BARGE.GLEC33.CONTAINER_VESSEL_110M.WTW;EM20.BARGE.GLEC33.CONTAINER_VESSEL_135M.WTW",
         "Mode A (default intensity, average load) or Mode B (fixed + marginal from measured fuel): exactly one per trip, never both",
         "model.pairs[].kgco2e (Mode A); trip-level term NOT representable (Mode B)", "barge distance ICD-HICT is MISSING"),
        ("B.BARGE.04", "BARGE", "TC-HICT handling of the barge-delivered container", "INCLUDED_COMMON_TO_BOTH_OPTIONS", "hub", HUB,
         "identical convention to B.ROAD.02", "model.pairs[].kgco2e", "equal to B.ROAD.02 unless operator data show otherwise"),
        ("B.BARGE.05", "BARGE", "fixed emission of opening a trip (Mode B only)", "PENDING_BOUNDARY", "WTW transport", "EM20.BARGE.INPUT.FIXED_VS_MARGINAL_SPLIT",
         "if present it replaces, not adds to, the barge part of pairs[].kgco2e for that trip", "none: the F5 trip object has no emission field",
         "needs a schema extension decided by TV1/TV5"),
        ("B.BARGE.06", "BARGE", "waiting at anchor or berth, locks, tug assistance", "EXCLUDED_UNLESS_IN_MEASURED_FUEL", "unknown", "",
         "inside Mode B fuel if the operator's fuel record covers it; outside the Mode A default", "not represented", "no measurement"),
        ("B.BARGE.07", "BARGE", "empty barge repositioning", "EMBEDDED", "WTW transport", "EM20.BARGE.GLEC33.CONTAINER_VESSEL_110M.WTW",
         "inside the 75% combined load factor and empty running (Mode A); inside a round-trip fuel record (Mode B)", "model.pairs[].kgco2e", "no separate term"),
        ("B.BARGE.08", "BARGE", "trip not opened (z_j = 0)", "ZERO_EMISSION", "none", "", "F5 forces x_lj <= z_j, so a closed trip carries no pair and no fixed term",
         "no variable", "a closed trip contributes exactly 0 to E; this is not a missing value"),
        ("B.COMMON.01", "ROAD;BARGE", "reefer, bulk, other cargo", "OUT_OF_SCOPE", "n/a", "", "AGENTS.md section 1: dry 20/40 ft containers only", "n/a",
         "the 21.4 kg CO2e temperature-controlled hub value is not used"),
        ("B.COMMON.02", "ROAD;BARGE", "ocean leg and anything after the TC-HICT berth", "EXCLUDED_COMMON_TO_BOTH_OPTIONS", "n/a", "",
         "identical for both options, so it cancels", "n/a", "system boundary ends at TC-HICT"),
    ]
    out = []
    for s in spec:
        if len(s) != 9:
            raise SystemExit(f"boundary spec {s[0]}: expected 9 items, got {len(s)}")
        out.append(dict(zip(BOUNDARY_FIELDS, (*s[:8], "PENDING_APPROVAL", s[8]))))
    return out


MAPPING_FIELDS = ["f5_path", "f5_type", "unit_in_f5", "tv2_quantity", "formula", "representable_now", "blocking_parameters", "rounding", "backend_landing", "note"]


def build_mapping() -> list[dict]:
    rounding = ("PENDING_APPROVAL (TV1): proposal only = compute the whole-lot value exactly and round once (half up); "
                "not applied. A supplied 0 is a valid F5 value; MISSING is never sent as 0")
    whole_lot = ("WHOLE-LOT value: F5 uses it as given and multiplies it by nothing (not by containers, not by TEU); "
                 "the per-container cost multiplier does not apply to CO2e")
    rows = [
        ("model.shipments[].truck_kgco2e", "integer", "kgCO2e whole lot", "E_R[l]", "road_lot", "YES (value form)",
         "EM20.MASS.INPUT.LOT_NET_CARGO_MASS; verified road distance; truck-class approval", rounding,
         "PhanBo.co2eKg (Decimal 18,3) when the lot goes by road",
         whole_lot + ". BASE_CONTROL synthetic: 120 kg per 20 ft and 180 kg per 40 ft container is only how that synthetic set was built "
         "(a 2-container lot holds 240 or 360); untouched"),
        ("model.pairs[].kgco2e", "integer", "kgCO2e whole lot", "E_B[l,j] Mode A", "barge_lot_mode_a", "YES (Mode A only)",
         "EM20.BARGE.INPUT.VESSEL_CLASS; EM20.BARGE.INPUT.DISTANCE_ICD_HICT_KM; handling unit definition", rounding,
         "PhanBo.co2eKg (Decimal 18,3) when the lot goes on trip j",
         whole_lot + ". BASE_CONTROL synthetic: 60 kg per 20 ft and 90 kg per 40 ft container is only how that synthetic set was built; untouched. "
         "Includes feeder road leg + barge leg + both hub operations; no trip term"),
        ("model.trips[].(no emission field)", "absent", "kgCO2e per opened trip", "F_j (fixed emission of opening trip j)", "trip_linear", "NO",
         "F5 trip object has only id, icd, terminal, departure_at, arrival_at, capacity_teu, fixed_vnd, chartered", "n/a",
         "no landing field in KeHoach or PhanBo", "Mode B; needs an F5/Backend schema extension decided by TV1/TV5; TV2 does not edit F5. Until then a closed trip is exactly 0"),
        ("model.emission_cap_kgco2e", "integer", "kgCO2e (legacy payload cap)", "legacy cap (not epsilon in HTTP v2)", "policy", "LEGACY",
         "TV1/TV5 decision; not a TV2 factor", "integer",
         "HTTP v1: mapped from KeHoach.emissionLimitKg (Decimal 18,3). HTTP v2: not stored from this field",
         "Required by f5-offline.1. HTTP v1 applies it as R7. HTTP v2 never applies it and never reads epsilon from it "
         "(balanced: objective_params.epsilon_kgco2e; cheapest/green: no emission cap). BASE 3024 = ceil(80% of the 3780 kgCO2e "
         "all-road synthetic total) stays unchanged; a stress constraint, not a carbon target"),
        ("http.v2.request.objective_params.epsilon_kgco2e", "integer", "kgCO2e (policy)", "epsilon (balanced only)", "policy", "POLICY",
         "TV1/TV5 decision; not a TV2 factor; no default", "integer", "KeHoach.emissionLimitKg (balanced only; null for cheapest/green)",
         "planning-optimizer-http.v2 is frozen for review and not implemented; E <= epsilon is the only emission constraint of v2"),
        ("http.v1.response.assignments[].co2e_kg", "string (exact number)", "kgCO2e whole lot", "chosen coefficient of the lot", "echo", "OUTPUT", "", "n/a",
         "PhanBo.co2eKg", "per-assignment only: no per-trip or per-TEU output field"),
        ("http.v1.response.metrics.total_co2e_kg", "string (exact number)", "kgCO2e", "E", "plan_total", "OUTPUT", "", "n/a",
         "KeHoach.totalCo2eKg (Decimal 18,3)", "v1 name; kgCO2e per TEU is a derived report, not an F5 field"),
        ("http.v2.response.assignments[].co2e_kg", "string (exact number)", "kgCO2e whole lot", "chosen coefficient of the lot", "echo", "OUTPUT", "", "n/a",
         "PhanBo.co2eKg", "same meaning as v1; v2 not implemented"),
        ("http.v2.response.total_kgco2e", "string (exact number)", "kgCO2e", "E", "plan_total", "OUTPUT", "", "n/a",
         "KeHoach.totalCo2eKg (Decimal 18,3)", "v2 name replacing metrics.total_co2e_kg; null when there is no OPTIMAL plan; v2 not implemented"),
        ("http.v2.response.emission_summary", "object", "kgCO2e, TEU, lots", "road/barge split of E (Mode A)", "report", "OUTPUT", "", "n/a",
         "KeHoach.outputSnapshot (Json)",
         "road_kgco2e, barge_kgco2e, road_teu, barge_teu, road_lots, barge_lots, kgco2e_per_teu (derived report), zero_truck_kgco2e_shipments, "
         "zero_pair_kgco2e, provenance, zero_rule_status; no typed column; v2 not implemented"),
    ]
    return [dict(zip(MAPPING_FIELDS, r)) for r in rows]


def build_contract(rows: list[dict], reg: list[dict]) -> dict:
    missing = [r["parameter_id"] for r in rows if r["data_status"] == "MISSING"]
    candidates = [r["parameter_id"] for r in rows if r["tv1_use"] == "CANDIDATE_PENDING_APPROVAL"]
    return {
        "contract_id": "bargelink-emissions-data.proposal-1",
        "status": "PROPOSED_PENDING_TV1_TV5_APPROVAL",
        "approved": False,
        "task": "TV2-DATA-20A",
        "created_on": "2026-12-08",
        "units": {"emission": "kgCO2e", "intensity_transport": "g CO2e/t-km (WTW)", "intensity_hub": "kg CO2e/container",
                  "lot_values": "kgCO2e for the whole lot, integer in F5", "conversion": "kgCO2e = tonnes x km x (g CO2e/t-km) / 1000"},
        "method_basis": {"framework": "GLEC Framework v3.3 (Smart Freight Centre, published 2026-10-27)", "standard": "ISO 14083:2023 (as incorporated by GLEC; standard text not independently read)",
                         "scope_basis": "WTW", "project_documents_cite": "GLEC v3.0 / ISO 14083 (AGENTS.md section 4, README, docs/model/milp-spec.md)",
                         "version_decision": "PENDING_APPROVAL"},
        "symbols": {"l": "lot", "j": "trip", "n_l": "boxes = n20 + n40", "t_l": "TEU = n20 + 2*n40", "M_l": "net cargo mass, tonnes",
                    "dR_l": "road km KCN_l -> TC-HICT (shortest feasible distance)", "dF_l": "road km KCN_l -> ICD", "dB_j": "barge km ICD -> TC-HICT",
                    "eT": "road intensity g CO2e/t-km WTW", "eB": "barge intensity g CO2e/t-km WTW", "hI": "ICD handling kg CO2e/container",
                    "hP": "TC-HICT handling kg CO2e/container", "Q_j": "fuel of sailing j, kg", "fW": "WTW kg CO2e per kg fuel"},
        "formulas": {
            "road_lot": "E_R[l] = M_l*dR_l*eT/1000 + n_l*hP",
            "barge_lot_mode_a": "E_B[l,j] = M_l*(dF_l*eT + dB_j*eB)/1000 + n_l*(hI + hP)",
            "trip_physical_mode_b": "E_trip[j] = Q_j*fW",
            "trip_linear_mode_b": "E_trip[j] = F_j*z_j + k_j*sum_l(t_l*x_lj), with Q_j*fW = F_j + k_j*T_j at the load T_j that was measured",
            "allocated_share_reporting_only": "alloc[l,j] = E_trip[j]*t_l/T_j  (T_j = sum_l t_l*x_lj): depends on the other lots, so it is NOT a MILP coefficient",
            "plan_total": "E = sum_l E_R[l]*y_l + sum_{l,j} E_B[l,j]*x_lj + sum_j F_j*z_j   (last term in Mode B only)",
            "road_alternative_total": "E_ROAD = sum_l E_R[l]",
            "barge_alternative_total": "E_BARGE = sum_l E_B[l,j(l)] + sum_{opened j} F_j (Mode B)",
            "barge_beats_road": "E_B[l,j] < E_R[l]  <=>  M_l*((dF_l - dR_l)*eT + dB_j*eB)/1000 + n_l*hI < 0   (hP is common and cancels)",
        },
        "milp_linearity": ("E_R, E_B and F_j are constants once the inputs are fixed, so E is linear in y, x, z and R7 (E <= epsilon) and a min-E objective stay linear. "
                           "The TEU-allocated share is not a constant and must not be used as a coefficient."),
        "modes": {
            "MODE_A_DEFAULT_INTENSITY": "pairs[].kgco2e = E_B[l,j]; the 75% average load is embedded; the trip is treated as already running; no trip term; usable in F5 today once the inputs exist",
            "MODE_B_TRIP_FUEL": "needs measured fuel and a fixed/marginal split plus a trip-level emission field that F5 does not have; blocked by data and by schema",
            "rule": "each trip uses exactly one mode; Mode B's F_j and marginal k_j replace the barge part of E_B, never add to it",
        },
        "four_quantities": {
            "1_physical_total_of_a_trip": "E_trip[j] = Q_j*fW (needs measured fuel)",
            "2_allocated_per_TEU": "E_trip[j]/T_j for reporting, or the default intensity x mass x distance in Mode A",
            "3_incremental_when_opening_a_trip": "F_j (+ k_j per TEU) for a chartered or newly opened trip",
            "4_trip_already_running": "only the marginal part counts for the decision; the sunk fixed part is reported in the physical total, not added to the decision objective",
            "no_double_count": "never add (1) and (2), nor (2) and (3), for the same trip",
        },
        "closed_trip": "z_j = 0 forces x_lj = 0 (R: x_lj <= z_j), so the trip contributes exactly 0; this is a computed zero, not missing data",
        "integer_rounding": {"status": "PENDING_APPROVAL_TV1",
                             "proposal": "compute the whole-lot value exactly, round once (half up) to integer kgCO2e; never round per container or per leg before summing; a rounded 0 is BLOCKED_BY_DATA, not supplied",
                             "until_approved": "not applied: F5 accepts a supplied 0 as a valid value, nothing is blocked for being 0, and MISSING is never replaced by 0"},
        "same_boundary_comparison": ("system boundary = KCN gate to TC-HICT for both options; options differ only in the legs and hubs of their own route "
                                     "(ROAD: one linehaul; BARGE: feeder leg + ICD hub + barge leg); the TC-HICT hub and everything after it is common and is included in both or neither"),
        "existing_synthetic_inventory": {
            "status": "SYNTHETIC_APPROVED_RESEARCH_ONLY (BASE_CONTROL, decision USER_TV1_TV2_BASE_RESEARCH_SIGNOFF_20261124); no measured or GLEC claim; not touched here",
            "values": SYNTHETIC_BASE,
            "note": "BASE has no distance, mass or hub term and no trip-level term; the barge/truck ratio of 0.5 is a design choice, not a result"},
        "candidate_parameters": candidates,
        "missing_parameters": missing,
        "pending_approvals": [
            "GLEC version to pin (v3.3 is current; project documents cite v3.0, earlier DATA notes v3.2)",
            "reading of Viet Nam as 'Asia except China and India' (uplift 1.22) and the truck class (34-40 t vs up to 34 t GVW)",
            "barge proxy class (110 m vs 135 m) or a requirement for primary data",
            "unit of the hub default (box or TEU), use of one aggregated figure for both ICD and TC-HICT, WTT inclusion",
            "mass basis (cargo net mass versus F5 gross weight) and the TEU-to-tonne conversion",
            "system boundary: the proposal (de cuong) section 6.4 was not found in the repository or on disk, so every boundary row is a proposal",
            "Mode A versus Mode B per trip, and an F5/Backend extension for a trip-level emission term (TV1/TV5)",
            "integer rounding and zero-value rule",
            "definition of the Green objective, delta and epsilon (TV1, not TV2)",
            "distance basis: OSM shortest path (unverified truck access) versus shortest feasible distance"],
        "test_vectors": test_vectors(),
        "not_done": ["no factor created", "no solver, F5, Backend, Frontend, BASE, DATA-13 or DATA-19 edit", "no dataset activated or approved"],
    }


# ----------------------------------------------------------------------------- render
def render_csv(rows: list[dict], fields: list[str]) -> bytes:
    buf = io.StringIO(newline="")
    w = csv.DictWriter(buf, fieldnames=fields, lineterminator="\n")
    w.writeheader()
    w.writerows(rows)
    return buf.getvalue().encode("utf-8")


def existing_inventory() -> dict:
    base = json.loads((BASE_RUN / "f5_input.json").read_text(encoding="utf-8"))
    m = base["model"]
    return {
        "base_scenario": base["scenario_id"], "base_data_status": base["data_status"],
        "lots": len(m["shipments"]), "trips": len(m["trips"]), "pairs": len(m["pairs"]),
        "all_road_total_kgco2e": sum(s["truck_kgco2e"] for s in m["shipments"]),
        "total_teu": sum(s["n20"] + 2 * s["n40"] for s in m["shipments"]),
        "emission_cap_kgco2e": m["emission_cap_kgco2e"],
        "trip_level_emission_fields": [k for k in m["trips"][0] if "co2" in k.lower() or "emission" in k.lower()],
        "source_registry_emission_rows": sum(1 for r in read_csv(SOURCE_REGISTRY) if re.search(r"co2|emission|glec", " ".join(r.values()), re.I)),
    }


def render_manifest(rows, reg, outputs: dict[Path, bytes]) -> bytes:
    inputs = [REGISTER, *GUARDED_INPUTS,
              *sorted(p for p in EVIDENCE_DIR.rglob("*") if p.is_file() and rel(p) not in LOCAL_ONLY_EVIDENCE)]
    by_id = {r["evidence_id"]: r for r in reg}
    local_only = {f: {**m, "use_decision": by_id[m["evidence_id"]]["use_decision"],
                      "data_status": by_id[m["evidence_id"]]["data_status"]} for f, m in LOCAL_ONLY_META.items()}
    counts: dict[str, dict[str, int]] = {"data_status": {}, "row_kind": {}, "tv1_use": {}}
    for r in rows:
        for k in counts:
            counts[k][r[k]] = counts[k].get(r[k], 0) + 1
    rc: dict[str, dict[str, int]] = {"data_status": {}, "use_decision": {}}
    for r in reg:
        for k in rc:
            rc[k][r[k]] = rc[k].get(r[k], 0) + 1
    manifest = {
        "package_id": "EMISSION_FACTORS_V1", "task": "TV2-DATA-20A", "created_on": "2026-12-08",
        "package_status": "CANDIDATE_PENDING_REVIEW", "approved": False, "activated_on_backend": False, "logistics_ready": False,
        "claims": ("Method, quoted published defaults, two arithmetic derivations and a list of missing inputs. No emission factor of this project is verified: "
                   "every number is a quotation of an archived primary source or a derivation of two such quotations; none is a measurement of the ICD-HICT service. "
                   "BASE_CONTROL synthetic coefficients, DATA-13 baselines and DATA-19 files are untouched."),
        "method_basis": "GLEC Framework v3.3 (2026-10-27) implementing ISO 14083:2023",
        "evidence_register": {"file": rel(REGISTER), "rows": len(reg), "counts": rc,
                              "real_verified_scope": "published values and rules read from archived primary text/tables; they say what the sources state, not what the project's trucks or barges emit"},
        "row_counts": {"rows": len(rows), **counts},
        "existing_data": existing_inventory(),
        "inputs_sha256": {rel(p): sha256_file(p) for p in sorted(set(inputs))},
        "local_only_evidence": {
            "note": ("Archived by the author but not redistributed in the repository (reuse licence not verified). Not part of inputs_sha256; "
                     "SHA-256 pinned here (and in evidence_register.csv where the register has a hash column) and re-verified by the "
                     "builder where the files are present. Absent files are LOCAL_ONLY_ABSENT: accepted, not verified on that checkout."),
            "real_verified_rows_relying_on_local_only": sorted(LOCAL_ONLY_VERIFIED_ROWS),
            "files": dict(sorted(local_only.items())),
        },
        "outputs_sha256": {rel(p): hashlib.sha256(b).hexdigest() for p, b in outputs.items()},
        "pending_decisions": build_contract(rows, reg)["pending_approvals"],
    }
    return (json.dumps(manifest, ensure_ascii=False, indent=2) + "\n").encode("utf-8")


def build_outputs() -> tuple[dict[Path, bytes], list[dict], list[dict]]:
    reg = load_register()
    rows = build_rows(reg)
    outputs = {
        OUT_PARAMS: render_csv(rows, FIELDS),
        OUT_BOUNDARIES: render_csv(build_boundaries(), BOUNDARY_FIELDS),
        OUT_MAPPING: render_csv(build_mapping(), MAPPING_FIELDS),
        OUT_CONTRACT: (json.dumps(build_contract(rows, reg), ensure_ascii=False, indent=2) + "\n").encode("utf-8"),
    }
    outputs[OUT_MANIFEST] = render_manifest(rows, reg, outputs)
    return outputs, rows, reg


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--check", action="store_true", help="recompute in memory and compare bytes; write nothing")
    ap.add_argument("--force", action="store_true", help="overwrite outputs that differ")
    args = ap.parse_args(argv)
    outputs, rows, _ = build_outputs()
    bad = [p for p, data in outputs.items() if p.exists() and p.read_bytes() != data]
    if args.check:
        missing = [p for p in outputs if not p.exists()]
        for p in missing:
            print(f"MISSING {rel(p)}")
        for p in bad:
            print(f"DIFFERS {rel(p)}")
        lo = local_only_status(ROOT)
        absent = sorted({LOCAL_ONLY_META[f]["evidence_id"] for f, st in lo.items() if st == "LOCAL_ONLY_ABSENT"})
        print("LOCAL_ONLY", {st: sum(1 for v in lo.values() if v == st) for st in sorted(set(lo.values()))},
              "REAL_VERIFIED_LOCAL_ONLY_NOT_VERIFIED_HERE=" + ",".join(sorted(set(absent) & set(LOCAL_ONLY_VERIFIED_ROWS))))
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
