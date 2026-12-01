# Kiểm chứng thực chạy — HANDLING_PRICE v1

Hoàn tất offline ngày 23/11/2026 (Asia/Ho_Chi_Minh), đánh giá giá theo mốc 22/11/2026. Nhật ký truy cập nguồn giữ nguyên UTC thực tế ngày 22/11/2026, không thay bằng ngày hoàn tất.

| Kiểm tra | Kết quả thực chạy | Giới hạn |
|---|---|---|
| Toàn bộ `unittest discover -s data/tests -v` | 53/53 PASS, 30,243 s, không skip | Gồm 12 tests HANDLING_PRICE mới; chạy trước bước format và bổ sung metadata phạm vi quote |
| Tests HANDLING_PRICE sau khi chốt code/metadata | 12/12 PASS, 1,256 s | Là tập con của 53 tests, không cộng thành 65 tests khác nhau; log `handling-tests.txt` |
| Collection offline | 7/7 PASS, 0,016 s | Không chạy crawler mạng |
| `data/handling_price.py --check` | PASS, 10 artifacts tái lập đúng byte | Không truy cập mạng, không sửa file |
| Numeric provenance | 74/74 ô có token số, nguồn tải thật, URL, UTC, file gốc, SHA256 và vị trí tài liệu | 3 ô đối chiếu HTML; 71 ô PDF/ảnh được đọc thủ công, chưa đối chiếu độc lập |
| Tariff representation | 48 dòng giá, 9 tài liệu chính, 8 bậc phụ thu, 12 quy tắc sự kiện | Giá nguồn không đồng nghĩa số phải trả |
| Readiness | PARTIAL_UNVERIFIED; logistics_ready=false | 13 mục MISSING/UNVERIFIED; mọi giá auto_include=false |
| Routing v1 | 44 output hashes và 142 protected input hashes đều khớp | Chỉ kiểm integrity; không tính lại routing trong tác vụ phí |
| `data/pipeline.py --check` | PASS, 17 đầu ra tái lập, tạo 0 file | Baseline giữ nguyên |
| Ruff check và format check | PASS trên 3 file Python mới | Dùng Ruff sẵn có trong venv optimizer, chỉ đọc công cụ; không sửa optimizer |
| `git diff --check` | PASS | Kiểm whitespace trên diff tracked; file mới còn chưa commit |
| Git | `feat/tv2-logistics-data`, HEAD755a40ec7e21431a60ec57163033c6abbf2b64b0 | Không commit/push/merge; giữ sửa đổi trước phiên |
| Stash | `d8dcb7c0a1b5d724b8a8fb6d11642a08fae91218` không đổi | Không apply/pop/drop |

Môi trường thực chạy: Windows, `.tools/road-routing`, Python3.13.5. Chưa chạy bộ mới trên Python3.11/Linux/CI; không chạy backend/frontend/optimizer/OCR integration tests cho tác vụ dữ liệu này.

Validation PASS chỉ áp dụng cấu trúc, quan hệ registry, token số, hash, cờ ngăn đưa giá chưa rõ vào model và khả năng tái lập. Không báo PASS tổng thể cho checklist nguồn/Gate W1: dữ liệu scan chưa có đối chiếu độc lập; bản gốc phí hạ tầng còn thiếu; payer, VAT hóa đơn và all-in chưa được xác nhận. Chưa sẵn sàng vận hành hoặc tự tính tổng chi phí lô.
