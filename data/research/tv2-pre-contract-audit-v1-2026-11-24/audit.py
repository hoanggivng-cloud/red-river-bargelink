"""Read-only source audit; writes exclusively to this new audit directory."""

import csv
import hashlib
import io
import json
import subprocess
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
OUT = Path(__file__).resolve().parent
CHECK = "--check" in sys.argv
ROAD = ROOT / "data/research/road-access-v1-2026-11-23"
sys.path.insert(0, str(ROOT / "data/road_routing"))
import road_access as ra


def digest(data):
    return hashlib.sha256(data).hexdigest()


def save(name, body):
    if CHECK:
        if (OUT / name).read_bytes() != body:
            raise ValueError("Audit artifact differs: " + name)
    else:
        (OUT / name).write_bytes(body)


def write(name, value):
    save(
        name,
        (
            json.dumps(value, indent=2, ensure_ascii=False, sort_keys=True) + "\n"
        ).encode(),
    )


def table(name, rows):
    text = io.StringIO(newline="")
    writer = csv.DictWriter(text, fieldnames=list(rows[0]), lineterminator="\n")
    writer.writeheader()
    writer.writerows(rows)
    save(name, text.getvalue().encode("utf-8"))


def main():
    drift = ra.read_json(ROAD / "historical_hash_drift.json")
    pre_road = ra.read_json(ROAD / "protected_inputs.json")
    records = []
    for item in drift:
        path = ROOT / item["file"]
        body = path.read_bytes()
        head = subprocess.check_output(
            ["git", "show", "6a98e5e:" + item["file"]], cwd=ROOT
        )
        normalized = body.replace(b"\r\n", b"\n")
        records.append(
            {
                **item,
                "current_sha256": digest(body),
                "matches_pre_road_snapshot": digest(body) == pre_road[item["file"]],
                "matches_committed_blob": body == head,
                "head_sha256": digest(head),
                "crlf_recovery_matches_expected": digest(
                    normalized.replace(b"\n", b"\r\n")
                )
                == item["historical_sha256"],
                "utf8_bom": body.startswith(b"\xef\xbb\xbf"),
                "lf_count": body.count(b"\n"),
                "crlf_count": body.count(b"\r\n"),
                "assessment": "PROVEN_EOL_ONLY"
                if item["classification"] == "CHECKOUT_EOL_ONLY"
                else "PREEXISTING_BYTE_MISMATCH_CAUSE_UNPROVEN",
            }
        )
    table("provenance_38.csv", records)
    relations = ra.read_json(ROAD / "evidence/pbf-turn-relations.json")["relations"]
    _, unsupported = ra.turn_index(relations)
    unsupported = set(unsupported)
    structural = []
    for relation in relations:
        if relation["relation_id"] not in unsupported:
            continue
        members = relation["members"]
        via_ways = [
            m["ref"] for m in members if m["role"] == "via" and m["type"] == "w"
        ]
        via_nodes = [
            m["ref"] for m in members if m["role"] == "via" and m["type"] == "n"
        ]
        froms = [m["ref"] for m in members if m["role"] == "from" and m["type"] == "w"]
        tos = [m["ref"] for m in members if m["role"] == "to" and m["type"] == "w"]
        category = (
            "VIA_WAY_REQUIRES_ORDERED_MULTI_EDGE_STATE"
            if via_ways
            else "MULTIPLE_FROM_OR_TO_REQUIRES_SET_SEMANTICS"
            if len(froms) > 1 or len(tos) > 1
            else "MISSING_OR_NONSTANDARD_MEMBERS"
        )
        structural.append(
            {
                "relation_id": relation["relation_id"],
                "category": category,
                "restriction": json.dumps(relation["tags"], sort_keys=True),
                "from_way_ids": ";".join(froms),
                "via_way_ids": ";".join(via_ways),
                "via_node_ids": ";".join(via_nodes),
                "to_way_ids": ";".join(tos),
            }
        )
    table("unsupported_turns_174.csv", structural)
    impacts, route_summary = [], []
    routes = ra.rr.read_csv(ra.OLD / "routes.csv")
    alternatives = ra.rr.read_csv(ROAD / "alternative_routes.csv")
    for route in routes:
        candidates = [
            row for row in alternatives if row["route_id"] == route["route_id"]
        ]
        for kind, path in (
            ("ORIGINAL", ROOT / route["evidence_file"]),
            ("CANDIDATE", ROOT / candidates[0]["evidence_file"]),
        ):
            proof = ra.read_json(path)
            ways = set().union(*(ra.osm_ids(edge["osmid"]) for edge in proof["edges"]))
            nodes = {edge[key] for edge in proof["edges"] for key in ("u", "v")}
            matches = []
            for relation in structural:
                froms, tos = (
                    set(filter(None, relation["from_way_ids"].split(";"))),
                    set(filter(None, relation["to_way_ids"].split(";"))),
                )
                via_ways = set(filter(None, relation["via_way_ids"].split(";")))
                via_nodes = set(filter(None, relation["via_node_ids"].split(";")))
                overlap = (froms | tos | via_ways) & ways
                node_overlap = via_nodes & nodes
                if overlap or node_overlap:
                    relevance = (
                        "FROM_AND_TO_WAYS_PRESENT_REQUIRES_SEQUENCE_REVIEW"
                        if froms & ways and tos & ways
                        else "PARTIAL_MEMBER_OVERLAP_NOT_PROVEN_VIOLATION"
                    )
                    impacts.append(
                        {
                            "route_id": route["route_id"],
                            "path_kind": kind,
                            "relation_id": relation["relation_id"],
                            "category": relation["category"],
                            "way_overlap": ";".join(sorted(overlap)),
                            "visible_node_overlap": ";".join(sorted(node_overlap)),
                            "from_present": bool(froms & ways),
                            "via_way_present": bool(via_ways & ways),
                            "to_present": bool(tos & ways),
                            "assessment": relevance,
                        }
                    )
                    matches.append(relation["relation_id"])
            route_summary.append(
                {
                    "route_id": route["route_id"],
                    "path_kind": kind,
                    "unsupported_relations_overlapping": len(matches),
                    "relation_ids": ";".join(matches),
                    "status": "NEEDS_SEQUENCE_AND_MODE_REVIEW"
                    if matches
                    else "NO_MEMBER_OVERLAP_IN_STORED_PATH",
                    "operational_access_verified": False,
                }
            )
    table("turn_route_impacts.csv", impacts)
    table("turn_route_summary.csv", route_summary)
    checks = [
        {
            "file": name,
            "expected": expected,
            "observed": ra.rr.digest(ROOT / name),
            "unchanged_since_pre_road": ra.rr.digest(ROOT / name) == expected,
        }
        for name, expected in pre_road.items()
    ]
    write("protected_checks.json", checks)
    write(
        "summary.json",
        {
            "provenance_classifications": dict(
                Counter(r["assessment"] for r in records)
            ),
            "all38_identical_to_head": all(
                r["matches_committed_blob"] for r in records
            ),
            "all38_identical_to_pre_road": all(
                r["matches_pre_road_snapshot"] for r in records
            ),
            "protected_files": len(checks),
            "protected_changes": sum(not r["unchanged_since_pre_road"] for r in checks),
            "turn_categories": dict(Counter(r["category"] for r in structural)),
            "overlap_rows": len(impacts),
            "unique_unsupported_relations_overlapping": len(
                {r["relation_id"] for r in impacts}
            ),
            "routes_with_overlap": len({r["route_id"] for r in impacts}),
            "logistics_ready": False,
        },
    )
    print((OUT / "summary.json").read_text())


if __name__ == "__main__":
    main()
