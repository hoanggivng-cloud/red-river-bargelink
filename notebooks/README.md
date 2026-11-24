# Hướng dẫn Mở và Chạy Notebook TV2 Logistics Data Research

Tài liệu này hướng dẫn cách mở, cấu hình môi trường và thực thi Notebook `TV2_Logistics_Data_Research_v1.ipynb` tổng hợp toàn bộ kết quả nghiên cứu dữ liệu logistics của TV2 trong dự án **Red River BargeLink**.

---

## 1. Mục đích của Notebook

Notebook được xây dựng nhằm cung cấp tài liệu thực hành hoàn chỉnh, có thể đọc và chạy trực tiếp, giúp:
- **TV1 (Optimizer Lead)**: Nắm bắt chính xác các tham số chi phí, thời gian, sức chở, tuyến đường và hợp đồng dữ liệu Data Contract v1 để đưa vào mô hình MILP F5.
- **TV5 (Backend Engineer)**: Hiểu rõ cấu trúc 12 điểm logistics, 16 tuyến đường bộ và các biểu phí để thiết kế Prisma Schema và nạp dữ liệu danh mục (seed data).
- **TV4, TV6 và người đánh giá**: Kiểm chứng tính minh bạch, phương pháp xử lý dữ liệu và các giới hạn thực tế của dự án.

---

## 2. Cấu trúc 11 Phần của Notebook

1. **Project Overview**: Bối cảnh hành lang Bắc Ninh – Hải Phòng, sự mất cân đối giữa đường bộ và đường thủy, và vai trò của TV2.
2. **Location Data**: Danh mục 12 điểm logistics nghiên cứu (8 KCN, 2 điểm ICD Quế Võ Gate/Berth, 2 điểm Cảng Hải Phòng Gate/Berth).
3. **Road Routing**: Mạng lưới 16 tuyến đường bộ, phương pháp Dijkstra trên đồ thị OSMnx và bảng khoảng cách so sánh.
4. **Handling Price**: Biểu phí nâng hạ bãi, xe tải và sà lan theo QĐ 21/KD-CNMB, 1548/QĐ-TCg và 128/QĐ-HICT.
5. **Road & Barge Price**: Cước tham khảo xe tải (4.3 – 5.5 tr), cước sà lan MSC (70/100 USD) và lý do bảo lưu 32 ô giá đường bộ `MISSING`.
6. **Cost Model**: Mô hình chi phí cửa-đến-cửa ($C_D$ vs $C_M$), 3 kịch bản LOW/BASE/HIGH và ngưỡng hòa vốn cước xe $G_{crit}$.
7. **Schedule & Time**: Mô phỏng thời gian 288 ca kiểm thử, phân rã công đoạn bốc xếp/chạy sà lan/chờ tàu và đánh giá rủi ro lỡ cut-off.
8. **Capacity**: Ràng buộc kép về thể tích (TEU) và tải trọng toàn phần (Gross Weight) trên mỗi chuyến sà lan.
9. **Road Access**: Phân tích hạn chế giao thông (biển cấm tải trọng, cấm rẽ `no_right_turn`), 16 tuyến candidate và độ lệch khoảng cách.
10. **Data Quality & Provenance**: Kiểm soát mã băm SHA-256, phân tích 38 sai lệch EOL CRLF/LF trên Windows và gói phục hồi 56 file.
11. **Final Summary & Handover**: Ma trận sẵn sàng 53 trường dữ liệu F5Input, kịch bản `BASE_CONTROL` và kế hoạch bàn giao.

---

## 3. Yêu cầu Môi trường & Thư viện

- **Python**: Phiên bản $\ge$ 3.10 (Khuyến nghị Python 3.11 hoặc 3.13).
- **Các thư viện bắt buộc**:
  ```bash
  pip install pandas numpy matplotlib nbformat nbconvert ipykernel
  ```
- *Lưu ý*: Toàn bộ dữ liệu được đọc trực tiếp từ các file kết quả nghiên cứu đã đóng băng trong `data/research/`. Bạn **không cần** cài đặt các thư viện định tuyến nặng như `osmnx`, `networkx` hay nạp file đồ thị GraphML lớn.

---

## 4. Cách Mở và Chạy Notebook

### Cách 1: Chạy trực tiếp trong Visual Studio Code / Antigravity IDE
1. Mở thư mục gốc của dự án `e:\DATTSM`.
2. Mở file `notebooks/TV2_Logistics_Data_Research_v1.ipynb`.
3. Chọn Kernel Python của môi trường (ví dụ: Python 3.13 hoặc venv).
4. Nhấn **Run All** (hoặc `Ctrl + Shift + Enter` từng cell).

### Cách 2: Mở qua giao diện JupyterLab / Jupyter Notebook
```bash
# Từ thư mục gốc của repo:
python -m jupyter lab
# hoặc
python -m notebook
```
Sau đó truy cập trình duyệt, điều hướng vào thư mục `notebooks` và mở `TV2_Logistics_Data_Research_v1.ipynb`.

### Cách 3: Chạy thực thi tự động từ dòng lệnh (Headless CLI)
```bash
python -m nbconvert --to notebook --execute --inplace notebooks/TV2_Logistics_Data_Research_v1.ipynb
```

---

## 5. Nguyên tắc Khoa học & Lưu ý Quan trọng

- **Định vị đường dẫn**: Notebook tự động dò tìm thư mục gốc chứa `data/research`, đảm bảo chạy được ở bất kỳ thư mục làm việc nào.
- **Tính toàn vẹn**:
  - Không tự ý điền số liệu vào 32 ô giá đường bộ `MISSING`.
  - Không nhầm lẫn giữa tọa độ nghiên cứu (`RESEARCH_APPROVED`) với tọa độ đã khảo sát thực địa cổng xe container (`logistics_ready = false`).
  - Không nhầm lẫn giữa cước sà lan MSC thu từ chủ hàng (carrier tariff) với chi phí thuê nguyên chuyến sà lan ($F_j$).
  - Không sửa đổi các file nguồn hoặc manifest trong `data/`.
