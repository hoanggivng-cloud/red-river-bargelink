import copy
import hashlib
import importlib.util
import json
import sys
import unittest
from pathlib import Path

DATA = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(DATA))
import normalize_locations as n

spec = importlib.util.spec_from_file_location('geospatial_builder', DATA / 'geospatial/build_nodes.py')
g = importlib.util.module_from_spec(spec)
spec.loader.exec_module(g)


class GeospatialTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.rows = n.read_csv(n.PROCESSED / 'nodes_pending.csv')

    def test_staging_and_official_separated(self):
        self.assertEqual(len(self.rows), 19)
        self.assertEqual(len([r for r in self.rows if r['type'] == 'KCN']), 8)
        self.assertTrue(all(r['verification_status'] == 'PENDING' for r in self.rows))
        self.assertEqual(n.read_csv(n.PROCESSED / 'nodes.csv'), [])
        g.validate(self.rows)
        with self.assertRaises(ValueError):
            g.validate(self.rows, official=True)

    def test_duplicate_ids_rejected(self):
        with self.assertRaisesRegex(ValueError, 'Duplicate'):
            g.validate(self.rows + [self.rows[0]])

    def test_missing_source_and_outside_coordinates_rejected(self):
        for lat, lon in [('21,1', '106.1'), ('106.1', '21.1'), ('21.1', ''), ('NaN', '106.1'), ('0', '0')]:
            row = copy.deepcopy(self.rows[0])
            row.update(latitude=lat, longitude=lon)
            with self.assertRaises(ValueError):
                g.validate([row])
        row = copy.deepcopy(self.rows[0])
        row.update(latitude='21.1', longitude='106.1', coordinate_type='GATE', source_url='')
        with self.assertRaisesRegex(ValueError, 'provenance'):
            g.validate([row])

    def test_coordinate_type_semantics(self):
        self.assertEqual(g.classify(dict(type='way', center=dict(lat=21.1, lon=106.1))), 'CENTROID')
        self.assertEqual(g.classify(dict(type='node', tags=dict(entrance='main'))), 'GATE')
        self.assertEqual(g.classify(dict(type='node', tags=dict(name='KCN'))), 'UNKNOWN')

    def test_centroid_never_official(self):
        row = copy.deepcopy(self.rows[-1])
        row.update(latitude='21.1', longitude='106.1', coordinate_type='CENTROID', verification_status='VERIFIED')
        with self.assertRaisesRegex(ValueError, 'centroid'):
            g.validate([row], official=True)

    def test_evidence_registry_and_no_original_mutation(self):
        manifest = json.loads((DATA / 'geospatial/fetch_manifest.json').read_text(encoding='utf-8'))
        for req in manifest['requests']:
            self.assertEqual(hashlib.sha256(n.safe_evidence(req['evidence_file']).read_bytes()).hexdigest(), req['sha256'])
        registry = n.read_csv(DATA / 'source_registry.csv')
        catalog = n.read_csv(DATA / 'param_catalog.csv')
        self.assertEqual(len({r['source_id'] for r in registry}), len(registry))
        self.assertEqual(len({r['param_id'] for r in catalog}), len(catalog))
        for source in registry:
            self.assertIn(source['param_id'], {r['param_id'] for r in catalog})
            if not source['source_id'].startswith('GEO_'):
                continue
            source_text = n.text(n.BeautifulSoup(n.safe_evidence(source['evidence_file']).read_text(encoding='utf-8'), 'html.parser').get_text(' ', strip=True))
            self.assertIn(n.text(source['quote']), source_text)
            self.assertEqual(source['status'], 'estimated')
            self.assertEqual(source['confidence_level'], 'low' if source['source_id'].startswith('GEO_MANUAL_') else 'medium')
        previous = json.loads((n.PROCESSED / 'locations_normalization_manifest.json').read_text(encoding='utf-8'))
        self.assertEqual(n.inventory(), previous['inputs'])

    def test_manual_logistics_facility_and_pending(self):
        details = g.manual_logistics({r['node_id'] for r in self.rows if '_' not in r['node_id']})
        self.assertEqual({r['node_id'] for r in details}, {'ICD001_GATE', 'ICD001_BERTH', 'PORT001_GATE', 'PORT001_BERTH'})
        self.assertEqual({r['facility_id'] for r in details}, {'ICD001', 'PORT001'})
        expected = {'ICD001_GATE': ('21.116857', '106.260613'), 'ICD001_BERTH': ('21.116497', '106.258879'),
                    'PORT001_GATE': ('20.797024', '106.903801'), 'PORT001_BERTH': ('20.797835', '106.908274')}
        for detail in details:
            row = next(r for r in self.rows if r['node_id'] == detail['node_id'])
            self.assertEqual((row['latitude'], row['longitude']), expected[detail['node_id']])
            self.assertEqual(row['coordinate_type'], 'UNKNOWN')
            self.assertEqual(row['verification_status'], 'PENDING')
            self.assertEqual(detail['logistics_ready'], 'false')
            with self.assertRaises(ValueError):
                g.validate([row], official=True)

    def test_manual_logistics_duplicate_is_rejected(self):
        with self.assertRaisesRegex(ValueError, 'Duplicate'):
            g.manual_logistics({'ICD001', 'ICD001_GATE'})

    def test_mvp_twelve_complete_candidates(self):
        rows = n.read_csv(n.PROCESSED / 'nodes_candidates.csv')
        self.assertEqual(len(rows), 12)
        self.assertEqual(len({r['node_id'] for r in rows}), 12)
        self.assertEqual(len([r for r in rows if r['node_id'].startswith('KCN')]), 8)
        self.assertTrue(all(r['latitude'] and r['longitude'] and r['verification_status'] == 'PENDING' for r in rows))
        g.validate(rows)
        locations = {r['node_id']: r for r in n.read_csv(n.PROCESSED / 'locations.csv')}
        for row in rows:
            if row['node_id'] in locations:
                self.assertEqual((row['latitude'], row['longitude']), (locations[row['node_id']]['latitude'], locations[row['node_id']]['longitude']))
        details = n.read_csv(n.PROCESSED / 'logistics_node_details.csv')
        self.assertEqual({r['facility_id'] for r in details if r['node_id'].startswith('PORT')}, {'PORT001'})
        self.assertTrue(all(r['coordinate_crs'] == 'EPSG:4326' and r['logistics_ready'] == 'false' for r in details))


if __name__ == '__main__':
    unittest.main()
