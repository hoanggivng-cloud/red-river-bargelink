# Kiểm chứng sign-off

Lệnh từ root, không gọi optimizer:

```powershell
services/optimizer/.venv/Scripts/python.exe data/research/tv1-scenario-inputs-v1-2026-11-24/verify.py
services/optimizer/.venv/Scripts/python.exe data/research/tv1-scenario-signoff-v1-2026-11-24/audit.py
services/optimizer/.venv/Scripts/python.exe -m unittest discover -s data/research/tv1-scenario-signoff-v1-2026-11-24/tests -v
```

6 tests sign-off PASS; log thực trong tests.log. Snapshot/protected checks: 520 file được bảo vệ giữ nguyên, 19 hash của package TV1 inputs và các script phụ thuộc khớp manifest; SOURCE snapshot/F5 source locks PASS. Ruff check/format PASS. Không chạy lại toàn bộ regression hệ thống và không tuyên bố solver đã chạy. Môi trường Windows Python3.13.5; không xác nhận Python3.11/Linux/CI.

Audit chỉ ghi artifact của thư mục sign-off mới. Tái chạy audit.py không ký duyệt và không ghi manifest cũ. Manifest mới lưu SHA256 của artifact và tham chiếu manifest TV1 input gốc. `source_lock.json` chỉ các file nguồn TV2 thực đọc, qua recovery Snapshot. Không thêm accessed_at web vì không truy cập web trong cuộc kiểm toán code/dataset này.

Witness được dựng trực tiếp bằng quy tắc cố định trong audit.py rồi kiểm bởi toy_validator.validate_toy; không gọi solve_toy, SCIP, tối ưu duyệt toàn bộ phương án hoặc hàm mục tiêu để tìm nghiệm. Cận2730 tính bằng tổng giá trị phát thải nhỏ nhất từng lô trong tập lựa chọn hợp lệ, là cận số học; chỉ dùng chứng minh epsilon2729 bất khả thi, không gắn solver status. Test capacity dùng model_copy trong bộ nhớ, không sửa input hoặc binding nguồn.

Một lần chạy audit ban đầu dừng do int() không đọc chuỗi VND `1242000.00`; đã sửa parser audit **mới** dùng Decimal trước khi chạy lại. Không thay giá nguồn, lịch sử, provenance hoặc validator để vượt lỗi.
