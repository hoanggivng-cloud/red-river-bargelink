# Tích hợp node ICD Quế Võ – 20/10/2026

## Kiểm tra kiến trúc

Đã kiểm tra cây data/, locations_schema.md, header locations/nodes/manual_coordinates, normalize_locations.py và geospatial/build_nodes.py. locations.csv hiện là danh mục 8 KCN. nodes.csv là allowlist điểm đã xác minh, nodes_pending.csv là staging. Schema nodes hiện không có facility_id/node_type chi tiết; giữ nguyên header, không tự thêm cột vào hợp đồng hiện có.

Prisma schema hiện chưa có domain model (để TV5 triển khai). Không tìm thấy bộ đọc nodes.csv/locations.csv hay khóa ngoại node trong apps/backend hoặc services/optimizer. docs/api/optimizer-contract.md là draft v0.1, mới có health; cấu trúc điểm đi/đích nghiệp vụ chưa chốt. Không thay đổi code/Prisma/contract của các thành phần này.

## File và ánh xạ

- `collection/manual_logistics_nodes.csv`: hai bản ghi do người dùng cung cấp, facility_id=ICD001, node_type=ICD_GATE/BARGE_TERMINAL, EPSG:4326, PENDING, logistics_ready=false; quote và file ghi lời cung cấp, source_url/accessed_at để trống. recorded_at chỉ là thời gian tiếp nhận.
- `collection/manual_logistics_nodes_evidence.md`: ghi lời cung cấp và hạn chế, không tạo bằng chứng bản đồ.
- `processed/logistics_node_details.csv`: sinh từ script, giữ facility_id và node_type chi tiết để máy đọc được quan hệ cơ sở mà không đổi schema nodes.
- `processed/nodes_pending.csv`: thêm ICD001_GATE và ICD001_BERTH. Ánh xạ type tương thích lần lượt ICD và BERTH. coordinate_type=UNKNOWN vì chưa xác minh vai trò vật lý, không tự gán GATE từ tên. Giữ 15 dòng cũ; tổng 17 dòng, gồm 8 KCN và đúng 2 node ICD mới.
- `processed/nodes.csv`: giữ nguyên các dòng đã có, không thêm hai điểm PENDING. Lần này file vẫn chỉ có header.
- `source_registry.csv`/`param_catalog.csv`: bốn tham số tọa độ mới trong namespace GEO., registry GEO_MANUAL_*; derived/estimated, confidence=low, không mượn nguồn dịch vụ ICD để xác nhận tọa độ.
- `data_gaps.csv`: duyệt tọa độ/cổng/bến và bổ sung URL bản đồ/accessed_at; `geospatial_data_quality_report.md` là báo cáo sinh lại.
- Script thay đổi: `geospatial/build_nodes.py`; kiểm thử: `tests/test_geospatial.py`. `normalize_locations.py` giữ nguyên logic KCN và bảo toàn namespace GEO khi chạy lại.

Node ICD001 đã có là cơ sở cha trong staging, không phải tọa độ cổng/bến. BERTH001 là mục nhắc lịch sử chưa định vị; giữ nguyên ID và dữ liệu, không tự gộp với ICD001_BERTH. Chưa có bằng chứng hai mục bến chỉ cùng một vị trí thực tế.

## Mạng logic dự kiến, chưa phải routes có thể khai thác

```text
KCN001…KCN008 (tọa độ PENDING trong locations.csv)
  -- ROAD / PENDING --> ICD001_GATE
  -- INTERNAL_TRANSFER / PENDING --> ICD001_BERTH
  -- WATERWAY / PENDING --> HAI_PHONG_TERMINAL (placeholder, chưa chọn)
```

Hai điểm con có facility_id=ICD001 trong bảng chi tiết. HAI_PHONG_TERMINAL chỉ là ký hiệu trong tài liệu, không tạo node hay khóa ngoại giả. Không sinh routes.csv, không tự chọn terminal hoặc đồng nhất điểm bến; không tính đường thẳng thành khoảng cách thủy, không thêm phí/thời gian/lịch/sức chở. Mọi cạnh trong sơ đồ là ý định mạng, chưa chứng minh khả năng khai thác.

## Validation và giới hạn

Lệnh chạy: `python data/normalize_locations.py`, sau đó `python data/geospatial/build_nodes.py`. Kiểm tra không ghi: thêm `--check` cho mỗi script. Kiểm thử: `python -m unittest discover -s data/tests -p "test_*.py"`.

PASS kỹ thuật cần gồm: 8 KCN/tọa độ không đổi, đúng hai ID mới, ID duy nhất, EPSG:4326, lat/lon hợp lệ, facility cha tồn tại và chung ICD001, PENDING và false, không đưa vào official, chạy lại không thêm trùng, giữ nguồn đã có. PASS kỹ thuật không đồng nghĩa tọa độ đúng cổng/cầu tàu.

FAIL độ đầy đủ nguồn theo check-data: hai điểm ICD (bốn dòng registry tọa độ) thiếu URL bản đồ và thời gian truy cập. Cần bản đồ gốc, kiểm tra cổng xe container, đường tiếp cận, vị trí cầu tàu/neo cập, reviewer và ngày xác minh; dữ liệu dịch vụ tuyến hiện hành và terminal đích cũng chưa đủ. Toàn dự án vẫn thiếu raw/nodes.csv và raw/routes.csv theo checklist nền. Không đánh VERIFIED hoặc logistics_ready=true.
