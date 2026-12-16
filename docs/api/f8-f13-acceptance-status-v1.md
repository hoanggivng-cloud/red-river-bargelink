# F8–F13: trạng thái nghiệm thu và F10 cho luồng phiên (16/12/2026)

Phạm vi: nhóm C của đợt nghiệm thu 16/12/2026. Tài liệu ghi lại chức năng đã làm được thật và các blocker. Không có số liệu, baseline hay kết quả nào được suy diễn.

## F10: thống kê thời gian từ EIR đã xác nhận (đã triển khai)

`GET /api/v1/eirs/session/statistics/travel-times?minHours&maxHours&minSamples`

- Gate: dùng chung với luồng EIR phiên (`EIR_SESSION_WORKFLOW_ENABLED`, `AUTH_ENABLED`, `loopback_http`, development/test, peer loopback). Gate tắt thì trả 404.
- Quyền: `eir:read`. Không có phiên trả 401; có phiên nhưng thiếu quyền trả 403. Response có `Cache-Control: no-store`.
- Tham số: `minHours`/`maxHours` phải ≥ 0 và `minHours < maxHours`; `minSamples` là số nguyên ≥ 1. Sai thì trả 400 `EIR_STATISTICS_RULES_INVALID`. Mặc định: 0,5 h / 120 h / 1, giống luồng demo.
- Dữ liệu đầu vào chỉ gồm `phieu_eir` thỏa cả ba điều kiện: `trang_thai = confirmed`, `nhan_du_lieu = synthetic`, có `uploader_user_id` (tức tải lên qua phiên đã xác minh). Các trang lấy từ `du_lieu_da_xac_nhan` (`tv5.eir-confirmed-data.v1`), không lấy đề xuất OCR.
- Khử trùng: mỗi SHA-256 chỉ tính một lần, giữ phiếu xác nhận sớm nhất. Các phiếu trùng còn lại được liệt kê trong `exclusions` (`DUPLICATE_CONTENT`, `keptDocumentId`).
- Tách nguồn gốc: không đọc kho JSON local-demo và không đọc phiếu legacy dev-token. `provenance.source = postgresql_session_workflow`. Trên giao diện, panel này đứng riêng, không cộng với thống kê demo.
- Khi chưa có trang nào đủ trường: `response = null`, không gọi Python, không hiển thị số liệu.
- Lỗi upstream: 504 `EIR_TRAVEL_TIMES_TIMEOUT`, 422 `EIR_TRAVEL_TIMES_INVALID`, 502 `EIR_TRAVEL_TIMES_UPSTREAM_FAILED`. Vượt 10 000 bản ghi (giới hạn của `services/ocr`) thì trả 422 `EIR_STATISTICS_TOO_MANY_RECORDS`.
- Mùa được tính theo giờ Asia/Ho_Chi_Minh, tháng 5–10 là FLOOD, cùng quy ước với luồng demo.

Kiểm thử:
- Unit: `eir-session-statistics.service.spec.ts`.
- Integration PostgreSQL: `eir-session.integration.spec.ts`, kiểm 401/403/400, chỉ trang đã xác nhận, không có phiếu đang chờ, không trùng `record_id`, số đếm khớp DB.
- Frontend: `tests/eir-session.test.mjs`.

## Blocker (không triển khai giả)

| Chức năng | Phân loại | Bằng chứng | Điều kiện mở |
|---|---|---|---|
| F7 «luật kinh nghiệm» | BLOCKED_BY_CONTRACT | Optimizer trả `heuristic_status = NOT_IMPLEMENTED`. BA-TV4 OQ-07: tên và định nghĩa baseline (GREEDY hay ALL_MULTIMODAL) đang PENDING_APPROVAL | TV1/TV5/TV4 chốt định nghĩa, metric và contract. Phần MILP vs ALL_ROAD trên cùng input đã có (`GET /research-planning/plans/:id/cost-comparison`) |
| F8 khóa phân bổ | BLOCKED_BY_CONTRACT | Lõi MILP/validator có thực thi R6, nhưng hợp đồng HTTP v2 mà NestJS dùng từ chối khóa: `http_v2.check_size_and_locks` trả 422 `f5_input.model.locks must be empty or absent in v2` | TV1 phát hành contract nhận khóa, có validator R6 phía HTTP. Chưa có contract thì không làm nút khóa chỉ nằm ở UI |
| F9 chia chi phí theo TEU | BLOCKED_BY_CONTRACT | BA-TV4 FR-F9-01: «công thức, phí chung/riêng và đơn vị chưa chốt (TV1, TV2)» | TV1/TV2 chốt công thức |
| F11 tổng hợp xanh theo tuần | BLOCKED_BY_CONTRACT | FR-F11-01..03 chỉ yêu cầu chỉ số theo từng kế hoạch, và phần này đã có. Không có trạng thái «kế hoạch được chọn» cho một tuần, nên cộng CO₂e của các phương án thay thế (rẻ nhất/xanh nhất/chạy lại) sẽ đếm trùng | Định nghĩa kế hoạch đại diện cho tuần (phê duyệt/chọn) và quy tắc tổng hợp |
| F12 what-if thật | BLOCKED_BY_CONTRACT | Sáu nhóm kịch bản (giá dầu, phí hạ tầng, BOT, nâng hạ, tần suất sà lan, ưu tiên cầu bến) đều cần đổi thành phần chi phí hoặc lịch chuyến. Đầu vào nghiên cứu bị ghim bằng manifest SHA-256, và HTTP v2 không có tham số nhiễu | Contract cho biến thể kịch bản dẫn xuất, có provenance. Hiện F12 chỉ đọc bằng chứng offline đã xác minh, nút chạy vẫn khóa |
| F13 xuất báo cáo | Giữ nguyên | Đã có xuất workbook/print với 6 digest bằng chứng và kiểm tra lại byte nguồn (test frontend F13) | Không có thay đổi Backend trong đợt này |
