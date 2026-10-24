# Kiểm thử Foundation thực tế

Owner: TV4 + TV5; TV1 quản lý CI. Chỉ kiểm tra foundation; không có test hay code nghiệp vụ W2–W8.

## Điều kiện

Stack Compose đang chạy, migration đã áp dụng, `apps/backend/.env` trỏ DB local (mặc định localhost:5433). Backend local cần `npm ci` và `npm run build` để integration test nạp Prisma Client đã biên dịch. Không commit `.env`. Browser mặc định là Chrome có sẵn, chạy headless, profile test riêng. Xem [Playwright browsers](https://playwright.dev/docs/browsers#google-chrome--microsoft-edge).

Từ repo root, PowerShell:

```powershell
Push-Location apps/backend
npm ci
npm run build
npx prisma migrate status
Pop-Location
Push-Location tests
npm ci
npm run lint
npm run wait
npm test
Pop-Location
```

Mỗi lệnh phải thành công trước khi chạy lệnh tiếp theo. Trên macOS/Linux (chưa chạy thử), dùng `cd` thay Push/Pop-Location. `npm run test:integration` và `npm run test:e2e` chạy từng nhóm riêng.

Nếu đổi port/origin, đặt `TEST_API_URL` (gồm `/api/v1`), `TEST_FRONTEND_URL` và `DATABASE_URL` tương ứng. Để dùng Edge đặt `PLAYWRIGHT_CHANNEL=msedge`. CI đặt `PLAYWRIGHT_CHANNEL=chromium` và cài browser bằng `npx playwright install --with-deps chromium`; cấu hình GitHub đã thêm nhưng chưa chạy hosted.

## Phạm vi và an toàn dữ liệu

- 6 integration test: kết nối Prisma, truy vấn PostGIS không ghi dữ liệu, checksum/trạng thái migration, health của stack thật, CORS, lỗi 404 và Swagger.
- 3 browser e2e: React gọi API thật và refresh; loading/network error/retry; hiển thị trạng thái degraded. Hai nhánh lỗi được intercept riêng trong browser, không dừng container hoặc tác động DB. Chỉ test đầu và lần retry của test thứ hai dùng API thật.
- Tests không tự tạo/migrate/reset DB, không seed, không dừng container và không xóa volume. DB có thể là môi trường phát triển hiện tại; chỉ đọc. Migration an toàn do người chạy chủ động thực hiện riêng sau khi kiểm tra status.
- Screenshot/trace khi lỗi nằm trong `test-results/` (gitignore). Không lưu dữ liệu khách hàng hoặc log thông tin xác thực.
- `foundation-live` trong GitHub Actions dựng stack riêng trên runner, chỉ dùng `prisma migrate deploy`, không reset hoặc xóa volume. `npm run wait` đợi tất cả dependency up trước khi test.

Lệnh, số test và giới hạn kiểm chứng: [báo cáo kiểm thử môi trường thật](../docs/foundation-live-verification.md).
