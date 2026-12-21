# F14 M3 validation — 15/12/2026 (Asia/Ho_Chi_Minh)

> **Ghi chú 16/12/2026 (BA 0.6):** tài liệu này là hồ sơ lịch sử của code `f14-mvp-rbac.v2`. OCR_UPLOADER, EIR_REVIEWER, CATALOG_EDITOR, SHIPMENT_EDITOR là role kỹ thuật cũ, ánh xạ sang PLANNER, PLANNER (người confirm khác người upload), ADMIN, PLANNER theo [bảng ánh xạ BA mục 6.14](../ba/BA-TV4.md). Phân quyền nghiệp vụ chốt 3 role ADMIN/PLANNER/VIEWER; hợp nhất code là IMPLEMENTATION_PENDING. Nội dung bên dưới giữ nguyên.

Baseline main: `842b94823d734ca181889b555f5948a4d742f315` (PR #76 merged). Nhánh: `feature/f14-business-rbac-mvp`. Xem [thiết kế/inventory 30 routes](f14-business-rbac-mvp-v1.md). Không coi snapshot local là kết quả GitHub CI.

| Kiểm tra thực chạy | PASS | FAIL | SKIP |
|---|---:|---:|---:|
| Backend full Jest | 647 | 0 | 119 |
| Standalone test:e2e | 1 | 0 | 19 |
| PostgreSQL M2 + M3 + planning repository + EIR | 103 | 0 | 0 |

PG tách theo suite: M2 auth 31, M3 business authorization 21, planning repository/idempotency 35, EIR persistence 16. Không cộng các lượt test chồng nhau. Full Jest giữ các gate DB/live; riêng 21 tests M3 và 31 tests M2 được chạy thật trong lượt PG required. CI được cập nhật để bắt buộc hai suite auth này, thiếu URL phải fail.

Backend lint/typecheck/build, Prisma validate và complete chain 10 migrations vào DB trống: PASS. git diff --check: PASS. Không có migration/schema/lockfile/data/Frontend/OCR/optimizer change. Frontend suite/browser và HTTPS deployment không chạy trong tác vụ M3 này; không báo PASS cho chúng.

Dùng container disposable `bargelink-f14-m3-disposable`, chỉ publish `127.0.0.1:55443`, DB `bargelink_f14_m3_test`. Credentials random nằm ngoài repo trong file mode 0600; không commit SQL snapshot/secret. Không truy cập ghi DB 55434/55439. Database checks trong tests xác minh đúng database và business counts sau mỗi request không thay đổi; AuthEvent/idle/session là các ghi auth hợp lệ và được kiểm riêng.

HTTP evidence: anonymous planning 401; ADMIN/VIEWER/OCR_UPLOADER/EIR_REVIEWER planning 403; revoked session 401; thiếu/null/foreign Origin và sai/mất CSRF 403; PLANNER admission probe 204 khi research gate bật, 403 khi gate tắt; controller/service research thật được gọi nhưng trả 404 cho scenario cố ý không tồn tại. Catalog/Shipments/import không có permission cấp cho bất kỳ role nào, ADMIN vẫn 403. Excel dryRun anonymous invalid workbook trả 400 từ parser/validation, không ghi DB. F2 và F5 read endpoints trả 200 trên database test trống. EIR review vẫn 403 AUTH_EIR_M5_REQUIRED.

Admission probe chỉ nằm trong TestModule, không production AppModule. Không giả solver result hoặc tạo operational plan để chứng minh auth. Một lượt tạo plan thành công qua authenticated HTTP + real solver vẫn chưa được kiểm trong M3; repository/idempotency được chạy độc lập. Resource/manifest/provenance regressions có trong full Jest; không thay evidence.

Các lượt harness đầu tiên có lỗi: test Catalog thiếu AuthModule cho interceptor mới; admission probe chưa đăng ký vào TestModule; lần migration đầu gặp schema-engine error khi container còn khởi động. Đã sửa test wiring, giữ assertions, chạy lại khi Postgres sẵn sàng; kết quả cuối ở bảng trên. Không skip hoặc làm yếu assertion để che lỗi.

npm audit cùng lockfile: 41 findings (33 MODERATE, 8 HIGH, 0 CRITICAL), exit 1 — không PASS sạch. Kế thừa main/M2; không sửa dependency trong PR M3. Reachable body-parser compressed-body DoS là rủi ro đã biết ([GHSA-27r3-jxmh-p828](https://github.com/advisories/GHSA-27r3-jxmh-p828)); cần bản vá/review riêng trước shared/public exposure. Không mang bản vá dependency chưa commit từ clone review M2 vào branch này.

Live checkout docs/f14-auth-contract-review, HEAD, hash PROJECT_MEMORY.md và hash đủ 48 untracked files được đối chiếu giữ nguyên. Không switch/restart/deploy live FE/BE hoặc import/migrate DB demo. M4 frontend session và M5 verified EIR actor/self-review chưa triển khai. Independent review ≥1 người khác tác giả và CI current head vẫn là điều kiện merge.
