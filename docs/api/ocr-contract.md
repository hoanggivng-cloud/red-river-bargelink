# OCR contract

**v0.2-proposed – TV3 soạn, chờ TV5 duyệt.** HTTP nội bộ; chỉ NestJS gọi, không publish port. Thay đổi sau khi TV5 duyệt đi qua version mới. Nguồn model: `services/ocr/src/bargelink_ocr/schemas.py`; ví dụ JSON: `services/ocr/contract/examples/` (có test khớp schema).

## Nguyên tắc (không thương lượng)

- OCR chỉ **đề xuất**: mọi bản ghi trả về có `status = "pending"`. Việc chuyển `confirmed/rejected` thuộc NestJS sau khi người dùng xác nhận.
- Số container sai ISO 6346 → có lỗi `blocking` và `can_confirm = false`. NestJS không được xác nhận bản ghi `can_confirm = false`; phải gọi `/v1/validate` trước khi chuyển `confirmed`. Checksum đúng không chứng minh container đăng ký thật.
- `suggestions` (sửa O/0, I/1, S/5, B/8) chỉ có khi **đúng một** phương án hợp lệ; không bao giờ tự áp dụng vào `extracted_fields`.
- Không có trường biển số, tên khách hàng; chuỗi đó bị loại khỏi response và log.
- Thời gian: ISO-8601 UTC kết thúc `Z`. Phiếu không ghi múi giờ được hiểu là Asia/Ho_Chi_Minh. Chỉ bản ghi `confirmed` được tính thời gian vận chuyển.
- Service stateless: không DB, không lưu file lâu dài. `file_id` do backend cấp, không nhận đường dẫn từ client.

## Endpoint

| Method | Path | Mô tả |
|---|---|---|
| GET | `/health` | `{"status":"ok"}` (đã có) |
| POST | `/v1/extract` | multipart: `file` (bắt buộc), `file_id` (bắt buộc). Trả `ExtractResponse`, mỗi trang một `records[]` |
| POST | `/v1/validate` | JSON `{extracted_fields}` do người dùng sửa. Trả `ValidateResponse` (`validation_errors`, `suggestions`, `can_confirm`) |
| POST | `/v1/travel-times` | JSON `{records[], rules}`. Trả `TravelTimeResponse` (`pairs`, `excluded`, `counts`, `summary`) |

### ExtractResponse

`contract_version, file_id, content_sha256, source_kind (pdf_text|pdf_scan|image), page_count, engine{name,version}, timings_ms, synthetic_marker_detected, records[]`.

Mỗi record: `page, status="pending", extracted_fields, confidence_by_field (0–1), validation_errors[{field,code,message,blocking}], suggestions[{field,value,reason}], needs_review_fields[], can_confirm`.

`confidence_by_field` lấy điểm thấp nhất của các box OCR trong dòng chứa trường đó; không phải xác suất đã hiệu chỉnh. PDF có lớp chữ dùng 1.0 (đọc được text không có nghĩa nội dung đúng). Engine không có điểm từng dòng thì dùng trung bình trang làm fallback. Giá trị vẫn phải qua validation và người dùng xác nhận.

`extracted_fields` (mọi trường nullable): `container_number, size_type_code, teu (1|2), issuer_code, transaction_type (GATE_OUT|GATE_IN), event_time_utc, event_time_raw, vehicle_mode (truck|barge|unknown)`. Ý nghĩa/quy tắc từng trường: `services/ocr/docs/eir-field-mapping.md`.

Mã lỗi kiểm tra trường (`validation_errors[].code`): `ISO6346_SYNTAX`, `ISO6346_CHECK_DIGIT`, `MISSING_FIELD`, `UNKNOWN_ISSUER`, `UNKNOWN_TRANSACTION`, `UNKNOWN_SIZE_TYPE`, `OUT_OF_SCOPE_EQUIPMENT`, `TEU_MISMATCH`, `INVALID_TIME`, `TIME_OUT_OF_RANGE` (đều chặn), và `VEHICLE_UNKNOWN` (cảnh báo, **không** chặn: `blocking=false`).

### Travel times

Đầu vào mỗi record: `record_id, status, container_number, issuer_code, transaction_type, event_time_utc, vehicle_mode, data_label (real|synthetic), season?`. `rules {min_hours, max_hours, min_samples}` do **bên gọi** truyền; service không hardcode ngưỡng. Bản ghi `status != confirmed` bị loại với `NOT_CONFIRMED` và không bao giờ vào `pairs`. Lý do loại khác: `INVALID_CONTAINER, UNKNOWN_ISSUER, NOT_APPLICABLE` (không phải ICD GATE_OUT hoặc cảng GATE_IN), `DUPLICATE, MISSING_COUNTERPART, NEGATIVE_TIME` (phiếu cảng ghi sớm hơn phiếu ICD), `OUT_OF_RANGE`. `data_label` của cặp là `synthetic` nếu bất kỳ đầu nào synthetic. `summary` (F10, P1): theo (nơi đến, mùa, nhãn dữ liệu — không bao giờ trộn `real` với `synthetic`); ít hơn `min_samples` mẫu thì `insufficient_data=true` và không trả min/mode/max/histogram. `mode_hours` là ước lượng thô (tâm khoảng histogram đông nhất), định dạng này là **đề xuất**, chưa chốt với TV1.

## Lỗi

Timestamp phải vừa đúng định dạng `YYYY-MM-DDTHH:MM:SSZ` vừa là ngày/giờ có thật. Ngày không tồn tại bị từ chối bằng 422 `INVALID_REQUEST`. `rules.min_hours` và `max_hours` phải hữu hạn, `0 ≤ min_hours ≤ max_hours` và `max_hours > 0`. Mỗi `record_id` dài 1–128 ký tự và duy nhất trong request; trùng ID (kể cả nội dung giống nhau) trả 422, không bỏ bản ghi im lặng. Hai ID khác nhau mô tả cùng một phiếu vẫn được đánh dấu `DUPLICATE`. Với request hợp lệ: `received = confirmed + not_confirmed = 2 * paired + excluded`.

Thân lỗi `{"code","message"}`.

| HTTP | code | Khi nào |
|---|---|---|
| 400 | `UNSUPPORTED_MEDIA_TYPE` | không phải PDF/JPEG/PNG (xác định theo nội dung, không theo phần mở rộng) |
| 413 | `FILE_TOO_LARGE` / `TOO_MANY_PAGES` | >10 MB / PDF >10 trang / ảnh hoặc trang PDF raster hóa >25 MP |
| 422 | `UNREADABLE_DOCUMENT` | file hỏng hoặc không đọc được |
| 422 | `INVALID_REQUEST` | thiếu `file`/`file_id` hoặc body sai schema |
| 503 | `OCR_ENGINE_UNAVAILABLE` | thiếu extra `[ocr]` hoặc không khởi tạo được model; **không trả kết quả giả** |

## Việc cần TV5 quyết định / thực hiện

- Duyệt contract này (hoặc đề xuất chỉnh) trước khi coi là v0.2.
- Timeout gọi `/v1/extract` phải tách khỏi `OCR_TIMEOUT_MS=3000` của health. Không dùng đề xuất 15 s cũ để coi scan/ảnh đã được hỗ trợ đầy đủ: benchmark medium có p95 59–122 s toàn tập, max 671 s. TV1/TV5 cần chốt ngân sách chờ, giới hạn đồng thời và cách báo trạng thái/lỗi; timeout phía caller không hủy inference đang chạy. Chỉ tiêu ≤5 s/phiếu hiện chưa đạt cho scan/ảnh.
- Idempotency theo `content_sha256`; lưu file, `phieu_eir`/`ban_ghi_eir`, quản lý trạng thái; chính sách lưu và che biển số trên ảnh gốc.
- Retention và dung lượng lưu: do TV5 quyết định; OCR service không lưu gì.
