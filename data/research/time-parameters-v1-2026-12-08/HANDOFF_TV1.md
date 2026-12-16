# Bàn giao DATA-19 cho TV1 (Monte Carlo `mc-time-model.v1`)

**DATA-19 đã hoàn thành nghiên cứu nhưng chưa đủ điều kiện chạy Monte Carlo vận hành thực tế.**
`logistics_ready=false`, `operational_mc_ready=false`, thời lượng REAL_VERIFIED = 0. Cập nhật 10/12/2026 (DATA-19F).

Nguồn sự thật là `time_parameters.csv`. File này chỉ tóm tắt; khi hai nơi khác nhau, CSV và `manifest.json` đúng.

## A. Thành phần thời gian

| Component TV1 | Khóa | Dòng CSV | Trạng thái |
|---|---|---|---|
| `road_transit_h` | `KCN001`…`KCN008` | `DATA19-T01.road_transit_h.<park>` | SYNTHETIC |
| `icd_processing_h` | `ICD001` | `DATA19-T02.icd_processing_h.ICD001` | SYNTHETIC |
| `barge_departure_delay_h` | `*` | `DATA19-T03.barge_departure_delay_h.*` | **MISSING** |
| `barge_transit_h` | `*` | `DATA19-T04.barge_transit_h.*` | SYNTHETIC |
| `terminal_wait_h` | `PORT001` | `DATA19-T05.terminal_wait_h.PORT001` | SYNTHETIC |

Dòng `SUBCOMPONENT` (`counted_in` cho biết đã cộng vào đâu) và `REFERENCE` (`ready_for_mc=REFERENCE_ONLY`) **không** được nạp vào mô hình.

## B. Phân phối synthetic

Kịch bản LOW/BASE/HIGH do TV2 đặt (`schedule-time-v1-2026-11-23/assumptions.csv`), ánh xạ thẳng sang `triangular`; không phải số đo.

| Component | low_h | mode_h | high_h | Cách lập |
|---|---|---|---|---|
| `road_transit_h` (8 KCN giống nhau) | 1.5 | 2.5 | 6 | feeder_run + icd_queue (chờ ngoài cổng ICD nằm ở đây) |
| `icd_processing_h` | 0.5 | 1 | 2 | icd_receipt (không cộng chờ ngoài cổng) |
| `barge_transit_h` | 10 | 14 | 20 | barge_run |
| `terminal_wait_h` | 2 | 5 | 12 | berth_queue + barge_unload |

## C. Tham số MISSING (không có giá trị, không được đặt 0)

- `barge_departure_delay_h` (mọi chuyến).
- Lịch chuyến `trips[].departure_at/arrival_at` có ngày (UTC).
- `icd_loading_checks[].icd_cutoff_utc`.
- Nhãn mùa (`season_enum`) và quy tắc ngày → mùa (`season_boundary`): PENDING_APPROVAL.
- Thành phần con: thủ tục / nâng hạ / bàn giao tại ICD; chờ vào cảng; xử lý sau dỡ tại cảng.

## D. Ánh xạ sang `mc-time-model.v1`

```text
seasons.<label>.<mc_component>.<mc_key> = {
  "family": distribution_family,            # "triangular"
  ...json(parameter_value),                 # low_h / mode_h / high_h
  "status": "synthetic",                    # từ data_status=SYNTHETIC, không nâng
  "source_ref": parameter_id,
  "reason": "SYNTHETIC scenario assumption (DATA-19), not measured"
}
model.data_status = "synthetic"
```

Chỉ lấy dòng `ready_for_mc=SYNTHETIC_ONLY`. Thử nghiệm đọc-chỉ ngày 10/12/2026 với `simulation.py` ở commit `4c27f3f`:

- `validate_time_model` hợp lệ **chỉ khi** `allow_synthetic=True` **và** đặt tạm một nhãn mùa hợp lệ. `UNSPECIFIED` bị từ chối.
- Khi chạy, `_Context` sẽ báo `InsufficientDataError` cho `barge_departure_delay_h`.

Ánh xạ trạng thái: SYNTHETIC → `synthetic`. REAL_UNVERIFIED và ESTIMATED chỉ là tham chiếu, không vào mô hình. Không trạng thái nào được nâng lên `real`.

## E. Mùa và cut-off

- QĐ 1936/QĐ-TTg (06/10/2026) định nghĩa mùa lũ 15/6–31/10 và mùa cạn 01/11–14/6 năm sau (vắt qua năm). Đây là **chế độ vận hành hồ chứa**, chưa có bằng chứng tác động lên thời gian sà lan (`navigation_effect_status=NOT_ESTABLISHED`).
- Ánh xạ lũ → `wet`, cạn → `dry` (hoặc `all_year`) là đề xuất, **chờ TV5 duyệt**. Ngày hiệu lực còn mâu thuẫn: văn bản ghi "từ ngày ký", báo chí ghi "1/11/2026".
- Cut-off ICD: MISSING. Khi không truyền `icd_loading_checks`, TV1 dùng `trip.departure_at` của payload (giả lập).
- Mẫu cut-off tàu mẹ ETA − 24 h (n=5, REAL_UNVERIFIED, nhận diện terminal là suy luận) **không được áp** cho `shipments[].cutoff_at`.
- Thông báo HICT 2023 ("không quá 05 ngày" trước ETA) là cửa sổ mở nhận hàng, mang tính lịch sử, không phải cut-off.

## F. Nguồn gốc dữ liệu

- Mỗi dòng có `source_ref`. Dòng tham chiếu có thêm `source_url`, `accessed_at`, `evidence_file`, `evidence_sha256` và trích dẫn trong `notes`. `evidence_register.csv` ghi 15 bằng chứng; `manifest.json` ghi SHA-256 đầu vào.
- 5 file toàn văn chưa xác minh quyền phân phối là **local-only** (xem README, mục "Quyền phân phối"). Hash và trích dẫn của chúng vẫn nằm trong register và manifest.
- Dấu vân tay contract TV1 trong manifest không phải bản ghim. Nếu `simulation.py`, `MONTE_CARLO_V1.md` hoặc fixture MC đổi, phải dựng và kiểm lại.

## G. Điều kiện để có time model đầy đủ

1. Phân phối `barge_departure_delay_h` từ giờ khởi hành kế hoạch và thực tế (UTC, nguyên nhân, mùa, cỡ mẫu).
2. Lịch chuyến sà lan có ngày, kèm bản sửa đổi (UTC).
3. Quy tắc cut-off ICD theo chuyến.
4. TV5 duyệt nhãn mùa và quy tắc ngày → mùa.
5. TV1 chốt ranh giới thành phần (`factory_load`, `wait_open`, vị trí hàng chờ ICD).
6. Muốn ra xác suất vận hành: thay synthetic bằng số đo (empirical cần ≥ 30 mẫu). OCR EIR của TV3 là nguồn ứng viên.
7. Quy trình duyệt hash rồi mới đưa vào registry HTTP v2 (việc của TV1/TV5, không phải DATA-19).

## H. Giới hạn

- Kết quả `p_bps` từ mô hình này là minh họa phương pháp, **không phải xác suất lỡ tàu thực tế**.
- 8 KCN dùng chung một phân phối đường bộ: không phản ánh khác biệt khoảng cách.
- Các biên trong mỗi tổng được cộng như tương quan hoàn toàn.
- Số chờ cảng 12–20 h / ~15 h (cảng Hải Phòng nói chung, số liệu 2022) không phải số của TC-HICT. `high_h=12` của synthetic có thể thấp.
- Phạm vi: 8 KCN Bắc Ninh → ICD Tân Cảng Quế Võ → TC-HICT, chiều xuất khẩu.

## I. Admission qua HTTP v2

- Trong `http_v2.py` ở commit `2197e02` (TV1-10, chỉ có ở máy cục bộ, chưa push): `APPROVED_TIME_MODEL_SHA256 = frozenset()`, nên `monte_carlo` trả 422 `PROVENANCE_NOT_ALLOWED`.
- DATA-19 **không** đề xuất và không thêm hash nào. Chỉ dùng đường thư viện với `allow_synthetic=True` cho nghiên cứu.

## J. Việc còn phụ thuộc dữ liệu doanh nghiệp

Theo quyết định 19/10/2026, chưa liên hệ đơn vị nào. Đây chỉ là danh sách.

- **ICD Tân Cảng Quế Võ:** log giờ vào cổng / nhận xong (UTC); cut-off nhận hàng theo chuyến sà lan; lịch sà lan có ngày; ý nghĩa của "9 - 10h/lượt".
- **Đơn vị chạy sà lan:** giờ khởi hành kế hoạch và thực tế, giờ đến, nguyên nhân trễ, theo chuyến, chiều và ngày.
- **TC-HICT:** thời gian từ cầu đến dỡ xong đến sẵn sàng cho tàu mẹ; cut-off theo chuyến tàu; cửa sổ nhận hàng hiện hành (7 hay 5 ngày).
- **Cơ quan quản lý luồng / thủy văn:** hạn chế luồng và mực nước theo ngày trên sông Đuống, Thái Bình, Kinh Thầy, Cấm.
