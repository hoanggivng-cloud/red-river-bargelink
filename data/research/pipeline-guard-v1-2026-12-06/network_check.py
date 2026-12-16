"""Nodes/routes consistency and road-access summary (check-data B4/B9 + DATA-18 road access). Read-only, stdlib only.

It reads existing files only; it never computes a route, never changes a status and never fills a coordinate.

Nodes / routes
  - data/processed/nodes.csv is the VERIFIED allowlist (data/routes_schema.md). Empty allowlist while routes exist
    -> B4 = FAIL_BLOCKED_BY_DATA (no node is verified; not fixed by substituting candidates).
  - Foreign keys of data/processed/routes.csv against data/processed/nodes_candidates.csv (the documented FK target).
  - Coordinates inside the Bac Ninh - Hai Phong box (lat 20.6-21.4, lon 105.8-107.1) for candidates and for the
    research-approved points of identity-routing-v1 (AGENTS.md decisions of 22/11/2026).
  - Candidate rows without source_url/accessed_at (WARN).
  - Coordinate drift between processed candidates and identity-routing-v1 points (reported, not corrected).
  - distance_km numeric and > 0, unit km.

Road access (16 routes x 2 container profiles) from road-access-v1-2026-11-23, mapped to this report's labels:
  VERIFIED     never assigned: operational_status is NEEDS_VERIFICATION for every row (no signage/legal check).
  RESTRICTED   the evaluated path holds a certain prohibition (OSM_RESTRICTED / blocked edges) or restrictions that
               could not be resolved (UNDETERMINED_RESTRICTIONS, e.g. maxweight vs unknown gross).
  UNVERIFIED   a candidate path with no stored OSM restriction found; still not a container-admissible route.
  UNROUTABLE   routing_status UNROUTABLE (no path under the graph/filter/turn rules).
Raw shortest path and the blocked-edge-excluded candidate are classified separately.

Usage: python network_check.py [--root DIR] [--json FILE]    exit 0 = no FAIL, 1 = FAIL, 2 = only BLOCKED_BY_DATA
"""
from __future__ import annotations

import argparse
import csv
import json
import math
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
BBOX = (20.6, 21.4, 105.8, 107.1)
PROCESSED = "data/processed"
IDENTITY = "data/research/identity-routing-v1-2026-11-22"
ACCESS = "data/research/road-access-v1-2026-11-23"
EXPECTED_NODES = {f"KCN00{i}" for i in range(1, 9)} | {"ICD001_GATE", "ICD001_BERTH", "PORT001_GATE", "PORT001_BERTH"}


def default_root() -> Path:
    return next(p for p in HERE.parents if (p / "data").is_dir() and (p / "AGENTS.md").exists())


def read_csv(path: Path) -> list[dict]:
    with path.open(encoding="utf-8-sig", newline="") as fh:
        return list(csv.DictReader(fh))


def in_bbox(lat: str, lon: str) -> bool:
    try:
        la, lo = float(lat), float(lon)
    except ValueError:
        return False
    return BBOX[0] <= la <= BBOX[1] and BBOX[2] <= lo <= BBOX[3]


def metres(a: dict, b: dict) -> float:
    """Great-circle distance used ONLY to report coordinate drift between two records of one node."""
    la1, lo1, la2, lo2 = map(math.radians, (float(a["latitude"]), float(a["longitude"]), float(b["latitude"]), float(b["longitude"])))
    h = math.sin((la2 - la1) / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin((lo2 - lo1) / 2) ** 2
    return 2 * 6371008.8 * math.asin(math.sqrt(h))


def classify(row: dict, kind: str) -> str:
    if kind == "raw":
        c = row["osm_path_classification"]
        if c in ("OSM_RESTRICTED", "NEEDS_VERIFICATION") or int(row["blocked_edge_count"] or 0) or int(row["unknown_edge_count"] or 0):
            return "RESTRICTED"
        return "UNVERIFIED"
    if row["routing_status"] == "UNROUTABLE":
        return "UNROUTABLE"
    if row["candidate_admissibility"] == "UNDETERMINED_RESTRICTIONS" or int(row["blocked_edge_count"] or 0):
        return "RESTRICTED"
    return "UNVERIFIED"


def run(root: Path) -> dict:
    root = root.resolve()
    fails, blocked, warns = [], [], []
    nodes = read_csv(root / PROCESSED / "nodes.csv")
    cands = read_csv(root / PROCESSED / "nodes_candidates.csv")
    routes = read_csv(root / PROCESSED / "routes.csv")
    ident = read_csv(root / IDENTITY / "nodes.csv")
    if not nodes and routes:
        blocked.append(f"B4: {PROCESSED}/nodes.csv (VERIFIED allowlist) is empty while routes.csv has {len(routes)} routes; no node is verified")
    allow = {n["node_id"] for n in nodes}
    for r in routes:
        for end in ("origin_id", "dest_id"):
            if nodes and r[end] not in allow:
                fails.append(f"B4: {r['route_id']} {end}={r[end]} not in nodes.csv")
    cand_ids = {n["node_id"] for n in cands}
    for r in routes:
        for end in ("origin_id", "dest_id"):
            if r[end] not in cand_ids:
                fails.append(f"FK: {r['route_id']} {end}={r[end]} not in nodes_candidates.csv")
        try:
            if not float(r["distance_km"]) > 0:
                fails.append(f"UNIT: {r['route_id']} distance_km not > 0")
        except ValueError:
            fails.append(f"UNIT: {r['route_id']} distance_km not numeric")
        if r["truck_access_status"] == "VERIFIED" or r["verification_status"] == "VERIFIED":
            fails.append(f"ACCESS: {r['route_id']} claims VERIFIED without a verified node/access record")
    for label, rows in (("nodes_candidates", cands), ("identity-routing nodes", ident)):
        if {n["node_id"] for n in rows} != EXPECTED_NODES:
            fails.append(f"NODES: {label} ids differ from the 12 expected ids")
        for n in rows:
            if not in_bbox(n["latitude"], n["longitude"]):
                fails.append(f"B9: {label} {n['node_id']} outside the Bac Ninh - Hai Phong box")
            if n.get("verification_status") == "VERIFIED":
                fails.append(f"NODES: {label} {n['node_id']} marked VERIFIED")
    no_src = [n["node_id"] for n in cands if not n.get("source_url") or not n.get("accessed_at")]
    if no_src:
        warns.append(f"SOURCE: nodes_candidates rows without source_url/accessed_at (coordinates not source-traceable): {no_src}")
    by_id = {n["node_id"]: n for n in ident}
    drift = {n["node_id"]: round(metres(n, by_id[n["node_id"]]), 1) for n in cands if n["node_id"] in by_id}
    moved = {k: v for k, v in drift.items() if v > 1.0}
    if moved:
        warns.append(f"DRIFT: processed nodes_candidates differ from identity-routing-v1 research points (m): {moved}")

    access = read_csv(root / ACCESS / "route_access.csv")
    alt = {(r["route_id"], r["profile_id"]): r for r in read_csv(root / ACCESS / "alternative_routes.csv")}
    table = []
    for r in access:
        a = alt.get((r["route_id"], r["profile_id"]))
        if a is None:
            fails.append(f"ACCESS: no alternative/candidate row for {r['route_id']} {r['profile_id']}")
            continue
        if r["operational_status"] != "NEEDS_VERIFICATION" or a["operational_status"] != "NEEDS_VERIFICATION":
            fails.append(f"ACCESS: {r['route_id']} {r['profile_id']} operational_status is not NEEDS_VERIFICATION")
        if r["logistics_ready"] != "false" or a["logistics_ready"] != "false":
            fails.append(f"ACCESS: {r['route_id']} {r['profile_id']} logistics_ready is not false")
        if int(a["blocked_edge_count"] or 0) and a["candidate_admissibility"] != "UNDETERMINED_RESTRICTIONS":
            fails.append(f"ACCESS: {r['route_id']} candidate keeps blocked edges but is not flagged")
        table.append({
            "route_id": r["route_id"], "profile_id": r["profile_id"],
            "raw_distance_km": r["original_distance_km"], "raw_osm_classification": r["osm_path_classification"],
            "raw_label": classify(r, "raw"),
            "candidate_distance_km": a["alternative_distance_km"], "candidate_routing_status": a["routing_status"],
            "candidate_admissibility": a["candidate_admissibility"], "candidate_label": classify(a, "candidate"),
            "verified": False,
        })
    labels = {}
    for t in table:
        for k in ("raw_label", "candidate_label"):
            labels.setdefault(k, {}).setdefault(t[k], 0)
            labels[k][t[k]] += 1
    if len({t["route_id"] for t in table}) != 16:
        fails.append(f"ACCESS: expected 16 routes, got {len({t['route_id'] for t in table})}")
    result = "FAIL" if fails else ("BLOCKED_BY_DATA" if blocked else "PASS")
    return {"result": result, "fails": fails, "blocked_by_data": blocked, "warnings": warns,
            "coordinate_drift_m": drift, "access_label_counts": labels, "access": table}


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--root", type=Path, default=None)
    ap.add_argument("--json", type=Path, default=None)
    args = ap.parse_args(argv)
    rep = run(args.root or default_root())
    print("NETWORK CHECK", rep["result"])
    for k in ("fails", "blocked_by_data", "warnings"):
        for line in rep[k]:
            print(k.upper(), line)
    print("ACCESS LABELS", json.dumps(rep["access_label_counts"]))
    seen = set()
    for t in rep["access"]:
        if t["route_id"] in seen:
            continue
        seen.add(t["route_id"])
        print(f"  {t['route_id']:28} raw={t['raw_label']:10} ({t['raw_osm_classification']}) "
              f"candidate={t['candidate_label']:10} ({t['candidate_admissibility'][:40]})")
    if args.json:
        args.json.write_text(json.dumps(rep, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return 1 if rep["result"] == "FAIL" else (2 if rep["result"] == "BLOCKED_BY_DATA" else 0)


if __name__ == "__main__":
    sys.exit(main())
