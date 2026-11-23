# Kiểm chứng thực chạy — BARGE_PRICE v1

Ngày địa phương23/11/2026; giữ UTC thực trong từng payload nguồn, không đổi ngày xuất bản thành accessed_at.

| Kiểm tra | Kết quả thực chạy | Giới hạn |
|---|---|---|
| Toàn bộ `unittest discover -s data/tests` | **77/77 PASS**,28,999s, không skip | Gồm12tests BARGE_PRICE mới; log UTF-8 `data-tests.txt` |
| Collection offline | **7/7 PASS**,0,010s | Không chạy crawler |
| BARGE_PRICE `--check` | **PASS WITH LIMITATIONS**,10artifacts đúng byte | Chỉ kiểm nội dung trích xuất và quan hệ giá/nguồn/thời hạn |
| Provenance số giá | **4/4 dòng giá khớp quote** trong văn bản nguồn MSC | 2historical +2trong window; không phải4giá được cộng cùng lúc |
| Nguồn đã lưu | **7 bản trích xuất thành công**, có UTC/URL/hash JSON | Không có file PDF gốc hoặc hash PDF gốc |
| Snapshot dữ liệu cũ | **272/272 file khớp hash** | Gồm baseline, routingv1, ROAD_PRICE, HANDLING_PRICE và mã cũ |
| ROAD_PRICE `--check` | **PASS**,9artifacts | Không sửa, vẫn0accepted/32MISSING |
| HANDLING_PRICE `--check` | **PASS**,10artifacts | Không sửa, vẫnPARTIAL_UNVERIFIED |
| Pipeline baseline `--check` | **PASS**,17đầu ra, tạo0file | Không ghi đè baseline |
| Ruff check/format check | **PASS**,3filePython mới | Không sửa/format code cũ |
| `git diff --check` | **PASS** | Diff tracked; file mới chưa commit |
| Git | `feat/tv2-logistics-data`, HEAD755a40ec7e21431a60ec57163033c6abbf2b64b0 | Không commit/push |
| Stash | `d8dcb7c0a1b5d724b8a8fb6d11642a08fae91218`, giữ nguyên | Không apply/pop/drop |

Tests mới bao gồm: thời hạn bắt đầu/kết thúc tính đúng ngày, bản tháng05 hết hạn không trở thành giá hiện hành, bản tháng08 kéo window tới31/12 mà không đổi số giá, không dùng sau31/12, từ chối ngày hiệu lực/số giá bị sửa trái nguồn, đúng chiều xuất/khô có hàng/cỡ, không tạo tỷ giá/VAT, không đổi per-container thành thuê chuyến hay/TEU, không tự xác nhận bundle/lịch chạy, không nhận một response web lỗi làm nguồn thành công, không giả SHA PDF, tái lập và bảo toàn bộ cũ.

**Chưa chạy/không đạt bằng chứng đầy đủ:** tải trực tiếp bytePDFMSC bị403 ở client; chưa lưu được rawPDF, chưa kiểm rawPDFSHA; yêu cầu screenshot không cung cấp bitmap để kiểm trực quan, nên visual/layout QA chưa hoàn tất. Kết quả trích xuất vẫn là nội dung đọc từ URLPDF chính thức, nhưng không đánh đồng với các bước còn thiếu đó. Cần giữ `raw_pdf_hash_verified=false`, `visual_review_completed=false`.

Nguồn giá nằm trong thời hạn ghi trên tài liệu không chứng minh booking nào cũng áp dụng, lịch chạy, chỗ trống, berth hiện tại hoặc chi phí trọn gói. `approved_for_model=false`, `auto_include=false`, `f5_ready=false`, `logistics_ready=false`.

Môi trường: Windows/Python3.13.5 tại `.tools/road-routing`. Chưa chạy3.11/Linux/CI và chưa chạy integration backend/frontend/optimizer/OCR.

```powershell
.tools/road-routing/Scripts/python.exe data/barge_price.py --check
.tools/road-routing/Scripts/python.exe -m unittest discover -s data/tests -p test_barge_price.py -v
```
