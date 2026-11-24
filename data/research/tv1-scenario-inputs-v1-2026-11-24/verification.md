# Kiểm tra TV1 SCENARIO INPUTS v1

Dùng interpreter `services/optimizer/.venv/Scripts/python.exe` từ root `E:/DATTSM`. Không dùng interpreter road-routing thiếu Pydantic. Không gọi solver trong generator, tests hoặc verify.py.

```powershell
services/optimizer/.venv/Scripts/python.exe data/tv1_scenario_inputs.py --check
services/optimizer/.venv/Scripts/python.exe data/research/tv1-scenario-inputs-v1-2026-11-24/verify.py
services/optimizer/.venv/Scripts/python.exe -m unittest discover -s data/research/tv1-scenario-inputs-v1-2026-11-24/tests -v
```

`--check` tính lại artifact trong bộ nhớ và so byte, không ghi dữ liệu nguồn. Generator không có cờ approval hoặc solve. Chạy không có `--check` chỉ tái sinh file đề xuất của phiên bản này; không dùng thao tác đó để giữ một bản cấu hình TV1 đã sửa/chốt. Quyết định sau này phải ghi vào file phiên bản mới.

`verify.py --record` dùng để ghi bằng chứng cho **package mới này**: tests.log, verification.json và manifest.json. Nó kiểm 520 protected inputs, tái sinh đúng byte và chạy ba suite giới hạn: TV1 inputs, DATA CONTRACT và RESEARCH DATASET. Sau khi package đóng băng, dùng verify.py không cờ để kiểm manifest mà không ghi lại log/hash. Không phải thao tác sửa historical hash để tests PASS.

Tests kiểm tính lặp lại với seed, 8×20/40, schema F5 thật, complete pair matrix, cost reconciliation, dấu chênh lệch chi phí hai cỡ, risk/CO₂ cả lô, trường hợp BLOCKED do chưa duyệt/đường cấm/thiếu ROAD time/vượt gross, giữ 32 giá xe MISSING, đủ 53 trường và tất cả numeric assumptions. Một test ban đầu tham chiếu nhầm cột `status` của ROAD_PRICE; đã sửa **test mới** sang cột thực `price_status`, không thay nguồn hoặc validator.

Kết quả thực của ba suite được lưu nguyên trong tests.log; verification.json ghi exit code từng suite và số protected files. Không gọi đây là toàn bộ regression hệ thống, không chạy các lỗi provenance lịch sử của workspace gốc. Các nguồn dùng trong bước này được đọc qua snapshot đã phục hồi và khóa SHA; nguồn gốc không thay đổi.

Hai phép kiểm kỹ thuật có ý nghĩa khác nhau: F5Input nhận payload synthetic đủ trường; prepare với approval giả định trên bản sao trong bộ nhớ đạt PASS_RESEARCH_ONLY. File đề xuất lưu vẫn chưa được duyệt, prepare thực trả BLOCKED. Không lưu payload của probe thành f5_input.json. Không kết luận có nghiệm tối ưu hoặc khả thi vận hành.

Không cần GraphML để lặp lại bước này; cần ZIP phục hồi, các file ngoài ZIP đúng source_lock, package DATA CONTRACT, pipeline RESEARCH DATASET và worktree F5 tại commit/schema đã khóa. Môi trường Windows/Python3.13.5/Pydantic2.14.1 được dùng kiểm thực tế; Python3.11/Linux/CI chưa được xác nhận.
