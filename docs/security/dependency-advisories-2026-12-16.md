# Dependency advisories — 16/12/2026

Lệnh: `npm audit --omit=dev` trên `apps/backend` và `apps/frontend` (baseline main `18cb942`).
Đây là snapshot advisory công bố, không phải bảo đảm không có lỗ hổng.

## Frontend

0 advisory production.

## Backend — trước khi sửa: 8 HIGH, 8 MODERATE, 0 CRITICAL

| Package | Mức | Đường tới runtime | Xử lý |
|---|---|---|---|
| body-parser 2.3.0 (express 5.2.1) | HIGH, GHSA-27r3-jxmh-p828, DoS do byte thừa sau body nén, CVSS 7.5 | **Có**: mọi request JSON/urlencoded qua Nest/Express | **Đã sửa**: lockfile lên 2.4.0 (nằm trong dải semver của express); không đổi package.json |
| prisma, @prisma/config, effect, deepmerge-ts, mysql2 | HIGH | Prisma **CLI** (migrate/generate). Runtime dùng `@prisma/client` + `@prisma/adapter-pg`; không có driver MySQL hay schema merge từ input người dùng | Chưa sửa: cần nâng prisma 7.10.1 (minor) cho cả CLI và client, phải chạy lại generate + migration test riêng. Ghi nhận rủi ro build-time |
| exceljs → unzipper ≤0.12.4 (Zip Slip), archiver | HIGH | exceljs có trong runtime để đọc Excel F2. Ứng dụng đọc workbook từ buffer trong bộ nhớ, **không** giải nén ra đĩa, nên đường ghi file của Zip Slip không được dùng | Chưa sửa: bản vá duy nhất là semver-major (exceljs 1.7.0 theo npm, không hợp lệ cho API hiện tại). Giữ giới hạn kích thước/sheet của import, theo dõi bản exceljs mới |

Sau khi sửa: còn 7 HIGH (prisma CLI chain và exceljs chain như trên), 0 CRITICAL.
Không dùng `npm audit fix --force`, không ẩn cảnh báo.

## Rủi ro còn lại cần owner quyết định

- Nâng Prisma 7.10.1 trong PR riêng có CI PostgreSQL đầy đủ.
- Thay/kiểm soát exceljs (hoặc nâng khi có bản vá non-major).
- HTTPS chưa được kiểm trong browser thật; stack thử dùng profile `loopback_http`.
