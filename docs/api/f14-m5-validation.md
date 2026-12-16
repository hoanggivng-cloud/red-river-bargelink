# F14 M5 — Validation 15/12/2026

Baseline `2da0dc6c441286312c75cfaef0a808da4901280a`, isolated clone; branch `feature/f14-eir-verified-audit`. [Architecture và gate](f14-eir-verified-audit-mvp-v1.md).

## Kết quả thực chạy

| Kiểm tra | Kết quả |
|---|---|
| Backend lint/typecheck/build | PASS |
| Backend full Jest, không bật live DB suites | 647 PASS, 140 SKIP, 0 FAIL |
| PostgreSQL M5 + EIR persistence + auth + business authorization | 89 PASS, 0 SKIP, 0 FAIL; 4 suites |
| M5 riêng trong 89 tests | 21 PASS, 0 SKIP |
| Backend E2E runner mặc định | 1 PASS, 19 SKIP, 0 FAIL (các live suite cần cấu hình riêng) |
| Frontend lint/typecheck/build | PASS |
| Frontend full suite | 193 PASS, 14 SKIP, 0 FAIL |
| Frontend EIR safety focused | 5 PASS, 0 SKIP |
| Fresh Prisma migrate deploy | 11 migrations PASS trên DB disposable |
| Upgrade main → M5 | PASS: legacy audit fields không đổi, uploader NULL, synthetic giữ nguyên |
| Chrome/CDP HTTP loopback | 6 nhóm PASS; 390px/1440px; không overflow, exception, failed network hoặc business POST |

Đầu lượt chạy song song có 3 timeout kết nối trong auth suite khi host tải cao; chạy tuần tự lại đạt cả 89/89, không nới timeout hoặc bỏ test. Các lỗi lint/expectation/test scope trong lúc phát triển đã được sửa trước kết quả cuối. Không dùng kết quả lượt lỗi để báo PASS.

## PostgreSQL và security coverage

Container M5 riêng `bargelink-f14-m5-disposable`, host loopback 55445; DB `bargelink_f14_m5_test` và `bargelink_f14_m5_upgrade_test`. Không dùng 55434/55439. Secrets chỉ trong task temp ngoài repo; không đưa vào docs/env examples.

M5 suite: confirm/reject verified actor, uploader FK, synthetic giữ nguyên, self-review cả hai role bị từ chối, unknown uploader bị từ chối, legacy path không review session-owned document, wrong role, forged context actor/permission/user, revoked session, stale attempt/hash/revision, missing snapshot/browser actor fields, duplicate/concurrent confirm-reject chỉ một event, audit trigger failure rollback status + auth activity, JSON storage bị từ chối, legacy unverified compatibility, forged real label bị từ chối, thiếu context, 404 và DB CHECK chống verified identity thiếu FK.

Auth/business suites kiểm anonymous/revoked access, Origin/CSRF, role/permission, feature flags và đọc F2/F5 không bị global auth chặn. Đây là regression của boundary hiện hành; **không tuyên bố verified EIR browser mutation HTTP được nghiệm thu**, vì các gate còn đóng. M5 service fixtures dùng config nội bộ cho validation và không khởi động server với tổ hợp auth/legacy flags bị cấm.

## Browser evidence

[JSON kết quả](../evidence/f14-m5/browser-results.json), [390px](../evidence/f14-m5/eir-verified-390.png), [1440px](../evidence/f14-m5/eir-verified-1440.png).

FE 5197, BE 3353, CDP 19249; tất cả loopback, disposable. Reviewer login thật qua M4; audit verified được tạo bởi repository transaction từ synthetic session fixture rồi đọc qua NestJS research-read/F3. Không phải OCR engine hoặc browser review POST. Legacy fixture vẫn unverified, danh tính private không xuất qua public API. EIR digitize fieldset vẫn disabled; logout thật. GET /auth/session trước login trả 401 đúng kỳ vọng; không có HTTP lỗi bất ngờ.

## Không được suy rộng

Không test production HTTPS, OCR engine, browser upload/confirm/reject có xác minh, shared/LAN deployment hoặc tải lớn. Không deploy, bật cờ hay chạy migration/import vào môi trường demo. Những SKIP live mặc định không được tính PASS; critical auth/EIR PostgreSQL suites đã chạy riêng như bảng trên. M6 còn cần các kiểm chứng trong architecture document. Verdict: CONDITIONAL cho review nền tảng M5, chưa mở EIR browser write hoặc công bố F14 hoàn tất.
