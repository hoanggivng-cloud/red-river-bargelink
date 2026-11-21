# Kiến trúc Foundation

Quyết định ngày 15/10/2026: đổi FastAPI → NestJS làm backend chính; FastAPI chỉ phục vụ adapter HTTP nội bộ. Xem [ADR](adr/0001-nestjs-backend.md).

```mermaid
flowchart LR
  UI[React / Vite] -->|REST /api/v1| API[NestJS]
  API -->|Prisma / SQL tham số| DB[(PostgreSQL 16 / PostGIS)]
  API -->|HTTP nội bộ| OPT[Python Optimizer / FastAPI]
  API -->|HTTP nội bộ| OCR[Python OCR / FastAPI]
```

React chỉ hiển thị health ở W1; TV6 sở hữu UI. NestJS quản lý REST `/api/v1`, validation, cấu hình, logging, lỗi chuẩn và tích hợp; TV5 sở hữu. Python optimizer (TV1) sẽ giải MILP/mô phỏng/phát thải/validator; Python OCR (TV3) sẽ trích xuất EIR. PostgreSQL/PostGIS lưu dữ liệu dùng chung, chỉ backend truy cập. Docker network `internal` không publish Python; DB có port host 5433 cho phát triển. Health ping song song, có timeout; dependency chưa chạy trả down, không chặn bootstrap.

## Domain Schema v1 — TV5 triển khai, chờ review

Thiết kế, ERD, ràng buộc và giới hạn của schema 9 bảng được ghi tại [Database Design — Domain Schema v1](database/database-design.md). Đây là triển khai TV5 đề xuất trên branch tính năng, chưa thay thế việc TV1/TV4 chốt các phần contract còn DRAFT. Chưa tạo module domain rỗng.
Cột tọa độ dự kiến `Unsupported("geometry(Point, 4326)")`; dùng raw query có tham số (`$queryRaw` tagged template), không nối chuỗi dữ liệu đầu vào.

Prisma 7.10.0: datasource URL và seed trong `prisma.config.ts`; driver `@prisma/adapter-pg`; generator `prisma-client` output bỏ qua git. Giữ output CommonJS tương thích scaffold Nest/Jest, chưa chuyển toàn repo sang ESM. Đã thử generate với schema không model thành công; không cần bảng kỹ thuật. Migration đầu chỉ bật PostGIS; chưa có domain model hoặc dữ liệu seed. CLI config có URL local mặc định không phải secret.
Tham khảo [Prisma v7](https://www.prisma.io/docs/guides/upgrade-prisma-orm/v7). Không chạy migrate tự động trong container; TV5 chạy migrate dev khi phát triển, migrate deploy khi phát hành. Health DB chỉ SELECT 1; chưa kiểm chứng dữ liệu hoặc thuật toán.

Generator đặt rõ `moduleFormat = "cjs"` và `importFileExtension = ""` để cùng một schema sinh bare imports trên Windows/Linux; xem [Prisma generators](https://www.prisma.io/docs/orm/v7/prisma-schema/overview/generators). Production build chỉ gồm `src/`, tắt incremental và bỏ `*.tsbuildinfo` khỏi Docker context để luôn tạo `dist/main.js`. Image build kiểm tra nạp `dist/app.module.js` trước khi prune dependencies. DB tham gia cả network nội bộ và network có port host 5433 cho migration local; hai Python service chỉ tham gia network nội bộ.

## API dự kiến

Chỉ `GET /api/v1/health` có code. Các endpoint sau là TODO W2–W4 TV5: `POST /lo-hang/import`, `POST /hoa-von`, `POST /ke-hoach`, `GET /ke-hoach/:id`, `GET /ke-hoach/:id/so-sanh`, `POST /what-if`, `POST /eir/upload`, `PUT /eir/:id/xac-nhan`, `GET /thong-ke/thoi-gian`, `GET /bao-cao/:id` (đều prefix `/api/v1`).

8 màn hình TODO TV6: Tổng quan, Lô hàng, Số hóa EIR, Lập kế hoạch, Kết quả, So sánh & xanh, What-if, Danh mục.
Hợp đồng API và MILP đều DRAFT, chưa phải schema ổn định. Không có optimizer/OCR endpoint nghiệp vụ ở Foundation.

## Cấu trúc và giới hạn

Repo root là `E:\DATTSM`, không tạo lớp `red-river-bargelink/` lồng bên trong. Thêm `docs/verification.md` và `docs/repository-tree.md` để ghi evidence. Không thay đổi cấu trúc chức năng yêu cầu.
Node 24 là LTS theo [lịch phát hành](https://github.com/nodejs/Release). Dependencies app khóa bằng package-lock; Python khai báo khoảng tương thích, chưa lock toàn bộ môi trường. Extra OCR chưa được kiểm chứng tải model/OS libraries, TV3 chịu trách nhiệm ở W2–W4.
