# F14 M5 — Danh tính reviewer và audit PostgreSQL

Baseline main: `2da0dc6c441286312c75cfaef0a808da4901280a` (#78 đã merge).
Ngày kiểm chứng: 15/12/2026, Asia/Ho_Chi_Minh. [D1–D9](../decisions/f14-mvp-implementer-decisions-v1.md) vẫn `IMPLEMENTER_DECIDED`; không ghi nhận approval nhóm mới.

> M5.1: [contract session workflow](f14-eir-session-workflow-v1.md) bổ sung gate riêng, mặc định tắt. Các giới hạn HTTP dưới đây là baseline M5; route legacy vẫn giữ nguyên.

## Phạm vi và gate còn đóng

M5 cung cấp đường service/repository cho uploader và reviewer từ session thật, transactional review trên PostgreSQL disposable và hiển thị audit qua F3. **Chưa cung cấp verified browser review HTTP có thể sử dụng.** Không bật flag hay sửa guard M3, dev-token, Origin, CSRF, loopback, local-store hoặc capability. `requiresM5` trên các route legacy vẫn đóng; không suy từ tên milestone rằng HTTP route đã được phép.

Environment validation hiện cấm AUTH_ENABLED đồng thời với các legacy EIR mutation flags; workflow HTTP còn yêu cầu dev-token. Do đó không có tổ hợp cấu hình được hỗ trợ để mở verified workflow qua browser trong PR này. Không gửi token đó cho Frontend. Trước khi mở cần review một contract session-backed transport/resource gate riêng và kiểm thử HTTP; không chỉ xóa `requiresM5` hoặc bật flag. Nội bộ được kiểm bằng fixture service, không sửa validator để chạy test. Có thể review/merge nền tảng này độc lập, nhưng chưa nghiệm thu M5 browser write.

## Kiến trúc

- Upload/OCR attempt vẫn tách khỏi review audit. Không thêm lifecycle event giả.
- `uploadAndPersist` / `createPending` nhận context server ở tham số riêng, không trong DTO. Repository recheck `eir:upload`, lấy uploader từ session DB và lưu uploader/document/attempt cùng transaction.
- `confirm` / `reject` nhận context nội bộ, tiếp tục validate payload, tất cả page, snapshot hash, source attempt, revision và current state. Browser body không được chứa actor. OCR validation nằm ngoài transaction; final snapshot được kiểm lại trong transaction.
- `AuthService.authorizeInTransaction` dùng **transaction của EIR**: auth advisory fence `140020261215`, thời gian DB, session còn hiệu lực/user active/authVersion, permission hiện hành; so khớp session/user ID. Không tin roles, permissions, actor trong object cũ. Revocation và auth session writes hiện có dùng cùng fence.
- Sau fence, repository khóa document `FOR UPDATE`, kiểm synthetic, uploader khác reviewer, source attempt/hash/revision, cập nhật status và insert audit trong Serializable transaction. Timestamp verified lấy `clock_timestamp()` PostgreSQL; confirmedAt và occurredAt cùng giá trị. Auth activity cũng rollback nếu insert audit thất bại.
- Unique `(eirId, revision)` và conflict mapping giữ 409; không tự replay review khi serialization conflict. Gate kiểm soát deployment không bị thay thế bởi session.

## Schema additive và chính sách danh tính

Migration `20261215120000_f14_eir_verified_identity` thêm:

| Trường | Ý nghĩa |
|---|---|
| PhieuEir.uploaderUserId | Nullable FK AuthUser, do trusted session upload ghi |
| EirReviewAudit.reviewerUserId | Nullable FK AuthUser; verified event phải bằng actorId |

Hai FK RESTRICT delete/update, hai index và CHECK đảm bảo new verified audit có reviewer FK/actorId đồng nhất và source=session; unverified audit không có reviewer FK. CHECK dùng NOT VALID để không sửa/diễn giải lại historical rows; PostgreSQL kiểm mọi insert/update mới, chưa chứng nhận toàn bộ historical identity.

- Không backfill actor hoặc uploader; legacy vẫn NULL/unverified/local_demo. Không có public API sửa/xóa audit.
- Không rõ uploader: 403 `EIR_UPLOADER_UNKNOWN`; cùng uploader: 403 `EIR_SELF_REVIEW_DENIED`, kể cả mang cả hai role.
- Hồ sơ có uploader session không được đi qua legacy unverified review.
- Verified persistence chỉ chấp nhận synthetic trên DB loopback kết thúc `_test`, từ chối 55434/55439, ngoài development/test, local JSON hoặc thiếu auth dependency. Không fallback JSON/PostgreSQL qua config khác.
- Session không nâng provenance thành VERIFIED/real. Source attempt linkage được kiểm ở ứng dụng trong transaction; không thêm FK composite tới OCR attempt. Self-review/session permission cũng là invariant ứng dụng, không phải CHECK liên bảng.

## Frontend và privacy

F3 giữ giao diện TV6; upload/review dùng permission riêng, cùng capability và hard gate còn đóng. Audit chỉ hiện “Đã xác minh bởi Backend” khi cả verification=verified và source=session. Legacy tiếp tục “Người thao tác: Chưa xác minh”. Không lấy người đang login để gán cho sự kiện cũ.

Research-read response bổ sung sourceAttemptNumber; không công bố actorId/reviewerUserId/tên cho public readback. Timeline giữ UTC+7, status, revision, attempt, source, reason và giải thích synthetic không được xác minh nhờ login. F10 vẫn thống kê.

## Migration và rollback an toàn

Chỉ đã apply trên disposable databases; không migrate DB demo. Fresh schema và upgrade từ main với legacy document/audit đã được kiểm. Không đổi OCR/optimizer, dataset hay legacy actor.

Rollback ứng dụng: tắt mọi EIR write trước, giữ schema và identity mới để bảo toàn chứng cứ. Không chạy app cũ với mutation gates mở vì app cũ không hiểu uploader/session policy. Không cung cấp DROP/backfill tự động; rollback schema cần kế hoạch riêng, snapshot và review nếu đã có verified records.

## M6 và phần còn lại

Cần contract/gate cho session-backed browser upload/review, HTTP resource/self-review/CSRF/Origin E2E qua đường đó, HTTPS browser, đa trình duyệt, revoke-vs-review ordering/throughput load, retention và dependency remediation đã ghi ở M2. Auth advisory fence hiện serialize các verified write transaction ngắn; chưa benchmark tải. OCR engine readiness độc lập; fixture M5 dùng OCR response synthetic, không chứng minh JPEG/PDF OCR thật.

Kết quả thực chạy: [M5 validation](f14-m5-validation.md).
