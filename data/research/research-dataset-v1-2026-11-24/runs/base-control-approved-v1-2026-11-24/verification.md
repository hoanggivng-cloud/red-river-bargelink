# Kiểm tra bản BASE được duyệt

```powershell
services/optimizer/.venv/Scripts/python.exe data/research/research-dataset-v1-2026-11-24/runs/base-control-approved-v1-2026-11-24/verify_run.py
```

Lệnh trên kiểm manifest mới, hash các package lịch sử, tái sinh cùng byte qua pipeline TV2, cost ledger/VAT/FX/bundle và prechecks. Không ghi lại artifacts hoặc approval khi kiểm. Muốn lặp lại tests riêng dùng unittest discover với thư mục tests của run này.

`verify_run.py --record` chỉ ghi tests.log, verification.json và manifest.json của run mới; dùng khi đóng gói lần này, không sửa manifest nguồn hoặc snapshot phục hồi. Năm suite giới hạn gồm DATA CONTRACT10, RESEARCH DATASET12, TV1inputs10, sign-off6 và export6 = **44tests**. CLI gốc cũng chạy với --check để so đúng6artifact pipeline. Log thực được giữ nguyên bytes. Không có suite gọi solver/MILP; các fixture thử ở đây chỉ validate hoặc kiểm số học. Không tuyên bố full regression toàn repository.

Tests export kiểm file thật/schema, numeric BASE không đổi, approval chỉ ở bản mới, costconflict/bundle doublecount bị chặn, SOURCE_DATA/OSM_RESTRICTED/allowlist rỗng bị chặn, giữ32MISSING và các trạng thái nguồn,16ROADchecks/32ICD-loadingchecks/2grosschecks, SHAfile và tái lập. Kiểm historical anchors bao gồm520protectedfiles, TV1inputs/sign-off manifests, recovery snapshot và nguồn F5 theo DATA CONTRACT.

Hash input đọc trực tiếp trong f5_input.sha256; hash artifact và manifest phụ thuộc trong manifest.json. Số0 fixed/K/n20 hoặc n40 vắng mặt có lý do; unknown common fees vẫn để trống trong ledger, không thành giá0. UTC quyết định là clock reading thực ghi trong code/decision.json, không phải thời điểm truy cập nguồn web hoặc timestamp giả từ biểu phí.

Môi trường thực lần này Windows/Python3.11.17/Pydantic2.14.1, xác nhận trực tiếp interpreter và lưu sys.version trong verification.json; mô tả3.13.5 ở báo cáo lịch sử không được dùng làm runtime hiện tại. Chưa kiểm Linux/CI. Không cần GraphML để xuất/validate bảng hiện có; để tính lại đường cần đúng graph SHA theo ROAD ACCESS. Không thay graph hoặc tính lại routing trong bước này.
