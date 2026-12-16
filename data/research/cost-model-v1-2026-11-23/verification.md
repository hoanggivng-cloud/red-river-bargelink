# Kiểm chứng thực chạy COST_MODEL v1 — 23/11/2026

| Kiểm tra | Kết quả thực chạy | Phạm vi |
|---|---|---|
| Toàn bộ unittest data/tests | **89/89 PASS**,51,462s, không skip | Gồm12tests COST_MODEL; logUTF-8 data-tests.txt |
| COST_MODEL tests sau khi nối lựa chọn fuel tier vào config và làm rõ báo cáo | **12/12 PASS**,2,123s | Tập con của89tests, không đếm thành101tests khác nhau |
| Collection offline | **7/7 PASS**,0,011s | Không crawler/network |
| COST_MODEL --check | **PASS**,12artifacts tái lập byte | Chỉ tính toán kịch bản, không phê duyệt giá/vận hành |
| Tính tay độc lập | **6/6 ngưỡng LOW/BASE/HIGH×20/40 khớp** | 330000/1290800/2407700 và520800/1930400/3566700 VND/container |
| Schema nguồn | **4JSONschema và12CSV đọc trực tiếp** | Audit lưu header/rowcount/SHA256 |
| Phạm vi kết quả | **48scenario rows;528breakdown;624sensitivity;16route audit** | Mọi nguồn giá xe vẫn thiếu; tổng thực/actualdelta trống |
| Assumptions/provenance | **35 giả định synthetic;4883 registry entries** | Các giá trị tính toán là derived local; không phải báo giá |
| Source protection | **301/301 file cũ khớp hash** | Bốn bộ nguồn, baseline, mã cũ và các đầu vào đã hash |
| BARGE_PRICE --check | **PASS WITH LIMITATIONS**,10artifacts | Không sửa approved_for_model hoặc giải quyết thiếurawPDF/visual |
| ROAD_PRICE --check | **PASS**,9artifacts | Giữ0accepted/32MISSING |
| HANDLING_PRICE --check | **PASS**,10artifacts | Không sửa hoặc tự nâng applicability |
| Pipeline baseline --check | **PASS**,17đầu ra, tạo0file | Không ghi lại baseline |
| Ruff check/format | **PASS**,2filePython mới | Không format codeowner khác |
| git diff --check | **PASS** | Không commit/push |
| Git/stash | TV2 HEAD755a40ec7e21431a60ec57163033c6abbf2b64b0; stashd8dcb7c0a1b5d724b8a8fb6d11642a08fae91218 không đổi | Không apply/pop/drop stash |

Các tests bao gồm: đối chiếu sáu phép tính tay; phân biệt giá VATinclusive/exclusive; không tự bóc thuếMSC; missingroad/tổngthực không thành0; cấm duplicate physical event/bundled event thu thêm; đẳng thức hòa vốn và dấuDelta; có cả đa phương thức/đường bộ thấp hơn dưới giả định; độ nhạy đúng hệ sốFX/G/U và khả năng đổi dấuBASE40; không calibrate trucking từkm; chặn tỷgiá0/nguồnMSC hết hạn/cộtVAT không tồn tại; tái lập và giữ dữ liệu cũ.

Môi trường: Windows/Python3.13.5 tại.tools/road-routing. Chưa kiểm3.11/Linux/CI hoặc integration app/optimizer. Không tích hợp F4/F5.

PASS chỉ cho cấu trúc/phép tính/provenance local/tái lập/bảo toàn. Không PASS cho tính đúng của các giả địnhFX/VAT/bundle, giátrị báo giáxe thực, quyềnđường xecontainer, lịch/capacity sàlan hoặc tổnggiáthực. logistics_ready=false vàf5_ready=false.

```powershell
.tools/road-routing/Scripts/python.exe data/cost_model.py --check
.tools/road-routing/Scripts/python.exe -m unittest discover -s data/tests -p test_cost_model.py -v
```
