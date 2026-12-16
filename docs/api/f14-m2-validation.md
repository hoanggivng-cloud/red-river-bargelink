# F14 M2 — validation snapshot 15/12/2026

Source branch feature/f14-backend-session-mvp trên main a327fdd59f760f4060a66d7a07eb92b6ed5bba5c, sau baseline PR #71. Đây là snapshot local; GitHub CI phải đọc trên head thực tế của PR, không suy từ kết quả local.

## Kết quả

| Lượt chạy riêng | PASS | FAIL | SKIP |
|---|---:|---:|---:|
| Backend full Jest | 626 | 0 | 98 |
| Standalone Backend test:e2e (default DB gate) | 1 | 0 | 19 |
| PostgreSQL auth/planning/EIR suites | 89 | 0 | 0 |
| Frontend full suite (source main, không sửa frontend) | 175 | 0 | 14 |

Không cộng các lượt chạy chồng lặp. PostgreSQL gồm 31 auth + 42 planning/idempotency + 16 EIR persistence. Full Jest mặc định không opt-in DB/live nên 98 gated skips; standalone E2E cũng giữ 19 DB-gated skips nguyên trạng; CI có step F14 required để không bỏ auth DB tests âm thầm.

- Backend/Frontend lint, typecheck, build: PASS, lint không warning còn lại. Prisma validate/status và chain 10 migrations vào DB trống: PASS.
- Applied auth migration checksum khớp file source. Prisma schema introspection không có auth diff; còn hai legacy differences (geometry GiST index không biểu diễn trong schema và tên FK tv2_research_route) từ baseline schema/migrations không thay đổi. Không chạy SQL diff gợi ý DROP/RENAME trên business tables.
- Upgrade proof riêng: áp 9 SQL migrations baseline, tạo EIR pending synthetic làm sentinel, áp F14 migration; fingerprint 14 bảng cũ giữ nguyên, thêm đúng 4 bảng auth. Không đọc/ghi DB demo để thử migration.
- Chrome 158 thực qua binary NestJS trên host loopback: login/me/csrf 200, HttpOnly cookie bị ẩn khỏi document.cookie, dev cookie SameSite=Strict/Path=/, hai tab giữ CSRF; thiếu CSRF 403, logout 204, tab còn lại 401, không Runtime JS exception. HTTPS cookie attributes có unit test; chưa browser test TLS production, không nghiệm thu M4.
- Auth storage only hashed bearer, Argon2 PHC policy, credentials generic 401, quota atomic qua hai service/DB clients, session fixation/expiry/revocation, role/permission denials, rollback khi AuthEvent insert lỗi, bootstrap negative cases và secret-log checks đều được kiểm tra.
- Anonymous và authenticated ADMIN vẫn không vượt write flags catalog/shipment/research; API đọc không bị global auth guard. Không sửa legacy EIR actors/storage/provenance hoặc dataset.

Có một lượt harness thất bại trước khi sửa: test app thiếu LocationsModule dẫn tới 404 thay vì 403; browser dùng chung DB tạm với fixture dọn session dẫn tới 401. Đã import đúng module, tách browser DB riêng và giữ nguyên assertions, rồi chạy lại đạt kết quả trên. Không skip hoặc làm yếu ca kiểm tra để che lỗi. CI đầu tiên còn phát hiện standalone Jest E2E chưa có cookie ESM transform; đã đồng bộ transform actual library với unit runner và chạy lại test:e2e, giữ nguyên assertions/gates.

## Dependency audit — không PASS sạch

So sánh npm audit của package-lock main và lock M2 cùng thời điểm:

| Scope | Baseline main | M2 |
|---|---|---|
| Full dependency graph | 42 findings: 33 moderate, 8 high, 1 critical | 41 findings: 33 moderate, 8 high, 0 critical |
| Production graph | 17 findings: 8 moderate, 8 high, 1 critical | 16 findings: 8 moderate, 8 high, 0 critical |

Không có package advisory mới so với baseline; auth pins argon2/cookie không có advisory được báo. Ghim cross-spawn 7.1.1 loại Windows command/argument injection trong dependency graph mới/cũ ([critical](https://github.com/advisories/GHSA-ghv9-86vm-4v8m), [patch tối thiểu 7.1.1](https://github.com/advisories/GHSA-w3gc-668g-rf8f)). Không dùng audit fix --force.

Remaining high gồm body-parser compressed-body DoS ([advisory](https://github.com/advisories/GHSA-27r3-jxmh-p828)), Prisma transitive config/effect/mysql2/deepmerge, ExcelJS/unzipper ([Zip Slip](https://github.com/advisories/GHSA-2756-j7rr-9464)). Các mục này đã có trong main; cần TV5/Infra xử lý dependency graph trong PR riêng và kiểm compatibility. Không khẳng định mọi advisory đều khai thác được qua auth, nhưng cũng không miễn trừ hoặc gọi audit exit 1 là PASS. Giữ auth isolated/default-off; chặn tuyên bố production/shared readiness cho tới khi triage/remediation và security review xong.

## Isolation và phần còn thiếu

Tất cả DB mutation/migration dùng container disposable riêng cổng 55442, DB names kết thúc _test. Integration, browser và upgrade có database tách biệt; không import evidence/private business data, không dùng DB 55434/55439. Process probes được dừng riêng, live research/demo không restart. Live F14 checkout, PROJECT_MEMORY.md và excluded files không được stage/commit.

M3 chưa gắn RBAC/resource policy vào F1–F13; M4 chưa có frontend login/session UI ([checklist](../uat/f14-m4-browser-checklist.md)); M5 chưa có EIR verified actor/uploader/self-review integration. OCR engine readiness và L3 vẫn độc lập auth. Retention automation/real-user lifecycle/shared deployment chưa được mở.
