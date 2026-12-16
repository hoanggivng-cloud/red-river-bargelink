"""ROAD ACCESS v1: three-valued OSM screening on the exact historical graph.

UNKNOWN edges are not adjudicated allowed or forbidden. Dijkstra computes only
a candidate in the topology remaining after certain OSM prohibitions; a candidate
with unknown restrictions is not an admissible container route.
"""

from __future__ import annotations

import argparse
import ast
import hashlib
import heapq
import importlib.util
import json
import math
import re
import sys
from collections import Counter
from decimal import Decimal
from itertools import pairwise
from pathlib import Path

import research_routes as rr

ROOT = rr.ROOT
OUT = ROOT / "data/research/road-access-v1-2026-11-23"
OLD = ROOT / "data/research/identity-routing-v1-2026-11-22"
ACCESS = ("access", "vehicle", "motor_vehicle", "hgv")
LIMITS = {
    "maxweight": ("gross_t", "mass"),
    "maxheight": ("height_m", "length"),
    "maxwidth": ("width_m", "length"),
    "maxlength": ("length_m", "length"),
    "maxaxleload": ("axle_load_t", "mass"),
    "maxweightrating": ("rated_gross_t", "mass"),
}


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def require(ok, message):
    if not ok:
        raise ValueError(message)


def scalar(raw):
    if raw is None:
        return None
    try:
        value = ast.literal_eval(str(raw))
    except (SyntaxError, ValueError):
        value = raw
    if isinstance(value, (list, tuple)):
        unique = {str(item).strip().lower() for item in value}
        return next(iter(unique)) if len(unique) == 1 else "AMBIGUOUS_LIST"
    return str(value).strip().lower()


def measure(raw, kind):
    value = scalar(raw)
    if value is None:
        return None
    match = re.fullmatch(r"(\d+(?:\.\d+)?)\s*(t|tonnes?|kg|m|cm|ft)?", value)
    if not match:
        return None
    number, unit = Decimal(match[1]), match[2]
    allowed = (
        {
            None: Decimal(1),
            "t": Decimal(1),
            "tonne": Decimal(1),
            "tonnes": Decimal(1),
            "kg": Decimal("0.001"),
        }
        if kind == "mass"
        else {
            None: Decimal(1),
            "m": Decimal(1),
            "cm": Decimal("0.01"),
            "ft": Decimal("0.3048"),
        }
    )
    return number * allowed[unit] if unit in allowed else None


def conditional(raw, profile):
    """Narrow parser: only a single weight predicate; all other syntax UNKNOWN.

    No inferred departure/arrival times, weekdays or interpretation of a mixed
    OSMnx list. Numeric weight uses total actual combination gross in tonnes.
    """
    value = scalar(raw)
    if value is None:
        return None, None
    if "@" not in value:
        return None, None
    action, predicate = value.split("@", 1)
    predicate = predicate.strip()
    if predicate.startswith("(") and predicate.endswith(")"):
        predicate = predicate[1:-1].strip()
    match = re.fullmatch(r"weight\s*(>=|<=|>|<|=)\s*(\d+(?:\.\d+)?)", predicate)
    if not match or profile.get("gross_t") is None:
        return None, None
    gross, threshold = Decimal(str(profile["gross_t"])), Decimal(match[2])
    active = {
        ">=": gross >= threshold,
        "<=": gross <= threshold,
        ">": gross > threshold,
        "<": gross < threshold,
        "=": gross == threshold,
    }[match[1]]
    return action.strip(), active


def classify(tags, profile):
    """BLOCKED / UNKNOWN / NO_RESTRICTION_FOUND apply to stored OSM only."""
    blocked, unknown, evaluations = [], [], []
    selected = None
    consumed = set()
    for key in ACCESS:
        base = scalar(tags.get(key))
        condition_key = key + ":conditional"
        if key in tags:
            consumed.add(key)
        if condition_key in tags:
            consumed.add(condition_key)
            exceptional, active = conditional(tags[condition_key], profile)
            if active is None:
                base = "UNRESOLVED_CONDITIONAL"
            elif active:
                base = exceptional
        if base is not None:
            selected = key, base
    if selected:
        key, value = selected
        if value == "no":
            blocked.append(key + "=no")
        elif value in {
            "private",
            "permit",
            "customers",
            "destination",
            "delivery",
            "official",
        }:
            if profile.get("permission") is False:
                blocked.append(key + "=permission_denied")
            elif profile.get("permission") is not True:
                unknown.append(key + "=permission_or_purpose_missing")
        elif value not in {"yes", "permissive", "designated"}:
            unknown.append(key + "=" + value)
        evaluations.append(
            {
                "rule": "TRANSPORT_MODE_HIERARCHY",
                "effective_key": key,
                "effective_value": value,
            }
        )
    for base, (vehicle_field, kind) in LIMITS.items():
        value = tags.get(base)
        ckey = base + ":conditional"
        unresolved = False
        if base in tags:
            consumed.add(base)
        if ckey in tags:
            consumed.add(ckey)
            exceptional, active = conditional(tags[ckey], profile)
            if active is None:
                unknown.append(ckey + "=unresolved")
                unresolved = True
            elif active:
                value = exceptional
        if value is None:
            continue
        bound = measure(value, kind)
        actual = profile.get(vehicle_field)
        decision = "UNKNOWN"
        if not unresolved and bound is not None and actual is not None:
            decision = (
                "BLOCKED" if Decimal(str(actual)) > bound else "WITHIN_STORED_LIMIT"
            )
            if decision == "BLOCKED":
                blocked.append(base + "=vehicle_exceeds_limit")
        elif not unresolved:
            unknown.append(base + "=vehicle_or_parsed_limit_missing")
        evaluations.append(
            {
                "rule": base,
                "value": str(value),
                "limit": str(bound) if bound is not None else "",
                "vehicle_field": vehicle_field,
                "vehicle_value": actual,
                "decision": decision,
            }
        )
    for key, value in tags.items():
        if key in consumed or key in {"width", "est_width"}:
            continue
        # Directional/modal dimensions, turn restrictions, barriers, exceptions,
        # conditional one-way etc require context not retained by this screen.
        unknown.append(key + "=" + str(value) + ";unsupported_context")
    return {
        "state": "BLOCKED"
        if blocked
        else "UNKNOWN"
        if unknown
        else "NO_RESTRICTION_FOUND",
        "blocked_reasons": blocked,
        "unknown_reasons": unknown,
        "evaluations": evaluations,
    }


def screen_graph(graph, profile):
    edges, nodes = {}, {}
    for node, attrs in graph.nodes(data=True):
        if attrs.get("tags"):
            nodes[node] = classify(attrs["tags"], profile)
    for u, v, key, attrs in graph.edges(keys=True, data=True):
        if attrs.get("tags"):
            edges[(u, v, key)] = classify(attrs["tags"], profile)
    blocked_edges = {
        key for key, result in edges.items() if result["state"] == "BLOCKED"
    }
    blocked_nodes = {
        key for key, result in nodes.items() if result["state"] == "BLOCKED"
    }
    return edges, nodes, blocked_edges, blocked_nodes


def candidate_tree(graph, target, origins, blocked_edges, blocked_nodes):
    """Only remove proven prohibitions. UNKNOWN stays undecided in evidence."""
    if target in blocked_nodes:
        return {}, {}
    distances, tree, settled = {target: 0.0}, {}, set()
    queue, remaining = [(0.0, target)], set(origins)
    while queue and remaining:
        distance, v = heapq.heappop(queue)
        if v in settled:
            continue
        settled.add(v)
        remaining.discard(v)
        for u, parallel in graph.pred[v].items():
            if u in blocked_nodes:
                continue
            for key, edge in parallel.items():
                if (u, v, key) in blocked_edges:
                    continue
                require(
                    math.isfinite(edge["length"]) and edge["length"] > 0,
                    "Invalid edge length",
                )
                new = distance + edge["length"]
                if new < distances.get(u, math.inf):
                    distances[u] = new
                    tree[u] = v, key
                    heapq.heappush(queue, (new, u))
    return distances, tree


def path_screen(edges, edge_index, node_index):
    blocked = unknown = tagged = 0
    summary = Counter()
    nodes = set()
    for edge in edges:
        identity = edge["u"], edge["v"], edge["key"]
        assessment = edge_index.get(identity)
        if edge["tags"]:
            tagged += 1
        if assessment:
            blocked += assessment["state"] == "BLOCKED"
            unknown += assessment["state"] == "UNKNOWN"
        for key, value in edge["tags"].items():
            summary[key + "=" + str(value)] += 1
        nodes.update((edge["u"], edge["v"]))
    blocked_nodes = sum(
        node_index.get(node, {}).get("state") == "BLOCKED" for node in nodes
    )
    unknown_nodes = sum(
        node_index.get(node, {}).get("state") == "UNKNOWN" for node in nodes
    )
    return {
        "tagged_edge_count": tagged,
        "blocked_edge_count": blocked,
        "unknown_edge_count": unknown,
        "blocked_node_count": blocked_nodes,
        "unknown_node_count": unknown_nodes,
        "osm_path_classification": "OSM_RESTRICTED"
        if blocked or blocked_nodes
        else "NEEDS_VERIFICATION"
        if unknown or unknown_nodes
        else "OSM_NO_RESTRICTION_FOUND",
        "tag_summary": json.dumps(dict(sorted(summary.items())), ensure_ascii=False),
    }


def osm_ids(raw):
    try:
        value = ast.literal_eval(str(raw))
    except (SyntaxError, ValueError):
        value = raw
    return (
        {str(item) for item in value}
        if isinstance(value, (list, tuple))
        else {str(value)}
    )


def turn_index(relations):
    index, unsupported = {}, []
    for relation in relations:
        tags, members = relation["tags"], relation["members"]
        via = [
            item["ref"]
            for item in members
            if item["role"] == "via" and item["type"] == "n"
        ]
        froms = [
            item["ref"]
            for item in members
            if item["role"] == "from" and item["type"] == "w"
        ]
        tos = [
            item["ref"]
            for item in members
            if item["role"] == "to" and item["type"] == "w"
        ]
        if (
            len(via) != 1
            or len(froms) != 1
            or len(tos) != 1
            or any(item["role"] == "via" and item["type"] == "w" for item in members)
        ):
            unsupported.append(relation["relation_id"])
            continue
        exceptions = set(re.split(r"[;,]\s*", tags.get("except", "")))
        if exceptions & {"hgv", "hgv_articulated", "motor_vehicle", "vehicle"}:
            continue
        rule = tags.get(
            "restriction:hgv",
            tags.get("restriction:motor_vehicle", tags.get("restriction")),
        )
        state = (
            "KNOWN"
            if rule
            and rule.startswith(("no_", "only_"))
            and not any("conditional" in key for key in tags)
            and froms[0] != tos[0]
            else "UNKNOWN"
        )
        entry = {
            "relation_id": relation["relation_id"],
            "from_way": froms[0],
            "to_way": tos[0],
            "restriction": rule,
            "state": state,
        }
        index.setdefault(via[0], []).append(entry)
    return index, unsupported


def check_turn(via, incoming, outgoing, index):
    checks = []
    from_ids, to_ids = osm_ids(incoming["osmid"]), osm_ids(outgoing["osmid"])
    for rule in index.get(via, []):
        if rule["from_way"] not in from_ids:
            continue
        state = "UNKNOWN"
        if rule["state"] == "KNOWN" and len(from_ids) == len(to_ids) == 1:
            same_target = rule["to_way"] in to_ids
            violation = (
                same_target
                if rule["restriction"].startswith("no_")
                else not same_target
            )
            state = "BLOCKED" if violation else "WITHIN_STORED_TURN_RULE"
        checks.append({**rule, "via_node": via, "decision": state})
    return checks


def turn_candidate_tree(graph, target, origins, blocked_edges, blocked_nodes, turns):
    """Reverse Dijkstra over directed-edge states, preserving turn transitions.

    This is a search algorithm on the original graph; it does not create or save
    a replacement graph. Unknown relations remain unadjudicated candidates.
    """
    if target in blocked_nodes:
        return {}, {}
    terminal = (target, "", "")
    distance, next_state = {terminal: 0.0}, {}
    queue, settled, found = [(0.0, terminal)], set(), {}
    required = set(origins)
    while queue and required:
        cost, state = heapq.heappop(queue)
        if state in settled:
            continue
        settled.add(state)
        v, w, next_key = state
        if v in required:
            found[v] = (cost, state)
            required.remove(v)
        outgoing = graph[v][w][next_key] if w else None
        for u, parallel in graph.pred[v].items():
            if u in blocked_nodes:
                continue
            for key, incoming in parallel.items():
                if (u, v, key) in blocked_edges:
                    continue
                if (
                    outgoing is not None
                    and v in turns
                    and any(
                        item["decision"] == "BLOCKED"
                        for item in check_turn(v, incoming, outgoing, turns)
                    )
                ):
                    continue
                candidate = (u, v, key)
                amount = cost + incoming["length"]
                if amount < distance.get(candidate, math.inf):
                    distance[candidate] = amount
                    next_state[candidate] = state
                    heapq.heappush(queue, (amount, candidate))
    return found, next_state


def turn_path(graph, state, next_states):
    edges, seen = [], set()
    while state[1]:
        require(state not in seen, "Cycle in edge-state routing tree")
        seen.add(state)
        u, v, key = state
        attr = graph[u][v][key]
        edges.append(
            {
                "u": u,
                "v": v,
                "key": key,
                "osmid": attr["osmid"],
                "length_m": attr["length"],
                "tags": attr.get("tags", {}),
            }
        )
        state = next_states[state]
    return edges


def turns_on_path(edges, index):
    result = []
    for a, b in pairwise(edges):
        require(a["v"] == b["u"], "Discontinuous turn path")
        result.extend(check_turn(a["v"], a, b, index))
    return result


def add_turn_summary(summary, checks):
    summary["blocked_turn_count"] = sum(
        item["decision"] == "BLOCKED" for item in checks
    )
    summary["unknown_turn_count"] = sum(
        item["decision"] == "UNKNOWN" for item in checks
    )
    if summary["blocked_turn_count"]:
        summary["osm_path_classification"] = "OSM_RESTRICTED"
    elif (
        summary["unknown_turn_count"]
        and summary["osm_path_classification"] != "OSM_RESTRICTED"
    ):
        summary["osm_path_classification"] = "NEEDS_VERIFICATION"
    return summary


def verify_old_path(graph, route, snaps):
    proof = read_json(ROOT / route["evidence_file"])
    edges = proof["edges"]
    require(
        edges
        and edges[0]["u"] == snaps[route["origin_id"]]["osm_node"]
        and edges[-1]["v"] == snaps[route["dest_id"]]["osm_node"],
        "Evidence endpoints drift",
    )
    last = edges[0]["u"]
    for edge in edges:
        require(
            edge["u"] == last and graph.has_edge(edge["u"], edge["v"], edge["key"]),
            "Broken/direction/parallel-key path",
        )
        stored = graph[edge["u"]][edge["v"]][edge["key"]]
        require(
            stored["osmid"] == edge["osmid"]
            and stored.get("tags", {}) == edge["tags"]
            and math.isclose(stored["length"], edge["length_m"], abs_tol=1e-9),
            "Graph/evidence edge mismatch",
        )
        last = edge["v"]
    require(
        abs(
            math.fsum(edge["length_m"] for edge in edges) / 1000
            - float(route["distance_km"])
        )
        < 1e-8,
        "Original distance mismatch",
    )
    return proof


class NotVerified(RuntimeError):
    """A required external artefact (road.graphml) was not provided: the run is NOT_VERIFIED, never PASS."""


def source_lock():
    spec = importlib.util.spec_from_file_location("source_lock", ROOT / "data/source_lock.py")
    lock = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(lock)
    return lock


def verify_inputs(extra_roots=()):
    """Source Lock v2 (TV2-DATA-18A): verify the historical snapshot and locate the locked original graph.

    Every entry of protected_inputs.json is classified by data/source_lock.py; a FAIL raises SourceLockError.
    The graph is read only from a copy whose hash equals the external lock (repo root first, then external roots).
    """
    lock = source_lock()
    protected = lock.verify_historical_lock(OUT / "protected_inputs.json", ROOT, extra_roots, quiet=True)
    graph_rel = rr.relative(rr.GRAPH)
    expected = lock.load_json(ROOT / lock.LOCK_REL)["external_required"][graph_rel]["sha256"]
    status, where = lock.check_external(graph_rel, expected, ROOT, extra_roots)
    if status == "NOT_VERIFIED":
        raise NotVerified(f"EXTERNAL_NOT_PROVIDED {graph_rel}: {where}; pass --external-root "
                          f"or set {lock.EXTERNAL_ENV}")
    require(status == "PASS", f"EXTERNAL_HASH_MISMATCH {graph_rel}: expected {expected}, found {where}")
    return protected, lock.locate_external(graph_rel, ROOT, extra_roots)


def artifacts(extra_roots=()):
    protected, graph_path = verify_inputs(extra_roots)
    meta = read_json(rr.GRAPH_META)
    graph_hash = rr.digest(graph_path)
    require(
        graph_hash
        == meta["graph_sha256"]
        == read_json(OLD / "manifest.json")["graph"]["sha256"],
        "Original graph hash mismatch; never substitute a new graph",
    )
    print("Loading exact original graph", flush=True)
    graph, domains, inventory = rr.load_graph(graph_path)
    require(
        graph.number_of_nodes() == meta["graph_nodes"]
        and graph.number_of_edges() == meta["graph_edges"],
        "Graph count mismatch",
    )
    print("Loaded graph; checking snaps and all original path evidence", flush=True)
    nodes, routes = rr.read_csv(OLD / "nodes.csv"), rr.read_csv(OLD / "routes.csv")
    require(len(routes) == 16, "Need exact 16 routing v1 OD")
    snaps = rr.snap_nodes(
        graph, nodes, read_json(OLD / "schema.json")["policy"]["max_snap_m"]
    )
    old_snaps = {row["node_id"]: row for row in rr.read_csv(OLD / "snaps.csv")}
    for snap in snaps:
        require(
            snap == old_snaps[snap["node_id"]], "Nearest node or snap distance drift"
        )
    snap_index = {row["node_id"]: row for row in snaps}
    proofs = {
        row["route_id"]: verify_old_path(graph, row, snap_index) for row in routes
    }
    # Check the previous no/private sensitivity too, without modifying it.
    for route in rr.read_csv(OLD / "routes_exclude_explicit_no_private.csv"):
        verify_old_path(graph, route, snap_index)
    profiles = read_json(OUT / "vehicle_profiles.json")
    turn_source = read_json(OUT / "evidence/pbf-turn-relations.json")
    require(
        turn_source["source_sha256"] == meta["pbf"]["sha256"],
        "Turn relations must come from exact original PBF",
    )
    turns, unsupported_turns = turn_index(turn_source["relations"])
    files, raw_rows, alternatives, restrictions, profile_inventory, turn_rows = (
        {},
        [],
        [],
        [],
        [],
        [],
    )
    for profile in profiles:
        pid = profile["profile_id"]
        print("Screen and route " + pid, flush=True)
        ei, ni, blocked_e, blocked_n = screen_graph(graph, profile)
        profile_inventory.append(
            {
                "profile_id": pid,
                "blocked_directed_edges": len(blocked_e),
                "unknown_directed_edges": sum(
                    item["state"] == "UNKNOWN" for item in ei.values()
                ),
                "blocked_nodes": len(blocked_n),
                "unknown_nodes": sum(
                    item["state"] == "UNKNOWN" for item in ni.values()
                ),
            }
        )
        trees = {}
        for dest in rr.DESTS:
            trees[dest] = turn_candidate_tree(
                graph,
                snap_index[dest]["osm_node"],
                [snap_index[key]["osm_node"] for key in rr.ORIGINS],
                blocked_e,
                blocked_n,
                turns,
            )
        for route in routes:
            rid = route["route_id"]
            original = proofs[rid]["edges"]
            original_turns = turns_on_path(original, turns)
            raw_summary = add_turn_summary(
                path_screen(original, ei, ni), original_turns
            )
            raw = {
                "route_id": rid,
                "profile_id": pid,
                "container_ft": profile["container_ft"],
                "origin_id": route["origin_id"],
                "dest_id": route["dest_id"],
                "original_distance_km": route["distance_km"],
                **raw_summary,
                "source_evidence_file": route["evidence_file"],
                "operational_status": "NEEDS_VERIFICATION",
                "logistics_ready": "false",
            }
            for item in original_turns:
                turn_rows.append(
                    {
                        "path_kind": "ORIGINAL",
                        "route_id": rid,
                        "profile_id": pid,
                        **item,
                    }
                )
            raw_rows.append(raw)
            for index, edge in enumerate(original):
                if edge["tags"]:
                    restrictions.append(
                        {
                            "path_kind": "ORIGINAL",
                            "route_id": rid,
                            "profile_id": pid,
                            "sequence": index + 1,
                            "u": edge["u"],
                            "v": edge["v"],
                            "key": edge["key"],
                            "osmid": edge["osmid"],
                            "length_m": f"{edge['length_m']:.9f}",
                            "tags_json": json.dumps(edge["tags"], sort_keys=True),
                            "assessment_json": json.dumps(
                                ei[(edge["u"], edge["v"], edge["key"])], sort_keys=True
                            ),
                            "logistics_ready": "false",
                        }
                    )
            start, _target = (
                snap_index[route["origin_id"]]["osm_node"],
                snap_index[route["dest_id"]]["osm_node"],
            )
            found, tree = trees[route["dest_id"]]
            alt = {
                "route_id": rid,
                "profile_id": pid,
                "origin_id": route["origin_id"],
                "dest_id": route["dest_id"],
                "original_distance_km": route["distance_km"],
                "alternative_distance_km": "",
                "delta_km": "",
                "delta_percent": "",
                "path_changed": "",
                "routing_status": "UNROUTABLE",
                "candidate_admissibility": "UNDETERMINED",
                "policy": "REMOVE_CERTAIN_OSM_PROHIBITIONS_AND_KNOWN_PBF_NODE_TURNS_ONLY",
                "tagged_edge_count": "",
                "blocked_edge_count": "",
                "unknown_edge_count": "",
                "blocked_node_count": "",
                "unknown_node_count": "",
                "blocked_turn_count": "",
                "unknown_turn_count": "",
                "osm_path_classification": "NEEDS_VERIFICATION",
                "tag_summary": "",
                "evidence_file": "",
                "operational_status": "NEEDS_VERIFICATION",
                "logistics_ready": "false",
            }
            proof = {
                "route_id": rid,
                "profile": profile,
                "graph_sha256": graph_hash,
                "policy": alt["policy"],
                "unknown_policy": "Unresolved edges stay UNKNOWN; topological candidate is not an allowed/admissible route. No boolean permission inferred.",
                "origin_snap": snap_index[route["origin_id"]],
                "dest_snap": snap_index[route["dest_id"]],
                "turn_restrictions": "EXACT_ORIGINAL_PBF_SIMPLE_VIA_NODE_ENFORCED_OTHER_RELATIONS_UNRESOLVED",
                "access_connectors": "NOT_VERIFIED_OR_INCLUDED",
                "routing_status": "UNROUTABLE",
                "edges": [],
            }
            if start in found:
                edges = turn_path(graph, found[start][1], tree)
                path = (
                    [edges[0]["u"], *[edge["v"] for edge in edges]]
                    if edges
                    else [start]
                )
                total = math.fsum(edge["length_m"] for edge in edges) / 1000
                require(
                    math.isclose(total * 1000, found[start][0], abs_tol=1e-6),
                    "Candidate distance mismatch",
                )
                candidate_turns = turns_on_path(edges, turns)
                summary = add_turn_summary(path_screen(edges, ei, ni), candidate_turns)
                require(
                    summary["blocked_edge_count"]
                    == summary["blocked_node_count"]
                    == summary["blocked_turn_count"]
                    == 0,
                    "Known prohibited element survived filter",
                )
                for item in candidate_turns:
                    turn_rows.append(
                        {
                            "path_kind": "CANDIDATE",
                            "route_id": rid,
                            "profile_id": pid,
                            **item,
                        }
                    )
                delta = total - float(route["distance_km"])
                alt.update(
                    alternative_distance_km=f"{total:.9f}",
                    delta_km=rr.decimals(delta, 9),
                    delta_percent=rr.decimals(
                        delta * 100 / float(route["distance_km"]), 6
                    ),
                    path_changed=str(
                        [(e["u"], e["v"], e["key"]) for e in original]
                        != [(e["u"], e["v"], e["key"]) for e in edges]
                    ).lower(),
                    routing_status="CANDIDATE_FOUND",
                    candidate_admissibility="UNDETERMINED_RESTRICTIONS"
                    if summary["unknown_edge_count"]
                    or summary["unknown_node_count"]
                    or summary["unknown_turn_count"]
                    else "NO_STORED_OSM_RESTRICTION_FOUND_NOT_ACCESS_APPROVAL",
                    **summary,
                )
                proof.update(
                    path_nodes=path,
                    edges=edges,
                    turn_assessments=candidate_turns,
                    edge_assessments=[
                        ei.get(
                            (e["u"], e["v"], e["key"]),
                            {"state": "NO_RESTRICTION_FOUND"},
                        )
                        for e in edges
                    ],
                    routing_status="CANDIDATE_FOUND",
                    distance_km=alt["alternative_distance_km"],
                    **summary,
                )
                for index, edge in enumerate(edges):
                    if edge["tags"]:
                        restrictions.append(
                            {
                                "path_kind": "CANDIDATE",
                                "route_id": rid,
                                "profile_id": pid,
                                "sequence": index + 1,
                                "u": edge["u"],
                                "v": edge["v"],
                                "key": edge["key"],
                                "osmid": edge["osmid"],
                                "length_m": f"{edge['length_m']:.9f}",
                                "tags_json": json.dumps(edge["tags"], sort_keys=True),
                                "assessment_json": json.dumps(
                                    ei[(edge["u"], edge["v"], edge["key"])],
                                    sort_keys=True,
                                ),
                                "logistics_ready": "false",
                            }
                        )
            name = f"evidence/{pid}/{rid}.json"
            files[name] = rr.jbytes(proof)
            alt["evidence_file"] = (OUT / name).relative_to(ROOT).as_posix()
            alternatives.append(alt)
    print("Creating versioned CSV/evidence and provenance", flush=True)
    required_tags = (
        "access",
        "vehicle",
        "motor_vehicle",
        "hgv",
        "maxweight",
        "maxheight",
        "maxwidth",
        "maxlength",
    )
    coverage = [
        {
            "tag": key,
            "in_graph_edge_schema": str(key in domains["edge"]).lower(),
            "conditional_in_graph_edge_schema": str(
                key + ":conditional" in domains["edge"]
            ).lower(),
            "note": "Absent key is not proof of no restriction in OSM/source reality",
        }
        for key in required_tags
    ]
    snap_checks = [
        {
            **row,
            "connector_status": "MISSING_PATH_AND_RIGHT_OF_ACCESS",
            "node_access_tags_available": str(
                bool(graph.nodes[row["osm_node"]].get("tags"))
            ).lower(),
            "incoming_edges": graph.in_degree(row["osm_node"]),
            "outgoing_edges": graph.out_degree(row["osm_node"]),
            "turn_relations_status": "PBF_SIMPLE_VIA_NODE_ONLY_NOT_COMPLETE",
            "logistics_ready": "false",
        }
        for row in snaps
    ]
    unique = [
        row for row in alternatives if row["profile_id"] == profiles[0]["profile_id"]
    ]
    comparison = [
        "# Khoảng cách ROAD ACCESS v1",
        "",
        "Đơn vị km. Hai profile20/40 hiện thiếu thông số xe nên dùng cùng rule context; bảng lấy profile20 để không đếm đôi OD. Đây là ứng viên topo, chưa xác nhận được phép lưu thông.",
        "",
        "| OD | ROUTING v1 | Ứng viên ROAD ACCESS | Chênh lệch | Trạng thái |",
        "|---|---:|---:|---:|---|",
    ]
    comparison.extend(
        f"| {row['origin_id']} → {row['dest_id']} | {row['original_distance_km']} | {row['alternative_distance_km']} | {row['delta_km']} | {row['routing_status']} / {row['osm_path_classification']} |"
        for row in unique
    )
    files["distance_comparison.md"] = ("\n".join(comparison) + "\n").encode("utf-8")
    validation = {
        "validation_status": "INTERNAL_CHECKS_PASS_SOURCE_PROVENANCE_UNRESOLVED",
        "graph_sha256": graph_hash,
        "graph_nodes": len(graph),
        "graph_edges": graph.number_of_edges(),
        "original_paths_checked": 32,
        "snap_points_matched": len(snaps),
        "protected_files": len(protected),
        "historical_hash_drift_files": len(
            read_json(OUT / "historical_hash_drift.json")
        ),
        "historical_hash_drift_classifications": dict(
            Counter(
                row["classification"]
                for row in read_json(OUT / "historical_hash_drift.json")
            )
        ),
        "od_count": 16,
        "vehicle_profiles": len(profiles),
        "candidate_od_found": sum(
            row["routing_status"] == "CANDIDATE_FOUND" for row in unique
        ),
        "candidate_od_distance_changed": sum(
            row["path_changed"] == "true" for row in unique
        ),
        "unroutable_od": sum(row["routing_status"] == "UNROUTABLE" for row in unique),
        "raw_profile_classifications": dict(
            Counter(row["osm_path_classification"] for row in raw_rows)
        ),
        "candidate_profile_classifications": dict(
            Counter(row["osm_path_classification"] for row in alternatives)
        ),
        "current_container_routes_verified": 0,
        "research_v1_pushed_to_tv2": read_json(OUT / "creation.json")[
            "research_v1_pushed_to_tv2"
        ],
        "logistics_ready": False,
        "f5_ready": False,
    }
    registry, catalog = [], []
    created = read_json(OUT / "creation.json")["created_at_utc"]
    cols = [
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
    for row in alternatives:
        for field in (
            "original_distance_km",
            "alternative_distance_km",
            "delta_km",
            "delta_percent",
            "tagged_edge_count",
            "blocked_edge_count",
            "unknown_edge_count",
        ):
            if row[field] == "":
                continue
            param = row["route_id"] + "." + row["profile_id"] + "." + field
            unit = (
                "km"
                if field.endswith("km")
                else "%"
                if field == "delta_percent"
                else "directed_edge"
            )
            record = dict.fromkeys(cols, "")
            record.update(
                source_id="RA1_" + param,
                param_id="ROAD_ACCESS_V1." + param,
                node_id=row["origin_id"],
                field=field,
                value=row[field],
                unit=unit,
                source_url="local-graph://" + graph_hash,
                accessed_at=created,
                quote=field
                + " = "
                + str(row[field])
                + "; derived from hash-verified directed graph and explicit three-valued filter",
                evidence_file=row["evidence_file"],
                source_type="derived",
                status="estimated",
                confidence_level="low",
                owner="TV2",
                note="UTC is frozen local model construction event, not OSM online access; no operational approval; graph data date2026-10-23",
            )
            registry.append(record)
            catalog.append(
                {
                    "param_id": record["param_id"],
                    "name": param,
                    "node_id": row["origin_id"],
                    "unit": unit,
                    "data_type": "number",
                    "priority": "P0",
                    "owner": "TV2",
                }
            )
    validation.update(
        pbf_turn_relations=len(turn_source["relations"]),
        unsupported_turn_relations=len(unsupported_turns),
        turn_states_from_original_pbf=True,
    )
    files.update(
        {
            "route_access.csv": rr.csvbytes(raw_rows),
            "restricted_edges.csv": rr.csvbytes(restrictions),
            "alternative_routes.csv": rr.csvbytes(alternatives),
            "turn_checks.csv": rr.csvbytes(
                turn_rows,
                [
                    "path_kind",
                    "route_id",
                    "profile_id",
                    "relation_id",
                    "from_way",
                    "to_way",
                    "restriction",
                    "state",
                    "via_node",
                    "decision",
                ],
            ),
            "snap_checks.csv": rr.csvbytes(snap_checks),
            "tag_coverage.csv": rr.csvbytes(coverage),
            "source_registry.csv": rr.csvbytes(registry, cols),
            "param_catalog.csv": rr.csvbytes(catalog),
            "graph_screening.csv": rr.csvbytes(profile_inventory),
            "validation.json": rr.jbytes(validation),
            "graph_inventory.json": rr.jbytes(
                {
                    "domains": {key: sorted(value) for key, value in domains.items()},
                    "inventory_records": [
                        {"domain": d, "tag": t, "value": v, "count": count}
                        for (d, t, v), count in sorted(inventory.items())
                    ],
                }
            ),
        }
    )
    inputs = [
        OUT / name
        for name in (
            "creation.json",
            "vehicle_profiles.json",
            "protected_inputs.json",
            "historical_hash_drift.json",
            "report.md",
            "rules.md",
            "graph_reproduction.md",
            "data_gaps.csv",
            "evidence/osm-tag-documentation-web.json",
        )
    ]
    inputs += [
        OUT / "evidence/pbf-turn-relations.json",
        ROOT / "data/road_routing/extract_turns.py",
        Path(__file__).resolve(),
        ROOT / "data/tests/test_road_access.py",
        ROOT / "data/road_routing/research_routes.py",
    ]
    require(all(path.is_file() for path in inputs), "Missing input/document/tests")
    files["manifest.json"] = rr.jbytes(
        {
            "version": "road-access-v1-2026-11-23",
            "created_at_utc": created,
            "input_sha256": {
                p.relative_to(ROOT).as_posix(): rr.digest(p) for p in inputs
            },
            "output_sha256": {
                name: hashlib.sha256(content).hexdigest()
                for name, content in files.items()
            },
            "graph_sha256": graph_hash,
            "graph_file": rr.relative(rr.GRAPH),
            "graph_not_embedded_or_uploaded": True,
            "graph_recovery": "graph_reproduction.md",
            "protected_inputs": "protected_inputs.json",
            "reproduce": ".tools/road-routing/Scripts/python.exe data/road_routing/road_access.py --check",
            "logistics_ready": False,
            "f5_ready": False,
        }
    )
    return files, validation


def check_manifest(path, content):
    """Compare the committed manifest (a build record anchored by tv2-pre-contract-audit) with a rebuild.

    Every field must be equal, output_sha256 included, except input_sha256 values. A changed input hash is
    accepted only when it is explained, and each explanation is reported:
      CHECKOUT_EOL_ONLY       the recorded hash is the CRLF checkout of the bytes Git stores now;
      SOURCE_LOCK_TRANSITION  a Source Lock v2 repo-managed file with a recorded transition (supersede);
      BUILD_CODE_DRIFT        builder/test code outside the data lock (APPLICATION_SOURCE policy: reported).
    Anything else (a data file changed without a lock record) fails.
    """
    require(path.is_file(), "Output differs: manifest.json (missing)")
    recorded, rebuilt = read_json(path), json.loads(content)
    require(
        {k: v for k, v in recorded.items() if k != "input_sha256"}
        == {k: v for k, v in rebuilt.items() if k != "input_sha256"}
        and recorded["input_sha256"].keys() == rebuilt["input_sha256"].keys(),
        "Output differs: manifest.json (fields other than input_sha256)",
    )
    lock_mod = source_lock()
    lock = lock_mod.load_json(ROOT / lock_mod.LOCK_REL)
    drift = {}
    for rel, old in sorted(recorded["input_sha256"].items()):
        new = rebuilt["input_sha256"][rel]
        if old == new:
            continue
        body = (ROOT / rel).read_bytes()
        if hashlib.sha256(body.replace(b"\n", b"\r\n")).hexdigest() == old and b"\r" not in body:
            drift[rel] = "CHECKOUT_EOL_ONLY"
        elif lock_mod.classify(lock, rel) == "REPO_MANAGED":
            require(
                lock_mod.transition_documented(lock, rel, old, new) and lock["repo_managed"][rel] == new,
                f"Input changed without a Source Lock v2 record: {rel}",
            )
            drift[rel] = "SOURCE_LOCK_TRANSITION"
        elif rel.endswith(".py") and lock_mod.classify(lock, rel) == "UNCLASSIFIED":
            drift[rel] = "BUILD_CODE_DRIFT"
        else:
            raise ValueError(f"Input changed without explanation: {rel}")
    return drift


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    parser.add_argument(
        "--external-root",
        action="append",
        default=[],
        help="directory holding data/road_routing/evidence/road.graphml outside Git (repeatable)",
    )
    args = parser.parse_args()
    try:
        files, validation = artifacts(args.external_root)
    except NotVerified as exc:
        print("ROAD ACCESS NOT_VERIFIED: " + str(exc), file=sys.stderr, flush=True)
        sys.exit(2)
    for name, content in files.items():
        path = OUT / name
        if args.check and name == "manifest.json":
            validation["manifest_input_drift"] = check_manifest(path, content)
        elif args.check:
            require(
                path.is_file() and path.read_bytes() == content,
                "Output differs: " + name,
            )
        else:
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(content)
    print(
        json.dumps({"check": args.check, "artifacts": len(files), **validation}),
        flush=True,
    )


if __name__ == "__main__":
    main()
