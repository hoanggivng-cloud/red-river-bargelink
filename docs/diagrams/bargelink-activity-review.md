# Đối chiếu Activity Diagram BargeLink

Ngày: 21/12/2026. Nhánh `chore/local-research-demo-20261218`, mã nguồn tại `f184aad`.

## Bản bàn giao

- [Draw.io chỉnh sửa từng node/connector](bargelink-activity-diagram.drawio).
- [PDF vector một trang A3 dọc](bargelink-activity-diagram.pdf).
- [PNG 3680 × 6568](bargelink-activity-diagram.png), [SVG](bargelink-activity-diagram.svg), [HTML](bargelink-activity-diagram.html).
- [Dữ liệu node, guard, waypoint và nguồn đối chiếu](activity-topdown-source.json).
- [HTML gốc](archive/activity-before-topdown-2026-12-21/bargelink-activity-diagram.html), [PNG gốc](archive/activity-before-topdown-2026-12-21/bargelink-activity-diagram.png). SVG và metadata gốc cũng được giữ trong thư mục này.

## Thay đổi bố cục

Một ảnh tổng quan, trục chính từ trên xuống, ba cột nội dung; EIR bên trái và xem lại/F4/đối chứng bên phải. Action đồng nhất 400 × 104, decision 400 × 128; khoảng ngang giữa các khối chính 100 px. Khoảng dọc action–decision chủ yếu 60 px, action–merge chủ yếu 68 px; các nút điều khiển nhỏ và đường vòng được bố trí riêng để tránh giao cắt.

39 node và 53 connector, waypoint thủ công, toàn bộ đoạn nối ngang/dọc. Arial, trắng đen, action bo nhẹ; initial đen, final có vòng ngoài trắng và tâm đen. Dùng merge cho các nhánh thay thế, không thêm fork/join. Các bước nhiều thao tác dùng Call Behavior Action có ký hiệu UML ở góc; mô tả quy trình con và đường dẫn mã nguồn nằm trong thuộc tính của node Draw.io và JSON, không thêm các trang sơ đồ rời.

41 node của bản gốc đều có ánh xạ trong `nodeSpecs.*.old`; việc gom bước không có nghĩa là bỏ điều kiện kiểm tra. Giữ các vòng sửa dữ liệu, duyệt lại EIR, thử lại, idempotent replay, xem lại kế hoạch, F4 tùy chọn và kết thúc. Bổ sung cách thể hiện xuất báo cáo theo chức năng F13 đã có trong code/BA, không triển khai chức năng mới.

## Đối chiếu logic

| Phạm vi | Cách thể hiện và nguồn |
|---|---|
| Quyền truy cập | Đăng nhập không thay thế kiểm quyền từng API/feature flag. Dùng permission map hiện tại trong `apps/backend/src/auth/auth.permissions.ts`; bảng quyền cũ trong BA có chỗ chưa đồng bộ với các quyền ghi hiện có. |
| Nhập/chọn dữ liệu | Kiểm tra, dry-run và xử lý lỗi nằm trong quy trình con. Form/Excel không tự làm lô tùy ý đủ điều kiện cho research scenario đã ghim. Xem `imports.controller.ts`, `research-planning.service.ts`. |
| F4 | Tùy chọn và độc lập; không tạo plan, không dùng ngưỡng hòa vốn để chặn F5. Xem `research-total-cost.service.ts` và Project Overview. |
| Admission | Kiểm scope, nguồn, registry, snapshot, tham số và idempotency. Yêu cầu trùng trả kế hoạch cũ; sai/xung đột không gọi solver. Xem `research-planning.service.ts`. |
| Tối ưu | Lưu running/attempt/inputSnapshot trước khi gọi HTTP nội bộ. Python giải và validator độc lập R1–R7; endpoint research dùng dữ liệu ghim, không tuyên bố chạy Monte Carlo mới. Xem `research_planning.py`. |
| Kiểm tra và lưu | Kiểm phản hồi/hash/phân bổ/tổng tiền, lease và phiên bản lô/chuyến. Transaction lưu output/trạng thái; chỉ lưu phân bổ khi có phương án. Lỗi lưu được xử lý trong quy trình con, nhánh không có phương án đã lưu hợp lệ báo trạng thái/lỗi và cho sửa tham số; không coi lỗi hoặc INFEASIBLE/TIMEOUT là nghiệm hợp lệ. |
| Đối chứng | ALL_ROAD chỉ chạy khi bật và đủ snapshot; lưu riêng, lỗi không làm thay nghiệm MILP. R7 vi phạm vẫn có cảnh báo tham chiếu. GET đọc dữ liệu; tính lại cho plan cũ cần POST được phép. Không có heuristic runtime. Xem `saved-all-road.service.ts`. |
| Kết quả | Đọc đúng Plan ID, không tự chuyển kế hoạch hoặc bù Mock. Research plan chưa được duyệt lịch chạy không hiển thị Gantt như lịch thực tế. Xem `ResultsPage.tsx`. |
| EIR | Nhánh riêng, OCR → pending → người kiểm tra. Reviewer khác uploader; kiểm candidate/trang/thời gian/hash/revision. Confirmed hoặc rejected có audit; lỗi/race giữ pending để đọc lại/chỉnh sửa. Không tự đưa EIR vào đầu vào F5. Xem `eir-session.controller.ts`, `eir-lifecycle.service.ts`, `eir-persistence.repository.ts`. |
| F13 | Tùy chọn, có nhánh thành công/bị chặn/lỗi và thử lại. Excel hoặc in PDF ở Frontend. `reportBlockReason` còn chặn bundle `real_read_api`; dữ liệu synthetic/phương án/phân bổ/evidence phải hợp lệ. Không khẳng định mọi kế hoạch lưu đều xuất được. Xem `planReport.ts`, `PlanReportDialog.tsx`, `HybridResearchReportPanel.tsx`. |

Tài liệu đối chiếu: `docs/ba/BA-TV4.md`, `docs/ba/RED-RIVER-BARGELINK-PROJECT-OVERVIEW.md`, `docs/research-planning-flow.md`, `docs/api/f8-f13-acceptance-status-v1.md`. Trường hợp BA cũ khác implementation, bản này mô tả hành vi hiện có và ghi rõ giới hạn nghiên cứu.

## Kiểm tra thực chạy

- Kiểm hình học: không giao cắt, chồng đoạn hoặc xuyên node; kiểm bổ sung cả giao điểm tại đầu đoạn, không chỉ giao cắt giữa đoạn. Không dùng chung điểm neo cho các connector khác nhau.
- Kiểm node/guard: các node đều đi tới được từ initial; decision có guard, merge hợp nhất nhánh thay thế, action không có nhiều đầu vào ngầm thành join. Nhãn không đè tuyến nối hoặc nhau theo tọa độ được sinh.
- Render Chromium: không chữ tràn canvas/node, không chữ đè chữ; không tràn trang trên viewport điện thoại. Đã xem ảnh tổng thể và bản render PDF.
- PDF: một trang A3 dọc, 204 đường vector, 0 ảnh raster, Arial được nhúng, chữ chọn được. Action khoảng 9,7 pt, guard nhỏ nhất 8,29 pt ở A3. Nên in A3 hoặc phóng lớn; thu cả ảnh xuống A4 sẽ làm chữ nhỏ.
- PNG 2×: 3680 × 6568. Draw.io là XML một trang, node và đường nối là đối tượng native có thể sửa; không nhúng ảnh thay cho sơ đồ. Chưa chạy giao diện ứng dụng Draw.io để thử thao tác kéo/thả.

Chỉ sửa tài liệu/sơ đồ; không đổi source ứng dụng, DB hoặc dữ liệu nghiệp vụ. Không commit/push. Kiểm tra trên là kiểm tra artifact, không phải kiểm thử tích hợp lại toàn hệ thống.
