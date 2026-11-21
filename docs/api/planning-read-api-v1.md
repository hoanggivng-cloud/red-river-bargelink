# Planning read API v1 (đề xuất)

**Trạng thái:** API đọc đề xuất trên branch `feature/backend-planning`; cần Technical Lead/TV1 xác nhận contract. API không tạo kế hoạch hoặc phân bổ và không gọi Python Optimizer.

## Endpoints

### `GET /api/v1/plans`

Query params:

- `page`: số nguyên từ 1, mặc định `1`.
- `limit`: số nguyên 1–100, mặc định `20`.
- `status`: tùy chọn, một trong `queued`, `running`, `succeeded`, `feasible`, `infeasible`, `timed_out`, `failed`.

Kết quả sắp theo `createdAt DESC, id DESC`, có `data` và `meta` (`page`, `limit`, `total`, `totalPages`). Decimal được trả dưới dạng chuỗi thập phân; `randomSeed` BigInt được trả dưới dạng chuỗi; timestamp là ISO 8601 UTC.

### `GET /api/v1/plans/:id`

Trả trường kế hoạch, `inputSnapshot`, `outputSnapshot` cùng danh sách `assignments` theo thứ tự thời gian ổn định. Giá trị Decimal trong kế hoạch và phân bổ là chuỗi; snapshot JSON được trả nguyên dạng từ JSONB. API không ghép dữ liệu hiện hành của lô/chuyến vào bản ghi lịch sử.

### `GET /api/v1/plans/:id/allocations`

Trả danh sách phân bổ thuộc kế hoạch đã có, phân trang bằng `page` và `limit`, sắp theo `createdAt ASC, id ASC`. Kế hoạch không tồn tại trả 404; danh sách rỗng của kế hoạch tồn tại trả 200.

ID sai định dạng và query sai trả 400. Kế hoạch không tồn tại trả 404.

## Căn cứ schema

`ke_hoach` lưu UUID, trạng thái, objective, `risk_beta`, tùy chọn emission limit, cửa sổ thời gian, seed BigInt, phiên bản solver, JSONB snapshot input/output và tổng chi phí/phát thải. `phan_bo` có FK tới kế hoạch, lô hàng và chuyến sà lan tùy chọn; cặp `(ke_hoach_id, lo_hang_id)` unique. Check constraint yêu cầu chuyến nếu mode là `barge` và cấm chuyến nếu mode là `truck`.

Schema phân bổ nguyên lô, không có số lượng container/TEU riêng trên `phan_bo`. TEU suy ra từ lô (`20FT = 1 TEU`, `40FT = 2 TEU`); không thể biểu diễn chia một lô qua nhiều phân bổ trong cùng kế hoạch vì unique constraint.

## Giới hạn và quyết định còn mở

- `optimizer-contract.md` vẫn là DRAFT; route F5, request/response fields, mã lỗi và ownership/lifecycle chưa chốt. D13 chỉ đề xuất chạy bất đồng bộ `202 + job id`, đang chờ TV1 quyết định.
- Các trạng thái trong enum schema không định nghĩa state transition, quyền khởi chạy, retry, cancellation hoặc thời điểm tạo hàng `ke_hoach`.
- `phan_bo` được mô tả như kết quả solver. Chưa có quyết định cho phép người dùng tạo/sửa phân bổ thủ công; API v1 chỉ đọc.
- Snapshot input/output được đọc nguyên trạng. Schema không có trigger bảo vệ write-once; mọi write endpoint sau này cần contract và giao dịch bảo toàn snapshot được duyệt trước.
- Quy tắc kiểm tra phù hợp tuyến/chuyến, thời gian, sức chứa TEU và tổng phân bổ cần solver/validator contract. Read API không giả lập hoặc tái tính các kết quả đó.
