"""Build only the new TV2 task notebooks. Execution is a separate explicit command."""

from pathlib import Path
import textwrap

import nbformat as nbf

HERE = Path(__file__).resolve().parent


def step(title, rationale, code, comment):
    return (title, rationale, textwrap.dedent(code).strip(), comment)


TASKS = [
    dict(
        file="01_Source_Collection", title="Kiểm tra nguồn và bằng chứng thu thập",
        goal="Xác định nguồn nào đã được lưu, cách thu thập và mức độ đủ bằng chứng trước khi dùng tham số logistics. Bảng giá truy xuất được chưa đồng nghĩa báo giá đúng OD. Kết quả phục vụ mọi bước chuẩn hóa và kiểm chứng phía sau.",
        inputs=[("road", "sources.csv"), ("handling", "sources.csv"), ("barge", "sources.csv"), ("time", "sources.csv"), ("capacity", "source_documents.csv")],
        collection="Các script `data/collection/crawl_kcn_bac_ninh_cu.py` và `data/research/*/fetch_sources.py` ghi nhận nguồn công khai, robots và thời gian UTC. Một số nguồn chỉ là JSON trích xuất web; PDF/ảnh biểu phí có bước đọc thủ công. Notebook này kiểm tra các bản đã lưu, không thực hiện một đợt thu thập mới. Các trang *.bacninh.gov.vn bị chặn bot phải thu thủ công; không gọi crawler để tái dựng lịch sử.",
        method="Định danh bằng cặp phiên bản + source_id/doc_id; đối chiếu URL, accessed_at, file evidence và digest. Thời điểm truy cập, ngày công bố, ngày hiệu lực và thời điểm tạo phép tính là các khái niệm riêng. SHA-256 chứng minh byte được giữ, không chứng minh giá áp dụng đúng lô hàng.",
        steps=[
            step("Gom danh mục tài liệu", "Giữ từng nguồn trong đúng phiên bản để tránh trùng ID giữa các bộ.", """
                catalog = []
                for group, name in INPUTS:
                    table = rows(group, name)
                    table.insert(0, 'bundle', VERSIONS[group])
                    catalog.append(table)
                catalog = pd.concat(catalog, ignore_index=True).fillna('')
                display(catalog[['bundle', 'source_url', 'accessed_at', 'evidence_file']])
                check('Metadata có tài liệu nguồn', len(catalog) > 0)
            """, "Danh mục là tập tài liệu đã truy xuất, không phải các nhà cung cấp độc lập hoặc số báo giá được chấp nhận."),
            step("Đối chiếu byte evidence", "Đọc snapshot phục hồi khi đã có thẩm quyền hash; không thay byte workspace.", """
                evidence_checks = []
                for record in catalog.to_dict('records'):
                    name = record['evidence_file']
                    expected = record.get('evidence_sha256') or record.get('sha256')
                    body = frozen().read(ROOT / name)
                    evidence_checks.append({'file': name, 'bytes': len(body), 'sha256': sha(body),
                                            'expected_present': bool(expected),
                                            'match': sha(body) == expected if expected else None})
                evidence_checks = pd.DataFrame(evidence_checks)
                display(evidence_checks)
                check('Evidence có expected digest đều khớp', evidence_checks.loc[evidence_checks.expected_present, 'match'].all())
                check('URL và ngày truy cập không được tự điền', catalog.source_url.ne('').all() and catalog.accessed_at.ne('').all())
            """, "Có evidence không có nghĩa đã hoàn tất kiểm tra hình ảnh PDF hoặc xác nhận thương mại. Các giới hạn đó được giữ ở nguồn."),
            step("Truy vết thu thập tới trường số", "Registry lưu quote và trạng thái; không nâng nguồn doanh nghiệp lên độ tin cậy cao.", """
                registry = rows('road', 'source_registry.csv')
                display(registry[['source_id', 'param_id', 'value', 'unit', 'quote', 'source_url', 'status', 'confidence_level']].head(8))
                display(catalog.groupby('bundle').size().rename('documents').to_frame())
                check('Registry có quote', registry.quote.ne('').all())
            """, "Các tham số giá sẽ qua kiểm tra OD, thiết bị, chiều và phạm vi hóa đơn ở notebook 05–07; không được dùng thẳng danh mục này làm hệ số MILP."),
        ],
        outputs=[("road", "source_registry.csv"), ("handling", "source_registry.csv"), ("barge", "source_registry.csv")],
        discussion="Bộ nguồn có cả HTTP gốc, tài liệu scan và trích xuất web. Việc tách loại evidence giúp người đọc biết phép kiểm nào có thể tự động và phép kiểm nào còn phụ thuộc đọc thủ công. Một URL trong registry chỉ dẫn về nguồn lịch sử, không khẳng định nội dung web ngày chạy notebook vẫn giống snapshot.",
        limits="Chưa có phỏng vấn hoặc báo giá doanh nghiệp riêng. Thiếu PDF gốc/visual QA ở một số nguồn MSC/CMA; bảng scan chưa có bản chép độc lập. Nguồn cũ phải giữ năm và thời hạn. Không tìm nguồn mới trong bộ notebook này.", next="02 địa điểm và 05–09 các nhóm tham số.",
    ),
    dict(
        file="02_Logistics_Locations", title="Chuẩn hóa định danh và điểm logistics nghiên cứu",
        goal="Phân biệt cơ sở logistics, điểm tham chiếu đường bộ, cổng và bến. Sai đầu tuyến sẽ làm sai khoảng cách và kiểm tra giá. Đầu ra dùng cho 16 OD nghiên cứu và liên kết mã KCN trong F5.",
        inputs=[("identity", "nodes.csv"), ("identity", "endpoint_comparison.csv")],
        collection="Danh mục nền được chuẩn hóa bằng `data/normalize_locations.py`, ứng viên địa lý bằng `data/geospatial/build_nodes.py`. Các quyết định chọn điểm nghiên cứu ở `data/validation/identity/` và `selection.json` được `research_routes.load_selection()` ghép lại. Đây là lựa chọn nghiên cứu của người phụ trách, không phải khảo sát xác nhận cổng.",
        method="Tên/chuỗi được chuẩn hóa NFC và khoảng trắng theo implementation gốc. Tọa độ EPSG:4326; ID là khóa liên kết. Phân biệt RESEARCH_APPROVED với verification_status=PENDING; KCN005 chỉ đại diện Yên Phong II-C. Hai bến được giữ để mô tả tuyến thủy, không thêm làm đích đường bộ.",
        steps=[
            step("Đọc quyết định lựa chọn", "Kiểm tra hồ sơ và registry thực sự được producer tham chiếu.", """
                selection = json_file(path('identity', 'selection.json'))
                display(pd.DataFrame(selection['nodes']))
                rr = implementation('research_routes', 'load_selection')
                rebuilt, coordinate_rows, input_paths, schema = rr.load_selection()
                rebuilt = pd.DataFrame(rebuilt).astype(str)
                saved = rows('identity', 'nodes.csv')
                check('load_selection tái tạo đúng các trường CSV', rebuilt.to_dict('records') == saved.to_dict('records'))
                display(pd.DataFrame(coordinate_rows)[['node_id', 'field', 'value', 'source_url', 'accessed_at']])
            """, "Phép tái tạo kiểm tra nội dung quote và lựa chọn; không xác minh độc lập cổng hoặc quyền xe container."),
            step("Kiểm khóa và phạm vi", "Tách loại điểm trước khi đưa vào routing.", """
                nodes = rows('identity', 'nodes.csv')
                check('ID duy nhất', nodes.node_id.is_unique)
                check('Đủ 8 KCN và 4 điểm gate/berth', nodes.node_id.str.startswith('KCN').sum() == 8 and len(nodes) == 12)
                check('Giữ PENDING và false', nodes.verification_status.eq('PENDING').all() and nodes.logistics_ready.eq('false').all())
                check('KCN005 chỉ II-C', nodes.set_index('node_id').loc['KCN005', 'spatial_scope'] == 'YEN_PHONG_II_C_ONLY')
                display(nodes[['node_id', 'name', 'coordinate_role', 'latitude', 'longitude', 'research_approval_status', 'verification_status']])
            """, "Bảng đủ để gắn ID nghiên cứu; ô source_url/accessed_at trống vẫn là khoảng trống evidence, không được tự gán ngày quyết định thành ngày truy cập."),
        ],
        outputs=[("identity", "nodes.csv"), ("identity", "endpoint_comparison.csv")],
        discussion="Tách gate/berth tránh ghép đường bộ tới một bến thủy hoặc dùng centroid KCN làm cổng xe. load_selection chứng minh nguồn tạo tọa độ và vai trò điểm, trong khi các bảng candidate nền vẫn giữ ý nghĩa thăm dò riêng.",
        limits="Các điểm chưa được xác nhận vận hành. Khoảng nối từ điểm nghiên cứu tới node đường OSM, quyền tiếp cận cổng và khả năng nhận container chưa được chứng minh. Dữ liệu này hỗ trợ nghiên cứu F5 với policy rõ ràng.", next="03 định tuyến và 04 kiểm tra tiếp cận.",
    ),
    dict(
        file="03_Road_Routing", title="Truy vết tuyến đường bộ và chứng cứ đường đi",
        goal="Giải thích cách tọa độ nghiên cứu thành khoảng cách đường bộ có chuỗi cạnh. Khoảng cách phục vụ phân tích logistics; chưa đủ chứng nhận tuyến container vận hành.",
        inputs=[("identity", "nodes.csv"), ("identity", "snaps.csv"), ("identity", "routes.csv")],
        collection="Graph OSM snapshot được lưu tại `data/road_routing/evidence/road.graphml`; nguồn và digest ở graph_manifest.json và manifest phiên bản. Producer `data/road_routing/research_routes.py` đọc GraphML streaming, giữ cạnh có hướng và parallel key. Notebook chỉ đọc route proof đã lưu, không nạp hoặc xây lại graph lớn.",
        method="Snap nearest node theo EPSG:32648; ngưỡng QC trong schema là ngưỡng nghiên cứu. Dijkstra chạy reverse tree từ từng đích, trọng số length không âm, rồi phục hồi cạnh theo đúng hướng u→v/key. Tổng khoảng cách bằng Σlength_m/1000; không cộng snap connector. Hai đích đường bộ là ICD001_GATE và PORT001_GATE. Thuật toán không tự xử lý toàn bộ turn relations.",
        steps=[
            step("Đọc implementation và snapshot", "Xác định đúng graph và cách dựng directed tree.", """
                rr = implementation('research_routes', 'load_graph', 'reverse_tree', 'path_edges')
                manifest = json_file(path('identity', 'manifest.json'))
                display(pd.json_normalize(manifest['graph']).T)
                print('Graph local tồn tại:', (ROOT / 'data/road_routing/evidence/road.graphml').exists())
                print('Không chạy shortest-path hoặc đọc toàn bộ graph trong notebook.')
            """, "Chứng cứ dưới đây kiểm được số học và tính liên tục của path đã lưu; chưa kiểm lại tính tối ưu trên toàn topology."),
            step("Đối chiếu chuỗi cạnh với khoảng cách", "Mọi route phải có proof, hướng liên tục và tổng length khớp CSV.", """
                routes = rows('identity', 'routes.csv')
                proofs = []
                for row in routes.to_dict('records'):
                    proof = json_file(ROOT / row['evidence_file'])
                    edges = proof['edges']
                    continuous = all(str(a['v']) == str(b['u']) for a, b in zip(edges, edges[1:]))
                    km = sum(float(e['length_m']) for e in edges) / 1000
                    proofs.append({'route_id': row['route_id'], 'edges': len(edges), 'distance_from_edges_km': km,
                                   'csv_distance_km': float(row['distance_km']), 'continuous': continuous,
                                   'error_km': abs(km-float(row['distance_km']))})
                proofs = pd.DataFrame(proofs)
                display(proofs)
                check('16 OD độc lập', len(proofs) == 16 and proofs.route_id.is_unique)
                check('Chuỗi cạnh có hướng liên tục', proofs.continuous.all())
                check('Tổng cạnh khớp khoảng cách, sai số ≤ 1e-8 km', proofs.error_km.le(1e-8).all())
            """, "Một proof khớp CSV chưa chứng minh từng cạnh vẫn nằm trong graph hôm nay. Muốn tái tính phải dùng đúng snapshot SHA đã chốt."),
            step("So sánh các OD", "Quan sát độ dài theo hai đích để giải thích chặng feeder và chặng trực tiếp.", """
                chart = routes.pivot(index='origin_id', columns='dest_id', values='distance_km').astype(float)
                import matplotlib.pyplot as plt
                ax = chart.plot.bar(figsize=(9, 3.5), rot=0)
                ax.set(title='Khoảng cách OSM nghiên cứu — chưa duyệt vận hành', xlabel='KCN', ylabel='km')
                ax.figure.tight_layout()
                plt.show()
                plt.close('all')
                check('Không bịa thời gian từ km', routes.duration_h.eq('').all())
            """, "Khoảng cách ngắn hơn không tự suy ra chi phí hoặc thời gian thấp hơn khi chưa có đơn giá và quan sát vận tải."),
        ],
        outputs=[("identity", "routes.csv"), ("identity", "routes_exclude_explicit_no_private.csv")],
        discussion="Raw shortest và bộ lọc no/private là hai kết quả nghiên cứu khác nhau. Chuỗi cạnh và proof cho phép truy vết số km, trong khi 04 mới đánh giá thêm đặc tính xe và quan hệ rẽ. Hai kết quả không được ghi đè lẫn nhau.",
        limits="Không chạy lại graph build, snap toàn graph hoặc Dijkstra trong bộ notebook. Graph/PBF lớn không được nhúng; hướng phục hồi ở `road-access-v1-2026-11-23/graph_reproduction.md`. Access, turn restrictions và connector chưa đủ xác minh thực địa.", next="04 kiểm tra đường tiếp cận và 05 đối chiếu OD giá xe.",
    ),
    dict(
        file="04_Road_Access", title="Kiểm tra hạn chế OSM và tuyến ứng viên",
        goal="Phân biệt tuyến tìm được với tuyến có thể lưu thông theo đặc tính tổ hợp xe. Bước này cung cấp route policy cho staging F5 thay vì ngầm chấp nhận mọi shortest path.",
        inputs=[("access", "route_access.csv"), ("access", "alternative_routes.csv"), ("access", "turn_checks.csv")],
        collection="Producer `data/road_routing/road_access.py` dùng graph lịch sử và quan hệ rẽ trích từ PBF bởi `extract_turns.py`. Tag, vehicle_profiles.json, proof và rules.md giữ context đầu vào. Dữ liệu OSM là snapshot, không phải xác nhận biển báo hiện hành.",
        method="Phân loại ba trạng thái BLOCKED/UNKNOWN/NO_RESTRICTION_FOUND. HGV có thứ bậc theo mode; conditional cần thời điểm/gross; maxweight so với khối lượng cả tổ hợp, maxheight so với chiều cao cả xe. width/est_width không tự là legal maxwidth. Router edge-state xử lý simple via-node no/only; via-way/conditional/geometry chưa hỗ trợ đầy đủ phải giữ UNKNOWN.",
        steps=[
            step("Thực thi bộ phân loại trên tag có thật", "Lấy maxweight từ proof lịch sử và dùng đúng profile còn thiếu gross.", """
                access = implementation('road_access', 'classify', 'check_turn')
                profiles = json_file(path('access', 'vehicle_profiles.json'))
                raw = rows('identity', 'routes.csv')
                sample = next(r for r in raw.to_dict('records') if r['dest_id'] == 'PORT001_GATE')
                edges = json_file(ROOT / sample['evidence_file'])['edges']
                tagged = next(e for e in edges if 'maxweight' in e.get('tags', {}))
                result = access.classify(tagged['tags'], profiles[0])
                display(pd.DataFrame(profiles))
                display(pd.json_normalize(result).T)
                check('Giới hạn xe thiếu context phải UNKNOWN hoặc BLOCKED', result['state'] in ('UNKNOWN', 'BLOCKED'))
            """, "Không dùng trọng lượng container trong CAPACITY thay gross đầu kéo+mooc+container+hàng. Kích cỡ 20/40ft cũng không đủ để suy gross."),
            step("So sánh raw và candidate", "Đếm theo OD riêng với số dòng profile để tránh đếm đôi kết quả.", """
                alternatives = rows('access', 'alternative_routes.csv')
                display(alternatives[['route_id', 'profile_id', 'routing_status', 'alternative_distance_km', 'delta_km', 'osm_path_classification', 'operational_status']])
                check('32 profile rows ứng với 16 OD', len(alternatives) == 32 and alternatives.route_id.nunique() == 16)
                check('Không nâng logistics_ready', alternatives.logistics_ready.eq('false').all())
                check('Operational vẫn NEEDS_VERIFICATION', alternatives.operational_status.eq('NEEDS_VERIFICATION').all())
                display(alternatives.groupby(['profile_id', 'osm_path_classification']).size().rename('rows').to_frame())
                display(rows('access', 'turn_checks.csv').head(5))
            """, "CANDIDATE_FOUND chỉ có nghĩa còn một path sau lọc chắc chắn cấm. UNKNOWN không đồng nghĩa được phép; cả hai profile vẫn thiếu thông số xe."),
        ],
        outputs=[("access", "alternative_routes.csv"), ("access", "restricted_edges.csv"), ("access", "turn_checks.csv")],
        discussion="Các thay đổi khoảng cách sau lọc/rẽ phản ánh tác động topology snapshot, không phải xác nhận đường chạy thực tế. F5 cần lựa chọn route_id+profile_id và lý do chỉ cho nghiên cứu, đồng thời giữ nhãn OSM nguồn.",
        limits="Chưa kiểm biển báo hiện hành, giấy phép, connector cổng, thời điểm từng cạnh hoặc mọi turn relation. Không tái chạy graph screening/path search trong notebook. Liên kết thuật toán và artifact lịch sử vẫn đầy đủ để tiếp tục khi có đúng graph và context.", next="12 route allowlist/policy và 13 bàn giao BASE.",
    ),
    dict(
        file="05_Road_Price_Eligibility", title="Đánh giá cước xe công khai theo OD và thiết bị",
        goal="Chứng minh vì sao giá công khai chưa thể trở thành cước xe của từng tuyến xuất. Giá đúng OD/cỡ và ranh giới chi phí là đầu vào cần thiết cho chi phí cửa-đến-cửa.",
        inputs=[("road", "reference_prices.csv"), ("identity", "nodes.csv"), ("identity", "routes.csv")],
        collection="Các HTML và observations.json được `fetch_sources.py` lưu; `data/road_price.py` parse bảng/đoạn văn, chuẩn hóa tiền bằng Decimal rồi giữ reference riêng. Giá vùng, chiều nhập, phạm vi terminal chưa rõ và ví dụ minh họa không được xem là báo giá xuất đúng cổng.",
        method="build_prices tạo đầy đủ Cartesian 16 OD×20/40ft, xét origin/destination chính xác, chiều EXPORT, loaded dry, hiệu lực, đơn vị VND/container, VAT và all-in boundary. Không nội suy theo km, không đảo chiều giá và không cộng phụ thu của hãng khác để tạo báo giá mới.",
        steps=[
            step("Tái chạy producer eligibility", "Tái dùng hàm chính thức trên các nguồn đóng băng; không tạo CSV mới.", """
                road = implementation('road_price', 'rejection_reasons', 'build_prices')
                refs = rows('road', 'reference_prices.csv')
                rebuilt = road.build_prices(rows('identity', 'nodes.csv').to_dict('records'),
                                           rows('identity', 'routes.csv').to_dict('records'), refs.to_dict('records'))
                road.validate_prices(rebuilt)
                result = pd.DataFrame(rebuilt).astype(str)
                expected = rows('road', 'prices.csv')
                check('Producer tái tạo đúng 32 slot và mọi trường', result.to_dict('records') == expected.to_dict('records'))
                display(result[['price_id', 'price_status', 'price_vnd', 'candidate_ref_ids', 'coverage_reason']])
            """, "MISSING là kết quả kiểm tra dữ liệu; không phải lỗi cần điền 0. Các báo giá tham khảo được giữ để lý giải lý do loại."),
            step("Phân tích nguyên nhân không chấp nhận", "Đếm lý do trên từng cặp slot–reference, không diễn giải là số doanh nghiệp.", """
                from collections import Counter
                reasons = Counter()
                for record in rebuilt:
                    for codes in json.loads(record['rejection_reasons']).values():
                        reasons.update(codes)
                display(pd.DataFrame(reasons.most_common(), columns=['reason', 'slot_reference_occurrences']))
                check('Giá nguồn vẫn trống', result.price_vnd.eq('').all() and result.price_status.eq('MISSING').all())
                check('Không tự đưa giá vào mô hình', result.auto_include.eq('false').all())
            """, "Một tài liệu có thể thất bại nhiều điều kiện cùng lúc; tổng lý do không phải số báo giá độc lập."),
        ],
        outputs=[("road", "prices.csv"), ("road", "reference_prices.csv"), ("road", "data_gaps.csv")],
        discussion="Bộ slot đầy đủ giúp phân biệt thiếu giá với thiếu tuyến. Cước xe synthetic BASE do TV1 cấp nằm riêng ở wrapper được duyệt; không được ghi ngược vào ROAD_PRICE để biến giả định thành dữ liệu thị trường.",
        limits="VAT, BOT/cao tốc, vỏ rỗng/depot, chiều xuất, đúng HICT và hiệu lực còn thiếu. Không có giá thực chặng feeder; không kết luận chi phí vận hành từ các giá tham khảo năm khác.", next="10 mô hình ngưỡng và 13 giả định BASE được duyệt.",
    ),
    dict(
        file="06_Handling_Cost", title="Chuẩn hóa biểu phí và chống tính trùng tác nghiệp",
        goal="Xác định phí nào là nâng hạ, phụ thu, lưu bãi hoặc hạ tầng; giữ đơn vị và VAT từng ô nguồn. Đầu ra hỗ trợ event ledger trong mô hình chi phí.",
        inputs=[("handling", "fees.csv"), ("handling", "event_mapping.csv"), ("handling", "fuel_tiers.csv")],
        collection="facts.json chứa bản chép ô số từ PDF/ảnh và vị trí trang/dòng/cột; sources.csv lưu URL/digest/ngày. `data/handling_price.py` tạo fee rows, fuel tiers và event mapping. Không tuyên bố việc đọc thủ công scan là tự động kiểm nguyên văn PDF.",
        method="Giá mỗi tác nghiệp VND/container phải tách cột VAT8/10 thay thế nhau. Chọn đúng dịch vụ ICD/HICT, chiều và bên trả; không cộng mọi dòng biểu phí. Giá inclusive giữ gross; giá exclusive chỉ thêm VAT khi kịch bản đã khai báo thuế suất. Lưu bãi không đổi thành /ngày khi nguồn chưa xác định kỳ.",
        steps=[
            step("Tái tạo fee rows từ facts", "Kiểm tra rằng bảng phí thực sự đến từ producer và bản chép nguồn.", """
                handling = implementation('handling_price', 'build_fee_rows', 'fuel_tier')
                facts = json_file(path('handling', 'facts.json'))
                rebuilt = pd.DataFrame(handling.build_fee_rows(facts)).astype(str)
                saved = rows('handling', 'fees.csv')
                check('Tái tạo mọi fee row và trường', rebuilt.to_dict('records') == saved.to_dict('records'))
                display(saved[['fee_id', 'event', 'container_ft', 'price_vnd', 'unit', 'vat_basis', 'vat_percent', 'applicability']].head(12))
            """, "Khớp facts→CSV chứng minh chuẩn hóa số; không thay thế bản chép độc lập từ scan hoặc xác nhận chiều xuất Quế Võ."),
            step("Đối chiếu VAT và event ledger", "Giữ các biến thể và giới hạn thương mại trước khi tổng hợp chi phí.", """
                fees = rows('handling', 'fees.csv')
                check('Fee ID duy nhất', fees.fee_id.is_unique)
                check('Không tự đưa phí vào hóa đơn', fees.auto_include.eq('false').all())
                display(fees.groupby(['unit', 'vat_basis', 'vat_percent']).size().rename('rows').to_frame())
                display(rows('handling', 'event_mapping.csv'))
                display(json_file(path('handling', 'validation.json'))['quote_verification'])
            """, "Cột 8%/10% là phương án thay thế; giá đã VAT không cộng thuế lần hai. Luồng qua bãi và chuyển trực tiếp cũng không mặc định cùng phát sinh."),
        ],
        outputs=[("handling", "fees.csv"), ("handling", "event_mapping.csv"), ("handling", "data_gaps.csv")],
        discussion="Phân tách event cho phép BASE loại phần nâng hạ đã giả định nằm trong gói MSC mà vẫn giữ giá tham khảo. Giá incremental=0 trong bundle không có nghĩa tác nghiệp miễn phí.",
        limits="Chưa rõ bên trả, all-in inclusion, chiều nhận/xếp xuất ICD, thuế suất thực và toàn văn một số văn bản hạ tầng. Notebook không kiểm hiệu lực pháp lý hiện hành; chỉ trình bày snapshot và lựa chọn nghiên cứu lịch sử.", next="07 ranh giới cước sà lan và 10 tổng hợp chi phí.",
    ),
    dict(
        file="07_Barge_Transportation_Cost", title="Cước sà lan, thời hạn và phạm vi dịch vụ",
        goal="Phân biệt cước carrier theo container với chi phí thuê nguyên chuyến và các phí terminal. Đầu ra là ứng viên USD có điều kiện để mô hình chi phí áp FX explicit.",
        inputs=[("barge", "tariffs.csv"), ("barge", "scenario_candidates.csv"), ("barge", "cost_boundaries.csv")],
        collection="Nguồn MSC và brochure CMA được lưu dưới dạng trích xuất web có metadata; raw PDF MSC và kiểm tra hình ảnh chưa hoàn tất. `data/barge_price.py` kiểm văn bản, thiết bị, chiều xuất và thời hạn. Hai phiên bản cùng giá vẫn khác hiệu lực; không suy ngày phát hành từ tên file.",
        method="temporal_status dùng as_of đóng băng trong facts, không dùng ngày hệ điều hành. Cước USD/container inclusive of TAX không tự cộng VAT hay gán thuế suất. scenario_candidates chọn tài liệu được chỉ định còn trong published validity, đồng thời giữ approved_for_model=false. Không nhân giá container với sức chở đoán để tạo F_j.",
        steps=[
            step("Tính lại hiệu lực theo mốc nghiên cứu", "Tái dùng hàm ngày của producer để phân biệt tài liệu lịch sử.", """
                barge = implementation('barge_price', 'temporal_status', 'scenario_candidates')
                tariffs = rows('barge', 'tariffs.csv')
                facts = json_file(path('barge', 'facts.json'))
                as_of = json_file(path('barge', 'manifest.json'))['as_of_local']
                status = [barge.temporal_status(as_of, r['effective_at'], r['effective_until']) for r in tariffs.to_dict('records')]
                check('Hiệu lực đúng mốc lịch sử', status == tariffs.temporal_status.tolist())
                display(tariffs[['tariff_id', 'container_ft', 'price_usd', 'vat_basis', 'effective_at', 'effective_until', 'temporal_status']])
            """, "WITHIN_PUBLISHED_VALIDITY là kết quả tại as_of của bộ nguồn; không khẳng định được áp dụng cho booking hiện tại."),
            step("Giữ nguyên ứng viên và ranh giới", "Kiểm tra các khoản thiếu để không dùng nhầm USD hoặc cộng trùng THC.", """
                candidates = rows('barge', 'scenario_candidates.csv')
                check('Nguồn chưa được duyệt tự động', candidates.approved_for_model.eq('false').all() and candidates.auto_include.eq('false').all())
                check('Không tự tạo VND hoặc charter', candidates.candidate_value_vnd.eq('').all() and candidates.charter_fixed_cost_vnd.eq('').all())
                display(candidates)
                display(rows('barge', 'cost_boundaries.csv'))
            """, "FX, bundle nâng hạ và fixed cost là quyết định mô hình phải nêu riêng. Phạm vi biểu giá không chứng minh lịch, chỗ hoặc tàu thực.")
        ],
        outputs=[("barge", "scenario_candidates.csv"), ("barge", "tariffs.csv"), ("barge", "cost_boundaries.csv")],
        discussion="Tách bản lịch sử khỏi bản trong window tránh kéo dài hiệu lực chỉ vì đơn giá giống nhau. Việc giữ USD gốc cho phép kiểm rõ FX trong notebook 10 và quyết định BASE ở notebook 13.",
        limits="Bằng chứng là web extract, chưa chứng minh raw PDF byte/layout. Booking MSC, quyền dùng dịch vụ, bundle, THC và bảng thuê nguyên chuyến chưa xác nhận. Không dùng cước carrier làm giá phổ quát mọi hãng.", next="10 quy đổi FX/VAT và 13 ledger BASE.",
    ),
    dict(
        file="08_Schedule_Transit_Time", title="Mô hình thời gian, cutoff và deadline",
        goal="Đánh giá chuỗi công đoạn thay vì cộng một transit time quảng bá vào mọi lô. Kết quả dùng làm nguồn thời gian giả lập và kiểm tra deadline trước F5.",
        inputs=[("time", "road_times.csv"), ("time", "actual_schedule.csv"), ("time", "scenario_times.csv"), ("time", "time_components.csv")],
        collection="Nguồn lịch/quảng bá, HICT nhận hàng và thời gian hành lang ở sources.csv/source_parameters.csv. `data/schedule_time.py` tách actual MISSING khỏi model_config synthetic. Tần suất quảng bá không được chuyển thành ETD; transit bundled không cộng thêm vào chạy/xếp/dỡ.",
        method="evaluate tạo ledger không chồng lấn. Ready→factory→feeder→ICD nhận→chờ/xếp→ETD→barge_run→HICT chờ/dỡ→CY_ready; planned_ready=CY_ready+buffer. Nhận xong ICD≤min(close,cutoff), xếp xong≤ETD; planned_ready≤deadline. Lỡ chuyến giữ CY/tổng giờ trống. UTC lưu trữ, Asia/Ho_Chi_Minh hiển thị.",
        steps=[
            step("Tái chạy toàn bộ trường hợp thời gian", "Dùng cùng evaluate và config, không suy giờ từ km hoặc tự thêm lịch.", """
                timing = implementation('schedule_time', 'evaluate')
                config = json_file(path('time', 'model_config.json'))
                saved = rows('time', 'scenario_times.csv')
                differences = []
                for record in saved.to_dict('records'):
                    fixture_key = next(k for k in config['fixtures'] if k in record.values())
                    result, ledger = timing.evaluate(config['scenarios'][record['scenario']], config['fixtures'][fixture_key], config['synthetic_windows'], record['mode'])
                    differences += [(record.get('case_id', ''), key) for key, value in result.items() if str(value) != record[key]]
                check('Mọi trường evaluate khớp CSV', not differences)
                print('Số trường hợp đã tính lại:', len(saved))
                result, ledger = timing.evaluate(config['scenarios']['BASE'], config['fixtures']['EARLY_STANDARD'], config['synthetic_windows'], 'MULTIMODAL')
                display(pd.DataFrame(ledger))
                display(pd.DataFrame([result]))
            """, "Tổng giờ được tái tính từ công đoạn thực trong implementation; tham số vẫn là giả thuyết chưa hiệu chỉnh."),
            step("Phân tích kết quả và lịch thiếu", "Phân biệt số ca thử với xác suất lỡ tàu.", """
                check('Actual road time giữ MISSING', rows('time', 'road_times.csv').shape[0] == 16)
                counts = saved.groupby(['scenario', 'mode', 'result']).size().rename('cases').to_frame()
                display(counts)
                example = saved[(saved.origin_id == 'KCN001') & (saved.container_ft == '20')].copy()
                display(example[['scenario', 'mode', 'result', 'physical_elapsed_h', 'planned_elapsed_h', 'deadline_slack_h', 'failure_reasons']])
                check('Không nâng actual thành kết quả fixture', saved.actual_time_result.eq('UNDETERMINED').all())
                check('Fixture đều synthetic', saved.status.eq('synthetic').all())
            """, "Sức chở tăng không chữa được hàng đến muộn. Số fixture đạt không phải tần suất sự kiện và không được dùng làm p_bps."),
        ],
        outputs=[("time", "scenario_times.csv"), ("time", "time_components.csv"), ("time", "road_times.csv"), ("time", "actual_schedule.csv")],
        discussion="Hạn bắt chuyến và hạn hoàn tất CY là hai điều kiện riêng. Bộ BASE của TV1 còn có deadline theo lô và precheck ROAD riêng, vì MILP F5 hiện không tự kiểm thời gian ROAD fallback.",
        limits="Actual ETD/ETA, CY/SI/VGM/customs cutoff, booking, đo thời gian theo tuyến và mùa còn thiếu. Lịch quảng bá hai chuyến/tuần và quy tắc mở nhận bảy ngày không được thay thế chuyến xác nhận.", next="09 liên kết sức chở và 13 precheck BASE.",
    ),
    dict(
        file="09_Barge_Capacity", title="Sức chở khả dụng theo TEU và gross từng chuyến",
        goal="Kiểm tra giới hạn kép TEU và container gross, tránh gom sức chở nhiều chuyến hoặc dùng thông số danh định làm chỗ còn lại. Đầu ra cung cấp sức chở synthetic và precheck ngoài schema F5.",
        inputs=[("capacity", "vessel_references.csv"), ("capacity", "actual_capacity.csv"), ("capacity", "capacity_scenarios.csv"), ("capacity", "capacity_checks.csv")],
        collection="Thông số phương tiện/bến từ nguồn 2022/2023 và website doanh nghiệp được lưu riêng ở source_facts/source_documents. `data/capacity.py` tạo hai tàu/chuyến giả định cùng với fixture_cases; không gán tàu thật hoặc biến giới hạn bến thành sức chở chuyến.",
        method="Available=operational−previous_booked−operator_hold, tính riêng TEU và kg. Used_TEUs=Σn20+2Σn40; used_gross=Σquantity×gross mỗi container (vỏ+hàng). Giới hạn theo từng voyage_id, không gộp tuần/ETD. Danh định, vận hành và bookable là ba tầng khác nhau. Thiếu gross không thành 0; DWT không tự thành cargo allowance.",
        steps=[
            step("Tái tính sức chở khả dụng", "Tái dùng derive_available trên từng mức giả định và đối chiếu cả hai chuyến.", """
                capacity = implementation('capacity', 'derive_available', 'check_trip')
                config = json_file(path('capacity', 'model_config.json'))
                saved = rows('capacity', 'capacity_scenarios.csv')
                derived = []
                for scenario, parameters in config['scenarios'].items():
                    available = capacity.derive_available(parameters)
                    derived.append({'scenario': scenario, **{k: float(v) for k, v in available.items()}})
                    selected = saved[saved.scenario == scenario]
                    for field, value in available.items():
                        check(f'{scenario}/{field} khớp từng chuyến', selected[field].astype(float).eq(float(value)).all())
                derived = pd.DataFrame(derived)
                display(derived)
                bar(derived, 'scenario', 'available_teu', 'Sức chở khả dụng SYNTHETIC — mỗi chuyến', 'TEU/chuyến')
            """, "LOW/BASE/HIGH ở đây là mức chỗ tăng dần; HIGH không có cùng ý nghĩa với nhiều giờ hoặc chi phí cao ở các notebook khác."),
            step("Kiểm lại TEU và phân loại từng chuyến", "Đối chiếu số học và giữ rõ EMPTY_TRIP/INCOMPLETE.", """
                checks = rows('capacity', 'capacity_checks.csv')
                used = checks.allocated_20ft.astype(int) + 2 * checks.allocated_40ft.astype(int)
                check('TEU từng dòng kiểm tra đúng', used.eq(checks.allocated_teu.astype(float)).all())
                check('Kết quả kiểm vẫn chưa operational', checks.logistics_ready.eq('false').all())
                display(checks.groupby(['scenario', 'capacity_result']).size().rename('checks').to_frame())
                columns = [c for c in checks if c in ('case_id', 'scenario', 'voyage_id', 'allocated_teu', 'allocated_container_gross_kg', 'available_teu', 'available_container_gross_kg', 'capacity_result', 'capacity_failure_reasons', 'combined_result')]
                display(checks[columns].head(12))
                display(rows('capacity', 'allocation_time_checks.csv').head(4))
            """, "Aggregate pass chỉ chứng minh điều kiện tổng lượng trong fixture. Còn cần thời gian, vị trí xếp, stability, draft và chứng nhận từng box."),
        ],
        outputs=[("capacity", "capacity_scenarios.csv"), ("capacity", "capacity_checks.csv"), ("capacity", "lot_reconciliation.csv")],
        discussion="Một chuyến BASE vượt TEU vẫn thất bại dù chuyến khác rỗng. Gross budget của container khác gross cả tổ hợp xe dùng cho road access. Hai phép kiểm không thay thế nhau.",
        limits="Chưa có inventory booking, vessel assignment hiện tại, bay plan, operational limits theo mùa/mực nước hoặc chứng thư. Bộ actual giữ MISSING; các mức gross chỉ là stress synthetic.", next="12 mapping capacityTEU và 13 gross precheck BASE.",
    ),
    dict(
        file="10_Cost_Model_Sensitivity", title="Tái tính chi phí ngoài xe, hòa vốn và độ nhạy",
        goal="Xác định khi nào đa phương thức có lợi trong cùng ranh giới gross cash-cost. Khi giá xe thiếu, mô hình trả ngưỡng thay vì tổng giá cửa-đến-cửa giả.",
        inputs=[("cost", "scenario_results.csv"), ("cost", "cost_breakdown.csv"), ("cost", "sensitivity.csv")],
        collection="Producer `data/cost_model.py` ghép ROUTING/ROAD_PRICE/HANDLING/BARGE với model_config và assumptions synthetic. Không có đợt thu giá mới. Giá nguồn, FX giả định, VAT kịch bản và bundle chưa xác nhận được giữ tách trong ledger.",
        method="VND/container: C_D=T_D+A_D+C_common; C_M=T_I+A_M+C_common+U. G=T_D−T_I, K=A_M−A_D, Δ=K−G+U. Hòa vốn G=K+U; MULTIMODAL thấp hơn nếu G>K+U. MSC gross=USD×FX, không cộng VAT lần hai; bundled event có incremental=0 nhưng giữ reference price. FX, G, U là stress deterministic, không phân phối thị trường.",
        steps=[
            step("Tái tính ledger từ nguồn đóng băng", "Gọi evaluate thay vì chép lại công thức VAT/bundle.", """
                cm = implementation('cost_model', 'cash_parts', 'evaluate', 'delta', 'break_even_barge_usd')
                data = {'fees': rows('handling', 'fees.csv').to_dict('records'),
                        'tariffs': rows('barge', 'tariffs.csv').to_dict('records'),
                        'candidates': rows('barge', 'scenario_candidates.csv').to_dict('records')}
                config = json_file(path('cost', 'model_config.json'))
                saved = rows('cost', 'scenario_results.csv')
                rebuilt = []
                for scenario in config['scenarios']:
                    for size in (20, 40):
                        calc = cm.evaluate(data, scenario, size, config)
                        group = saved[(saved.scenario == scenario['scenario']) & (saved.container_ft == str(size))]
                        check(f"K khớp {scenario['scenario']}/{size}", group.truck_gap_break_even_vnd_at_u0.map(cm.D).eq(calc['k']).all())
                        rebuilt.append({'scenario': scenario['scenario'], 'container_ft': size, 'A_D': float(calc['ad']), 'A_M': float(calc['am']), 'K': float(calc['k'])})
                display(pd.DataFrame(rebuilt))
                check('Không biến thiếu giá thành tổng thực tế', saved.direct_total_vnd.eq('').all() and saved.multimodal_total_vnd.eq('').all())
            """, "Cùng cỡ và scenario cho cùng hệ số ở mọi KCN vì chưa cá thể hóa giá xe; không thêm nhân km để tạo khác biệt giả."),
            step("Tái tính Δ của từng phép thử one-at-a-time", "Thay đúng một trục G/FX/U, giữ các lựa chọn khác của scenario.", """
                sensitivity = rows('cost', 'sensitivity.csv')
                errors = []
                for row in sensitivity.to_dict('records'):
                    scenario = next(s for s in config['scenarios'] if s['scenario'] == row['scenario'])
                    axis = row['axis']
                    calc = cm.evaluate(data, scenario, int(row['container_ft']), config,
                                       fx=row['axis_value'] if axis == 'fx_vnd_per_usd' else None)
                    gap = row['axis_value'] if axis == 'truck_gap_vnd' else config['illustrative_truck_gap_vnd']
                    u = row['axis_value'] if axis == 'unmodelled_delta_vnd' else config['unmodelled_delta_vnd']
                    errors.append(abs(cm.delta(calc['k'], gap, u) - cm.D(row['delta_vnd'])))
                check('Mọi delta sensitivity khớp Decimal', max(errors) == 0)
                print('Phép thử đã tái tính:', len(errors))
            """, "Không có xác suất thắng; mỗi dòng là một tổ hợp giả thuyết kiểm định số học."),
            step("Vẽ ảnh hưởng tỷ giá", "Chỉ dùng KCN001 để tránh lặp các hệ số giống nhau theo địa điểm.", """
                import matplotlib.pyplot as plt
                subset = sensitivity[(sensitivity.origin_id == 'KCN001') & (sensitivity.scenario == 'BASE') & (sensitivity.axis == 'fx_vnd_per_usd')].copy()
                for size, group in subset.groupby('container_ft'):
                    plt.plot(group.axis_value.astype(float), group.delta_vnd.astype(float), marker='o', label=f'{size}ft — SYNTHETIC')
                plt.axhline(0, color='black', linewidth=.8)
                plt.xlabel('FX giả định (VND/USD)')
                plt.ylabel('Δ = MULTIMODAL − ROAD (VND/container)')
                plt.title('Độ nhạy FX — BASE; G và U giữ theo model_config')
                plt.legend()
                plt.tight_layout()
                plt.show()
                plt.close('all')
            """, "Đường qua 0 biểu thị đổi dấu so sánh trong kịch bản, không là điểm hòa vốn của một báo giá thương mại đã xác nhận."),
        ],
        outputs=[("cost", "scenario_results.csv"), ("cost", "cost_breakdown.csv"), ("cost", "sensitivity.csv")],
        discussion="Ngưỡng K cho biết chênh cước xe cần đạt để bù phần ngoài xe. Phí chung chỉ triệt tiêu theo giả định cùng phạm vi/bên trả; U phản ánh sai khác chưa biết. BASE F5 bổ sung cước xe synthetic riêng để tạo hệ số đầy đủ.",
        limits="Tổng thực và actual_delta trống vì ROAD_PRICE thiếu. Chưa xác minh bundle MSC, thuế thực, phí chung, phát sinh lưu bãi và quyền đi. Không gọi F4 hoặc kết luận tiết kiệm vận hành.", next="11 tính toàn vẹn và 13 đối chiếu ledger BASE.",
    ),
    dict(
        file="11_Provenance_Validation", title="Toàn vẹn byte, snapshot phục hồi và giới hạn tái lập",
        goal="Kiểm tra độc lập byte workspace và byte lịch sử đã phục hồi. Người nhận cần biết chính xác bản nào được dùng, file nào khác digest và vì sao kiểm tra nội dung chưa đủ cho provenance.",
        inputs=[("recovery", "recovery_catalog.csv"), ("recovery", "fresh_fact_reassessment.csv")],
        collection="Pre-contract audit phát hiện sai khác EOL; recover.py phục hồi từ Git/object và template EOL, chỉ chấp nhận khi trùng historical SHA. recovered_originals.zip giữ snapshot riêng; response web mới chỉ corroboration, không thay lịch sử. Notebook không chạy fetch/recover writer hoặc overlay root.",
        method="SHA-256 được tính trên bytes. So sánh LF/CRLF phải giữ nguyên expected digest; không sửa expected để làm xanh. ZIP timestamp là metadata đóng gói, không ngày thu thập. Xác minh toàn bộ archive members và package manifest, sau đó so workspace từng member; khác biệt là quan sát thực tại lượt chạy.",
        steps=[
            step("Kiểm snapshot và so byte workspace", "Không thay file khác digest; hiển thị riêng từng nguồn byte.", """
                source = frozen()
                report = []
                for name, expected in source.recovered.items():
                    filename = ROOT / name
                    current = file_sha(filename) if filename.is_file() else None
                    report.append({'file': name, 'historical_sha256': expected, 'workspace_sha256': current,
                                   'workspace_status': 'MISSING' if current is None else 'MATCH' if current == expected else 'DIFFERENT',
                                   'archive_status': 'MATCH' if sha(source.members[name]) == expected else 'FAIL'})
                report = pd.DataFrame(report)
                display(report.groupby(['workspace_status', 'archive_status']).size().rename('files').to_frame())
                display(report[report.workspace_status != 'MATCH'])
                check('Tất cả ZIP members khớp historical SHA', report.archive_status.eq('MATCH').all())
                check('Inventory không trùng tên', report.file.is_unique)
                print('Tổng ZIP members đã kiểm:', len(report))
                # Include later checkout drift that is outside the original 56-member archive.
                candidates = rows('barge', 'scenario_candidates.csv')
                display(pd.DataFrame(PACKAGE_AUDIT))
                check('Header lịch sử được đọc đúng digest', 'scenario_param_id' in candidates.columns)
            """, "PASS archive không xóa DIFFERENT của workspace. Đây là hai đối chiếu riêng, không gọi toàn bộ root đã phục hồi."),
            step("Đối chiếu bộ BASE và các file khóa", "Manifest BASE dùng đường dẫn repo; giữ nguyên expected và trả danh sách lỗi thực.", """
                manifest = json_file(BASE / 'manifest.json')
                checks = []
                for name, expected in manifest['sha256'].items():
                    file = ROOT / name
                    observed = file_sha(file) if file.is_file() else None
                    checks.append({'file': name, 'expected': expected, 'observed': observed, 'match': observed == expected})
                checks = pd.DataFrame(checks)
                display(checks[['file', 'match']])
                check('Toàn manifest BASE giữ nguyên byte', checks.match.all())
                display(pd.DataFrame(json_file(path('recovery', 'evidence_lineage.json')))[['historical_file', 'fresh_role', 'historical_evidence_superseded']])
            """, "Manifest BASE khóa gói bàn giao; danh mục nguồn và snapshot khóa lineage đầu vào. Không dùng PASS BASE để suy mọi manifest cũ khớp workspace."),
        ],
        outputs=[("recovery", "recovery_catalog.csv"), ("recovery", "fresh_fact_reassessment.csv")],
        discussion="Snapshot đã kiểm digest cho phép tái lập số học mà vẫn bảo toàn root khác EOL. Để tái tạo toàn pipeline cũ, dùng bản sao độc lập và các nguồn đúng digest; không chạy writer vào thư mục lịch sử.",
        limits="Kiểm hash không xác minh thương mại, vận hành, độ đúng quote scan hoặc web còn hiệu lực. Tái dựng ZIP từ Git cần object/commit lịch sử; kiểm ZIP sẵn có không cần network. Tái định tuyến còn cần graph/PBF lớn ngoài Git.", next="12 khóa schema và 13 bàn giao gói duyệt.",
    ),
    dict(
        file="12_F5_Data_Contract", title="Hợp đồng f5-offline.1 và mapping TV2 → TV1",
        goal="Kiểm tra đúng schema hiện hữu và phân biệt dữ liệu nguồn với fixture nghiên cứu được duyệt. Đây là hợp đồng offline nội bộ, không phải REST NestJS hoặc schema mới do notebook định nghĩa.",
        inputs=[("contract", "mapping.csv"), ("contract", "source_field_mapping.csv")],
        collection="`data/data_contract.py` xuất schema từ F5Input thật; build_mapping.py tạo mapping leaf fields và source columns. f5_source_lock.json pin code/fixtures trong checkout TV1. Cột provenance, weight, coordinates và policy không được thêm vào payload extra=forbid, mà giữ ở sidecar hoặc precheck.",
        method="VND/container cho alternative; VND/trip cho fixed; emissions kgCO2e/cả lô, không mỗi container; p_bps=probability×10000. IDs, UTC aware, integer strict, full shipment×trip pairs và components phải reconcile. Trip capacity chẵn là giới hạn sandbox hiện tại. LOW/BASE/HIGH phải bind cả version, axis và row key, không join nhãn đơn thuần.",
        steps=[
            step("Kiểm schema JSON và mapping", "Schema đóng băng là đầu vào kiểm độc lập, không viết lại cấu trúc F5.", """
                from jsonschema import Draft202012Validator
                schema = json_file(path('contract', 'f5-input.schema.json'))
                Draft202012Validator.check_schema(schema)
                payload = json_file(BASE / 'f5_input.json')
                errors = list(Draft202012Validator(schema).iter_errors(payload))
                check('BASE qua schema JSON đóng băng', not errors)
                mapping = rows('contract', 'mapping.csv', archived=False)
                display(mapping[['f5_path', 'f5_type', 'unit', 'source', 'owner', 'conversion_rule']])
                check('Mapping field path duy nhất', mapping.f5_path.is_unique)
            """, "JSON Schema kiểm cấu trúc, chưa bao phủ validators chéo/sidecar và semantics thương mại. Bước kế tiếp dùng đúng model đã khóa."),
            step("Đối chiếu implementation F5 thật", "Chỉ import model/guard hiện có, không import hoặc gọi solver.", """
                lock = json_file(path('contract', 'f5_source_lock.json'))
                for name, expected in lock['sha256'].items():
                    check('Khóa F5: ' + name, (ROOT / name).is_file() and file_sha(ROOT / name) == expected)
                import data_contract as dc
                parsed = dc.F5Input.model_validate(payload)
                check('Pydantic thật nhận f5-offline.1', parsed.contract_version == 'f5-offline.1')
                request = json_file(BASE / 'tv1_input.approved.json')
                # prepare adds arithmetic-derived ROAD/gross assertions to this sidecar.
                prepared_sidecar = json_file(BASE / 'preparation.json')['sidecar']
                dc.validate_research(payload, prepared_sidecar)
                check('Guard sidecar nghiên cứu thực thi', True)
                display(pd.DataFrame(request['source_bindings']))
            """, "Khóa code được kiểm trước import để tránh lấy stub ở nhánh khác. Nếu checkout TV1 thiếu/khác digest, bước này phải dừng và báo chính xác, không fallback một model tương tự."),
        ],
        outputs=[("contract", "mapping.csv"), ("contract", "source_field_mapping.csv")],
        discussion="SOURCE_DATA có MISSING/UNVERIFIED không thể xuất trực tiếp vào F5 synthetic-only. Wrapper RESEARCH_SCENARIO bổ sung lý do mỗi giá trị, zero_reason, route allowlist và prechecks. Schema pass chỉ là một trong các lớp kiểm.",
        limits="F5 chưa tự kiểm gross/stowage/route permit hoặc ROAD deadline, nên cần producer guard bên ngoài. Risk/penalty/emissions BASE là giả định TV1, chưa phải Monte Carlo hiệu chỉnh hoặc kiểm kê GLEC. Notebook không đổi hợp đồng hoặc thuật toán.", next="13 tái chuẩn bị gói BASE qua producer gốc.",
    ),
    dict(
        file="13_Approved_Research_Dataset", title="Tái lập và bàn giao đầu vào BASE đã duyệt",
        goal="Nối các bộ TV2 và quyết định TV1 thành đầu vào F5 có lineage, precheck và phạm vi nghiên cứu rõ ràng. Không nhầm staging template BLOCKED với run BASE đã được duyệt riêng.",
        inputs=[("proposal", "shipments.csv"), ("signoff", "signoff.csv")],
        collection="Chuỗi thực tế: research_dataset staging → tv1_scenario_inputs proposal → signoff audit → BASE decision/export. `export_base.py` kiểm nguồn và ledger rồi gọi producer TV2. Proposal/signoff cũ không được nâng cờ; approval chỉ ở run mới. Notebook không tạo lại quyết định người dùng.",
        method="research_dataset.sources() dùng Snapshot có hash; convert bind đúng một row/key/version; prepare kiểm schema, trip-time/capacity, accounting, ROAD deadline, gross và route allowlist. Gross precheck tổng mọi lô eligible từng chuyến là điều kiện đủ bảo thủ, không chứng minh vô nghiệm khi fail. Sau PASS_RESEARCH_ONLY mới có f5_input.json. Không chạy MILP trong bước bàn giao.",
        steps=[
            step("Đọc run cuối và kiểm tổng lượng", "Đếm từ payload chính thức, không lấy số trong báo cáo lịch sử làm expected output.", """
                request = json_file(BASE / 'tv1_input.approved.json')
                payload = json_file(BASE / 'f5_input.json')
                shipments = pd.DataFrame(payload['model']['shipments'])
                totals = {'shipments': len(shipments), 'containers': int((shipments.n20 + shipments.n40).sum()),
                          'teu': int((shipments.n20 + 2 * shipments.n40).sum()),
                          'n20': int(shipments.n20.sum()), 'n40': int(shipments.n40.sum())}
                display(pd.DataFrame([totals]))
                display(shipments)
                check('BASE: 16 lô, 25 cont, 38 TEU', (totals['shipments'], totals['containers'], totals['teu']) == (16, 25, 38))
                check('Giữ approval nghiên cứu', request['tv1_provision']['research_approved'] is True)
                check('Payload vẫn synthetic', payload['data_status'] == 'synthetic')
                display(json_file(BASE / 'decision.json'))
            """, "Số lượng là fixture có seed và provenance, không phải đơn hàng khách thật. Các tổng 20/40 được đối chiếu trực tiếp từ từng lô."),
            step("Tái chạy prepare trong bộ nhớ", "Dùng implementation chính thức và mọi khóa đầu vào, không gọi CLI writer hoặc sửa run.", """
                import research_dataset as rd
                rd.verify_contract()
                tables = {}
                source_lock = json_file(BASE / 'source_lock.json')
                for key, (bundle, filename) in rd.DATASETS.items():
                    file = RESEARCH / bundle / filename
                    body = frozen().read(file)
                    check('BASE source digest: ' + key, sha(body) == source_lock[file.relative_to(ROOT).as_posix()]['sha256'])
                    import csv, io
                    tables[key] = list(csv.DictReader(io.StringIO(body.decode('utf-8-sig'))))
                # Same pure prepare function; explicit exact-hash source view, no guard override.
                prepared = rd.prepare(request, tables)
                display({k: v for k, v in prepared.items() if k in ('status', 'blockers', 'logistics_ready')})
                check('Producer PASS_RESEARCH_ONLY', prepared['status'] == 'PASS_RESEARCH_ONLY')
                check('Payload tái tạo bằng payload đã duyệt', prepared['f5_payload'] == payload)
                check('Giữ logistics_ready=false', prepared['logistics_ready'] is False)
                display(pd.DataFrame(prepared['road_checks']))
                display(pd.DataFrame(prepared['weight_checks']))
                display(pd.DataFrame(prepared['lineage']))
            """, "Kiểm tra ROAD deadline và gross được tính lại, không nhận cờ PASS do người dùng tự đặt. Không suy nghiệm MILP hoặc vận hành từ kết quả này."),
            step("Đối chiếu ledger và giới hạn chạy nguyên producer", "Tái dùng reconcile_costs; kiểm riêng guard workspace và kết quả prepare trên nguồn đúng hash.", """
                import importlib.util
                spec = importlib.util.spec_from_file_location('tv2_base_export', BASE / 'export_base.py')
                exporter = importlib.util.module_from_spec(spec)
                spec.loader.exec_module(exporter)
                breakdown = rows('cost', 'cost_breakdown.csv').to_dict('records')
                cost_config = json.loads(frozen().read(path('cost', 'model_config.json')))
                ledger = exporter.reconcile_costs(request, breakdown, cost_config)
                check('Ledger BASE tái tạo byte-identical', exporter.csv_bytes(ledger) == (BASE / 'cost_reconciliation.csv').read_bytes())
                check('prepare tái tạo đúng toàn bộ kết quả', prepared == json_file(BASE / 'preparation.json'))
                display(pd.DataFrame(ledger).head(8))
                print('Số event đã kiểm VAT/FX/bundle:', len(ledger))
                # Observe the real checkout failure without changing ROOT/REC/guards.
                try:
                    rd.sources()
                except ValueError as error:
                    observed_blocker = str(error)
                    print('ROOT_PRODUCER_BLOCKED:', observed_blocker)
                    check('Guard root dừng đúng sai khác đã kiểm', 'Recovery package mismatch: acquisition.json' in observed_blocker)
                else:
                    print('Root source loader không còn bị chặn trong checkout này.')
            """, "Ledger và prepare được tính lại trên nguồn có digest đúng. Full exporter/CLI không được báo PASS ở checkout hiện tại vì acquisition EOL và candidate header đã khác nguồn khóa; không override guard hoặc sửa root để chạy qua."),
        ],
        outputs=[("dataset", "source_catalog.json")],
        discussion="BASE có thể dùng thử F5 vì fixture và policy synthetic đã được duyệt và tái kiểm. Điều này không nâng source MSC/road price/coordinates lên VERIFIED. Hai chuyến cùng thời điểm và fixed=0 tạo control dư sức chở; không dùng notebook dữ liệu để suy giá trị solver hoặc kết luận F7.",
        limits="Cước xe, FX/VAT/bundle, thời gian, capacity, gross, risk, penalty, emissions và policy có giả định synthetic. Chưa có dữ liệu vận hành đủ để triển khai. Kết quả solver/audit TV1 ở phạm vi riêng; không chép các nhận xét solver cũ trong report BASE vào kết luận TV2.", next="TV1 nhận f5_input.json cùng sidecar/decision/lineage; validation nghiệm R1–R7 là bước riêng.",
    ),
]

# Preserve the distinction between the original normalized catalog and later
# user-selected research points; neither replaces the other.
TASKS[1]['steps'].insert(0, step(
    "Tái chuẩn hóa danh mục gốc từ raw và snapshot",
    "Theo đúng chuỗi collection → raw → normalization; danh mục nền không phải tọa độ nghiên cứu mới.",
    '''
    normalizer = implementation('normalize_locations', 'text', 'area', 'build')
    raw = pd.read_csv(ROOT / 'data/raw/kcn_bac_ninh_cu.csv', dtype=str, keep_default_na=False)
    profile(raw, 'data/raw/kcn_bac_ninh_cu.csv — bản gốc lịch sử')
    locations, source_rows, catalog, gaps, candidates, queue, summary = normalizer.build()
    original = normalizer.read_csv(ROOT / 'data/processed/locations.csv')
    check('normalize_locations.build khớp danh mục nền', locations == original)
    display(pd.DataFrame(locations).head(4))
    display(pd.DataFrame([{'locations': len(locations), 'source_rows': len(source_rows),
                           'gaps': len(gaps), 'candidate_facilities': len(candidates)}]))
    ''',
    "VERIFIED trong bản chép nguồn là khớp snapshot, không là cổng container đã xác minh. Bước lựa chọn bên dưới tạo phiên bản nghiên cứu riêng, giữ baseline không đổi.",
))

TEST_PATHS = [
    'data/collection/test_crawl_kcn_bac_ninh_cu.py', 'data/tests/test_normalize_locations.py',
    'data/tests/test_research_routes.py', 'data/tests/test_road_access.py',
    'data/tests/test_road_price.py', 'data/tests/test_handling_price.py',
    'data/tests/test_barge_price.py', 'data/tests/test_schedule_time.py',
    'data/tests/test_capacity.py', 'data/tests/test_cost_model.py',
    'data/research/provenance-recovery-v1-2026-11-24/test_recovery.py',
    'data/research/data-contract-v1-2026-11-24/tests/test_data_contract.py',
    'data/research/research-dataset-v1-2026-11-24/runs/base-control-approved-v1-2026-11-24/tests/test_base_export.py',
]

BOOT = '''from pathlib import Path
import sys
import json
ROOT = next(p for p in (Path.cwd(), *Path.cwd().parents) if (p / 'data/research').is_dir())
sys.path.insert(0, str(ROOT / 'notebooks/tv2_research_workflow'))
import pandas as pd
from IPython.display import display
from workflow_support import (ROOT, RESEARCH, BASE, VERSIONS, CHECKS, READS, path,
    rows, frozen, json_file, sha, file_sha, profile, input_table, source_metadata,
    implementation, check, validation, lineage, bar, PACKAGE_AUDIT)
CHECKS.clear()
READS.clear()
print('Python:', sys.version.split()[0], '| Chế độ: đọc và tính trong bộ nhớ; không gọi mạng/solver')
'''


def make_notebook(task):
    md, code = nbf.v4.new_markdown_cell, nbf.v4.new_code_cell
    cells = [md(f"# {task['title']}\n\n## 1. Giới thiệu tác vụ\n\n{task['goal']}\n\n"
                "Phạm vi: TV2, container khô xuất khẩu Bắc Ninh–TC-HICT. Các trạng thái và ngày trong bộ nguồn giữ theo phiên bản lịch sử; ngày chạy notebook không phải ngày thu thập mới."),
             code(BOOT), md("## 2. INPUT — đầu vào và chất lượng ban đầu\n\nBảng dưới được đọc trực tiếp; số dòng/cột không lấy từ báo cáo. Ô trống được giữ nguyên. Metadata nguồn và trạng thái có thể khác nhau giữa các nhóm."),
             code(f"INPUTS = {task['inputs']!r}\ninput_table(INPUTS, {task['next']!r})\nfor group, name in INPUTS:\n    profile(rows(group, name), VERSIONS[group] + '/' + name)"),
             md("## 3. Quy trình thu thập và nguồn gốc\n\n" + task['collection']),
             code(f"source_metadata({task['inputs'][0][0]!r})"),
             md("## 4. PROCESSING — truy vết và thực thi\n\nMỗi bước dưới dùng nguồn có thật và implementation đang có; mọi phép tái tính mới chỉ thực hiện trong bộ nhớ.")]
    for i, (title, rationale, source, comment) in enumerate(task['steps'], 1):
        cells += [md(f"### Bước {i}. {title}\n\n{rationale}"), code(source), md("**Nhận xét và chuyển tiếp.** " + comment)]
    cells += [md("## 5. Phương pháp, công thức và điều kiện áp dụng\n\n" + task['method']),
              md("## 6. OUTPUT — artifact chính thức\n\nĐây là các đầu ra pipeline gốc đã tồn tại. Notebook kiểm tra và trình bày, không xuất lại CSV/JSON vào data/."),
              code(f"OUTPUTS = {task['outputs']!r}\nfor group, name in OUTPUTS:\n    file = path(group, name)\n    print(file.relative_to(ROOT).as_posix())\n    if file.suffix == '.csv':\n        table = rows(group, name)\n        print('records=', len(table), '| columns=', list(table.columns))\n        display(table.head(4))\n    else:\n        content = json_file(file)\n        print('JSON', type(content).__name__, '| entries=', len(content))"),
              md("## 7. Data Visualization\n\n" + ("Biểu đồ trong phần xử lý có nhãn đơn vị và phạm vi synthetic/nghiên cứu; dùng để giải thích chênh lệch, không suy độ tin cậy vận hành." if task['file'][:2] in ('03','09','10') else "Bảng đối chiếu trong phần xử lý thể hiện khóa, trạng thái hoặc điều kiện tốt hơn biểu đồ. Không thêm đồ thị trang trí hoặc làm người đọc nhầm số bản ghi là số quan sát độc lập.")),
              md("## 8. Data Validation — kết quả thực chạy\n\nChỉ bảng dưới là các kiểm tra đã thực thi trong phiên notebook này. Các validation.json/verification.md cũ là bằng chứng lịch sử có phạm vi riêng. Assertion thất bại làm notebook dừng; không chuyển lỗi thành PASS.\n\nBài test repository liên quan: [" + TEST_PATHS[TASKS.index(task)] + "](../../" + TEST_PATHS[TASKS.index(task)] + "). Xem `qa/verification.json` và README để phân biệt execution notebook với hồi quy toàn pipeline."),
              code("validation()\nlineage()"),
              md("## 9. Thảo luận kết quả\n\n" + task['discussion']),
              md("## 10. Hạn chế\n\n" + task['limits']),
              md("## 11. Kết luận tác vụ\n\nĐầu vào: " + '; '.join(f"`{g}/{n}`" for g, n in task['inputs']) + ".\n\nChuỗi xử lý đã minh họa: " + ' → '.join(s[0] for s in task['steps']) + ".\n\nĐầu ra pipeline được đối chiếu: " + '; '.join(f"`{g}/{n}`" for g, n in task['outputs']) + ". Số dòng, phép tính và kết quả validation thực thi được ghi ở mục 6–8; PASS chỉ trong phạm vi các kiểm tra đó.\n\nBước tiếp theo: " + task['next'])]
    if task['file'].startswith('13'):
        cells.insert(-7, md("**Đầu ra bàn giao cuối:** `data/research/research-dataset-v1-2026-11-24/runs/base-control-approved-v1-2026-11-24/f5_input.json`, `preparation.json`, `source_lock.json`, `tv1_input.approved.json`, `decision.json`, `manifest.json`. Catalog staging phía trên là nguồn trung gian; không phải payload cuối."))
        cells.insert(2, md("**Giới hạn checkout và cách tái lập.** `recovery/acquisition.json` khác LF/CRLF và `barge-price/scenario_candidates.csv` khác header so với nguồn khóa. Helper đọc ZIP, bản EOL phục hồi trong bộ nhớ và Git blob từ commit ghi trong manifest dataset; chỉ nhận khi SHA-256 trùng expected. Notebook gọi `prepare(request, tables)` và `reconcile_costs` gốc với bảng đúng hash. Không đổi ROOT/REC, không thay guard, không sửa file nguồn. Full exporter/CLI nguyên trạng vẫn bị chặn; đây không phải PASS end-to-end của workspace."))
    notebook = nbf.v4.new_notebook(cells=cells, metadata={
        "kernelspec": {"name": "python3", "display_name": "Python 3.11 (TV2)", "language": "python"},
        "language_info": {"name": "python", "version": "3.11"},
        "tv2_workflow": {"task": task['file'], "read_only": True, "logistics_ready": False},
    })
    for index, cell in enumerate(notebook.cells):
        cell.id = f"{task['file'][:2]}-{index:02d}"
    return notebook


def main():
    for task in TASKS:
        target = HERE / (task['file'] + '.ipynb')
        if target.exists():
            raise FileExistsError(f"Refuse to overwrite existing notebook: {target}")
        nbf.write(make_notebook(task), target)
    print(f"Created {len(TASKS)} new notebooks; old overview untouched.")


if __name__ == '__main__':
    main()
