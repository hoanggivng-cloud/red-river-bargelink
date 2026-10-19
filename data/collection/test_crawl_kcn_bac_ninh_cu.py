"""Offline regression tests for source identity, field context and pagination."""
import json
import unittest
from urllib.parse import parse_qs, urlparse
from crawl_kcn_bac_ninh_cu import Crawler, INDEX, TARGETS, extract, html_text, identity, page_url, payloads


class CollectionTests(unittest.TestCase):
    def test_exact_identity(self):
        self.assertEqual(identity('Khu công nghiệp Đại Đồng-Hoàn Sơn'), identity(TARGETS[6]))
        self.assertNotEqual(identity('KCN Quế Võ'), identity('KCN Quế Võ II'))
        self.assertNotIn(identity('KCN Tiên Sơn - Ninh Sơn'), map(identity, TARGETS))
        self.assertNotIn(identity('KCN Quang Châu'), map(identity, TARGETS))

    def test_inline_labels_and_corporate_address(self):
        text = html_text('<p>3. <b>Chủ đầu tư:</b> Công ty A</p><p>Địa chỉ: Hà Nội</p>')
        values, _, _, _ = extract('', text)
        self.assertEqual(values['investor'], 'Công ty A')
        self.assertNotIn('address', values)

    def test_area_conflict_and_accessory(self):
        values, _, notes, _ = extract('Diện tích quy hoạch 270 ha', '1. Quy mô: 569,4ha.\n2. Vị trí: X')
        self.assertNotIn('planned_area_ha', values)
        self.assertTrue(notes)
        values, _, _, _ = extract('', '1. Vị trí: X\n2. Hạ tầng\nCảng ICD với quy mô 20 ha')
        self.assertNotIn('planned_area_ha', values)

    def test_explicit_industrial_portion(self):
        values, _, _, _ = extract('Tổng diện tích quy hoạch 1.200 ha, trong đó KCN là 1.000 ha, đô thị 200 ha', '')
        self.assertEqual(values['planned_area_ha'], '1000')

    def test_no_phase_sum_or_status_inference(self):
        values, _, _, _ = extract('', '1. Quy mô:\nGiai đoạn 1 có 351 ha; giai đoạn 2 có 314 ha\n2. Vị trí: X\n3. Thời gian hoạt động: 50 năm')
        self.assertNotIn('planned_area_ha', values)
        self.assertNotIn('operational_status', values)

    def test_pagination_json_and_parameters(self):
        data = dict(items=[], currentPageNum=1, totalPageNum=2)
        self.assertEqual(payloads('renderListByCategoryPage(' + json.dumps(data) + ', "x")'), [data])
        self.assertEqual(payloads(json.dumps(data)), [data])
        query = parse_qs(urlparse(page_url(INDEX + '?token=x', 2, 20)).query)
        self.assertEqual(query['pageNum'], ['2'])
        self.assertEqual(query['recordPerPage'], ['20'])
        self.assertEqual(query['token'], ['x'])

    def test_pagination_traversal(self):
        # No HTTP: verify a second JSON page is fetched and exact scope is enforced.
        crawler = Crawler()
        next_url = page_url(INDEX + '?resource=page', 2, 1)
        first = dict(items=[], currentPageNum=1, totalPageNum=2, recordPerPage=1, loadPageURL=INDEX + '?resource=page')
        item = dict(title='Khu công nghiệp Quế Võ II', urlDetail=INDEX + '/detail')
        second = dict(items=[item, dict(title='KCN Quang Châu', urlDetail=INDEX + '/wrong')], currentPageNum=2, totalPageNum=2)
        responses = {INDEX: ('renderListByCategoryPage(' + json.dumps(first) + ')', ''), next_url: (json.dumps(second), '')}
        crawler.get = lambda url: responses[url]
        self.assertEqual([x['title'] for x in crawler.discover()], [item['title']])
        self.assertEqual(crawler.errors, [])


if __name__ == '__main__':
    unittest.main()
