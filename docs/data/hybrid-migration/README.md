# Hybrid migration: hồ sơ lịch sử và công cụ kiểm tra

Hồ sơ `REPORT.md`, `dependencies.json`, `admission.json`, `pipeline-guard.json` và `verification.txt` được tạo ngày **11/12/2026**. Chúng phản ánh runtime `81b3133` và nhánh Hybrid `9e7ac326`, trước luồng Hybrid lưu kế hoạch hiện tại. Giữ để giải thích quyết định giữ BASE và đối chiếu thay đổi; không dùng chữ BLOCKED/PASS trong hồ sơ làm kết luận cho bản hiện tại.

Hiện trạng hệ thống xem [tổng quan BA](../../ba/RED-RIVER-BARGELINK-PROJECT-OVERVIEW.md). Notebook hiện hành xem [quy trình14 bước](../../../notebooks/tv2_research_workflow/README.md). Các dữ liệu vẫn là nghiên cứu, synthetic/PENDING và `logistics_ready=false` theo từng gói; chia sẻ hồ sơ không phê duyệt vận hành.

## Chạy từ clone của thành viên khác

Đứng tại repo root. Hai script nhận đường dẫn qua tham số, không cần thư mục `.cache/worktrees` của tác giả. Inventory chỉ đọc file tracked; muốn kiểm kê một nhánh khác, tạo checkout riêng rồi truyền đường dẫn của checkout đó. Regex BASE là inventory tham chiếu, không chứng minh call graph hoặc cho phép xóa file.

```powershell
New-Item -ItemType Directory -Force .cache/hybrid-migration-review
python docs/data/hybrid-migration/audit_dependencies.py --runtime-root . --hybrid-root . --output .cache/hybrid-migration-review/dependencies.json
```

`audit_dependencies.py` chỉ cần Python standard library. Script bảo toàn nhãn `HYBRID_MIGRATION_BLOCKED` của audit cũ; nhãn đó không phải bộ kiểm tra mức sẵn sàng của runtime hiện hành. Đọc HEAD và findings trong output, không dùng nhãn này làm release gate.

Probe dùng Python đã cài dependency Optimizer theo [pyproject](../../../services/optimizer/pyproject.toml). `PYTHONPATH` được chọn qua `--optimizer-src`, không dùng editable install của người khác:

```powershell
python docs/data/hybrid-migration/probe_admission.py --optimizer-src services/optimizer/src --package data/research/hybrid-scenarios-v1-2026-12-11 --output .cache/hybrid-migration-review/admission.json
```

Probe chỉ chạy schema và `prepare_problem`, không chạy solver, Monte Carlo, HTTP hay DB. Kết quả admission không là nghiệm tối ưu. Giữ kết quả mới trong `.cache`, không ghi đè JSON/log lịch sử đi kèm. Các lệnh này được kiểm tra cú pháp và `--help` ở lượt bàn giao16/12; không tuyên bố đã chạy lại probe/inventory toàn hệ thống trong lượt đó.
