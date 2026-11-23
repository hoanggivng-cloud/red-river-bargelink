"""Research routing tests; tiny invented graphs are test-only, never exported."""

import copy
import hashlib
import io
import json
import math
import sys
import unittest
from pathlib import Path

import networkx as nx

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "road_routing"))
import research_routes as r


class ResearchRoutingTests(unittest.TestCase):
    def test_delta_serialization_has_no_negative_zero(self):
        self.assertEqual(r.decimals(-0.0000000001, 9), "0.000000000")
        self.assertEqual(r.decimals(-1.25, 9), "-1.250000000")

    def test_scalar_list_and_conditional_policy(self):
        self.assertEqual(r.forbidden({"access": "no"}), ["access=no"])
        self.assertEqual(r.forbidden({"hgv": "['no', 'yes']"}), ["hgv=no"])
        self.assertTrue(r.forbidden({"access": "private", "hgv": "yes"}))
        self.assertFalse(r.forbidden({"hgv:conditional": "no @ (weight>=15)"}))
        self.assertTrue(r.relevant("hgv:conditional"))
        self.assertTrue(r.relevant("maxweight"))
        self.assertTrue(r.relevant("maxheight"))
        self.assertTrue(r.relevant("access:conditional"))

    def test_directed_parallel_keys_and_filtered_detour(self):
        graph = nx.MultiDiGraph()
        graph.add_edge("A", "B", key="slow", length=100.0, osmid="test")
        graph.add_edge("A", "B", key="blocked", length=2.0, osmid="test", blocked=True)
        graph.add_edge("B", "T", key="0", length=3.0, osmid="test")
        graph.add_edge("A", "T", key="direct", length=10.0, osmid="test")
        graph.add_edge("T", "A", key="reverse", length=1.0, osmid="test")
        distances, tree = r.reverse_tree(graph, "T", ["A"])
        self.assertEqual(distances["A"], 5.0)
        path, edges = r.path_edges(graph, "A", "T", tree)
        self.assertEqual(path, ["A", "B", "T"])
        self.assertEqual(edges[0]["key"], "blocked")
        distances, tree = r.reverse_tree(graph, "T", ["A"], exclude=True)
        self.assertEqual(distances["A"], 10.0)
        self.assertEqual(r.path_edges(graph, "A", "T", tree)[0], ["A", "T"])

    def test_shortest_lengths_match_independent_networkx(self):
        # NetworkX is an independent shortest-path implementation from our heap loop.
        graph = nx.MultiDiGraph()
        for u, v, length in [
            ("A", "B", 2),
            ("A", "C", 8),
            ("B", "C", 1),
            ("C", "T", 3),
            ("B", "T", 7),
            ("T", "A", 1),
        ]:
            graph.add_edge(u, v, length=float(length), osmid="test")
        graph.add_node("ISOLATED")
        distances, tree = r.reverse_tree(graph, "T", ["A", "B", "C", "ISOLATED"])
        for start in ("A", "B", "C"):
            self.assertEqual(
                distances[start],
                nx.shortest_path_length(graph, start, "T", weight="length"),
            )
            _, edges = r.path_edges(graph, start, "T", tree)
            self.assertEqual(math.fsum(e["length_m"] for e in edges), distances[start])
        self.assertNotIn("ISOLATED", distances)
        with self.assertRaises(nx.NetworkXNoPath):
            r.path_edges(graph, "ISOLATED", "T", tree)

    def test_graphml_loader_preserves_direction_and_raw_list_tags(self):
        # Internal test fixture only; not a source or research dataset.
        xml = b"""<graphml xmlns="http://graphml.graphdrawing.org/xmlns">
        <key id="x" for="node" attr.name="x"/><key id="y" for="node" attr.name="y"/>
        <key id="l" for="edge" attr.name="length"/><key id="o" for="edge" attr.name="osmid"/>
        <key id="h" for="edge" attr.name="hgv"/>
        <graph edgedefault="directed"><node id="A"><data key="x">106</data><data key="y">21</data></node>
        <node id="B"><data key="x">106.1</data><data key="y">21</data></node>
        <edge source="A" target="B" id="7"><data key="l">2</data><data key="o">test</data>
        <data key="h">['no', 'yes']</data></edge></graph></graphml>"""
        graph, domains, inventory = r.load_graph(io.BytesIO(xml))
        self.assertTrue(graph.has_edge("A", "B", "7"))
        self.assertFalse(graph.has_edge("B", "A"))
        self.assertTrue(graph["A"]["B"]["7"]["blocked"])
        self.assertEqual(graph["A"]["B"]["7"]["tags"]["hgv"], "['no', 'yes']")
        self.assertIn("hgv", domains["edge"])
        self.assertEqual(inventory[("edge", "hgv", "['no', 'yes']")], 1)

    def test_twelve_approvals_preserve_pending_and_partition_scope(self):
        nodes, _, _, _ = r.load_selection()
        self.assertEqual(len(nodes), 12)
        self.assertTrue(
            all(
                n["verification_status"] == "PENDING"
                and n["logistics_ready"] == "false"
                for n in nodes
            )
        )
        self.assertTrue(
            all(n["research_approval_status"] == "RESEARCH_APPROVED" for n in nodes)
        )
        altered = copy.deepcopy(nodes)
        altered[0]["verification_status"] = "VERIFIED"
        with self.assertRaises(ValueError):
            r.validate_nodes(altered)
        altered = copy.deepcopy(nodes)
        next(n for n in altered if n["node_id"] == "KCN005")["spatial_scope"] = (
            "ALL_YEN_PHONG_II"
        )
        with self.assertRaises(ValueError):
            r.validate_nodes(altered)

    def test_no_snap_for_berths_and_nearest_projected_node(self):
        graph = nx.MultiDiGraph()
        graph.add_node("A", x=106.0, y=21.0)
        graph.add_node("B", x=106.1, y=21.0)
        snaps = r.snap_nodes(
            graph,
            [
                {"node_id": "KCN001", "longitude": "106.0", "latitude": "21.0"},
                {"node_id": "ICD001_BERTH", "longitude": "106.1", "latitude": "21.0"},
            ],
            500,
        )
        self.assertEqual(len(snaps), 1)
        self.assertEqual(snaps[0]["osm_node"], "A")
        self.assertEqual(snaps[0]["snap_distance_m"], "0.000000000")
        self.assertEqual(snaps[0]["access_verified"], "false")

    def test_saved_artifacts_hashes_and_every_route_proof(self):
        path = r.OUT / "manifest.json"
        if not path.is_file():
            self.skipTest(
                "Run research_routes.py --build to produce the actual graph artifacts"
            )
        manifest = json.loads(path.read_text(encoding="utf-8"))
        for name, expected in manifest["output_sha256"].items():
            self.assertEqual(
                hashlib.sha256((r.OUT / name).read_bytes()).hexdigest(), expected, name
            )
        self.assertEqual(manifest["protected_input_count"], len(r.verify_protected()))
        for filename in ("routes.csv", "routes_exclude_explicit_no_private.csv"):
            routes = r.read_csv(r.OUT / filename)
            self.assertEqual(len(routes), 16)
            self.assertEqual(len({row["route_id"] for row in routes}), 16)
            for row in routes:
                self.assertEqual(row["verification_status"], "PENDING")
                self.assertEqual(row["logistics_ready"], "false")
                self.assertEqual(row["duration_h"], "")
                if row["calculation_status"] != "SUCCESS":
                    self.assertEqual(row["distance_km"], "")
                    self.assertTrue(row["error"])
                    continue
                proof = json.loads(
                    (r.ROOT / row["evidence_file"]).read_text(encoding="utf-8")
                )
                self.assertEqual(len(proof["path"]), len(proof["edges"]) + 1)
                self.assertAlmostEqual(
                    math.fsum(e["length_m"] for e in proof["edges"]) / 1000,
                    float(row["distance_km"]),
                    places=8,
                )
                for index, edge in enumerate(proof["edges"]):
                    self.assertEqual(
                        (edge["u"], edge["v"]), tuple(proof["path"][index : index + 2])
                    )
                    self.assertIn("osmid", edge)
                    if row["scenario"] != "raw_shortest":
                        self.assertFalse(r.forbidden(edge["tags"]))
                self.assertNotEqual(row["truck_access_status"], "VERIFIED")

    def test_saved_registry_catalog_quotes_and_numeric_evidence(self):
        path = r.OUT / "source_registry.csv"
        if not path.is_file():
            self.skipTest("Research artifacts not yet built")
        sources = r.read_csv(path)
        catalog = {
            row["param_id"]: row for row in r.read_csv(r.OUT / "param_catalog.csv")
        }
        self.assertEqual(len({row["source_id"] for row in sources}), len(sources))
        for source in sources:
            self.assertEqual(source["unit"], catalog[source["param_id"]]["unit"])
            evidence = (r.ROOT / source["evidence_file"]).read_text(encoding="utf-8")
            self.assertIn(source["quote"], evidence)
            self.assertIn(source["value"], source["quote"])
            self.assertEqual(source["status"], "estimated")
            self.assertIn("PENDING", source["note"])
            if source["field"] not in ("latitude", "longitude"):
                self.assertTrue(source["source_url"].startswith("repo://"))
                self.assertTrue(source["accessed_at"].endswith("Z"))


if __name__ == "__main__":
    unittest.main()
