# Đề xuất chốt contract OCR với TV5 (v0.3 → v0.3.1)

Người đọc: TV5 (backend NestJS). Tài liệu này **chỉ là đề xuất**. Contract chính thức vẫn là [docs/api/ocr-contract.md](../../../docs/api/ocr-contract.md) v0.3-proposed và chưa được sửa. Mỗi mục có một ô để TV5 chọn; TV3 sẽ cập nhật contract, schema và OpenAPI sau khi TV5 trả lời.

Số đo trong tài liệu: máy dev Windows 11, CPU 12 luồng, PaddleOCR `medium` trên ONNX Runtime, dữ liệu synthetic, ngày 08/12/2026 (`services/ocr/eval/reports/2026-12-08-*`).

## 1. Cảnh báo `MULTIPLE_CONTAINER_NUMBERS`

**Hiện trạng:** code trên nhánh đã trả lý do này trong `review_reasons` khi một trang có từ hai số dạng container khác nhau. Khi đó `container_number` được đưa vào `needs_review_fields`. Service vẫn điền số đọc được ở dòng nhãn "Số container", không tự chọn số khác. Schema không đổi vì `review_reasons` là `list[str]`.

| Câu hỏi | Đề xuất của TV3 | TV5 chọn |
|---|---|---|
| Có nhận lý do này vào danh sách chính thức không? | Có | ☐ Có ☐ Không |
| Có làm `review_required = true` không? | Có (giống `NOT_IN_PLAN`) | ☐ Có ☐ Không |
| UI xử lý thế nào? | Hiện cảnh báo, người dùng phải tick lại số container trước khi xác nhận | ☐ Đồng ý ☐ Khác |

## 2. Cách lưu `review_reasons`

| Câu hỏi | Đề xuất của TV3 | TV5 chọn |
|---|---|---|
| Kiểu cột | `text[]` (hoặc `jsonb`) trên bảng bản ghi EIR, lưu nguyên danh sách | ☐ text[] ☐ jsonb ☐ khác |
| Giá trị lạ (bản OCR mới hơn backend) | Vẫn lưu, UI hiện dạng "cần kiểm tra"; **không** bỏ đi | ☐ Đồng ý ☐ Khác |
| `review_required` | Lưu cột boolean riêng để lọc nhanh | ☐ Đồng ý ☐ Khác |
| `EVENT_TIME_UNCONFIRMED` | Không lưu lâu dài; xóa khi người dùng đã xác nhận giờ | ☐ Đồng ý ☐ Khác |

Danh sách hiện có: `NOT_IN_PLAN`, `PLAN_UNAVAILABLE`, `SECOND_PASS_READ`, `EVENT_TIME_UNCONFIRMED`, và đề xuất mới `MULTIPLE_CONTAINER_NUMBERS`.

## 3. `confidence_by_field`

**Ý nghĩa:** điểm thấp nhất của dòng OCR chứa trường, trong khoảng 0–1. Đây **không phải** xác suất đã hiệu chỉnh. PDF có lớp chữ luôn là 1,0. Dưới 0,80 thì trường vào `needs_review_fields`.

| Câu hỏi | Đề xuất của TV3 | TV5 chọn |
|---|---|---|
| Có lưu không? | Lưu `jsonb` theo trường, chỉ để hiển thị và phân tích | ☐ Có ☐ Không |
| Backend có dùng để tự quyết không? | **Không**; chỉ dựa vào `validation_errors`, `review_reasons`, `can_confirm` | ☐ Đồng ý ☐ Khác |
| Ngưỡng 0,80 | Giữ trong service; cấu hình được nếu cần | ☐ Đồng ý ☐ Khác |

## 4. Thời gian chờ OCR

**Số đo (yêu cầu đơn lẻ, máy đã khởi động):**

| Trường hợp | Thời gian |
|---|---|
| PDF có lớp chữ | ~0,05 s |
| Ảnh hoặc PDF scan 1 trang | 3–5 s |
| PDF scan N trang | ~3,5 s × N (10 trang: ~35 s) |
| Ảnh xoay 90/180/270° | p95 ≤ 4,9 s |
| Khởi động service (nạp model) | ~6 s; thiếu model và không có mạng thì ~46 s mới báo sẵn sàng |

**Đồng thời:** service có **một** engine, mỗi lúc xử lý một trang. Thông lượng khoảng 17 phiếu/phút; yêu cầu thứ N phải chờ ~3,5 s × (N−1). Đã thử 2–3 engine song song trên cùng máy: thông lượng chỉ tăng 11–24% mà mỗi phiếu chậm hơn (6–9 s), nên không dùng.

**Khi bên gọi bỏ chờ:** service vẫn chạy tiếp và vẫn trả lời `/health`; yêu cầu sau phục vụ bình thường (có test smoke). Service **không** tự hủy một trang đang đọc dở.

| Câu hỏi | Đề xuất của TV3 | TV5 chọn |
|---|---|---|
| Gọi đồng bộ hay qua hàng đợi? | Qua hàng đợi/job (giống planning job), tối đa 1 yêu cầu OCR song song cho mỗi container OCR | ☐ Hàng đợi ☐ Đồng bộ |
| Timeout mỗi lần gọi `/v1/extract` | `max(30 s, 6 s × số trang)` | ☐ Đồng ý ☐ Khác: ___ |
| Hết thời gian thì sao? | Đánh dấu job lỗi có thể thử lại; không thử lại ngay lập tức | ☐ Đồng ý ☐ Khác |
| Có cần service tự cắt (mã lỗi mới, ví dụ 504 `OCR_TIMEOUT`)? | Chưa cần nếu đã có hàng đợi; nếu cần, TV3 bổ sung | ☐ Cần ☐ Không |
| Số trang tối đa | Giữ 10 trang/file | ☐ Đồng ý ☐ Khác |

## 5. `data_status` và enum `data_label` trong database

OCR dùng `SYNTHETIC | CANDIDATE | VERIFIED`; database hiện có `data_label: real | estimated | synthetic`.

| Đề xuất ánh xạ | TV5 chọn |
|---|---|
| `SYNTHETIC` ↔ `synthetic`, `CANDIDATE` ↔ `estimated`, `VERIFIED` ↔ `real` | ☐ Đồng ý ☐ Khác (cần TV2 xác nhận ý nghĩa) |

## 6. Không đổi

Mã lỗi HTTP (400/413/422/503), `status` luôn `pending`, `can_confirm` không bao giờ tự `true`, giới hạn 10 MB.
