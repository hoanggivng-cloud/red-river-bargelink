# F6 Maps V2

## Phạm vi

F6 dựng bản đồ, danh sách tuyến và bảng lô từ phân bổ của kế hoạch đang xem. Bộ chuyển **Phương án MILP** và **Đối chứng ALL_ROAD** chỉ xuất hiện với kế hoạch nghiên cứu đã lưu từ API. Các kết quả Mock và BASE CONTROL giữ luồng hiện có.

ALL_ROAD dùng GET `/api/v1/research-planning/plans/:id/all-road` và các kiểm tra định danh, snapshot, đầu vào, phiên bản và mô hình chi phí dùng chung với F7. F6 ghép lô đối chứng với UUID, giữ container và TEU từ snapshot rồi dùng chi phí và CO₂e của cache. ALL_ROAD là một chế độ xem của cùng kế hoạch. F6 báo trạng thái nếu cache không có hoặc không khớp. Lô thiếu hình học vẫn có trong bảng và tuyến tương ứng được để trống. Xem [adapter F6](../../apps/frontend/src/utils/f6SavedAllRoad.ts) và [API cache](../../apps/frontend/src/api/savedAllRoad.ts).

## Quy ước bản đồ

| Thành phần | Màu và kiểu đường |
| --- | --- |
| Xe tải trực tiếp | Navy, nét liền khi có hình học OSM |
| Xe tải gom hàng ra ICD | Amber, nét liền khi có hình học OSM |
| Sà lan | Teal, nét đứt, tham chiếu hình học sông OSM |
| Trung chuyển giữa cổng và bến | Xám, nét chấm minh họa |

Đường bộ thiếu hình học trong chế độ MILP có thể hiển thị nét minh họa kèm nhãn. ALL_ROAD chỉ vẽ đường bộ OSM. Card dùng ba hàng cho phương thức và trạng thái hình học, mã điểm đầu đến mã điểm cuối, rồi số lô, container và TEU. Mã chuyến rút gọn như J1 và J2 vẫn có mã đầy đủ trong tooltip và chi tiết.

Các chặng trung chuyển ICD và cảng do frontend dựng để nối các điểm đã biết trên giao diện. Phân bổ nghiệp vụ vẫn là theo lô, phương thức và chuyến. Chi phí và phát thải thuộc phân bổ lô. Animation trên mũi tên mô tả hướng, không biểu diễn vị trí GPS trực tiếp. Xem [mô hình tuyến](../../apps/frontend/src/utils/f6FullRouteMap.ts) và [quy ước hiển thị](../../apps/frontend/src/components/results/f6MapStyle.ts).

## Nguồn GIS và giới hạn

- [Hình học sông F6](../../apps/frontend/src/data/f6WaterwayReference.ts) là bản trích xuất hiển thị từ các way `waterway=river` của OpenStreetMap. Metadata snapshot trong source ghi `2026-12-21T16:10:20Z`. SHA-256 của phản hồi Overpass lưu trong hồ sơ là `9cb6bea4df11ca052039d2d446f1606e1683e761682b1a1d6badbc1489b47014`. Kiểm tra trước commit đối chiếu 314 đỉnh và 313 cạnh liên tiếp với bản gốc, từ nút OSM `642160555` đến `1336524970`. Vòng tròn đánh dấu đỉnh cuối có dữ liệu trên phía sông. Đoạn tới bến TC-HICT để trống vì chưa có hình học kết nối được xác minh. Bộ tọa độ là tham chiếu GIS để hiển thị, chưa xác minh luồng chạy tàu và không dùng để tính quãng đường nghiệp vụ, chi phí hoặc phát thải.
- Hình học đường bộ lấy từ [bộ polyline hiện có](../../apps/frontend/src/data/roadRouteGeometries.v1.json). Bản đồ Leaflet giữ attribution © OpenStreetMap contributors. Dữ liệu trích xuất từ OSM trong nhánh này tiếp tục theo ODbL 1.0. [Attribution và giấy phép](https://www.openstreetmap.org/copyright) · [Toàn văn ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/)
- Các điểm chữ Bắc Ninh, Hải Dương và Hải Phòng lấy từ GeoNames và chỉ làm nhãn bản đồ. [GeoNames, Creative Commons Attribution](https://www.geonames.org/about.html) · [Bắc Ninh](https://www.geonames.org/1591449/bac-ninh.html) · [Hải Dương](https://www.geonames.org/1581326/hai-duong.html) · [Hải Phòng](https://www.geonames.org/1581298/haiphong.html)
- `PORT001_BERTH` của DB DATA-18C là `20.802075, 106.905131`. [Điểm nghiên cứu frontend](../../apps/frontend/src/data/researchNodes.ts) là `20.790485, 106.912229`. Chênh lệch chờ TV2 xử lý. Không hoán đổi tọa độ giữa các nguồn.

## Chạy thử và demo

Từ checkout riêng, dùng Node và npm theo [hướng dẫn bàn giao](../team-rbac-v3-fresh-clone.md). Sau khi có Backend phát triển đã được cấp quyền, đặt `VITE_API_BASE_URL` theo `apps/frontend/.env.example` và khởi động trên cổng trống của môi trường riêng.

```bash
cd apps/frontend
npm ci
npm run lint
npm run typecheck
npm run build
node --test --test-concurrency=1 tests/f6*.test.mjs tests/f7*.test.mjs tests/saved-all-road.test.mjs tests/f1-map-catalog.test.mjs
npm run dev -- --host 127.0.0.1 --port 5497 --strictPort
```

Bài kiểm thử tùy chọn với dữ liệu kế hoạch đã lưu đọc các JSON từ thư mục bằng chứng riêng, không yêu cầu fixture nhạy cảm trong Git. Dùng `BARGELINK_F6_COMPARISON_EVIDENCE` và `BARGELINK_F6_CARDS_EVIDENCE` trỏ đến thư mục có `plan.json`, `cache.json` và `locations.json` lấy qua GET từ môi trường được phép. Đặt `BARGELINK_F6_CARDS_OUTPUT` thành đường dẫn file kết quả ngoài checkout. Không gửi POST để tạo cache trong quá trình nghiệm thu.

Trên 5197, mở Kết quả vận tải của `HYB_LOW_DRY_R1` từ kế hoạch `1b0a336d-7574-4633-8512-ac954be9ea67`. So sánh hai chế độ trên cùng tập **11 lô, 26 container, 39 TEU**. MILP là **125.034.200 VND, 3.248 kg CO₂e** và dùng hai chuyến sà lan. ALL_ROAD là **169.899.600 VND, 5.644 kg CO₂e**, với sáu tuyến xe tải OSM. Kiểm nút chọn lô, chọn tuyến, zoom, vừa khung, chú giải và attribution OSM. Đây là kết quả nghiên cứu bán giả lập.

Rollback demo chỉ đổi Frontend. Trước khi dừng, xác minh PID, thời điểm khởi động, argv, thư mục làm việc và cổng. Giữ snapshot hiện hành, chỉ dừng tiến trình Frontend đã xác minh, rồi chạy launcher phục hồi của bản Frontend trước khi triển khai sau khi cổng trống. Kiểm lại HTTP và Backend health. Backend, Optimizer, OCR, DB và cache giữ nguyên.

## Nghiệm thu

Bố cục trên preview đã được duyệt trước khi triển khai. Kiểm tra khi chuyển 5197 đã đạt lint, typecheck, build và 80 bài hồi quy có kiểm dữ liệu lưu. Các thao tác trực quan trên trình duyệt 5197 chưa được chạy qua công cụ kiểm tra. Giới hạn hình học thủy và sai lệch PORT001_BERTH vẫn mở.
