# Nhật ký quyết định – Hợp đồng Optimizer (D1–D14)

- **Nguồn câu hỏi:** TV1 → TV5, ngày 25/10/2026
- **Người phản hồi:** TV5 (Backend)
- **Tài liệu chính thức:** `docs/api/optimizer-contract.md` (hiện DRAFT v0.1)
- **Issue theo dõi:** #<số issue cha>
- **Trạng thái tài liệu:** TV5 đề xuất, chờ TV1 xác nhận. Chưa mục nào là "đã chốt".

## Quy ước trạng thái

| Trạng thái | Ý nghĩa |
|---|---|
| TV5 ĐỀ XUẤT | TV5 đã trả lời, chờ TV1 xác nhận |
| CHỜ NGƯỜI KHÁC | Cần Owner khác quyết (ghi rõ ai) |
| PENDING | Chưa có bằng chứng, không chốt |
| ĐÃ CHỐT | Owner liên quan đã xác nhận bằng văn bản (điền ngày) |

Quyết định kỹ thuật cuối cùng thuộc TV1. TV4 xác nhận nghiệp vụ. TV2 xác nhận nguồn dữ liệu.

## Nhóm A – Mở route F4

### D1. Route F4
- **Quyết định:** Optimizer `POST /v1/breakeven` (chỉ NestJS gọi). Public `POST /api/v1/hoa-von`, DTO `BreakevenRequestDto` / `BreakevenResponseDto`.
- **Trạng thái:** TV5 ĐỀ XUẤT

### D2. Ai cộng các khoản chi phí
- **Quyết định:** NestJS gửi từng khoản phí kèm nguồn, optimizer tự cộng và kiểm tra đơn vị. NestJS không tự tính tổng.
- **Đề nghị thêm:** response có `breakdown` theo `item_id` để UI không phải tính lại.
- **Trạng thái:** TV5 ĐỀ XUẤT

### D3. Mã lỗi và trạng thái
- **Quyết định:** giữ bộ mã của TV1. NestJS map như sau.

| Tình huống | HTTP public | Ghi chú |
|---|---|---|
| DTO sai tại NestJS | 400 | class-validator, chặn trước khi gọi optimizer |
| Optimizer trả 422 (`INVALID_INPUT`, `COST_UNIT_MISMATCH`, `DUPLICATE_COST_ITEM`, `SYNTHETIC_NOT_ALLOWED`) | 422 | giữ nguyên `code` trong body lỗi chuẩn |
| Optimizer lỗi 5xx hoặc không kết nối được | 502 `OPTIMIZER_UNAVAILABLE` | |
| Quá thời gian chờ | 504 `OPTIMIZER_TIMEOUT` | |
| Optimizer trả 200 kèm `status` (`OK`, `NO_BREAKEVEN`, `INSUFFICIENT_DATA`, `BARGE_RISK_INFEASIBLE`, `BARGE_CAPACITY_INFEASIBLE`) | 200 | trả nguyên, UI hiển thị theo `status` |

- **Đề nghị thêm:** `INSUFFICIENT_DATA` kèm `missing_items`. `SYNTHETIC_NOT_ALLOWED` dùng thông báo tiếng Việt riêng.
- **Trạng thái:** TV5 ĐỀ XUẤT

### D8. Dữ liệu synthetic
- **Quyết định:** optimizer mặc định từ chối input synthetic. `allow_synthetic` do NestJS quyết theo biến môi trường `ALLOW_SYNTHETIC` (mặc định `false`, chỉ bật ở demo/UAT). DTO public không nhận cờ này từ frontend. Kết quả luôn gắn `data_status`. UI hiện nhãn "DỮ LIỆU MÔ PHỎNG".
- **Cần thống nhất:** buổi demo chạy ở chế độ synthetic có nhãn (vì chưa có cước và lịch sà lan có nguồn).
- **Trạng thái:** TV5 ĐỀ XUẤT (cần TV1 và TV4)

### D9. Kiểu số
- **Quyết định:** VND lưu `BigInt`, API trả number (kiểm `Number.isSafeInteger`). Tỷ lệ/xác suất lưu `Decimal`, NestJS gửi dạng chuỗi. Điểm hòa vốn và p\* lưu `String` (ví dụ `"50/3"`).
- **Trạng thái:** TV5 ĐỀ XUẤT

### D10. Phiên bản hợp đồng
- **Quyết định:** `contract_version` bắt buộc ở request và response, lưu trong snapshot. Đề nghị `/health` của optimizer báo version hỗ trợ.
- **Trạng thái:** TV5 ĐỀ XUẤT

### D11. Cấu trúc khoản phí
- **Quyết định:** đồng ý cấu trúc của TV1 (`item_id`, `applies_to`, `basis`, `amount_vnd`, `status`, `container_type`, `source_id`).
- **Bổ sung:** cùng khoản phí có nhiều phiên bản theo `valid_from` / `valid_to` (biểu phí TC-HICT có bản 02/2026 và 04/2026). `item_id` chỉ cần duy nhất trong một request. NestJS chọn bản hiệu lực theo ngày kế hoạch rồi gửi sang. Thêm bảng nguồn dữ liệu (`source_url`, `accessed_at`, `valid_from`, `confidence_level`).
- **Danh mục COMMON / ROAD / MULTIMODAL:** PENDING, chờ TV2 đối chiếu biểu phí thật. Không gán trước.
- **Trạng thái:** TV5 ĐỀ XUẤT + CHỜ TV2

## Nhóm B – Trước khi làm F5 / MILP

### D4. Enum mùa
- **Quyết định:** `DRY`, `FLOOD`. Ranh giới ngày lưu trong bảng cấu hình có `source_id`, không hardcode.
- **Trạng thái:** CHỜ TV2 (ranh giới mùa)

### D5. n_l là container hay TEU
- **Quyết định:** `lo_hang` lưu số container và loại container (20/40). TEU tính ra, không cho nhập tay.
- **Câu hỏi cho TV1:** một lô có thể trộn 20ft và 40ft không? Nếu có, schema phải khác.
- **Trạng thái:** CHỜ TV1

### D6. R5 và R7 khi để trống
- **Quyết định:** `K Int?` và `ε Decimal?` nullable. `null` = không ràng buộc (khác `0`). UI hiển thị "Không giới hạn".
- **Trạng thái:** CHỜ TV4 (xác nhận UAT)

### D7. Hai phương án bằng chi phí
- **Quyết định:** thêm `INDIFFERENT` vào enum trạng thái. Lựa chọn của người dùng lưu cùng kế hoạch.
- **Trạng thái:** TV5 ĐỀ XUẤT

### D12. R2 khi sức chở sà lan lẻ
- **Đề nghị đổi:** thêm ràng buộc số container 40ft ≤ ⌊Q/2⌋ mỗi chuyến, không ép Q chẵn (tránh làm tròn dữ liệu sà lan thật). Validator độc lập của TV1 cũng phải kiểm. Backend chỉ validate Q là số nguyên ≥ 1.
- **Trạng thái:** CHỜ TV1

### D13. Seed, thời gian giải, timeout
- **Quyết định:** `random_seed` bắt buộc trong request tới optimizer. Nếu client không gửi, NestJS tự sinh và lưu vào snapshot.
- **Timeout tách theo route:**

| Biến | Giá trị đề xuất |
|---|---|
| `OPTIMIZER_HEALTH_TIMEOUT_MS` | 3000 |
| `OPTIMIZER_BREAKEVEN_TIMEOUT_MS` | khoảng 5000 (F4 đồng bộ) |
| `OPTIMIZER_PLAN_TIMEOUT_MS` | `time_budget_s × 1000 + 15000` |

- F5 chạy bất đồng bộ (202 + job id). Đề nghị `time_budget_s` mặc định khoảng 45, tối đa 60 (TV1 quyết), vì Gate W7 đo ≤ 60 s trọn luồng cho ≤ 120 lô.
- **Trạng thái:** TV5 ĐỀ XUẤT (TV1 quyết `time_budget_s`)

### D14. Tiền phạt lỡ tàu π
- **Quyết định:** theo lô. `penalty_vnd_per_container BigInt?` trong `lo_hang`, thêm cột vào mẫu Excel F2. Để trống thì optimizer trả `INSUFFICIENT_DATA`, không điền mặc định. UI có thể có nút "Áp dụng giá trị này cho tất cả" do người dùng bấm.
- **Trạng thái:** CHỜ TV4 và TV2 (mẫu Excel)

## Việc cần làm

- [ ] TV1 xác nhận hoặc phản hồi từng mục D1–D14
- [ ] TV2: danh mục COMMON và ranh giới mùa
- [ ] TV1: D5, D12
- [ ] TV4: D6, cột π, nhãn dữ liệu mô phỏng
- [ ] TV1 + TV5 cập nhật `docs/api/optimizer-contract.md` lên v0.2 (PR gắn `Closes #<số issue cha>`)
- [ ] TV1 thêm route `POST /v1/breakeven` và test HTTP
- [ ] TV5 thêm DTO và `POST /api/v1/hoa-von` (dùng mock optimizer trước)

## Điểm chưa chốt

- Danh sách giá trị `status` của khoản phí (ví dụ VERIFIED, CANDIDATE, SYNTHETIC).
- Ai bật chế độ synthetic cho demo.
- Hiện chưa có cước và lịch sà lan có nguồn (TV2), nên F4 với dữ liệu thật sẽ trả `INSUFFICIENT_DATA`.

## Lịch sử thay đổi

| Ngày | Người | Nội dung |
|---|---|---|
| 31/10/2026 | TV5 | Bản đề xuất đầu tiên |
