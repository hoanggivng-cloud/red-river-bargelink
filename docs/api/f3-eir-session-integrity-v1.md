# F3 — Session EIR integrity: idempotency, duplicates and original documents (v1)

Ngày: 16/12/2026 (Asia/Ho_Chi_Minh). Baseline: main `18cb942` (PR #83).
Trạng thái: **IMPLEMENTER_DECIDED** cho demo synthetic, không phải phê duyệt vận hành.
Phạm vi: chỉ `/api/v1/eirs/session/documents` (F14 session, `EIR_SESSION_WORKFLOW_ENABLED`,
`AUTH_ENABLED`, `loopback_http`, NODE_ENV development/test, DB loopback `*_test`). Luồng token
cũ, local-demo và bản ghi cũ không đổi.

## 1. Quyết định lưu trữ và riêng tư (synthetic-only)

| Mục | Quyết định |
|---|---|
| Dữ liệu | Chỉ `dataLabel=synthetic` và OCR phải phát hiện marker synthetic (giữ nguyên M5.1) |
| Kích thước | Tối đa 10 MiB/bản gốc (giới hạn multer + CHECK trong DB) |
| MIME | `application/pdf`, `image/jpeg`, `image/png`; kiểm magic bytes trước khi lưu |
| Nơi lưu | Bảng PostgreSQL `eir_original_document` (BYTEA), ghi **trong cùng transaction** với `phieu_eir` và `ban_ghi_eir`; không có file/URL công khai |
| Giữ lại | 7 ngày (`het_han_luc = luu_luc + 7 ngày`, đồng hồ DB). Sau hạn: API trả 410, lệnh dọn xóa byte |
| Dọn dẹp | `npm run eir:originals:cleanup` (dry-run mặc định, `-- --apply` để xóa); chỉ DB loopback `*_test`; chỉ xóa byte gốc, giữ metadata/OCR/audit |
| Truy cập | Session hợp lệ + permission `eir:read` + tài liệu session synthetic có uploader đã xác minh. Không có mô hình tenant/sở hữu: mọi người có `eir:read` xem được (reviewer cần xem bản của uploader) |
| Backfill | Không. Bản ghi cũ không có bản gốc → `original.available=false, reason=NOT_STORED` |
| Audit | Không sửa `eir_review_audit` hay danh tính đã xác minh cũ |

## 2. Idempotency upload

- Header bắt buộc `Idempotency-Key`: 16–128 ký tự `[A-Za-z0-9._:-]`. Thiếu/sai → 400
  `EIR_IDEMPOTENCY_KEY_REQUIRED`, không gọi OCR.
- Phạm vi khóa: theo uploader đã xác minh. Lưu `sha256(key)`, không lưu khóa gốc. Unique
  `(uploader_user_id, idempotency_key_sha256)`; NULL không xung đột nên bản ghi cũ không bị ảnh hưởng.
- Fingerprint = SHA-256 của `contentSha256` + `dataLabel`.
- Cùng khóa + cùng fingerprint → 200, `Idempotent-Replayed: true`, `uploadOutcome.replayed=true`,
  trả đúng tài liệu cũ, không tạo bản ghi, không gọi OCR (fast path).
- Cùng khóa + nội dung khác → 409 `EIR_IDEMPOTENCY_KEY_REUSED`.
- Song song: kiểm tra lại trong transaction Serializable; unique violation/serialization failure
  được thử lại và trả về bản replay. Test: 2 request đồng thời cùng khóa → 1 bản ghi (201 + 200).
  Cổng admission có sẵn vẫn giới hạn 2 upload đồng thời (request thứ 3 → 503).

## 3. Trùng nội dung (SHA-256)

- Phạm vi: tài liệu session có uploader, `synthetic`, trạng thái `pending` hoặc `confirmed`.
  Tài liệu `rejected` **không** chặn: tải lại sau khi bị từ chối là hợp lệ.
- Không xác nhận trùng → 409 `EIR_DUPLICATE_CONTENT` kèm danh sách `{id,status,uploadedAt}`.
- Gửi kèm field `duplicateAcknowledged=true` → 201, bản ghi mới có `duplicate_of_id` trỏ tới bản
  sớm nhất; response `uploadOutcome.duplicateOfId`.
- Xác nhận (confirm): nếu đã có tài liệu session khác cùng SHA-256 ở trạng thái `confirmed` → 409
  `EIR_DUPLICATE_ALREADY_CONFIRMED`, không ghi audit; reviewer phải reject bản trùng. Kiểm trong
  transaction Serializable cùng lock tài liệu.
- Xác nhận hai lần cùng tài liệu: giữ cơ chế revision/snapshot có sẵn (409, 1 audit).

## 4. API

| Method | Path | Quyền | Ghi chú |
|---|---|---|---|
| POST | `/eirs/session/documents` | `eir:upload` + CSRF/Origin | multipart `file`, `dataLabel`, tùy chọn `duplicateAcknowledged`; header `Idempotency-Key` |
| GET | `/eirs/session/documents/:id` | `eir:read` | thêm `original` (available, sha256, mimeType, sizeBytes, storedAt, retainUntil) và `duplicates` |
| GET | `/eirs/session/documents/:id/original` | `eir:read` | byte gốc sau khi kiểm SHA-256 |

Header của bản gốc: `Content-Type` từ allowlist, `Content-Disposition: inline; filename="eir-<uuid>.<ext>"`
(không dùng tên file người dùng), `X-Content-Type-Options: nosniff`,
`Content-Security-Policy: default-src 'none'; sandbox`, `Cache-Control: no-store, private`,
`Cross-Origin-Resource-Policy: same-site`, `Referrer-Policy: no-referrer`, `X-Eir-Original-Sha256`.
Mã lỗi: 404 `EIR_ORIGINAL_NOT_STORED`/UUID sai, 410 `EIR_ORIGINAL_EXPIRED`, 500
`EIR_ORIGINAL_INTEGRITY_FAILED` (byte bị sửa), 401/403 theo F14.

## 5. Migration

`20261216000000_eir_session_idempotency_original` (bổ sung): cột `idempotency_key_sha256`,
`request_fingerprint`, `duplicate_of_id` (FK tự tham chiếu RESTRICT) trên `phieu_eir`, các CHECK,
unique `phieu_eir_uploader_idempotency_key`, index `phieu_eir_sha256_status_idx`, bảng
`eir_original_document` (CHECK kích thước ≤ 10 MiB và khớp `octet_length`, MIME, SHA-256 hex, hạn > lúc lưu).

## 6. Giới hạn còn lại

- BYTEA phù hợp demo ≤ 10 MiB; không phải giải pháp lưu trữ production (cần object storage, quét
  malware, mã hóa at-rest, chính sách lưu trữ đã được owner duyệt).
- Chưa có job định kỳ; dọn retention là lệnh thủ công.
- Trùng nội dung theo byte; hai bản scan khác byte của cùng một phiếu không bị phát hiện.
