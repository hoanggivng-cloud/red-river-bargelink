# Phục hồi stacked PR #84–#86 — 16/12/2026

> **Ghi chú 16/12/2026 (BA 0.6):** tài liệu này là hồ sơ lịch sử của code `f14-mvp-rbac.v2`. OCR_UPLOADER, EIR_REVIEWER, CATALOG_EDITOR, SHIPMENT_EDITOR là role kỹ thuật cũ, ánh xạ sang PLANNER, PLANNER (người confirm khác người upload), ADMIN, PLANNER theo [bảng ánh xạ BA mục 6.14](../ba/BA-TV4.md). Phân quyền nghiệp vụ chốt 3 role ADMIN/PLANNER/VIEWER; hợp nhất code là IMPLEMENTATION_PENDING. Nội dung bên dưới giữ nguyên.

## Kết luận forensic

Main kiểm chứng: `c2e20053fd284534ea9338b612e8e49f253d7f6a` (#84 + #87). Mã không bị mất: branch/ref/commit gốc đều còn. #85/#86 được merge vào nhánh cha sau khi cha đã merge; Git không tự cập nhật lại merge commit cũ trên main. Recovery chỉ cherry-pick sáu commit thường còn thiếu; không reapply #84, không cherry-pick merge commit hoặc mang toàn bộ stacked history vào main.

| PR | Base thực tế | Head gốc | Merge commit | GitHub merged_at (UTC+7) | Phân loại trên main trước recovery |
|---|---|---|---|---|---|
| #84 | main | cf6e71b53162dd26fc8032948392692741f3d1d6 | 1aa12a4879923b07ca0b8cae96d03bc0e9780e40 | 16/12/2026 15:29:41 | FULLY_IN_MAIN |
| #85 | fix/correctness-eir-integrity-auth | d9ad81b209b1ade05d9f44c6b3544aae49aed650 | a9ab6e8953a26c0a7de2beb40473a07fb123edf4 | 16/12/2026 15:29:57 | MERGED_TO_WRONG_BASE; thiếu trên main |
| #86 | feature/catalog-shipment-writes-comparison | 03a095e8fb9dfd42ba5c1f5bf89c2e4d018e289b | 4c8534a9c9426c1030bea52c1ec7ba1177ca031d | 16/12/2026 15:30:09 | MERGED_TO_WRONG_BASE; thiếu trên main |

Metadata và toàn bộ parent SHAs: [pr-forensics.json](../evidence/stacked-pr-recovery/pr-forensics.json). Tất cả ba merge có **hai parent**; không phải squash/rebase. PR head refs `refs/pull/84/head`, `/85/head`, `/86/head` còn truy xuất được, dù tên head branch hiện trỏ đến merge mới: nhánh #84 tới a9ab6e8, nhánh #85 tới 4c8534a, nhánh #86 tới 03a095e. Không đổi/xóa các refs này.

```text
18cb942 (#83)
  +-- 8 commits #84 --> cf6e71b ------> 1aa12a4 --+--> c2e2005 (#87/main)
  |                         \                  |       |
  |                          +-- #85 --> d9ad81b        +-- recovery: sáu commit -x
  |                               \        \           |
  |                                \        +-- #86 --> 03a095e
  |                                 \                   |
  |                                  a9ab6e8            4c8534a
  |                                  merge #85          merge #86
  |                                  vào nhánh #84      vào nhánh #85
  +-- #87 notebook/docs -----------------------+
```

Parent chính xác: 1aa12a4=(18cb942,cf6e71b); a9ab6e8=(cf6e71b,d9ad81b); 4c8534a=(d9ad81b,03a095e). Hai merge sau không là ancestor của main. Trạng thái MERGED của GitHub chỉ mô tả base thực tế.

## Nội dung đã có và còn thiếu

Không dựa riêng ancestry: [so sánh blob từng file](../evidence/stacked-pr-recovery/file-equivalence-before.json) cho thấy **36/36 file #84 khớp byte main**, **0/45 file #85 khớp head #85**, **0/10 file #86 khớp head #86**. `git cherry main pr86` đánh dấu cả sáu patch là mới, không có patch tương đương. Symbol/schema/controller của editor roles và F10 session statistics vắng trên main trước recovery.

| Phạm vi | Main trước recovery | Recovery |
|---|---|---|
| #84 EIR idempotency/SHA duplicates, original persistence/preview/download, seven-day synthetic retention | Có; file byte-equivalent | Giữ; HTTP/PG/browser regression đã kiểm |
| #84 F2 full filtered totals, F4 explicit errors, login quota correction | Có | Giữ; full tests + browser totals across pages |
| #84 dependency + upgrade tests | body-parser 2.4.0 đã có, F3 upgrade script có | Giữ; npm ls và script upgrade chạy thật |
| #85 D10 | Thiếu hai editor roles/permissions/schema/audit | Khôi phục nguyên commits backend, frontend, docs |
| #85 F1/F2/Excel | Ghi chưa có D10 auth integration | Session permission + flag/peer/Origin/CSRF; audit atomic, import insert-only/provenance; ADMIN không wildcard |
| #85 resource protections | Chưa có bản D10 | TV2/research-bound locations và 671 research shipments giữ bất biến; mặc định gate tắt |
| #86 F10 | Không có session statistics service/API/panel | GET /api/v1/eirs/session/statistics/travel-times, eir:read; confirmed synthetic PostgreSQL, mỗi SHA một lần, không cộng local JSON |

File inventory có trạng thái A/M và commit nguồn cho từng file: [recovered-files.csv](../evidence/stacked-pr-recovery/recovered-files.csv). Không có delete. Chức năng Python/optimizer/OCR, dataset và notebook #87 không đổi.

## Sáu commit phục hồi

| PR | Commit nguồn | Commit phục hồi |
|---|---|---|
| #85 backend | d6c244f60e6ef2ecb73ed61cfc90b5ae63f5e612 | 8e9807b |
| #85 frontend | b493f14a7ceba04c57db007d5f0d298b489e0820 | 26abb13 |
| #85 D10 docs | d9ad81b209b1ade05d9f44c6b3544aae49aed650 | 0a5e197 |
| #86 backend F10 | c8cc0135fcf96a33981e71475f91e6ce2ed4ae92 | e187512 |
| #86 frontend F10 | 4061dc2f5571bd53f8be5ff1ee20bca01f5e363f | 1b24470 |
| #86 docs | 03a095e8fb9dfd42ba5c1f5bf89c2e4d018e289b | 73ab9d4 |

[Full SHA mapping](../evidence/stacked-pr-recovery/commit-mapping.json). Mỗi cherry-pick dùng `-x`, giữ author/date; không amend, squash, rebase, force push hoặc fake co-author. Không có conflict và không có sửa application code tự tạo thêm. Cây apps/backend, apps/frontend, CI và contracts khớp chính xác head gốc #86 sau recovery; phần #87 của main vẫn giữ nguyên. D10 vẫn IMPLEMENTER_DECIDED, không tự đổi OWNER_APPROVED.

## Migration và bảo toàn dữ liệu

14 migration directories, tên duy nhất. #84 thêm `20261216000000_eir_session_idempotency_original`; #85 thêm `20261216100000_business_write_roles` rồi `20261216100100_business_write_audit`. #86 không thêm migration. Không gộp hai migration enum/audit: giá trị enum mới phải commit trước khi dùng.

Fresh PostGIS migrate deploy PASS. Upgrade từ 12 migrations của current main sang 14: business locations/shipment, auth users, legacy/verified review audits và original bytes giữ nguyên. Script F3 upgrade của #84 chạy PASS trên DB khác. So sánh PostgreSQL fresh/upgrade khớp **252 cột, 109 constraints, 69 indexes**; không có schema delta phát sinh do recovery. [Evidence](../evidence/stacked-pr-recovery/migration-evidence.json).

**Prisma raw diff chưa sạch:** exit 2 ở cả main và recovery, cùng bốn nhóm: GIS index diem_nut.geom chưa biểu diễn trong Prisma và ba tên FK reviewer/uploader/dataset không map đúng tên migration. Đây là metadata drift baseline, chưa sửa trong recovery; tuyệt đối không drop GIS index để làm diff xanh. Không báo raw drift PASS hoặc che kết quả. Cần follow-up schema mapping riêng; PostgreSQL fresh/upgrade thực tế đã so sánh khớp.

## Regression thực chạy

| Kiểm tra | Kết quả |
|---|---|
| Backend lint/typecheck/build | PASS |
| Full Jest | 674 PASS / 185 SKIP / 0 FAIL |
| Default Backend E2E | 1 PASS / 19 SKIP / 0 FAIL |
| PostgreSQL auth/RBAC/D10/catalog/shipment/import/EIR/F10 | 134/134 PASS |
| PostgreSQL planning execution/research/real SCIP | 43/43 PASS |
| Frontend lint/typecheck/build | PASS |
| Frontend full suite | 209 PASS / 14 SKIP / 0 FAIL |
| OCR pytest | 360 PASS / 4 SKIP |
| Optimizer pytest | 516 PASS / 10 DESELECTED (default interop/perf marker policy) |
| Fresh + current-main upgrade + original F3 upgrade | PASS; raw Prisma baseline drift như trên |

SKIP/default marker exclusions không được tính PASS. Critical DB suites chạy riêng bắt buộc. Planning lần đầu bị guard chặn vì tên DB fixture chưa đúng; đã tạo `bargelink_planning_fixture_test` **trong container disposable 55448**, chạy lại 43/43 mà không đổi guard. Lần dựng fixture upgrade đầu có lỗi cast parameter SQL trong harness; chạy lại trên DB disposable mới với cast đúng, không sửa migration.

## Browser E2E

[Browser JSON](../evidence/stacked-pr-recovery/browser-results.json). FE5194/BE3356/OCR18582/optimizer18581, DB browser riêng trong container55448. Không dùng acceptance5195/3355/55447 hoặc DB55434/55439 để ghi.

8 nhóm PASS, không JS exception/console error/network failure:

- Bảy role login/logout và UI matrix: chỉ CATALOG_EDITOR được ghi F1, chỉ SHIPMENT_EDITOR được ghi F2; ADMIN không bypass.
- Hai synthetic locations tạo qua modal thật; synthetic shipment tạo qua modal; Excel dry-run rồi commit UI. Business audit/session permission kiểm ở server.
- F2 filter limit=1 trả total=2, tổng mọi trang 3 containers/4 TEU; không lấy tổng từ riêng trang hiện tại.
- EIR idempotent upload và duplicate warning/ack; authenticated original preview kiểm SHA trước khi hiện; ba file download khớp SHA lưu trong PostgreSQL.
- Confirm một bản; confirm bản trùng bị 409 EIR_DUPLICATE_ALREADY_CONFIRMED, sau đó reviewer reject. Bản invalid ISO bị reject; bản khác còn pending. Không cố xác nhận duplicate để ép count.
- F10 browser/API: confirmedDocuments=1, distinctContent=1, duplicateContentExcluded=0 trên dataset hợp lệ này; pending/rejected không được tính. Unit test còn kiểm de-dup historical confirmed rows cùng SHA. Không có cặp giao/nhận tương thích thì trả empty summary, không bịa thời gian.
- F5 đọc 30 scenarios; PLANNER gọi solve/persist thật qua browser, F6 đọc saved research result. Không tạo kế hoạch vận hành.

Cảnh báo HTTP401 anonymous session,409 duplicate upload/confirm là negative cases được mong đợi. Giữ actor/privacy/provenance và local-demo isolation. Không thay OCR hoặc MILP algorithms.

## An toàn và gate delivery

Mọi write/migration/import chỉ trong PostgreSQL disposable55448. SELECT-only fingerprint ở acceptance5195 chứng minh dữ liệu business/audit và PID FE/BE/optimizer giữ nguyên; OCR/DB acceptance không restart. Live branch/HEAD/PROJECT_MEMORY.md/48 untracked evidence hashes giữ nguyên. Clone recovery không commit private credential, DB snapshot hoặc evidence gốc của người dùng.

Không merge tự động. Main vẫn cần maintainer merge recovery PR sau review/CI; một PR open khác (#88 TLC alignment) không nằm trong recovery này. Kết luận: GO cho review recovery nội dung; CONDITIONAL cho merge/release đến khi CI/reviewer hoàn tất và ghi nhận metadata drift baseline. Không khẳng định main đã được phục hồi khi recovery PR chưa merge.
