# Research planning live — 14/12/2026

Branch `feature/backend-research-planning-flow`, base `98adfa7`. Giữ nguyên các thay đổi CORS/bộ nhớ trước đó; chưa commit/push. Phạm vi và cách dựng lại: [workflow](../../research-planning-flow.md).

## Môi trường thật

- Docker PostgreSQL 16/PostGIS, DB riêng `bargelink_tv2_live_research_20261214` qua host `127.0.0.1:55440`. Chín migrations đã áp dụng, gồm bảng `research_scenario` mới. DB cũ `bargelink` giữ nguyên, SQL xác nhận 0 lô.
- NestJS `127.0.0.1:3000`; Optimizer trong Docker network nội bộ; Frontend Docker `http://127.0.0.1:5174`. Cổng 5173 bị tiến trình khác chiếm nên không dừng tiến trình đó. CORS local gồm localhost/127.0.0.1 cho 5173 và 5174. Gate mới bật riêng ở local development; các gate EIR/BASE/worker không được mở kèm.
- Read-only mount `data/` vào Backend/Optimizer. Import source TV2 + Hybrid từ artifact đã ghim, không sửa file nguồn.
- SQL: 12 địa điểm inactive/PENDING/logisticsReady=false; 8 inventory; 24 research routes; 30 research scenarios; 671 lô / 1.666 container / 2.694 TEU qua tất cả kịch bản; 90 chuyến giả định; 2.774 hệ số giá synthetic. Các hệ số này không phải bảng báo giá vận hành.
- Import lần hai: coordinates 12 skipped/0 updated; inventory 8 skipped; routes 24 skipped; scenarios 30 skipped/0 imported. Không tăng số lô/chuyến/giá.

## Solver HTTP → persist → F6

Production frontend API client gọi NestJS, NestJS gọi Python thật; không đọc evidence để thay cho kết quả solve. Scenario `HYB_MEDIUM_WET_R3`, beta=1000 bps, 26 lô / 53 container / 87 TEU:

| Mode | Tham số explicit | Chi phí VND | CO₂e kg | Kết quả |
|---|---|---:|---:|---|
| cheapest | không epsilon/delta | 287041000 | 8184 | succeeded, 26 allocations |
| balanced | epsilon=9525 (tham khảo trong source) | 287041000 | 8184 | succeeded, 26 allocations |
| green | delta=7040496 (tham khảo trong source) | 290093500 | 8031 | succeeded, 26 allocations |

Tham số epsilon/delta là giả định nghiên cứu được hiển thị cho người dùng sửa, không phải chính sách đã duyệt. Các mode dùng cùng MILP core, nguyên lô, validator không có vi phạm. Tests đối chiếu F6 adapter: 26 allocation đủ metadata từ input snapshot, tổng 87 TEU, domain synthetic.

Live test còn kiểm: same-key replay cùng Plan ID/26 allocations, khác request cùng key trả 409; chọn 3 lô chỉ lưu 3 allocations; balanced epsilon=0 lưu trạng thái infeasible và 0 allocations; UUID lô scenario khác trả 400. Artifact [http-integration.log](http-integration.log) ghi ID và giá trị thực của lượt cuối.

Guard drift được kiểm trên DB nghiên cứu: tạm đổi số container của một lô, mùa một chuyến, số tiền một hệ số giá; từng request trả 409 trước tạo plan. Khôi phục giá trị và timestamp gốc trong `finally`. Plan count giữ nguyên 11, replay plan hợp lệ sau khôi phục trả succeeded/26 allocations. SQL sau các lượt test ghi 11 kế hoạch (9 succeeded/2 infeasible), 188 assignments, 11 attempts; đây là các lần kiểm thử thật, không phải seed plan giả.

## Browser

Chrome headless 158, profile riêng, không dùng phiên Chrome cá nhân. Công cụ `node_repl`/Computer Use không có trong toolset; kiểm tra web dùng CDP trên browser test riêng. Đã thao tác đăng nhập Demo, chọn Backend, xem dashboard, chọn Kế hoạch tuần/default R3, bấm tối ưu và mở kết quả đã lưu. POST research plan trả 201; GET plan/allocations/locations trả 200. Giá trị 26/53/87, 287.041.000 VND và 8184 kgCO₂e khớp HTTP/SQL.

Lần reload đầu phát hiện Demo session đặt lại Mock; đã sửa để nhớ lựa chọn nguồn trong sessionStorage và tôn trọng `source=api` trong deep link. Sau sửa, reload saved plan và reload Overview vẫn dùng Backend; không tự đổi sang dữ liệu Mock. Có screenshot [saved-plan.png](saved-plan.png), [backend-overview.png](backend-overview.png), [planning-mobile.png](planning-mobile.png) và [browser-summary.json](browser-summary.json). Viewport 1440×1000 và planning 390×1000 không có document overflow, không có JavaScript exception trong lượt kiểm tra. EIR read trả 404 vì gate vẫn đóng; không trình bày đó là lỗi luồng planning.

F6 vẫn giữ source synthetic, không vẽ Gantt từ lịch giả định thành lịch vận hành. Không có polyline route thực nên map chỉ dùng các điểm có provenance. Chưa kiểm thử trên thiết bị LAN thật.

## Kiểm tra code

- Backend lint/typecheck/build PASS; full Jest 451 PASS / 67 gated SKIP. Sau bổ sung guard tuyến/mùa/biểu phí, lint/typecheck/Docker build và focused 12 tests cùng drift/replay live đạt.
- Frontend lint/typecheck/build PASS; full suite 125 PASS / 8 gated SKIP / 0 FAIL; live opt-in 2/2 PASS. Sau chỉnh copy và xóa kết quả cũ khi thay tham số, lint/typecheck/Docker build PASS và browser planning kiểm tra lại.
- Optimizer Ruff PASS; full pytest cuối 453 PASS / 10 interop/perf deselected. Có sửa ngắn ID cho test JSON sâu để PYTEST_CURRENT_TEST không vượt giới hạn environment trên Windows, không giảm payload test. Lần đầu còn lỗi temp permission, lần sau dùng basetemp riêng và rút ngắn ID rồi chạy lại đạt.
- `git diff --check` PASS; không thay dữ liệu nguồn trong `data/`. Không có nghiệm thu OCR performance, 120-lot performance hay production authentication trong lượt này.
