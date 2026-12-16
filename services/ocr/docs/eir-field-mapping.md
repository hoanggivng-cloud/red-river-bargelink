# EIR – ánh xạ trường (TV3)

Trạng thái: v0.1, do TV3 soạn. **Không đối chiếu được với phiếu EIR thật** (chưa có mẫu thật; xem [ocr-test-plan.md](ocr-test-plan.md) mục "Phương án dữ liệu"). Bố cục dưới đây là bố cục **mô phỏng do nhóm tự thiết kế**; nếu sau này có phiếu thật, phải viết lại template, không suy ra rằng phiếu thật giống bố cục này.

## Trường chuẩn hóa

| Trường | Kiểu | Null? | Nguồn trên phiếu | Quy tắc kiểm tra | Dùng để |
|---|---|---|---|---|---|
| `container_number` | chuỗi 11 ký tự `^[A-Z]{3}[UJZ][0-9]{6}[0-9]$` | không | "Số container" | ISO 6346 (3 chữ chủ sở hữu + U/J/Z + 6 số + check digit). Sai → lỗi chặn `ISO6346_CHECK_DIGIT`. | Khóa ghép phiếu |
| `size_type_code` | chuỗi (ví dụ `22G1`, `42G1`, `40HC`) | không | "Kích cỡ/loại" | Thuộc danh mục trong `catalog.py`. Loại không khô (R/U/P/T) hoặc 45 ft → cảnh báo `OUT_OF_SCOPE_EQUIPMENT` (chặn). | Quy đổi TEU, lọc container khô |
| `teu` | số nguyên 1 hoặc 2 | không | suy ra từ `size_type_code` | 20 ft = 1, 40 ft = 2 | Tính TEU |
| `issuer_code` | chuỗi (`ICD001`, `PORT001`) | không | "Nơi phát" | Thuộc danh mục nơi phát; lạ → lỗi chặn `UNKNOWN_ISSUER`, **không đoán** | Xác định đầu tuyến |
| `transaction_type` | enum `GATE_OUT` (xuất khỏi ICD), `GATE_IN` (hạ bãi cảng) | không | "Loại giao dịch" | Khớp từ khóa danh mục; lạ → lỗi `UNKNOWN_TRANSACTION` | Xác định chiều và mốc thời gian |
| `event_time_utc` | ISO-8601 UTC (`...Z`) | không | "Ngày giờ" | Hợp lệ, không ở tương lai xa, trong ngưỡng cấu hình. Phiếu không ghi múi giờ được hiểu là Asia/Ho_Chi_Minh (UTC+7) | Tính thời gian vận chuyển |
| `event_time_raw` | chuỗi gốc | không | "Ngày giờ" | giữ nguyên để người dùng đối chiếu | Hiển thị |
| `vehicle_mode` | enum `truck`, `barge`, `unknown` | không | "Phương tiện" | Từ khóa SÀ LAN/BARGE/XE/TRUCK/ĐẦU KÉO. **Chuỗi biển số/tên tàu bị loại bỏ**, không trả ra | Phân loại xe hay sà lan |

Không có trường: biển số, tên khách hàng, tên tài xế. Nếu phiếu có các thông tin đó, extractor bỏ qua và `redaction.py` xóa khỏi văn bản trước khi trả hoặc log.

## Bố cục phiếu mô phỏng (v1, 2 template)

```
PHIẾU GIAO NHẬN CONTAINER / EQUIPMENT INTERCHANGE RECEIPT
*** SYNTHETIC - MẪU MÔ PHỎNG - KHÔNG PHẢI CHỨNG TỪ THẬT ***
Số phiếu: SYN-000123
Nơi phát: ICD001 - ICD QUẾ VÕ (MẪU)          <- template ICD
Loại giao dịch: XUẤT ICD (GATE-OUT)
Số container: CSQU3054383
Kích cỡ/loại: 22G1
Ngày giờ: 12/10/2026 08:35
Phương tiện: SÀ LAN
Tên phương tiện/biển số: SYN-0007           <- bị redact
```
Template cảng: `Nơi phát: PORT001 - CẢNG HẢI PHÒNG (MẪU)`, `Loại giao dịch: HẠ BÃI (GATE-IN)`, phương tiện `XE TẢI` hoặc `SÀ LAN`. Tên cơ sở trên phiếu mô phỏng là tên chung có chữ "(MẪU)", không dùng tên doanh nghiệp thật.

## Ba loại đầu vào

| `source_kind` | Mô tả | Đường xử lý |
|---|---|---|
| `pdf_text` | PDF có lớp chữ | pdfplumber (đường chính, luôn có) |
| `pdf_scan` | PDF chứa ảnh, không có lớp chữ | rasterize → OpenCV → PaddleOCR (extra `[ocr]`) |
| `image` | JPEG/PNG chụp hoặc scan | OpenCV → PaddleOCR (extra `[ocr]`) |

Thiếu extra `[ocr]` thì `pdf_scan` và `image` trả 503 `OCR_ENGINE_UNAVAILABLE`, không trả kết quả giả.

VietOCR chưa tích hợp. Chữ có dấu mới được kiểm ở mức extractor bằng chuỗi text, chưa phải bằng chứng OCR ảnh tiếng Việt.

## Sample registry

`datasets/sample_registry.csv`, cột: `sample_id, file_name, sha256, source_kind, issuer_code, data_label, anonymized, generator_seed, owner, note`. `data_label` ∈ `real|synthetic`. Phiếu `real` chỉ được lưu ngoài git (`data/raw/private/`) và phải `anonymized=true` trước khi dùng. Registry được sinh lại từ manifest ở T12.

## Bố cục bảng của EIR thật (08/12/2026)

Phiếu thật (ví dụ eEIR cảng) in dạng bảng; OCR thường gộp nhiều ô vào một dòng. Bổ sung trong `extract/fields.py`:

- Nhãn không ở đầu dòng được tìm **giữa dòng**, chỉ khớp chính xác cả từ (không khớp gần đúng); giá trị phải nằm ngay sau nhãn (≤24 ký tự), không mượn giá trị của ô sau.
- Nhãn thêm: `Tác nghiệp`, `Phương án giao nhận` → `transaction_type`; `Số xe`, `Truck No/Number` → `vehicle_mode = truck` **chỉ khi** ô có biển số (ô trống → `unknown`); `Size/Type`, `Số Cont`, `Container:` giữa dòng.
- Số container: 7 ký tự số hiệu phải có ≥4 chữ số (chữ như `INDUSTRIAL Z…` không còn được nhận).
- Không có nhãn giao dịch: lấy từ toàn trang (ví dụ tiêu đề `Hạ bãi`) chỉ khi đúng **một** loại xuất hiện, kèm lỗi không chặn `TRANSACTION_WITHOUT_LABEL`. `Hạ hàng xuất` → `GATE_IN` (`config/nodes.json`); chữ chỉ chiều hàng (`hàng xuất/nhập`) không tính là `GATE_OUT`.
- Có cả giờ vào và giờ ra: `GATE_IN`/`BARGE_DISCHARGE` lấy giờ vào, `GATE_OUT`/`BARGE_LOAD` lấy giờ ra; chưa rõ giao dịch → lỗi chặn `AMBIGUOUS_EVENT_TIME`, không chọn. `Ngày phát hành / Issued date` không phải giờ sự kiện.
- Nhãn đầu dòng của bố cục synthetic đi theo nhánh cũ, không đổi.

Bộ phiếu thật công khai để thử: metadata ở `datasets/real/` (manifest, `ground_truth.json` bản nháp chưa người kiểm), ảnh ở `data/raw/private/ocr_real/` (gitignore, quyền dùng chưa rõ, chỉ đánh giá). Luật trên được sửa sau khi xem 3 phiếu đó nên kết quả trên chúng không phải bằng chứng độc lập.
