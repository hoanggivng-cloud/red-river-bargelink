# Chương OCR – số hóa phiếu EIR (bản nháp của TV3 cho báo cáo đồ án)

> **Cập nhật 04/12/2026 (vòng review 2):** mục 4 (độ chính xác), mục 5 (hiệu năng) và một số giới hạn dưới đây mô tả **trạng thái trước** vòng review 2 và được giữ làm lịch sử. Số hiện hành: container ảnh+scan đúng 100% (bộ đánh giá và bộ holdout synthetic), p95 ảnh/scan ≤6 s, PDF có chữ ≤0,12 s; nguyên nhân các ca hàng trăm giây là máy ngủ. Xem [review-round2.md](review-round2.md) và `eval/reports/2026-12-04-onnx-*`.

Nguồn mọi con số: các tệp `report.json` / `bench.json` trong `services/ocr/eval/reports/` (tên thư mục ghi ở từng bảng). Không con số nào được gõ tay từ trí nhớ. **Toàn bộ dữ liệu là synthetic** do nhóm tự sinh; xem mục 6 trước khi trích dẫn bất kỳ kết quả nào.

## 1. Mục tiêu và nguyên tắc

Mô-đun nhận ảnh/PDF phiếu giao nhận container (EIR), đề xuất các trường (số container, kích cỡ/loại, nơi phát, loại giao dịch, ngày giờ, phương tiện) và để **người dùng xác nhận** trước khi lưu. Bốn quy tắc cứng, đều có test tự động:

1. OCR chỉ đề xuất: mọi bản ghi trả về có `status = pending`; OCR không tự sửa giá trị.
2. Số container sai ISO 6346 (sai cú pháp hoặc chữ số kiểm tra) ⇒ `can_confirm = false`. Gợi ý sửa ký tự dễ nhầm (O/0, I/1, S/5, B/8) chỉ được **hiển thị**, không tự áp dụng.
3. Chỉ bản ghi `confirmed` mới được dùng để tính thời gian vận chuyển; `pending`/`rejected` luôn bị loại.
4. Biển số xe, tên tài xế và khách hàng không được trả ra, không được ghi log.

## 2. Pipeline

`detect` (xác định loại file theo nội dung) → PDF có lớp chữ: **pdfplumber**; ảnh và PDF scan: tiền xử lý OpenCV (chỉnh nghiêng, giảm nhiễu, cắt vùng) → **PaddleOCR** (mô hình công bố sẵn, không huấn luyện) → che biển số/dữ liệu cá nhân → trích trường bằng nhãn và biểu thức chính quy (chịu được lỗi OCR như mất dấu `:`, `I`→`l`) → kiểm tra (ISO 6346, danh mục nơi phát, mã kích cỡ, khoảng thời gian) → trả bản ghi `pending` kèm lỗi, gợi ý, `can_confirm`. Ghép phiếu xuất ICD với phiếu hạ bãi cảng theo số container để ra thời gian vận chuyển (`/v1/travel-times`), và thống kê phân bố theo nơi đến/mùa (F10). VietOCR **không** được tích hợp.

## 3. Dữ liệu đánh giá

120 phiếu synthetic sinh bằng `python -m tools.synth_eir --seed 20261114 --count 120` (60 cặp ICD→cảng): 48 PDF có chữ, 36 PDF scan, 36 ảnh (JPEG/PNG, bị làm xấu bằng xoay, mờ, nhiễu, nén; ~10% bị xoay 90/180/270°). Có chủ đích 10 phiếu sai chữ số kiểm tra và 7 phiếu thiếu giờ. Nhãn đầu phiếu **không dấu tiếng Việt**. Mỗi phiếu có dấu "SYNTHETIC", nhãn `synthetic` và ground truth riêng.

## 4. Kết quả độ chính xác

Hai lần chạy mỗi profile cho **kết quả giống hệt** (container, từng trường, CER), nên phép đo tái lập được trên máy này. Báo cáo: `eval/reports/2026-11-15-{mobile,medium}-run{1,2}/`.

| Chỉ số (120 phiếu) | Profile `medium` (mặc định) | Profile `mobile` |
|---|---|---|
| Số container đúng hoàn toàn | **95,0%** (114/120) | 91,7% (110/120) |
| – chỉ ảnh và PDF scan (72 phiếu) | **91,7%** | 86,1% |
| – PDF có lớp chữ (48 phiếu) | 100% | 100% |
| Tỉ lệ lỗi ký tự số container (CER) | 0,9% | 1,8% |
| Nơi phát đúng | 95,8% | 77,5% |
| Kích cỡ/loại và TEU đúng | 97,5% | 90,8% |
| Ngày giờ đúng | 94,2% | 89,2% |
| Loại giao dịch / phương tiện đúng | 99,2% / 99,2% | 98,3% / 98,3% |
| Phiếu phải sửa tay (sai trường **hoặc** không xác nhận được) | 27,5% | 39,2% |
| Số container không hợp lệ bị chặn | **100%** (16/16) | **100%** (20/20) |
| Bản ghi cho xác nhận nhưng có trường sai | **0** | **0** |

Đọc kết quả:
- Mục tiêu "≥95% số container đúng trên ≥100 phiếu" **đạt đúng ngưỡng** với `medium` (114/120) nhưng con số này được nâng bởi 48 phiếu PDF có chữ (100%, template đơn giản do chính nhóm viết). **Trên riêng ảnh và scan, chỉ 91,7% — dưới ngưỡng.** `mobile` không đạt (91,7%).
- Điều quan trọng nhất về an toàn: không phiếu nào có trường sai mà vẫn được phép xác nhận trong các lần chạy này, và mọi số container sai chữ số kiểm tra đều bị chặn.
- Tuy vậy một số container đọc sai có thể tình cờ có chữ số kiểm tra đúng (xác suất ~1/10 cho mỗi lỗi) và khi đó **không bị chặn**; bước người dùng xác nhận là lớp bảo vệ cuối cùng. Trong 120 phiếu chưa gặp trường hợp này, nhưng cỡ mẫu nhỏ không loại trừ được nó.

### Phân tích lỗi (từ `failures` trong `report.json` của run2)

`medium` — 26 trường sai ở các phiếu ảnh/scan (không có lỗi nào ở PDF có chữ):
- **Ngày giờ (7):** mất hẳn khi OCR không đọc được dòng ngày giờ (đều ở ảnh/scan).
- **Số container (6):** nhầm ký tự giống nhau, ví dụ `XIIU8133992` đọc thành `XILU8133992`, `EEIU0234491` thành `EELU0234491`, `QKNU0209261` thành `QKNU6209261`, và đọc sai độ dài (`MOSJ26373`, `RNOEFU023449`). Các số này không qua được kiểm tra ISO 6346 nên bị chặn.
- **Nơi phát (5):** mất ký tự hoặc dòng nhãn bị trộn vào giá trị (`CD001`, `PORI001`); bị chặn là `UNKNOWN_ISSUER`.
- **Kích cỡ/TEU (3 mỗi loại), loại giao dịch (1), phương tiện (1):** OCR bỏ sót dòng.

`mobile` — 27 lỗi nơi phát, gần như luôn là chữ **O đọc thay số 0** (`PORTOO1`, `ICDOO1`); đây là lý do chính khiến mobile kém. Hệ thống nay gợi ý mã đúng trong danh mục (chỉ gợi ý, không tự điền) nên người dùng sửa nhanh hơn, nhưng độ chính xác đo không đổi vì giá trị đọc vẫn sai.

Ca demo xoay 90° (`demo/run_demo.py`, ca 7) cho thấy cùng một ảnh có thể đọc đúng container nhưng sai nơi phát khi xoay; bản ghi bị chặn đúng cách.

## 5. Hiệu năng

Máy: Windows 11, CPU 12 luồng, Python 3.13.3, paddleocr 3.7.0 / paddlepaddle 3.3.1, **chạy CPU không dùng oneDNN** (bật oneDNN làm paddlepaddle 3.3.1 báo lỗi). Mục tiêu: ≤5 giây/phiếu.

| Loại đầu vào | Thời gian trên 1 phiếu |
|---|---|
| PDF có lớp chữ (pdfplumber) | p50 vài chục ms, p95 ≤ ~115 ms trong mọi lần đo → **đạt** |
| Ảnh, `mobile` | p50 9,5–14,3 s; p95 14–19 s → **chưa đạt** |
| PDF scan, `mobile` | p50 11–18 s; p95 19–25 s; max 108,8 s → **chưa đạt** |
| Ảnh, `medium` | p50 27,8–48,5 s; p95 36–69 s → **chưa đạt** |
| PDF scan, `medium` | p50 50–96 s; p95 91–175 s; max 671 s → **chưa đạt** |

(Khoảng giá trị là hai lần chạy run1–run2; thời gian dao động tới ~2 lần giữa các lần chạy. Đo riêng bằng `eval.bench`: `eval/reports/2026-11-14-bench-*`.) Đã thử tắt phân loại hướng, tăng `cpu_threads`, và mô hình mobile; chỉ mobile nhanh hơn rõ rệt (~2 lần) nhưng đọc kém hơn. Có những ca ngoại lệ rất dài (từ 108 s đến 671 s, và một ca test 2706 s) chưa rõ nguyên nhân; vì vậy NestJS phải đặt timeout cho `/v1/extract`. Kết luận trung thực: **chỉ tiêu 5 giây chỉ đạt với PDF có lớp chữ**. Nếu cần 5 giây cho ảnh/scan, cần phần cứng khác (GPU) hoặc runtime khác, hoặc xử lý bất đồng bộ — quyết định ngoài phạm vi TV3.

## 6. Giới hạn (bắt buộc nêu khi trích dẫn)

1. **Không có EIR thật.** Bố cục phiếu do nhóm tự thiết kế; kết quả không cho biết độ chính xác trên phiếu thật, ảnh chụp thật (mờ, lóa, nghiêng thật) hay chữ có dấu tiếng Việt.
2. Số đo thời gian giữa hai khoảng chạy lệch nhiều; chỉ đúng cho một máy.
3. Chạy trên Python 3.13.3; ngày 15/11/2026 Hoàng cho phép không bắt buộc Python 3.11, module hiện hỗ trợ khai báo 3.11–3.13. Docker với extra OCR **chưa build** (máy không có Docker).
4. Contract OCR `v0.2-proposed` chưa được TV5 duyệt; NestJS và màn hình EIR (TV5/TV6) chưa có nên luồng đầy đủ qua web chưa kiểm chứng; chỉ có mô phỏng `scripts/simulate_backend_flow.py`.
5. Danh mục nơi phát (`ICD001`, `PORT001`) là tạm; định nghĩa mùa và khoảng thời gian vận chuyển chưa có từ TV2; khoảng giờ trong phiếu synthetic là **placeholder**, không phải thời gian vận chuyển đo được và không được dùng làm số liệu rủi ro lỡ tàu.

## 7. Kiểm thử

274 test (có engine thật) và 258 test + 2 skip (môi trường sạch giống CI không cài extra OCR) đều qua ở lần chạy cuối; xem `docs/verification-ocr.md` để biết lệnh và ngày chạy.

Các số test trên thuộc phiên trước hardening. Bằng chứng mới và checklist bàn giao nằm trong `docs/handoff-tv3.md`; không dùng báo cáo PDF-only mới để thay thế số đo 120 phiếu có OCR thật ở mục 4–5.
