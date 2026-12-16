# Kiểm thử Red River BargeLink

Thư mục này giữ tài liệu kiểm thử chung và `domain-schema-v1.sql`; test thực thi nằm trong từng module.

| Phạm vi | Vị trí / lệnh từ thư mục module |
|---|---|
| Backend | `apps/backend`: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` |
| Frontend | `apps/frontend`: `npm run lint`, `npm run typecheck`, `npm run build`; chọn `test:*` theo chức năng |
| Optimizer/OCR | `services/<service>`: cài dev dependencies, `ruff check .`, `pytest` |
| Dữ liệu | Hướng dẫn check/rebuild theo [mục lục dữ liệu](../docs/data/README.md); không sửa hash/expected để ép PASS |

Đã có test xuyên service: [F5 Backend–Python interop](../services/optimizer/tests/interop/README.md), các integration spec trong `apps/backend/src/integrations/` và [browser demo F4/F5](../docs/evidence/optimizer-live-browser/README.md). Cần service/cấu hình và cờ opt-in tương ứng; suite mặc định không bao gồm mọi test tích hợp/hiệu năng.

Test có mock, fixture hoặc synthetic chỉ chứng minh đúng trong phạm vi đó. Phân biệt real HTTP với solver/transport giả lập; không ghi PASS cho test skip/chưa chạy. Các báo cáo bằng chứng là kết quả của phiên được ghi, không phải lần chạy hiện tại.

F4 cần đối chiếu ngưỡng tính theo phí/số chuyến, không dùng một ngưỡng container cố định làm expected chung. F5 không dùng ngưỡng F4 làm ràng buộc; mọi phương án vẫn phải thỏa constraint theo mode. Các nguyên tắc này mô tả model đang có, không phải báo cáo chạy test mới.

[UAT](../docs/uat/README.md) do TV4 quản lý riêng. Không coi test kỹ thuật, health check hoặc có code là đã nghiệm thu nghiệp vụ.
