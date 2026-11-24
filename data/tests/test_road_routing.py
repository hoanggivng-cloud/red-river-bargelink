"""Synthetic graph fixtures test methods only, never production distances."""
import importlib.util
import math
import sys
import unittest
from pathlib import Path
import networkx as nx

DATA = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(DATA))
spec = importlib.util.spec_from_file_location('road_routing', DATA / 'road_routing/calculate_routes.py')
road = importlib.util.module_from_spec(spec)
spec.loader.exec_module(road)


class RoadRoutingTests(unittest.TestCase):
    def graph(self):
        G = nx.MultiDiGraph()
        G.add_edge(1, 2, key=0, length=200.0, osmid=101)
        G.add_edge(1, 2, key=1, length=100.0, osmid=102)
        G.add_edge(2, 3, key=0, length=250.0, osmid=103)
        G.add_edge(1, 3, key=0, length=900.0, osmid=104)
        return G

    def test_shortest_directed_network_distance_and_parallel_edge(self):
        km, path, edges = road.edge_path(self.graph(), 1, 3)
        self.assertAlmostEqual(km, 0.35)
        self.assertEqual(path, [1, 2, 3])
        self.assertEqual(edges[0]['osmid'], 102)
        self.assertEqual(edges[0]['key'], 1)
        self.assertEqual(sum(e['length_m'] for e in edges), km * 1000)

    def test_disconnected_and_one_way_not_reversed(self):
        G = self.graph()
        G.add_node(4)
        for origin, dest in ((3, 1), (1, 4)):
            with self.assertRaises(nx.NetworkXNoPath):
                road.edge_path(G, origin, dest)

    def test_no_default_weight_or_nonpositive_edge_length(self):
        for invalid in (None, 0, -10, math.nan, math.inf):
            G = self.graph()
            G[1][2][0]['length'] = invalid
            with self.assertRaises(ValueError):
                road.edge_path(G, 1, 3)

    def test_zero_same_node_and_missing_osm_identity_rejected(self):
        with self.assertRaisesRegex(ValueError, 'Zero'):
            road.edge_path(self.graph(), 1, 1)
        G = self.graph()
        del G[1][2][1]['osmid']
        with self.assertRaisesRegex(ValueError, 'OSM way'):
            road.edge_path(G, 1, 3)

    def test_production_csv_nulls_ids_provenance_and_no_real_duration(self):
        nodes = road.load_nodes()
        rows = road.n.read_csv(road.n.PROCESSED / 'routes.csv')
        road.validate_routes(rows, nodes)
        expected = {(f'KCN{i:03}', dest) for i in range(1, 9) for dest in ('ICD001_GATE', 'PORT001_GATE')}
        self.assertEqual({(r['origin_id'], r['dest_id']) for r in rows}, expected)
        for r in rows:
            self.assertEqual(r['truck_access_status'], 'UNVERIFIED')
            self.assertEqual(r['verification_status'], 'PENDING')
            self.assertEqual(r['duration_h'], '')
            if r['calculation_status'] != 'SUCCESS':
                self.assertEqual(r['distance_km'], '')
                self.assertTrue(r['error'])
        with self.assertRaises(ValueError):
            road.validate_routes(rows[:-1] + [rows[0]], nodes)
        invalid = [dict(r) for r in rows]
        invalid[0]['distance_km'] = '0'
        with self.assertRaises(ValueError):
            road.validate_routes(invalid, nodes)

    def test_pbf_tag_filter_matches_osmnx_drive_service(self):
        _, rules = road.drive_service_rules()
        keep = lambda **tags: road.keep_way(tags, rules)
        self.assertTrue(keep(highway='trunk'))
        self.assertTrue(keep(highway='service', service='driveway'))
        self.assertFalse(keep(name='no highway key'))
        for tags in (dict(highway='footway'), dict(highway='track'), dict(highway='primary', access='private'),
                     dict(highway='primary', area='yes'), dict(highway='primary', motor_vehicle='no'),
                     dict(highway='service', service='parking_aisle')):
            self.assertFalse(keep(**tags), tags)

    def test_waterway_never_fabricated(self):
        row, = road.n.read_csv(road.n.PROCESSED / 'waterway_research.csv')
        self.assertEqual((row['origin_id'], row['dest_id']), ('ICD001_BERTH', 'PORT001_BERTH'))
        self.assertEqual(row['operational_status'], 'PENDING_VERIFICATION')
        for field in ('waterway_distance_km', 'waterway_duration', 'barge_schedule'):
            self.assertEqual(row[field], '')


if __name__ == '__main__':
    unittest.main()
