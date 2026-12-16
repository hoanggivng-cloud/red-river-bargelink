# OCR – trả lời vòng review 2 (04/12/2026)

Máy đo: Windows 11, CPU 10 nhân/12 luồng 1,3 GHz, Python 3.13.3; paddleocr 3.7.0 `medium` + ONNX Runtime 1.32.0. Toàn bộ dữ liệu là **synthetic**.

## Tổng hợp

| Mục | Tiêu chí | Trạng thái |
|---|---|---|
| 1 Tốc độ | cold/warm; PDF ≤1 s; ảnh/scan p95 ≤10 s; nguyên nhân 671 s | Đạt |
| 2 Độ chính xác | container ≥95% trên ảnh/scan; bảng loại × trường | Đạt trên synthetic |
| 3 Đọc sai đúng check digit | đối chiếu kế hoạch; giờ luôn cần người; có test | Đạt |
| 4 Docker + 3.11 | CI build image, smoke 5 phiếu, ghim version | Đạt: CI xanh trên PR #30 |
| 5 Bảo vệ dữ liệu | chỉ lưu ảnh đã che; có test | Đạt (xem giới hạn) |
| 6 Tích hợp | config, enum, adapter, ngưỡng PLACEHOLDER | Đạt |

## 1. Tốc độ

Số đo từ `eval.bench` (`eval/reports/2026-12-04-onnx-bench/bench.json`), 20 yêu cầu warm mỗi loại. Cold: nạp engine 4,1 s + khởi động 0,2 s.

| Loại | Yêu cầu đầu (cold) | warm p50 | warm p95 | warm max | Mục tiêu p95 |
|---|---|---|---|---|---|
| PDF có lớp chữ | 57 ms | 28 ms | 59 ms | 104 ms | ≤1 s |
| PDF scan | 2,0 s | 3,0 s | 3,9 s | 4,0 s | ≤10 s |
| Ảnh | 2,9 s | 2,9 s | 4,3 s | 4,5 s | ≤10 s |

Chạy đủ 120 phiếu (`2026-12-04-onnx-run2`): p95 scan 5,7 s, ảnh 4,4 s, tối đa 6,5 s.

Đã làm:
- Model nạp một lần khi service khởi động (`lifespan` + warm-up).
- Tắt orientation, unwarping, textline-orientation. Trang xoay được xử lý bằng hình học: dòng chữ phần lớn đứng → xoay 90°; không nhận ra nhãn → xoay 180°. Tìm vùng chữ chỉ chạy một lần mỗi trang.
- ROI (`config/roi.json`): đọc trước 7 dòng (banner, nơi phát, sự kiện, container, kích cỡ, giờ, phương tiện); thiếu trường bắt buộc thì đọc nốt. Kích cỡ và phương tiện được thêm ngoài bốn vùng yêu cầu vì cần cho TEU và loại phương tiện. Lợi ích của ROI nhỏ (ước tính ~1 s, chưa đo A/B).
- Trang đưa vào OCR có cạnh dài 1600 px; bộ tìm vùng làm việc ở 736 px.
- Giữ model `medium`. Phần tăng tốc chính đến từ đổi runtime Paddle CPU (không oneDNN) sang ONNX Runtime: tìm vùng ~6 s → <1–3 s, mỗi dòng ~2,2 s → ~0,3 s.

**Nguyên nhân ca 671 s: máy ngủ (Windows Modern Standby), không phải OCR treo.** Nhật ký System, Kernel-Power 506 (vào) / 507 (ra):

| Ca | Đo được | Khoảng ngủ trong lúc đo | Còn lại |
|---|---|---|---|
| 671 s (15/11) | 671 s | 21:51:13–22:01:16 (603 s) | ~68 s |
| 889 s (15/11) | 889 s | 01:50:11–02:04:29 (859 s) | ~30 s |
| 2706 s (15/11) | 2706 s | 00:14:41–00:58:04 (2604 s, hai đợt) | ~102 s |

Phần còn lại đúng bằng thời gian bình thường lúc đó. Khắc phục: `eval` và `bench` giữ máy thức; `eval` gắn cờ mẫu có thời gian thực lớn mà không có thời gian CPU.

## 2. Độ chính xác

| Bộ | Container đúng (ảnh+scan, 72) | Ảnh | Scan | PDF chữ | Giờ đúng (120) |
|---|---|---|---|---|---|
| run1 (còn lọc median) | 93,1% | 88,9% | 97,2% | 100% | 93,3% |
| run2 (bỏ lọc median) | **100%** | 100% | 100% | 100% | 97,5% |
| holdout, seed 20261204 | **100%** | 100% | 100% | 100% | 99,2% |

Nguyên nhân chính của lỗi cũ là bộ lọc median 3×3 trong tiền xử lý làm mất nét chữ mảnh. Vì việc bỏ lọc được quyết định sau khi xem lỗi trên bộ đánh giá, bộ **holdout** (sinh sau, chạy một lần) được dùng để kiểm chứng.

Bảng loại đầu vào × trường: mục "Accuracy by input type and field" trong từng `report.md`.

- Ô container chỉ nhận `[A-Z]{3}[UJZ][0-9]{7}`.
- Sai check digit/không đúng mẫu → đọc lại dòng đó với nhị phân hóa và tăng tương phản; chỉ nhận khi ra đúng **một** số hợp lệ, gắn `SECOND_PASS_READ`.
- **Khác yêu cầu:** cặp ký tự dễ nhầm (O/0, I/1, S/5, B/8) chỉ trả **gợi ý**, không tự thay giá trị (luật của đề tài: OCR không tự sửa).

## 3. Đọc sai nhưng đúng check digit

- Đối chiếu `fixtures/planned_containers.json`; ngoài danh sách → `review_required=true`, `NOT_IN_PLAN`; không đọc được danh sách → `PLAN_UNAVAILABLE`.
- `/v1/extract` luôn trả `can_confirm=false`; chỉ `/v1/validate` với `event_time_confirmed=true` mới có thể `true`.
- Test: `tests/test_review_gating.py::test_valid_check_digit_but_not_in_plan_needs_review`.
- Trên holdout, 108/120 phiếu bị gắn `NOT_IN_PLAN` (đúng: container mới; 12 phiếu còn lại sai check digit).

## 4. Docker + Python 3.11

- Ghim: `paddleocr==3.7.0`, `paddlex==3.7.2`, `paddlepaddle==3.3.1`, `onnxruntime==1.32.0`, `opencv-python-headless==4.14.0.94`, `opencv-contrib-python==4.10.0.84`, `numpy==2.3.5`.
- `Dockerfile` mặc định Python 3.11, chép `config/` và `fixtures/`, tải model lúc build.
- Workflow `.github/workflows/ocr-docker.yml`: build `INSTALL_OCR=true`, chạy container, `scripts/smoke_test.py` 5 phiếu và in thời gian.
- Đã kiểm trên máy dev: bộ ghim trên Python 3.11.18 → 343 test qua; smoke test với service cục bộ qua.
- **CI trên PR #30 xanh** (run 47290399723): build image Python 3.11 với `INSTALL_OCR=true` và smoke test 5 phiếu. Log trên runner GitHub: service healthy sau 2,0 s; PDF chữ 0,02–0,03 s; PDF scan 2,63 s; ảnh 2,77 s; `smoke test OK`. Máy dev không có Docker nên image chỉ được kiểm trên CI.

## 5. Bảo vệ dữ liệu

- Bật bằng `BARGELINK_OCR_STORAGE_DIR` (mặc định không lưu gì). Chỉ ghi PNG đã bôi đen; không bao giờ ghi file gốc.
- Che cả dòng đến mép phải theo bbox của dòng: nhãn biển số/tài xế/khách hàng/phương tiện, hoặc mẫu biển số.
- Upload giữ trong bộ nhớ (không để Starlette ghi tệp tạm).
- Không tìm thấy dòng nhạy cảm trên trang → **không lưu** trang đó.
- Test: `tests/test_masking_storage.py` (điểm ảnh vùng biển số đen hoàn toàn; kho không có file gốc).
- **Giới hạn:** nếu OCR đọc sai cả nhãn lẫn biển số trên một bố cục lạ thì dòng đó có thể không được nhận ra. Ảnh lưu là trang đã nắn/cắt, không phải khung ảnh gốc. File gốc do NestJS nhận từ người dùng là việc của TV5.

## 6. Chuẩn bị tích hợp

- `config/nodes.json`, `enums.json`, `transit_bounds.json` (**PLACEHOLDER** 8–30 h). Test chạy tiến trình mới chỉ sửa file cấu hình (`test_editing_only_config_files_changes_ids_enums_and_bounds`).
- Cổng → `*_GATE`; xếp/dỡ sà lan → `*_BERTH` (thêm sự kiện `BARGE_LOAD`, `BARGE_DISCHARGE`).
- `season`: `DRY|FLOOD|null`; `data_status`: `VERIFIED|CANDIDATE|SYNTHETIC` (đổi cả nhãn trong bộ dữ liệu; nội dung phiếu không đổi).
- `f10_adapter.py` xuất đúng format yêu cầu; chưa gọi `simulation.py`.
- Contract lên `0.3-proposed` (không tương thích ngược).

## Còn mở

TV5 duyệt contract 0.3 và ánh xạ `data_status` với enum DB `data_label` · file node chính thức (TV1/TV2) · API danh sách kế hoạch (TV1) · EIR thật · NestJS/UI.
