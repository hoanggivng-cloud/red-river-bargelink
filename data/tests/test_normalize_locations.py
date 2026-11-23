import sys
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import normalize_locations as n


class NormalizationTests(unittest.TestCase):
    def test_identity_preserves_distinct_parks(self):
        self.assertNotEqual(n.key('KCN Quế Võ'), n.key('KCN Quế Võ II'))
        self.assertNotEqual(n.key('KCN Tiên Sơn'), n.key('KCN Tiên Sơn - Ninh Sơn'))
        self.assertEqual(n.key('Khu công nghiệp Đại Đồng-Hoàn Sơn'), n.key(n.NAMES[6]))

    def test_area_and_vietnamese_quote(self):
        self.assertEqual(n.area('1000.00'), '1000')
        self.assertTrue(n.number_in_quote('1000', 'trong đó KCN là 1.000 ha'))
        self.assertFalse(n.number_in_quote('1000', 'diện tích đô thị 200 ha'))
        for value in ('1.000,00', 'NaN', '-20', '0', '1e3'):
            with self.assertRaises(ValueError):
                n.area(value)

    def test_coordinate_validation(self):
        n.validate_coordinates('', '')
        # Test fixtures only; never written to project datasets.
        n.validate_coordinates('21.100', '106.100')
        self.assertTrue(n.number_in_quote('21.100', 'lat=21.100', vietnamese_grouping=False))
        for pair in [('21.1', ''), ('NaN', '106.1'), ('106.1', '21.1'), ('21,1', '106.1'), ('0', '0')]:
            with self.assertRaises(ValueError):
                n.validate_coordinates(*pair)

    def test_osm_centroid_rejected(self):
        r = dict(latitude='21.1', longitude='106.1', coordinate_role='centroid')
        with self.assertRaisesRegex(ValueError, 'logistics_gate'):
            n.validate_osm(r)

    def test_utc_offset_required(self):
        self.assertEqual(n.utc('2026-10-19T10:10:07+00:00'), '2026-10-19T10:10:07Z')
        for value in ('2026-10-19T10:10:07', '2026-10-19T17:10:07+07:00'):
            with self.assertRaises(ValueError):
                n.utc(value)

    def test_actual_snapshot_pipeline_and_preservation(self):
        before = n.inventory()
        locations, sources, catalog, gaps, candidates, queue, summary = n.build()
        self.assertEqual(n.inventory(), before)
        self.assertEqual(len(locations), 8)
        self.assertEqual(summary['verified_fields'], 29)
        self.assertEqual(len({s['source_id'] for s in sources}), len(sources))
        self.assertEqual(len({p['param_id'] for p in catalog}), len(catalog))
        self.assertTrue(all(s['param_id'] in {p['param_id'] for p in catalog} for s in sources))
        self.assertTrue(all(r['logistics_ready'] == 'false' for r in locations))
        manual = next(r for r in locations if r['node_id'] == 'KCN004')
        self.assertEqual((manual['latitude'], manual['longitude']), ('21.202861', '106.000222'))
        self.assertEqual(manual['coordinate_role'], 'ROAD_ACCESS_REFERENCE')
        self.assertEqual(n.json.loads(manual['field_verification'])['latitude'], 'PENDING_COORDINATE_VERIFICATION')
        self.assertFalse(manual['representative_gate'] or manual['osm_url'])
        expected = [('21.153635','106.114523'), ('21.124021','106.223056'), ('21.138581','106.178801'),
                    ('21.202861','106.000222'), ('21.212661','105.958254'), ('21.124155','105.997971'),
                    ('21.101399','105.988489'), ('21.130999','106.098371')]
        self.assertEqual([(r['latitude'], r['longitude']) for r in locations], expected)
        for r in locations:
            self.assertEqual(n.json.loads(r['field_verification'])['longitude'], 'PENDING_COORDINATE_VERIFICATION')
            self.assertEqual(r['coordinate_crs'], 'EPSG:4326')
            self.assertFalse(r['representative_gate'] or r['osm_url'])
        self.assertEqual({r['node_id']: r['planned_area_ha'] for r in locations if r['planned_area_ha']},
                         {'KCN003': '300', 'KCN005': '1000', 'KCN008': '800'})
        self.assertEqual(len(candidates), 4)
        self.assertEqual(len(queue), 12)
        self.assertEqual(len(gaps), 75)
        self.assertTrue(all(c['verification_status'] == 'PENDING_HUMAN_REVIEW' for c in candidates))

    def test_corrupted_snapshot_is_rejected(self):
        with patch.object(n.hashlib, 'sha256') as sha:
            sha.return_value.hexdigest.return_value = 'tampered'
            with self.assertRaisesRegex(ValueError, 'hash mismatch'):
                n.build()

    def test_registry_quotes_units_and_numbers(self):
        _, sources, _, _, _, _, _ = n.build()
        for source in sources:
            evidence = n.text(n.BeautifulSoup(n.safe_evidence(source['evidence_file']).read_text(encoding='utf-8'), 'html.parser').get_text(' ', strip=True))
            self.assertIn(n.text(source['quote']), evidence)
            if source['source_id'].startswith('MANUAL_'):
                self.assertEqual(source['status'], 'estimated')
                self.assertEqual(source['confidence_level'], 'low')
                self.assertEqual(source['source_url'], '')
                self.assertEqual(source['accessed_at'], '')
                self.assertTrue(n.number_in_quote(source['value'], source['quote'], vietnamese_grouping=False))
                continue
            self.assertTrue(n.url_valid(source['source_url']))
            self.assertEqual(n.utc(source['accessed_at']), source['accessed_at'])
            self.assertEqual((source['source_type'], source['status']), ('official', 'real'))
            if source['unit'] == 'ha':
                self.assertTrue(n.number_in_quote(source['value'], source['quote']))

    def test_manual_invalid_rows_rejected(self):
        from copy import deepcopy
        manual = n.read_csv(n.COLLECTION / 'manual_coordinates.csv')
        locations = [dict(node_id='KCN004', latitude='', longitude='', representative_gate='',
                          field_verification='{}', source_ids='{}', note='')]
        manual = [r for r in manual if r['node_id'] == 'KCN004']
        invalid = [manual + manual]
        for changes in (dict(node_id='KCN999'), dict(latitude='106.000222', longitude='21.202861'),
                        dict(longitude=''), dict(verification_status='VERIFIED'),
                        dict(coordinate_role='logistics_gate'), dict(source_provider='openstreetmap', source_url='https://maps.google.com/'),
                        dict(quote='not in evidence')):
            invalid.append([{**manual[0], **changes}])
        for rows in invalid:
            with self.subTest(rows=rows), self.assertRaises(ValueError):
                n.merge_manual(deepcopy(locations), rows, [], [], [])

    def test_manual_does_not_replace_verified_coordinates(self):
        manual = [r for r in n.read_csv(n.COLLECTION / 'manual_coordinates.csv') if r['node_id'] == 'KCN004']
        with self.assertRaisesRegex(ValueError, 'overwrite'):
            n.merge_manual([dict(node_id='KCN004', latitude='21.1', longitude='106.1')], manual, [], [], [])


if __name__ == '__main__':
    unittest.main()
