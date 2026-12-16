"""Synthetic graph fixtures test map geometry rules only, never production geometry."""
import importlib.util
import sys
import unittest
from pathlib import Path

import networkx as nx
from shapely.geometry import LineString

DATA = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(DATA))
spec = importlib.util.spec_from_file_location('road_map', DATA / 'visualization/build_road_routes_map.py')
road_map = importlib.util.module_from_spec(spec)
spec.loader.exec_module(road_map)


class RoadRoutesMapTests(unittest.TestCase):
    def graph(self):
        G = nx.MultiDiGraph()
        G.add_node(1, x=106.0, y=21.0)
        G.add_node(2, x=106.001, y=21.0)
        G.add_node(3, x=106.002, y=21.001)
        G.add_edge(1, 2, key=0, length=100.0)
        G.add_edge(2, 3, key=0, length=150.0, geometry=LineString([(106.001, 21.0), (106.0015, 21.0005), (106.002, 21.001)]))
        return G

    def test_unsimplified_edge_is_single_osm_segment(self):
        G = self.graph()
        self.assertEqual(road_map.edge_coords(G, 1, 2, G[1][2][0]), [(21.0, 106.0), (21.0, 106.001)])

    def test_simplified_edge_keeps_intermediate_points_and_orientation(self):
        G = self.graph()
        coords = road_map.edge_coords(G, 2, 3, G[2][3][0])
        self.assertEqual(coords[0], (21.0, 106.001))
        self.assertEqual(coords[1], (21.0005, 106.0015))
        self.assertEqual(coords[-1], (21.001, 106.002))
        G.add_edge(3, 2, key=0, length=150.0, geometry=G[2][3][0]['geometry'])
        self.assertEqual(road_map.edge_coords(G, 3, 2, G[3][2][0])[0], (21.001, 106.002))

    def test_mismatched_geometry_or_missing_coordinates_rejected(self):
        G = self.graph()
        G[2][3][0]['geometry'] = LineString([(105.0, 20.0), (105.1, 20.1)])
        with self.assertRaises(ValueError):
            road_map.edge_coords(G, 2, 3, G[2][3][0])
        G.add_node(4)
        G.add_edge(3, 4, key=0, length=10.0)
        with self.assertRaises(ValueError):
            road_map.edge_coords(G, 3, 4, G[3][4][0])

    def test_restriction_flags(self):
        self.assertEqual(road_map.restriction({'access': 'no'})[1], 'ACCESS_NO')
        self.assertEqual(road_map.restriction({'access': ['yes', 'no']})[1], 'ACCESS_NO')
        self.assertEqual(road_map.restriction({'maxweight': '20'})[1], 'TRUCK_TAG')
        self.assertEqual(road_map.restriction({'hgv:conditional': 'no @ (weight>=15)'})[1], 'TRUCK_TAG')
        self.assertEqual(road_map.restriction({'hgv': 'destination'})[1], 'TRUCK_TAG')
        self.assertIsNone(road_map.restriction({'access': 'permissive'})[1])
        self.assertIsNone(road_map.restriction({'motor_vehicle': 'yes'})[1])
        self.assertIsNone(road_map.restriction({'highway': 'trunk'})[1])

    @unittest.skipUnless(road_map.OUT.exists(), 'map HTML not generated locally')
    def test_generated_map_matches_csv(self):
        road_map.check()


if __name__ == '__main__':
    unittest.main()
