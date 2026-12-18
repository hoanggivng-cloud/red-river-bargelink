# Dependency triage cho RBAC v3 team handover

Ngày 18/12/2026; baseline main `a0cbf4c0781c6b1581d0c8cf2232b7cee49711b8`. Đánh giá này tách **package bị npm đánh dấu**, advisory gốc và đường gọi thực tế. Bảy HIGH Backend không phải bảy lỗ hổng độc lập: các package cha cũng bị tính theo dependency con. Không có thay đổi RBAC, schema, migration SQL, provenance hoặc write gate.

## Kết quả và giới hạn

| Dependency graph | Baseline | Sau phần vá đã kiểm chứng |
|---|---|---|
| Backend | 34 MODERATE / 7 HIGH / 0 CRITICAL | **34 MODERATE / 2 HIGH / 0 CRITICAL** |
| Frontend | 8 MODERATE / 0 HIGH / 2 CRITICAL | **8 MODERATE / 0 HIGH / 0 CRITICAL** |

Full `npm audit --json` vẫn **exit 1** ở cả hai app. Không suppress advisory, không dùng audit-level để gọi toàn bộ graph là xanh. Hai HIGH còn lại là ExcelJS/unzipper; Windows chưa được thực thi. Bản vá source chưa đồng nghĩa các demo đang chạy đã được nâng dependency; không tự deploy/restart môi trường được bảo vệ.

## Từng package HIGH/CRITICAL trong baseline

Các phiên bản “sau” là phiên bản thực kiểm trong lockfile, không chỉ phiên bản tối thiểu trong advisory.

| Package baseline | Advisory và dependency path | Scope/phơi nhiễm thực tế | Phiên bản và quyết định |
|---|---|---|---|
| `prisma@7.10.0` HIGH | Package cha của @prisma/config và mysql2; app → prisma → các nhánh dưới | Khai báo devDependency nhưng lock/npm explain đánh dấu có trong prod tree do optional peer của @prisma/client. Không được coi dev-only chỉ từ package.json. CLI dùng cho config/generate/migrate; Nest runtime dùng PrismaPg, không mở Studio/MySQL | Pin CLI/client/adapter **7.10.1** đồng bộ. Migration/generate và real-DB regression PASS. |
| `@prisma/config@7.10.0` HIGH | `prisma → @prisma/config → deepmerge-ts/effect`; kế thừa hai advisory bên dưới | Prod-installed theo peer graph, chủ yếu được nạp bởi prisma.config.ts/CLI. Chưa thấy route auth truyền payload người dùng vào các schema/merger này | **7.10.1**, kèm scoped override effect3.22.1 vì upstream config7.10.1 vẫn pin effect3.20.0. |
| `deepmerge-ts@7.1.5` HIGH | [GHSA-ggr8-5vv4-36mx](https://github.com/advisories/GHSA-ggr8-5vv4-36mx), `prisma → @prisma/config → deepmerge-ts` | Đệ quy trên object graph có chu kỳ có thể gây stack exhaustion. Config hiện là file tin cậy; JSON body login không được chuyển vào merger này. Điều đó giới hạn reachability hiện tại, không xóa finding | Advisory sửa từ8.0.0; upstream Prisma/config7.10.1 dùng **8.0.2**. Có thay major transitive do vendor; không ép override major thủ công. Generate/config/migration/DB tests đã chạy. |
| `effect@3.20.0` HIGH | [GHSA-7589-6fvf-x4pw](https://github.com/advisories/GHSA-7589-6fvf-x4pw), `prisma → @prisma/config → effect` | Schema.TemplateLiteral có ReDoS. Không tìm thấy auth route dùng API này với input request; dependency vẫn installed | Scoped override `@prisma/config: {effect: "3.22.1"}`; **3.22.1** là bản đã vá cùng major. Đã kiểm config load/generate/migration và auth regression. |
| `mysql2@3.15.3` HIGH | [GHSA-3f6p-5ww8-9rcr](https://github.com/advisories/GHSA-3f6p-5ww8-9rcr), `prisma → mysql2`; thêm moderate [GHSA-rgwj-5xj2-c3m3](https://github.com/advisories/GHSA-rgwj-5xj2-c3m3) | Auth-switch với server MySQL độc hại có thể lộ credential; graph hiện chỉ dùng PostgreSQL/PrismaPg, không có kết nối MySQL trong application source. Không gửi thử credential tới server giả | HIGH sửa từ3.22.0; Prisma7.10.1 đưa **3.24.4**, cũng vượt range moderate <=3.23.0. Không thay DB provider. |
| `exceljs@4.4.0` HIGH | Package cha của unzipper; `app → exceljs → unzipper`. Nhánh archiver còn moderate | Production dependency thực cho Excel import/export. Public dry-run vẫn parse input dù commit cần permission; không coi feature flag là cách loại mọi file input. App dùng buffered XLSX reader | Giữ **4.4.0**. Registry stable hiện vẫn4.4.0. Không làm theo đề xuất downgrade1.7.0 của audit; đổi đó thiếu compatibility và có thể phá API. HIGH **chưa xử lý**. |
| `unzipper@0.10.14` HIGH | [GHSA-2756-j7rr-9464](https://github.com/advisories/GHSA-2756-j7rr-9464), `app → exceljs → unzipper` | Zip Slip ở API extraction ghi filesystem. App hiện gọi `Workbook.xlsx.load(buffer)` qua JSZip, có archive inspection; không tìm thấy app gọi `unzipper.Extract`/Open.extract hoặc WorkbookReader. API ghi file dễ tổn thương chưa được chứng minh reachable qua request hiện tại; package production vẫn vulnerable | Advisory vá **0.12.5**. Override đã thử nhưng compatibility streaming chưa đạt; **không áp dụng**, giữ0.10.14 và HIGH explicit. Xem checkpoint bên dưới. |
| `vite@8.3.4` CRITICAL | [GHSA-p4f5-76q4-ffq7](https://github.com/advisories/GHSA-p4f5-76q4-ffq7), frontend → vite | DevDependency, được dùng khi `npm run dev`; advisory liên quan dev server được expose ra network. Loopback giảm phơi nhiễm LAN, không phải thay bản vá. Docker frontend chỉ copy static dist sang nginx, không chạy Vite trong runtime image | Pin đúng **8.3.7**, không lấy minor8.4.x ngoài scope; lock sạch, build/test và browser real-login đã kiểm. Không mở host0.0.0.0. |
| `cross-spawn@7.0.6` CRITICAL | [GHSA-ghv9-86vm-4v8m](https://github.com/advisories/GHSA-ghv9-86vm-4v8m), frontend(dev) → eslint → cross-spawn; thêm [GHSA-m6qr-m48x-3xhh](https://github.com/advisories/GHSA-m6qr-m48x-3xhh) và [GHSA-w3gc-668g-rf8f](https://github.com/advisories/GHSA-w3gc-668g-rf8f) | Windows command/argument injection khi spawn batch/shim với tham số không tin cậy. Không nằm trong JS bundle auth; developer/build tooling vẫn là phạm vi cần bảo vệ. Windows exploit/acceptance không được chạy trong tác vụ này | Override **7.1.1** cùng major, bao phủ cả ba range. Mac install/lint/build/tests PASS; không suy thành Windows execution PASS. |

## Bằng chứng code và classification

- [Prisma provider](../../apps/backend/src/prisma/prisma.service.ts) dùng PrismaPg và generated PrismaClient; [CLI config](../../apps/backend/prisma.config.ts) nạp prisma/config.
- [Excel reader](../../apps/backend/src/imports/excel-reader.ts) inspectXlsxArchive rồi `Workbook.xlsx.load`, không ghi ZIP entries ra disk. ExcelJS buffered reader dùng JSZip; WorkbookReader của vendor mới dùng unzipper.
- [Business authorization](../../apps/backend/src/auth/business-authorization.guard.ts) giữ session/CSRF/permission; dryRun Excel không được đổi thành authenticated write hoặc bỏ parser checks để né advisory.
- [Frontend Dockerfile](../../apps/frontend/Dockerfile) build bằng Node, runtime nginx; [Backend Dockerfile](../../apps/backend/Dockerfile) prune dev, nhưng optional-peer graph có thể giữ Prisma CLI. Phải dùng npm explain/audit thực, không gắn “dev-only” cho toàn nhánh Prisma.

Đây là static reachability review + dependency/runtime regression, không phải chứng minh exploit không thể xảy ra. Chưa phát hiện đường auth request hiện hành kích hoạt advisory config/MySQL/ZIP extraction; không có phép thử xâm nhập vào demo được bảo vệ.

## Checkpoint unzipper — không đánh tráo compatibility với audit xanh

Candidate override0.12.5 làm audit hết HIGH nhưng chưa được chấp nhận:

1. Buffered XLSX load giữ dữ liệu như baseline; các test application hiện tại vẫn PASS.
2. Streaming experiment ban đầu tạo workbook mới ở mỗi lượt có lỗi cả trên baseline, nên không quy riêng lỗi đó cho candidate.
3. Đã so cùng immutable committed template và cùng stream-generated bytes, lặp ba lượt. Template khớp; một lượt stream fixture không khớp tên worksheet/shared-string resolution giữa hai graph. Root cause của tính không ổn định chưa được chốt, nhưng compatibility gate **không PASS**.
4. Đã rút override khỏi bản vá cuối, không đổi expected output/skip test để cho qua. Tất cả package manifests/locks cuối giữ unzipper0.10.14.

Bước tiếp theo: bản ExcelJS stable hỗ trợ parser đã vá, hoặc backport bảo vệ path vào dòng unzipper tương thích được review riêng. Phải chạy fixed-fixture buffer/stream, actual Excel import/template/dry-run/atomic commit và zip safety regression trước khi thay. Không tự fork/vendor, dùng prerelease, downgrade major hay nhận rủi ro thay owner trong commit handover này.

## Phần bản vá được áp dụng và kiểm tra

- Backend pin @prisma/client, @prisma/adapter-pg, prisma7.10.1; scoped override effect3.22.1.
- Frontend pin vite8.3.7; override cross-spawn7.1.1.
- Không sửa schema/migration SQL hoặc nâng major dependency trực tiếp. Vendor Prisma patch có deepmerge major và engine metadata thay đổi; compatibility được kiểm bằng config/generate, 16 migrations, 96 real-PG tests và20 HTTP DB E2E.
- Isolated clean install/typecheck/build/lint/full tests: Backend722 PASS/190 SKIP, Frontend246 PASS/14 SKIP. Required PG96 PASS/0 SKIP; HTTP DB20 PASS/0 SKIP. Các nhóm không cộng vào một “unique total”.
- Không chạy lại toàn bộ fresh-clone/TV2/Optimizer/OCR acceptance vì app/workflow/data không đổi. Bằng chứng baseline vẫn được dẫn trong [guide](../team-rbac-v3-fresh-clone.md); optional OCR ảnh và ALL_ROAD không được nâng thành PASS.

## Gate commit và release

Phần docs và bản vá an toàn có thể được review cùng nhau; **overall handover vẫn CONDITIONAL** vì ExcelJS/unzipper HIGH và Windows chưa có execution evidence. Không có approval chấp nhận rủi ro thay owner. Full audit còn34 Backend/8 Frontend MODERATE cần tiếp tục triage, không bị che giấu bởi việc đã loại HIGH/CRITICAL mục tiêu khác.

Trước khi merge/deploy: reviewer độc lập, CI trên commit mới (tác vụ này không commit/push nên chưa có), giải pháp/decision rõ cho hai HIGH, Windows smoke và kiểm profile triển khai. Không dùng CI của main cũ để gắn PASS cho patch chưa commit.
