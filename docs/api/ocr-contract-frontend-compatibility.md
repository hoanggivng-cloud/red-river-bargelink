# Tương thích hợp đồng OCR giữa các phần của hệ thống

**Trạng thái (12/12/2026):** chỉ ghi nhận hiện trạng. Hợp đồng OCR **v0.3-proposed** vẫn do TV3 soạn và **chờ TV5 duyệt** ([ocr-contract.md](ocr-contract.md)). Tài liệu này không phê duyệt và không nâng cấp phiên bản nào.

## Mỗi phần đang dùng phiên bản nào

| Phần | Phiên bản | Vị trí |
|---|---|---|
| Service OCR (Python) | `0.3-proposed` (dữ liệu trả về) | `services/ocr/src/bargelink_ocr/schemas.py` `CONTRACT_VERSION` |
| Ví dụ hợp đồng OCR | `0.3-proposed` | `services/ocr/contract/examples/*.json` |
| Backend: lệnh confirm EIR | gửi `contractVersion: '0.3-proposed'` cho OCR validate | `apps/backend/src/eir-persistence/eir-lifecycle.service.ts` |
| Frontend F3 live (`LiveEirHistory`) | đọc và hiển thị `contract_version` đã lưu; có kiểu riêng gồm `node_id`, `review_required` | `apps/frontend/src/components/eir/LiveEirHistory.tsx` |
| Frontend F3 mô phỏng và validate cục bộ | `OCR_CONTRACT_VERSION = '0.2-proposed'` | `apps/frontend/src/types/eir.ts`, `utils/eirValidation.ts`, `data/mockEirFixtures.ts` |
| Frontend F10 adapter | `OCR_TRAVEL_TIME_CONTRACT_VERSION = '0.3-proposed'`; từ chối dữ liệu v0.2 | `apps/frontend/src/utils/eirTravelTimeExample.ts` |

Lần đọc live ngày 12/12/2026 (`GET /api/v1/eirs/research-read/documents/{id}`, phiếu synthetic) trả `contract_version: "0.3-proposed"`.

## Khác biệt cụ thể giữa kiểu F3 (v0.2) và dữ liệu v0.3

| Mục | Kiểu F3 `types/eir.ts` (v0.2) | Dữ liệu v0.3 | Ảnh hưởng hiện tại |
|---|---|---|---|
| `records[].extracted_fields.node_id` | không có | có (nullable) | Chế độ mô phỏng không hiển thị. Trang live có hiển thị. |
| `records[].review_required`, `review_reasons`, `masked_image` | không có | có | Trang live dùng `review_required`. Kiểu chung bỏ qua các trường này. |
| `transaction_type` | `GATE_OUT \| GATE_IN` | thêm `BARGE_LOAD \| BARGE_DISCHARGE` | Kiểu chung khai báo thiếu giá trị. Trang live hiển thị chuỗi gốc khi không có nhãn. |
| `records[].can_confirm` ở `/v1/extract` | có thể `true` | luôn `false` | Mock mô phỏng có thể cho thấy một trạng thái v0.3 không bao giờ trả về. |
| `data_label (real\|synthetic)` | dùng trong mock | thay bằng `data_status (VERIFIED\|CANDIDATE\|SYNTHETIC)` | Còn chờ TV5 quyết quy tắc ánh xạ sang enum DB `data_label`. |
| `season`, `origin_issuer/dest_issuer` (travel) | v0.2 | `DRY\|FLOOD\|null`, `origin_node/dest_node`, `mode` | F10 đã theo v0.3. F3 không dùng các trường travel. |

Đường đọc live (backend → `LiveEirHistory`) đã tương thích với v0.3 khi chỉ đọc. Chế độ mô phỏng của F3 vẫn mô tả v0.2.

## Việc còn chờ (không tự quyết)

- **TV5:** duyệt v0.3-proposed và ánh xạ `data_status` ↔ `data_label`.
- **TV3:** xác nhận `services/ocr/contract/examples/travel-*.example.json` là nguồn chuẩn cho F10. Docstring đầu các file `schemas.py`, `limits.py`, `errors.py` vẫn ghi "v0.2-proposed", trong khi `CONTRACT_VERSION` đã là `0.3-proposed`. TV3 nên tự sửa phần này.
- **TV6/TV5:** sau khi v0.3 được duyệt, chuyển `types/eir.ts`, mock và `eirValidation.ts` của F3 sang v0.3 trong một PR riêng. Chưa đổi `OCR_CONTRACT_VERSION` cho tới lúc đó.
