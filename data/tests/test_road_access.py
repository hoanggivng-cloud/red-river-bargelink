"""Three-valued OSM rules, directed parallel edges and turn-aware routing."""

import importlib.util
import sys
import unittest
from pathlib import Path

import networkx as nx

ROUTING = Path(__file__).resolve().parents[1] / "road_routing"
if str(ROUTING) not in sys.path:
    sys.path.insert(0, str(ROUTING))
SPEC = importlib.util.spec_from_file_location("road_access", ROUTING / "road_access.py")
ra = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(ra)


class RoadAccessTests(unittest.TestCase):
    def state(self, tags, **profile):
        return ra.classify(tags, profile)["state"]

    def graph(self):
        graph = nx.MultiDiGraph()
        for u, v, key, length, way in (
            ("a", "b", "0", 1, "11"),
            ("b", "c", "0", 1, "12"),
            ("b", "d", "0", 1, "13"),
            ("d", "c", "0", 2, "14"),
        ):
            graph.add_edge(u, v, key=key, length=length, osmid=way)
        return graph

    def relation(self, rule="no_left_turn", **tags):
        return {
            "relation_id": "1",
            "tags": {"type": "restriction", "restriction": rule, **tags},
            "members": [
                {"type": "w", "role": "from", "ref": "11"},
                {"type": "n", "role": "via", "ref": "b"},
                {"type": "w", "role": "to", "ref": "12"},
            ],
        }

    def test_hgv_precedence_not_blanket_general_ban(self):
        self.assertEqual(
            self.state({"access": "no", "hgv": "yes"}), "NO_RESTRICTION_FOUND"
        )
        self.assertEqual(self.state({"access": "yes", "hgv": "no"}), "BLOCKED")
        self.assertEqual(
            self.state({"vehicle": "no", "motor_vehicle": "yes"}),
            "NO_RESTRICTION_FOUND",
        )

    def test_private_and_purpose_need_evidence(self):
        for value in (
            "private",
            "permit",
            "destination",
            "delivery",
            "customers",
            "official",
        ):
            self.assertEqual(self.state({"access": value}), "UNKNOWN")
            self.assertEqual(self.state({"access": value}, permission=False), "BLOCKED")
            self.assertEqual(
                self.state({"access": value}, permission=True), "NO_RESTRICTION_FOUND"
            )

    def test_merged_access_lists_not_blindly_banned(self):
        self.assertEqual(self.state({"hgv": "['no', 'yes']"}), "UNKNOWN")
        self.assertEqual(self.state({"hgv": "['no', 'no']"}), "BLOCKED")

    def test_weight_limit_uses_actual_combination_and_equality(self):
        self.assertEqual(self.state({"maxweight": "20"}), "UNKNOWN")
        self.assertEqual(
            self.state({"maxweight": "20"}, gross_t=20), "NO_RESTRICTION_FOUND"
        )
        self.assertEqual(self.state({"maxweight": "20"}, gross_t=20.01), "BLOCKED")

    def test_numeric_dimensions_and_units(self):
        self.assertEqual(
            self.state({"maxheight": "4.75"}, height_m=4.75), "NO_RESTRICTION_FOUND"
        )
        self.assertEqual(self.state({"maxheight": "4.75"}, height_m=4.8), "BLOCKED")
        self.assertEqual(self.state({"maxwidth": "250 cm"}, width_m=2.6), "BLOCKED")
        self.assertEqual(self.state({"maxlength": "16 m"}, length_m=18), "BLOCKED")
        self.assertEqual(self.state({"maxweight": "20000 kg"}, gross_t=21), "BLOCKED")

    def test_unparsed_directional_and_missing_limits_unknown(self):
        for tags in (
            {"maxheight": "below_default"},
            {"maxweight": "['10', '20']"},
            {"maxlength:forward": "12"},
        ):
            self.assertEqual(self.state(tags, gross_t=30, length_m=18), "UNKNOWN")
        self.assertEqual(
            self.state({"width": "2", "est_width": "3m"}, width_m=2.5),
            "NO_RESTRICTION_FOUND",
        )

    def test_conditional_unknown_not_removed_or_permitted(self):
        tags = {"hgv:conditional": "no @ (weight>=15)"}
        self.assertEqual(self.state(tags), "UNKNOWN")
        self.assertEqual(self.state(tags, gross_t=15), "BLOCKED")
        self.assertEqual(self.state(tags, gross_t=14.9), "NO_RESTRICTION_FOUND")

    def test_unresolved_conditional_can_override_base_ban(self):
        self.assertEqual(
            self.state({"hgv": "no", "hgv:conditional": "yes @ (06:00-09:00)"}),
            "UNKNOWN",
        )
        self.assertEqual(
            self.state(
                {"maxweight": "20", "maxweight:conditional": "none @ delivery"},
                gross_t=30,
            ),
            "UNKNOWN",
        )

    def test_bad_conditional_syntax_not_guessed(self):
        for value in (
            "no @ (weight>=15",
            "no @ weight>=15)",
            "no @ (weight>=15 AND wet)",
            "no @ (06:00-09:00)",
        ):
            self.assertEqual(
                self.state({"hgv:conditional": value}, gross_t=30), "UNKNOWN"
            )

    def test_unknown_barrier_or_other_context_not_silent_allow(self):
        self.assertEqual(self.state({"barrier": "gate"}), "UNKNOWN")
        self.assertEqual(
            self.state({"oneway:conditional": "no @ 18:00-20:00"}), "UNKNOWN"
        )

    def test_directed_router_agrees_with_networkx_without_turns(self):
        graph = self.graph()
        found, tree = ra.turn_candidate_tree(graph, "c", ["a"], set(), set(), {})
        self.assertEqual(
            found["a"][0], nx.shortest_path_length(graph, "a", "c", weight="length")
        )
        edges = ra.turn_path(graph, found["a"][1], tree)
        self.assertEqual(
            [(edge["u"], edge["v"]) for edge in edges], [("a", "b"), ("b", "c")]
        )
        reverse, _ = ra.turn_candidate_tree(graph, "a", ["c"], set(), set(), {})
        self.assertNotIn("c", reverse)

    def test_no_turn_causes_correct_alternative(self):
        graph = self.graph()
        turns, _ = ra.turn_index([self.relation()])
        found, tree = ra.turn_candidate_tree(graph, "c", ["a"], set(), set(), turns)
        edges = ra.turn_path(graph, found["a"][1], tree)
        self.assertEqual(found["a"][0], 4)
        self.assertEqual([edge["v"] for edge in edges], ["b", "d", "c"])
        self.assertFalse(
            any(
                item["decision"] == "BLOCKED" for item in ra.turns_on_path(edges, turns)
            )
        )

    def test_only_turn_and_mode_exception(self):
        graph = self.graph()
        relation = self.relation("only_straight_on")
        turns, _ = ra.turn_index([relation])
        self.assertEqual(
            ra.turn_candidate_tree(graph, "d", ["a"], set(), set(), turns)[0], {}
        )
        relation["tags"]["except"] = "hgv"
        turns, _ = ra.turn_index([relation])
        self.assertEqual(
            ra.turn_candidate_tree(graph, "d", ["a"], set(), set(), turns)[0]["a"][0], 2
        )

    def test_turn_conditional_and_merged_way_stay_unknown(self):
        relation = self.relation(
            **{"restriction:conditional": "no_left_turn @ 08:00-09:00"}
        )
        turns, _ = ra.turn_index([relation])
        checks = ra.check_turn("b", {"osmid": "11"}, {"osmid": "12"}, turns)
        self.assertEqual(checks[0]["decision"], "UNKNOWN")
        turns, _ = ra.turn_index([self.relation()])
        self.assertEqual(
            ra.check_turn("b", {"osmid": "[11,15]"}, {"osmid": "12"}, turns)[0][
                "decision"
            ],
            "UNKNOWN",
        )

    def test_parallel_key_and_unroutable(self):
        graph = self.graph()
        graph.add_edge("a", "b", key="fast", length=0.1, osmid="15")
        found, tree = ra.turn_candidate_tree(
            graph, "c", ["a"], {("a", "b", "fast")}, set(), {}
        )
        self.assertEqual(found["a"][0], 2)
        self.assertEqual(ra.turn_path(graph, found["a"][1], tree)[0]["key"], "0")
        found, _ = ra.turn_candidate_tree(
            graph, "c", ["a"], {("a", "b", "fast"), ("a", "b", "0")}, set(), {}
        )
        self.assertNotIn("a", found)

    def test_unknown_edge_can_only_produce_unadjudicated_candidate(self):
        graph = self.graph()
        graph["a"]["b"]["0"]["tags"] = {"maxweight": "20"}
        ei, ni, blocked, nodes = ra.screen_graph(graph, {})
        self.assertEqual(blocked, set())
        found, tree = ra.turn_candidate_tree(graph, "c", ["a"], blocked, nodes, {})
        summary = ra.path_screen(ra.turn_path(graph, found["a"][1], tree), ei, ni)
        self.assertEqual(summary["osm_path_classification"], "NEEDS_VERIFICATION")

    def test_saved_profiles_and_outputs_not_operational_approval(self):
        profiles = ra.read_json(ra.OUT / "vehicle_profiles.json")
        self.assertEqual({profile["container_ft"] for profile in profiles}, {20, 40})
        self.assertTrue(
            all(
                profile["gross_t"] is None and profile["height_m"] is None
                for profile in profiles
            )
        )
        rows = ra.rr.read_csv(ra.OUT / "alternative_routes.csv")
        self.assertEqual(len(rows), 32)
        self.assertTrue(
            all(
                row["operational_status"] == "NEEDS_VERIFICATION"
                and row["logistics_ready"] == "false"
                for row in rows
            )
        )
        self.assertTrue(
            all(
                row["blocked_edge_count"] == row["blocked_turn_count"] == "0"
                for row in rows
                if row["routing_status"] == "CANDIDATE_FOUND"
            )
        )


if __name__ == "__main__":
    unittest.main()
