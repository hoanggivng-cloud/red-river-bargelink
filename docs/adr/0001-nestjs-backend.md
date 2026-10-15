# ADR 0001 — NestJS backend chính

Ngày quyết định: 15/10/2026. Trạng thái: Accepted theo kiến trúc nhóm.

## Bối cảnh
Nhóm cần REST thống nhất cho frontend, truy cập PostgreSQL/PostGIS, validation và Swagger; thuật toán và OCR dùng thư viện Python.

## Quyết định
NestJS + TypeScript strict làm backend chính thay FastAPI. NestJS gọi adapter FastAPI optimizer/OCR qua HTTP nội bộ có timeout. Frontend chỉ gọi NestJS. Không broker/Kubernetes.

## Hệ quả
Hai runtime cần hợp đồng request/response và kiểm tra sức khỏe. Python không public API cho trình duyệt. TV1 + TV5 chốt hợp đồng; TV3 chốt trường OCR cùng TV5. Domain API/schema triển khai từ W2, W1 chỉ health.
