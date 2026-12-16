# Kiểm chứng ROAD_PRICE v1 — 23/11/2026

| Kiểm tra thực chạy | Kết quả | Phạm vi/giới hạn |
|---|---|---|
| Toàn bộ `unittest discover -s data/tests` | **65/65 PASS**, 26,435 s, không skip | Gồm12 tests ROAD_PRICE mới; log UTF-8 `data-tests.txt` |
| Collection offline | **7/7 PASS**, 0,009 s | Không chạy crawler |
| ROAD_PRICE `data/road_price.py --check` | **PASS**, 9 artifacts đúng byte | Tái đọc HTML gốc và đối chiếu quote/số/đơn vị/hash |
| Provenance | **34 tham số số có nguồn**, 7 trang,24 bản ghi tham khảo | URL/UTC truy cập thật, quote trong nội dung HTML, token số trực tiếp hoặc đổi triệu VND theo header |
| Phạm vi OD | **32/32 ô được ghi nhận,0 accepted,32 MISSING** | Không điền giá0, không nội suy từ km, không đảo chiều giá hoặc nhận mô phỏng thành quote |
| Readiness | **F5 NOT READY; logistics_ready=false** | Validation cấu trúc không làm tăng mức xác minh thương mại |
| HASH dữ liệu cũ | **239/239 khớp** | Snapshot gồm baseline, routing v1, toàn bộ HANDLING_PRICE và các mã/đầu vào được bảo vệ |
| HANDLING_PRICE `data/handling_price.py --check` | **PASS**, 10 artifacts | Chỉ đọc/kiểm chứng, không sửa HANDLING_PRICE |
| Baseline `data/pipeline.py --check` | **PASS**,17 đầu ra tái lập, tạo0file | Không ghi lại baseline |
| Ruff check/format check | **PASS**,3 file ROAD_PRICE Python mới | Không format/sửa mã owner khác |
| `git diff --check` | **PASS** | Whitespace diff tracked; dữ liệu mới chưa commit |
| Git | `feat/tv2-logistics-data`, HEAD755a40ec7e21431a60ec57163033c6abbf2b64b0 | Không đổi nhánh, commit/push hoặc sửa stash |
| Stash | `d8dcb7c0a1b5d724b8a8fb6d11642a08fae91218`, giữ nguyên | Không apply/pop/drop |

Các tests mới kiểm việc từ chối giá cảng Hải Phòng chung cho TC-HICT, không đảo chiều giá nhập, không coi Yên PhongII chung là phân khuII-C, không coi địa danh rút gọn là đúng cổng, giữ giá thiếu trống thay vì0, không dùng km để sinh giá, giữ khoảng thay vì lấy trung bình, tách VAT/BOT giữa nhà cung cấp, từ chối mô phỏng, kiểm header đơn vị và số nguồn, tái lập và bảo toàn bộ cũ.

Môi trường thực chạy: Windows, `.tools/road-routing`, Python3.13.5. Chưa chạy Python3.11/Linux/hostedCI hoặc integration backend/frontend/optimizer/OCR cho tác vụ này.

Không có kiểm chứng độc lập rằng các trang là báo giá ràng buộc của nhà cung cấp hoặc có hiệu lực tại ngày chạy thực tế. Metadata công bố và mốc thu nguồn không thay cho hiệu lực thương mại. Không đánh PASS cho khả năng dùng bộ giá thực tế trong F5, Gate dữ liệu tổng thể hoặc quyền lưu thông container của routing v1.

Lệnh tái lập:

```powershell
.tools/road-routing/Scripts/python.exe data/road_price.py --check
.tools/road-routing/Scripts/python.exe -m unittest discover -s data/tests -p test_road_price.py -v
.tools/road-routing/Scripts/python.exe data/handling_price.py --check
.tools/road-routing/Scripts/python.exe data/pipeline.py --check
```
