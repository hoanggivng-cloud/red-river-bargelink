# Tọa độ và tuyến đường bộ nghiên cứu phiên bản một

[Báo cáo kết quả](report.md) trình bày 12 điểm đã được người dùng duyệt dùng cho nghiên cứu, 16 tuyến tính lại và so sánh baseline. `RESEARCH_APPROVED` là phê duyệt mục đích nghiên cứu; mọi điểm/tuyến vẫn PENDING, logistics_ready=false. Không tuyến nào là tuyến container đã được xác minh.

## Các tệp

| Tệp | Nội dung |
|---|---|
| selection.json và approval.md | Chọn đúng nguồn tọa độ trong hồ sơ IDENTITY; quyết định phê duyệt nghiên cứu |
| schema.json | Schema riêng, tách research_approval_status với verification_status và vai trò điểm |
| nodes.csv | 12 điểm; KCN005 chỉ đại diện Yên Phong II-C (Viglacera) |
| snaps.csv và endpoint_comparison.csv | 10 endpoint đường bộ snap theo EPSG:32648; so với điểm/snap cũ |
| routes.csv | 16 tuyến ngắn nhất trên graph gốc, chưa loại tag cấm |
| routes_exclude_explicit_no_private.csv | 16 tuyến đối chiếu sau loại cạnh no/private theo chính sách bảo thủ |
| restrictions.csv | Từng cạnh/tag trên từng tuyến; không suy tải trọng hoặc giờ chạy khi thiếu xe/lịch |
| graph_tag_inventory.csv | Kiểm kê tag thực được lưu trong graph |
| baseline_check.csv | Tái lập 16 khoảng cách cũ từ graph và tọa độ cũ |
| evidence/ | JSON từng tuyến và kịch bản; node chain, edge u/v/key, OSM way ID, length và tag |
| comparison.json | Các số liệu dẫn xuất có thể đối chiếu máy đọc |
| source_registry.csv và param_catalog.csv | Namespace RESEARCH_V1 riêng; không thay registry/catalog baseline |
| protected_inputs.json | Hash trước tác vụ của 142 file nguồn/baseline/code đã đọc được, gồm graph; bỏ cache sinh và không chạm stash |
| manifest.json | Hash input/output, phiên bản dependency, metadata graph và thời điểm chạy thực tế |
| verification.md | Kết quả tests và tái lập thực chạy sau khi hoàn tất |

Các tọa độ có nguồn lời người dùng và còn thiếu URL/UTC vẫn để trống, không coi phê duyệt nghiên cứu là bằng chứng xác minh. Registry dẫn xuất đường đi dùng repo URI của graph; accessed_at là thời điểm UTC đọc graph cục bộ thực tế, được giữ trong manifest để kiểm lại, không phải truy cập website/OSM mới. Delta âm là chênh lệch có dấu, không phải cước hoặc khoảng cách âm.

Graph gốc và manifest thu thập gốc được giữ nguyên. SHA-256 graph phải khớp digest gốc. Drift EOL của processed với một số manifest lịch sử vẫn là vấn đề tồn tại; hash phiên bản mới chỉ ghi byte input thực tế, không sửa digest cũ để xanh.

## Chạy lại từ thư mục gốc repo

```powershell
.tools/road-routing/Scripts/python.exe data/road_routing/research_routes.py --check
.tools/road-routing/Scripts/python.exe -m unittest discover -s data/tests -p 'test_*.py'
.tools/road-routing/Scripts/python.exe data/pipeline.py --check
```

`--check` đọc lại graph gốc, snap lại cả điểm cũ và mới, tái lập baseline, tính lại hai kịch bản và so byte toàn bộ artifact sinh. Không gọi mạng và không sửa file. `--build` chỉ ghi artifact bên trong thư mục phiên bản này, không gọi writer routing baseline; chỉ dùng khi tạo/review phiên bản mới có chủ đích. Giữ lại graph cục bộ và các input ghi trong manifest khi bàn giao để có thể tái lập.

Các graph rất nhỏ trong unit test là fixture kiểm thuật toán, không được xuất làm dữ liệu nghiên cứu. Mọi khoảng cách trong CSV phiên bản này đều từ graph OSM thật có hash, không có đường thẳng thay thế.
