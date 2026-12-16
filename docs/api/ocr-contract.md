# OCR contract

**v0.3-proposed – TV3 soạn, chờ TV5 duyệt.** Thay v0.2-proposed, **không tương thích ngược** (xem "Đổi so với 0.2"). HTTP nội bộ; chỉ NestJS gọi, không publish port. Nguồn model: `services/ocr/src/bargelink_ocr/schemas.py`; OpenAPI: `services/ocr/contract/openapi.json`; ví dụ: `services/ocr/contract/examples/` (có test khớp schema).

## Nguyên tắc (không thương lượng)

- OCR chỉ **đề xuất**: mọi bản ghi có `status = "pending"`. Chuyển `confirmed/rejected` thuộc NestJS sau khi người dùng xác nhận.
- `can_confirm` **không bao giờ** tự là `true`: người dùng phải xác nhận giờ sự kiện. Khi người dùng đã tick, NestJS gọi `/v1/validate` với `event_time_confirmed = true`; chỉ khi đó và không còn lỗi chặn thì `can_confirm = true`.
- Check digit đúng không chứng minh đọc đúng. Container không có trong danh sách kế hoạch ⇒ `review_required = true`, lý do `NOT_IN_PLAN`.
- Ô `container_number` chỉ chứa chuỗi đúng mẫu `[A-Z]{3}[UJZ][0-9]{7}`; đọc ra thứ khác ⇒ `null`, lỗi chặn `ISO6346_SYNTAX`, có thể kèm `suggestions` (O/0, I/1, S/5, B/8) chỉ để người dùng tự bấm. **Không tự áp dụng.**
- Sai check digit ⇒ lỗi chặn. Service có thể đọc lại dòng đó bằng tiền xử lý khác; chỉ nhận khi các lần đọc lại cho đúng một số hợp lệ, và gắn `SECOND_PASS_READ`.
- Không có trường biển số, tên khách hàng. Chỉ lưu ảnh **đã che** (khi bật lưu).
- Thời gian ISO-8601 UTC kết thúc `Z`; phiếu không ghi múi giờ hiểu là Asia/Ho_Chi_Minh. Chỉ bản ghi `confirmed` được tính thời gian vận chuyển.

## Cấu hình (sửa file, không sửa code)

| File (`services/ocr/`) | Nội dung |
|---|---|
| `config/nodes.json` | cơ sở, node (`ICD001_GATE`, `ICD001_BERTH`, `PORT001_GATE`, `PORT001_BERTH` – **tạm**), sự kiện → loại node và từ khóa |
| `config/enums.json` | `season`: `DRY`, `FLOOD`; `data_status` (yếu → mạnh): `SYNTHETIC`, `CANDIDATE`, `VERIFIED` |
| `config/transit_bounds.json` | `min_hours` 8, `max_hours` 30 – **PLACEHOLDER** |
| `config/roi.json` | dòng được nhận dạng trước |
| `fixtures/planned_containers.json` | danh sách container kế hoạch (synthetic) – TV1 sẽ cấp API |

Đổi thư mục/tệp bằng `BARGELINK_OCR_CONFIG_DIR`, `BARGELINK_OCR_PLANNED_FILE`. Cấu hình đọc lúc khởi động; danh sách kế hoạch được đọc lại khi file đổi.

## Endpoint

| Method | Path | Mô tả |
|---|---|---|
| GET | `/health` | `{"status":"ok"}` |
| POST | `/v1/extract` | multipart `file`, `file_id` → `ExtractResponse`, mỗi trang một record |
| POST | `/v1/validate` | `{extracted_fields, event_time_confirmed}` → `validation_errors, suggestions, review_required, review_reasons, can_confirm` |
| POST | `/v1/travel-times` | `{records[], rules?}` → `pairs, excluded, counts, summary` |

### Record của `/v1/extract`

`page, status="pending", extracted_fields, confidence_by_field, validation_errors[{field,code,message,blocking}], suggestions[{field,value,reason}], needs_review_fields[], review_required, review_reasons[], can_confirm (luôn false ở bước này), masked_image (tên file ảnh đã che hoặc null)`.

`extracted_fields`: `container_number, size_type_code, teu, issuer_code, transaction_type (GATE_OUT|GATE_IN|BARGE_LOAD|BARGE_DISCHARGE), node_id, event_time_utc, event_time_raw, vehicle_mode`. `node_id` suy từ `issuer_code` + sự kiện: vào/ra cổng → `*_GATE`; xếp/dỡ sà lan → `*_BERTH`.

`confidence_by_field` là điểm của dòng OCR chứa trường (không phải xác suất đã hiệu chỉnh); PDF có lớp chữ dùng 1.0.

`review_reasons`: `NOT_IN_PLAN`, `PLAN_UNAVAILABLE`, `SECOND_PASS_READ`, `EVENT_TIME_UNCONFIRMED`, và `MULTIPLE_CONTAINER_NUMBERS` *(đề xuất TV3-OCR-01 khi trang có từ 2 số container khác nhau trở lên — đang chờ chốt với TV5 cách giải tỏa sau khi người dùng xác nhận, vì hiện `EirLifecycleService` của NestJS chặn cứng confirm nếu `originalRecord.review_reasons` có cờ này)*. `review_required` là `true` khi có lý do khác `EVENT_TIME_UNCONFIRMED`.

Mã `validation_errors`: `ISO6346_SYNTAX, ISO6346_CHECK_DIGIT, MISSING_FIELD, UNKNOWN_ISSUER, UNKNOWN_TRANSACTION, UNKNOWN_SIZE_TYPE, OUT_OF_SCOPE_EQUIPMENT, TEU_MISMATCH, INVALID_TIME, TIME_OUT_OF_RANGE, AMBIGUOUS_EVENT_TIME` (chặn) và `VEHICLE_UNKNOWN, TRANSACTION_WITHOUT_LABEL` (không chặn). Ngày lịch không tồn tại bị schema từ chối (422).

### Travel times

Record: `record_id (duy nhất), status, container_number, issuer_code, transaction_type, event_time_utc, vehicle_mode, data_status, season (DRY|FLOOD|null)`. Mảng `records` tối đa `10.000` bản ghi mỗi request (`MAX_TRAVEL_RECORDS`, vượt quá trả `422 INVALID_REQUEST`). `rules {min_hours, max_hours, min_samples}` tùy chọn, thiếu thì lấy `config/transit_bounds.json`; `min_hours ≤ max_hours`.

Gate ghép với gate (`GATE_OUT`→`GATE_IN`), bến ghép với bến (`BARGE_LOAD`→`BARGE_DISCHARGE`). Pair: `origin_node, dest_node, mode (BARGE|TRUCK|UNKNOWN), travel_hours, season, data_status` (lấy mức yếu hơn của hai phiếu). Loại: `NOT_CONFIRMED, INVALID_CONTAINER, UNKNOWN_ISSUER, NOT_APPLICABLE, DUPLICATE, MISSING_COUNTERPART, NEGATIVE_TIME, OUT_OF_RANGE`. `summary` theo (origin_node, dest_node, mode, season, data_status); ít hơn `min_samples` ⇒ `insufficient_data`.

Ví dụ chuẩn cho F10 (xác nhận bởi TV3): `services/ocr/contract/examples/travel-request.example.json` và `services/ocr/contract/examples/travel-response.example.json`. Chuyển `summary[]` sang định dạng phân phối thời gian cho TV1: `f10_adapter.to_time_distributions` (`contract_version 0.1.0`, `dist_type TRIANGULAR`, `source ocr-f10`). Chưa có endpoint và chưa gọi `simulation.py`. `mode_h` là tâm khoảng histogram đông nhất (ước lượng thô).

## Lỗi

Thân lỗi `{"code","message"}`: 400 `UNSUPPORTED_MEDIA_TYPE`; 413 `FILE_TOO_LARGE`/`TOO_MANY_PAGES`; 422 `UNREADABLE_DOCUMENT`/`INVALID_REQUEST`; 503 `OCR_ENGINE_UNAVAILABLE` (thiếu extra `[ocr]` hoặc không nạp được model; không trả kết quả giả).

## Đổi so với 0.2

- `data_label (real|synthetic)` → `data_status (VERIFIED|CANDIDATE|SYNTHETIC)`.
- `season` chuỗi tự do → `DRY|FLOOD|null`.
- `origin_issuer/dest_issuer` → `origin_node/dest_node`, thêm `mode`.
- Thêm `node_id`, `review_required`, `review_reasons`, `masked_image`, `event_time_confirmed`; sự kiện `BARGE_LOAD`, `BARGE_DISCHARGE`.
- `can_confirm` ở `/v1/extract` luôn `false`.
- `rules` tùy chọn.

## Việc TV5 cần làm

- Duyệt contract. Enum DB hiện có (`data_label: real|estimated|synthetic`) **khác** `data_status` của OCR; cần quy tắc ánh xạ.
- Timeout `/v1/extract` đề xuất 30 s (p95 ≤ 6 s trên máy dev; nạp model lúc khởi động ~5 s).
- Idempotency theo `content_sha256`; không ghi nội dung phản hồi vào log; nếu bật `BARGELINK_OCR_STORAGE_DIR` thì cấp volume riêng và quy định retention cho ảnh đã che.
