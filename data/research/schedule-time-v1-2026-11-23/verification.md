# Verification thực chạy — 23/11/2026

- Nhánh `feat/tv2-logistics-data`, HEAD `755a40ec7e21431a60ec57163033c6abbf2b64b0`; stash `d8dcb7c0a1b5d724b8a8fb6d11642a08fae91218` giữ nguyên. Những thay đổi tracked đã có từ đầu phiên không bị sửa trong nhiệm vụ này.
- Python `.tools/road-routing/Scripts/python.exe` (Windows Python 3.13.5, stdlib). Chưa chạy Python3.11/Linux/CI hoặc tích hợp F5.
- `python -m unittest discover -s data/tests -v`: **104/104 PASS, 36,150s**, gồm **15 tests SCHEDULE_TIME**. Log stdout/stderr gốc trong tests.log. Kiểm cutoff sau xử lý, xếp trước ETD, deadline sau dỡ, cửa nhận, hàng đến sớm, lỡ chuyến, equality, timezone, missing-as-unknown, không suy km hoặc lịch từ tần suất, không cộng lại transit48h, ngưỡng sẵn hàng và tái lập.
- `python -m unittest discover -s data/collection -p test_*.py -v`: **7/7 PASS, 0,011s**.
- `python data/schedule_time.py --check`: **13 artifacts khớp byte**, 323 protected files khớp SHA256. 288 scenario cases, 192 synthetic time pass / 96 fail. Tỷ lệ fixture không là xác suất thực tế. 16 actual road durations và 1 actual OD schedule vẫn MISSING.
- Ruff check/format hai file mới và git diff --check: PASS (kiểm cuối phiên ghi bên dưới nếu có điều chỉnh). Nguồn cũ ROUTING/HANDLING/ROAD/BARGE/COST, baseline/F4/F5 không sửa; không commit/push/stash operations.
- Source quote alignment: 4 tham số có quote khớp bản lưu, gồm 2 từ CMA, 1 tham khảo Nam Dương, 1 quy định nhận HICT. 8 document records có hash và phương thức truy xuất rõ. Failed Ships open không có accessed_at; search extract ghi retrieval riêng; không giả live query. CMA JSON không được ghi hash PDF gốc. HHIT chỉ QA trang8, không nhập training booking vào lịch hiện hành.
- Phạm vi PASS: kiểm tra nội bộ và tính toán giả định. Chưa xác nhận lịch đúng OD đang chạy, quyền xe container, nhận hàng theo booking, SI/VGM/customs hoặc sức chở. `actual_time_result=UNDETERMINED`, `logistics_ready=false`, `f5_ready=false`.
