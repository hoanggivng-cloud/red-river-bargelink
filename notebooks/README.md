# Notebook nghiên cứu

Notebook dùng để đọc kết quả và giới hạn nghiên cứu; không phải luồng vận hành hoặc công cụ phê duyệt dữ liệu.

| Notebook | Nội dung |
|---|---|
| [Thuật toán F4–F5 và hòa vốn](F4_F5_Planning_Algorithms_Report.ipynb) | Báo cáo riêng: kiểm chuyến, ledger và hòa vốn bậc số chuyến, MILP xe tải/sà lan, kiểm ALL_ROAD, giới hạn tối ưu tuyến |
| [TV2 Logistics](TV2_Logistics_Data_Research_v1.ipynb) | Tổng hợp điểm/tuyến, phí, thời gian, sức chở và provenance theo các gói TV2 được tham chiếu |
| [TV3 OCR](TV3_OCR_Evaluation_v1.ipynb) | Phân tích đánh giá OCR theo dữ liệu/bằng chứng được notebook chọn |

Đối chiếu [mục lục dữ liệu hiện hành](../docs/data/README.md) trước khi sử dụng: notebook có thể phản ánh mốc cũ và không bao quát Hybrid/Source Lock mới. Không lấy số trong notebook làm giá, thời gian hoặc phát thải thực tế đã xác minh.

## Mở và chạy

Mở repo root trong VS Code, chọn notebook và kernel có các thư viện được cell import yêu cầu. Notebook TV2 đọc artifact có sẵn; đọc kết quả không yêu cầu dựng lại graph OSM.

Nếu cần môi trường riêng:

```text
python -m pip install pandas numpy matplotlib nbformat nbconvert ipykernel
```

Cài thêm JupyterLab nếu muốn giao diện web. Để chạy headless từ repo root và giữ notebook gốc:

```text
python -m nbconvert --to notebook --execute --output TV2_Logistics_Data_Research_v1.executed.ipynb --output-dir .cache notebooks/TV2_Logistics_Data_Research_v1.ipynb
```

Đọc các cell trước khi chạy; output là kết quả mới trong môi trường của người chạy, không tự thành bằng chứng nghiệm thu. Không điền MISSING, sửa artifact/manifest hoặc đổi trạng thái nghiên cứu. Cước mua chỗ sà lan khác chi phí thuê nguyên chuyến; RESEARCH_APPROVED khác logistics-ready. Ngưỡng hòa vốn trong notebook chỉ có giá trị cho đúng giả định/đơn vị đang xét, không chuyển thành ngưỡng container bắt buộc của F5.

Notebook thuật toán F4–F5 gọi mã gốc TypeScript và Python, cần **Python 3.11**, dependency Optimizer và `nbformat nbclient ipykernel matplotlib`; chạy `npm ci` trong `apps/backend` trước để có `tsx`. Từ repo root, cài `python -m pip install -e services/optimizer nbformat nbclient ipykernel matplotlib`, chọn kernel đó rồi Run All. Không cần DB, service HTTP hoặc graph OSM. Nó giữ riêng kết quả F4 TLC và MILP Hybrid gốc vì phạm vi phí/rủi ro khác nhau; không dùng fixture kiểm thử làm số liệu báo cáo.
