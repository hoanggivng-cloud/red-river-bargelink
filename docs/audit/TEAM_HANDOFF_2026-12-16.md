# Bàn giao BA và notebook — 16/12/2026

Nhánh bàn giao: `fix/data-ba-notebook-alignment`. Commit `e1c5591` chứa BA và bộ notebook; phần bổ sung sau đó gom memory và hồ sơ audit còn ở các worktree cũ. Sau khi commit/push phần bổ sung, thành viên khác lấy nhánh này để review; sau squash merge mới lấy `main` chung của nhóm.

## Thành viên khác bắt đầu ở đâu

| Nhu cầu | Điểm vào |
|---|---|
| Toàn bộ luồng, API và giới hạn hiện tại | [Tổng quan hệ thống](../ba/RED-RIVER-BARGELINK-PROJECT-OVERVIEW.md) |
| Yêu cầu, use case, quyền và UAT chưa chạy | [BA-TV4](../ba/BA-TV4.md) |
| Cài và chạy bộ14 notebook độc lập | [README notebook](../../notebooks/tv2_research_workflow/README.md) |
| Kết quả thực chạy và giới hạn nguồn | [QA_REPORT](../../notebooks/tv2_research_workflow/QA_REPORT.md) |
| Hồ sơ migration và script nhận đường dẫn của clone mới | [Hybrid migration](../data/hybrid-migration/README.md) |
| Ngữ cảnh các lần kiểm tra | [PROJECT_MEMORY](../../PROJECT_MEMORY.md) |

Chạy notebook từ repo có Git history, Python và dependencies đúng README. `.cache` chứa môi trường, kernel và file tạm nên mỗi thành viên tạo riêng. Không sao chép virtualenv, không cần đường dẫn `E:/DATTSM` của người bàn giao. Output đã lưu là bằng chứng của lượt chạy có ngày; lượt chạy mới sinh evidence riêng. Xem phần snapshot/Git fallback trong README trước khi dùng shallow clone.

## Các phần còn ở worktree cũ

| Phần đã kiểm tra | Xử lý trong bàn giao |
|---|---|
| Memory ở root, migration và appendix notebook | Gom vào memory chung; appendix lịch sử cũng được đưa vào phạm vi commit |
| 7 file migration ngày11/12 | Đưa vào `docs/data/hybrid-migration`, thêm chỉ dẫn lịch sử và lệnh không phụ thuộc private worktree |
| Audit NB02 cũ | Đưa bản sạch từ commit `e8c6e3b` vào `docs/audit`; bỏ đoạn nghiệm thu F5 dán nhầm giữa câu trong working copy |
| Notebook03 cũ | Diff chỉ đặt4 `execution_count` thành null; bản bàn giao đã thực chạy mới, không chép đè output bằng bản cũ |
| Merge dở ở `main-merge` | 662 blob staged không conflict đều đã có trong lịch sử remote; còn conflict README/memory. Không đem cây merge cũ ghi đè ứng dụng hiện tại |
| Hai stash | Không apply/pop/drop. Bản nháp LaTeX thuộc báo cáo riêng. WIP dữ liệu/F4 có76 dòng synthetic P04 chưa ở registry hiện hành: đã trích [hồ sơ dùng chung](historical-f5-provenance/README.md), chưa nhập vào registry bị khóa hoặc kết luận tương thích runtime |
| File tên `(docs)… align BA…` ở root worktree bàn giao | Chỉ chứa thống kê diff có mã màu terminal; không phải source/dependency, không đưa vào PR |

Chi tiết/hash nguồn lưu ở [inventory bàn giao](LOCAL_HANDOFF_ALIGNMENT_2026-12-16.json). Việc còn bản cũ trong worktree/stash không chứng minh có dependency chạy hệ thống bị bỏ sót. Không dùng `git add .` trong worktree merge dở.

## Phạm vi xác minh phần bổ sung

Phần bổ sung chỉ gồm Markdown, JSON/log lịch sử và hai công cụ audit đã có. Kiểm tra JSON/Python syntax, `--help`, liên kết mới, digest notebook so với full-run đã lưu và whitespace. Không chạy lại solver, dịch vụ, DB, toàn bộ notebook hoặc UAT chỉ để bổ sung hồ sơ; kết quả notebook gần nhất vẫn là lượt ghi trong `qa/latest.json`. Không thay dữ liệu, schema, pin/manifest hoặc kết quả kỳ vọng.
