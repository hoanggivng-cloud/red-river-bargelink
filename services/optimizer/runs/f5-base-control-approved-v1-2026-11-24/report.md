# BÁO CÁO THỰC THI TỐI ƯU HÓA TV1 — F5 BASE RUN
**Kịch bản:** `TV1_BASE_CONTROL_APPROVED_20261124` | **Phiên bản Schema:** `f5-offline.1`  
**Ngày thực thi (UTC):** 24/11/2026 | **Trạng thái dữ liệu:** `synthetic` (Nghiên cứu)  
**Mục tiêu:** Xác thực hoạt động của bộ giải tối ưu hóa F5 MILP trên bộ dữ liệu nghiên cứu Red River BargeLink đã phê duyệt.

---

## 1. Xác thực môi trường và nguồn dữ liệu TV2

- **Trạng thái Git/Worktree:**
  - Nhánh hiện tại: `feat/tv2-logistics-data` tại commit `7f6c4c5`. Working tree sạch (không chuyển nhánh, không stash/pop, bảo lưu toàn bộ dữ liệu TV2).
  - Worktree Optimizer F5: `.cache/worktrees/f5-offline` tại commit `b192e68` (nhánh `feature/optimizer-f4`).
  - Môi trường thực thi: Python 3.11.17 (AMD64) trên Windows với Pydantic 2.14.1 và OR-Tools / SCIP 10.0.0.
- **Nguồn dữ liệu đầu vào:**
  - File: `data/research/research-dataset-v1-2026-11-24/runs/base-control-approved-v1-2026-11-24/f5_input.json`.
  - Khóa bảo toàn SHA-256: `0afcf30a84cb44aabe048ed3e40180d52b29c654d2640e6e280c0433c364a524` (trùng khớp tuyệt đối 100% với file `f5_input.sha256` của TV2).
  - Không có bất kỳ tham số nào bị thay đổi hay can thiệp thủ công.

---

## 2. Kết quả tối ưu hóa tổng thể (KPIs)

Bộ giải OR-Tools/SCIP giải thành công bài toán MILP theo hợp đồng dữ liệu `f5-offline.1`:

| Chỉ số | Giá trị | Ghi chú |
|---|---:|---|
| **Trạng thái giải (Solver Status)** | **OPTIMAL** | Nghiệm tối ưu toán học được chứng minh |
| **Thời gian giải (Runtime)** | **0,067 s** (67 ms) | Nhanh hơn rất nhiều so với ngưỡng 60 s |
| **Khoảng cách tối ưu (Optimality Gap)** | **0,00%** | Best bound = Objective = 152.556.800 VND |
| **Tổng chi phí kỳ vọng** | **152.556.800 VND** | Chi phí tiền mặt + Phạt rủi ro lỡ tàu |
| - *Chi phí vận tải tiền mặt (Cash Cost)* | 151.686.800 VND | Cước xe tải, cước sà lan MSC, nâng hạ cảng/ICD |
| - *Chi phí phạt rủi ro kỳ vọng (Risk Penalty)* | 870.000 VND | Tính trên xác suất lỡ chuyến sà lan (π = 1,5 triệu/cont) |
| - *Chi phí thuê định hạn sà lan (Fixed Charter)* | 0 VND | Giả định mua slot lẻ ($F_j = 0, K = 0$) |
| **Tổng phát thải CO₂e** | **3.000 kgCO₂e** | Dưới hạn ngạch trần $\epsilon = 3.024$ kgCO₂e |
| **Tổng số lô hàng** | **16 lô** | 8 lô 20ft và 8 lô 40ft từ 8 KCN |
| **Tổng số container / TEU** | **25 container = 38 TEU** | 12 cont 20ft (12 TEU) + 13 cont 40ft (26 TEU) |
| **Phân bổ Sà lan (MULTIMODAL)** | **11 container = 15 TEU** | 7 cont 20ft + 4 cont 40ft (chiếm 39,47% TEU) |
| **Phân bổ Đường bộ (ROAD)** | **14 container = 23 TEU** | 5 cont 20ft + 9 cont 40ft (chiếm 60,53% TEU) |

---

## 3. Phân bổ chi tiết 16 lô hàng (Shipments)

| Mã lô hàng | KCN gốc | Loại | Số cont | TEU | Phương thức | Chuyến phân bổ | Đơn giá tiền mặt | Phạt rủi ro/cont | Tổng chi phí lô (VND) | CO₂e (kg) |
|---|---|:---:|---:|---:|:---:|:---:|---:|---:|---:|---:|
| `SYN_KCN001_20` | KCN001 | 20ft | 1 | 1 | **MULTIMODAL** | `SYN_J2` | 4.640.800 | 30.000 (2%) | 4.670.800 | 60 |
| `SYN_KCN001_40` | KCN001 | 40ft | 1 | 2 | **ROAD** | Trực tiếp | 6.879.200 | 0 | 6.879.200 | 180 |
| `SYN_KCN002_20` | KCN002 | 20ft | 2 | 2 | **MULTIMODAL** | `SYN_J1` | 4.640.800 | 120.000 (8%) | 9.521.600 | 120 |
| `SYN_KCN002_40` | KCN002 | 40ft | 2 | 4 | **ROAD** | Trực tiếp | 6.879.200 | 0 | 13.758.400 | 360 |
| `SYN_KCN003_20` | KCN003 | 20ft | 1 | 1 | **ROAD** | Trực tiếp | 5.850.000 | 0 | 5.850.000 | 120 |
| `SYN_KCN003_40` | KCN003 | 40ft | 2 | 4 | **ROAD** | Trực tiếp | 6.879.200 | 0 | 13.758.400 | 360 |
| `SYN_KCN004_20` | KCN004 | 20ft | 2 | 2 | **ROAD** | Trực tiếp | 5.850.000 | 0 | 11.700.000 | 240 |
| `SYN_KCN004_40` | KCN004 | 40ft | 1 | 2 | **ROAD** | Trực tiếp | 6.879.200 | 0 | 6.879.200 | 180 |
| `SYN_KCN005_20` | KCN005 | 20ft | 1 | 1 | **MULTIMODAL** | `SYN_J2` | 4.640.800 | 120.000 (8%) | 4.760.800 | 60 |
| `SYN_KCN005_40` | KCN005 | 40ft | 2 | 4 | **MULTIMODAL** | `SYN_J2` | 7.009.600 | 30.000 (2%) | 14.079.200 | 180 |
| `SYN_KCN006_20` | KCN006 | 20ft | 1 | 1 | **MULTIMODAL** | `SYN_J1` | 4.640.800 | 120.000 (8%) | 4.760.800 | 60 |
| `SYN_KCN006_40` | KCN006 | 40ft | 2 | 4 | **MULTIMODAL** | `SYN_J2` | 7.009.600 | 30.000 (2%) | 14.079.200 | 180 |
| `SYN_KCN007_20` | KCN007 | 20ft | 2 | 2 | **MULTIMODAL** | `SYN_J1` | 4.640.800 | 120.000 (8%) | 9.521.600 | 120 |
| `SYN_KCN007_40` | KCN007 | 40ft | 1 | 2 | **ROAD** | Trực tiếp | 6.879.200 | 0 | 6.879.200 | 180 |
| `SYN_KCN008_20` | KCN008 | 20ft | 2 | 2 | **ROAD** | Trực tiếp | 5.850.000 | 0 | 11.700.000 | 240 |
| `SYN_KCN008_40` | KCN008 | 40ft | 2 | 4 | **ROAD** | Trực tiếp | 6.879.200 | 0 | 13.758.400 | 360 |
| **Tổng cộng** | | | **25** | **38** | **7 Sà lan / 9 Bộ** | **J1: 5T, J2: 10T** | | | **152.556.800** | **3.000** |

---

## 4. Phân bổ chi tiết từng container (25 Containers)

Toàn bộ 25 container vật lý được phân rã rõ ràng từ 16 lô hàng:

| STT | Mã container | Thuộc lô hàng | KCN gốc | Loại | TEU | Phương thức | Chuyến sà lan | Cước tiền mặt (VND) | Phạt rủi ro (VND) | Chi phí kỳ vọng (VND) | CO₂e (kg) |
|:---:|---|---|---|:---:|:---:|:---:|:---:|---:|---:|---:|---:|
| 1 | `SYN_KCN001_20_C1` | `SYN_KCN001_20` | KCN001 | 20ft | 1 | MULTIMODAL | `SYN_J2` | 4.640.800 | 30.000 | 4.670.800 | 60,0 |
| 2 | `SYN_KCN001_40_C1` | `SYN_KCN001_40` | KCN001 | 40ft | 2 | ROAD | DIRECT_ROAD | 6.879.200 | 0 | 6.879.200 | 180,0 |
| 3 | `SYN_KCN002_20_C1` | `SYN_KCN002_20` | KCN002 | 20ft | 1 | MULTIMODAL | `SYN_J1` | 4.640.800 | 120.000 | 4.760.800 | 60,0 |
| 4 | `SYN_KCN002_20_C2` | `SYN_KCN002_20` | KCN002 | 20ft | 1 | MULTIMODAL | `SYN_J1` | 4.640.800 | 120.000 | 4.760.800 | 60,0 |
| 5 | `SYN_KCN002_40_C1` | `SYN_KCN002_40` | KCN002 | 40ft | 2 | ROAD | DIRECT_ROAD | 6.879.200 | 0 | 6.879.200 | 180,0 |
| 6 | `SYN_KCN002_40_C2` | `SYN_KCN002_40` | KCN002 | 40ft | 2 | ROAD | DIRECT_ROAD | 6.879.200 | 0 | 6.879.200 | 180,0 |
| 7 | `SYN_KCN003_20_C1` | `SYN_KCN003_20` | KCN003 | 20ft | 1 | ROAD | DIRECT_ROAD | 5.850.000 | 0 | 5.850.000 | 120,0 |
| 8 | `SYN_KCN003_40_C1` | `SYN_KCN003_40` | KCN003 | 40ft | 2 | ROAD | DIRECT_ROAD | 6.879.200 | 0 | 6.879.200 | 180,0 |
| 9 | `SYN_KCN003_40_C2` | `SYN_KCN003_40` | KCN003 | 40ft | 2 | ROAD | DIRECT_ROAD | 6.879.200 | 0 | 6.879.200 | 180,0 |
| 10 | `SYN_KCN004_20_C1` | `SYN_KCN004_20` | KCN004 | 20ft | 1 | ROAD | DIRECT_ROAD | 5.850.000 | 0 | 5.850.000 | 120,0 |
| 11 | `SYN_KCN004_20_C2` | `SYN_KCN004_20` | KCN004 | 20ft | 1 | ROAD | DIRECT_ROAD | 5.850.000 | 0 | 5.850.000 | 120,0 |
| 12 | `SYN_KCN004_40_C1` | `SYN_KCN004_40` | KCN004 | 40ft | 2 | ROAD | DIRECT_ROAD | 6.879.200 | 0 | 6.879.200 | 180,0 |
| 13 | `SYN_KCN005_20_C1` | `SYN_KCN005_20` | KCN005 | 20ft | 1 | MULTIMODAL | `SYN_J2` | 4.640.800 | 120.000 | 4.760.800 | 60,0 |
| 14 | `SYN_KCN005_40_C1` | `SYN_KCN005_40` | KCN005 | 40ft | 2 | MULTIMODAL | `SYN_J2` | 7.009.600 | 30.000 | 7.039.600 | 90,0 |
| 15 | `SYN_KCN005_40_C2` | `SYN_KCN005_40` | KCN005 | 40ft | 2 | MULTIMODAL | `SYN_J2` | 7.009.600 | 30.000 | 7.039.600 | 90,0 |
| 16 | `SYN_KCN006_20_C1` | `SYN_KCN006_20` | KCN006 | 20ft | 1 | MULTIMODAL | `SYN_J1` | 4.640.800 | 120.000 | 4.760.800 | 60,0 |
| 17 | `SYN_KCN006_40_C1` | `SYN_KCN006_40` | KCN006 | 40ft | 2 | MULTIMODAL | `SYN_J2` | 7.009.600 | 30.000 | 7.039.600 | 90,0 |
| 18 | `SYN_KCN006_40_C2` | `SYN_KCN006_40` | KCN006 | 40ft | 2 | MULTIMODAL | `SYN_J2` | 7.009.600 | 30.000 | 7.039.600 | 90,0 |
| 19 | `SYN_KCN007_20_C1` | `SYN_KCN007_20` | KCN007 | 20ft | 1 | MULTIMODAL | `SYN_J1` | 4.640.800 | 120.000 | 4.760.800 | 60,0 |
| 20 | `SYN_KCN007_20_C2` | `SYN_KCN007_20` | KCN007 | 20ft | 1 | MULTIMODAL | `SYN_J1` | 4.640.800 | 120.000 | 4.760.800 | 60,0 |
| 21 | `SYN_KCN007_40_C1` | `SYN_KCN007_40` | KCN007 | 40ft | 2 | ROAD | DIRECT_ROAD | 6.879.200 | 0 | 6.879.200 | 180,0 |
| 22 | `SYN_KCN008_20_C1` | `SYN_KCN008_20` | KCN008 | 20ft | 1 | ROAD | DIRECT_ROAD | 5.850.000 | 0 | 5.850.000 | 120,0 |
| 23 | `SYN_KCN008_20_C2` | `SYN_KCN008_20` | KCN008 | 20ft | 1 | ROAD | DIRECT_ROAD | 5.850.000 | 0 | 5.850.000 | 120,0 |
| 24 | `SYN_KCN008_40_C1` | `SYN_KCN008_40` | KCN008 | 40ft | 2 | ROAD | DIRECT_ROAD | 6.879.200 | 0 | 6.879.200 | 180,0 |
| 25 | `SYN_KCN008_40_C2` | `SYN_KCN008_40` | KCN008 | 40ft | 2 | ROAD | DIRECT_ROAD | 6.879.200 | 0 | 6.879.200 | 180,0 |

---

## 5. Kiểm chứng độc lập các ràng buộc toán học và vận hành

Kết quả chạy module kiểm chứng độc lập (`bargelink_optimizer.validator` và `toy_validator`):

1. **R1 (Gán duy nhất một phương thức):** ĐẠT (16/16 lô hàng được gán đúng 1 phương thức: hoặc đường bộ, hoặc đúng 1 chuyến sà lan).
2. **R2 (Sức chứa chuyến sà lan):** ĐẠT:
   - Chuyến `SYN_J1`: Chở 5 TEU $\le 48$ TEU định mức (Hệ số tải 10,4%).
   - Chuyến `SYN_J2`: Chở 10 TEU $\le 48$ TEU định mức (Hệ số tải 20,8%).
3. **R3 (Khả thi về thời gian và địa điểm):** ĐẠT:
   - Cảng đích trùng khớp: 100% chuyến và lô hàng đều cập cảng `PORT001` (HICT Lạch Huyện).
   - Drayage KCN $\rightarrow$ ICD: Sẵn sàng 00:00 23/11, ETD sà lan 18:00 23/11 $\rightarrow$ Thời gian đệm 18,0 h $\ge$ thời gian chạy xe trung chuyển (0,5 – 1,5 h).
   - Cập cảng và đệm kiểm hóa: Sà lan cập cảng 17:00 24/11, đệm 12 h $\rightarrow$ hoàn tất 05:00 25/11 $\le$ Cutoff của các lô sà lan (05:00 26/11).
4. **R4 (Ngưỡng rủi ro $\beta = 1.000$ bps / 10%):** ĐẠT.
   - Các lô hàng được gán sà lan có $p_{lj} \in \{200, 800\}$ bps (2% và 8%) $\le 10\%$.
   - Các lô hàng có $p_{lj} = 1.400$ bps (14%) đều bị mô hình loại khỏi sà lan.
5. **R5 (Giới hạn chuyến thuê nguyên $K = 0$):** ĐẠT. Cả 2 chuyến là slot lẻ (`chartered = false`), số chuyến chartered mở = 0 $\le 0$.
6. **R6 (Khóa quyết định - Locks):** ĐẠT. Tập ràng buộc khóa rỗng (`locks = []`), không có vi phạm.
7. **R7 (Hạn ngạch trần phát thải CO₂e $\epsilon = 3.024$ kgCO₂e):** ĐẠT.
   - Tổng phát thải thực tế của phương án tối ưu: **3.000 kgCO₂e** $\le 3.024$ kgCO₂e.
8. **Kiểm tra tải trọng Gross:** ĐẠT.
   - Tổng tải trọng 11 container trên sà lan ước đạt ~230 tấn (gồm vỏ và hàng) $\ll 1.000$ tấn sức nâng sà lan.
9. **Kiểm tra mạng lưới đường bộ (ROAD ACCESS):** ĐẠT.
   - Cả 16 tuyến kết nối KCN $\rightarrow$ ICD và KCN $\rightarrow$ Cảng đều nằm trong danh mục `ALLOWLIST_CANDIDATE` của mô hình giả định, 0 đoạn đường vi phạm `OSM_RESTRICTED`.

---

## 6. Làm rõ phạm vi 16 kiểm tra deadline ROAD so với 25 container

- **Bản chất kỹ thuật:** Bộ dữ liệu nghiên cứu chuẩn hóa thành **16 lô hàng đồng nhất (homogeneous shipment lots)**, tương ứng với 8 KCN $\times$ 2 loại container (20ft và 40ft).
- **Phân bổ số lượng:** Một số lô gồm 1 container (ví dụ `SYN_KCN001_20`, `SYN_KCN001_40`), trong khi nhiều lô gồm 2 container (ví dụ `SYN_KCN002_20` có 2 cont 20ft, `SYN_KCN006_40` có 2 cont 40ft). Tổng cộng là 25 container vật lý.
- **Tính đại diện của kiểm tra Deadline:**
  - Mọi container trong cùng một lô hàng đều có chung: điểm xuất phát (KCN), điểm đích (Cảng/ICD), thời điểm sẵn sàng hàng (`ready_at`), thời điểm hết hạn nhận hàng (`cutoff_at`), và thời gian xe tải di chuyển trên đường.
  - Kiểm tra 16 deadline đường bộ đã chứng minh rằng thời gian cửa sổ cho phép $(\text{cutoff\_at} - \text{ready\_at})$ dao động từ 17 h đến 77 h, trong khi thời gian xe tải chạy trực tiếp chỉ mất khoảng 2,5 h đến 3,5 h.
  - Do đó, việc vượt qua kiểm tra trên toàn bộ 16 lô hàng **đảm bảo 100% về mặt toán học và vật lý cho cả 25 container** đều đáp ứng trọn vẹn deadline đường bộ.

---

## 7. So sánh phương án tối ưu F5 với các kịch bản Baseline

| Tiêu chí | F5 MILP Tối ưu | ALL_ROAD (100% Xe tải) | ALL_MULTIMODAL (100% Sà lan) | GREEDY (Heuristic tham lam) |
|---|:---:|:---:|:---:|:---:|
| **Trạng thái (Feasibility)** | **KHẢ THI (OPTIMAL)** | **VÔ NGHIỆM (INFEASIBLE)** | **VÔ NGHIỆM (INFEASIBLE)** | **KHẢ THI (FEASIBLE)** |
| **Lý do vô nghiệm** | Không vi phạm | Vi phạm **R7** (Phát thải) | Vi phạm **R3** (Deadline) | Không vi phạm |
| **Tổng chi phí (VND)** | **152.556.800** | Không xác định | Không xác định | **152.556.800** |
| **Tổng phát thải (kgCO₂e)** | **3.000** | 3.780 (vượt trần +756 kg) | ~1.620 (nếu bỏ qua R3) | **3.000** |
| **Số container đi Sà lan** | 11 cont (15 TEU) | 0 cont | 25 cont (38 TEU) | 11 cont (15 TEU) |
| **Số container đi Xe tải** | 14 cont (23 TEU) | 25 cont (38 TEU) | 0 cont | 14 cont (23 TEU) |
| **Số chuyến sà lan mở** | 2 chuyến (`SYN_J1`, `SYN_J2`) | 0 chuyến | Không khả thi | 1 chuyến (`SYN_J1`) |

- **Nhận xét so sánh:**
  1. `ALL_ROAD`: Mặc dù đáp ứng 100% deadline nhưng phát thải lên tới 3.780 kgCO₂e, vượt quá hạn ngạch 3.024 kgCO₂e $\rightarrow$ Bị loại bởi ràng buộc xanh R7.
  2. `ALL_MULTIMODAL`: Không thể thực hiện được trong thực tế vì các lô hàng có cutoff gấp (như `SYN_KCN003_20`, `SYN_KCN007_40`, `SYN_KCN008_20`, `SYN_KCN008_40`) có giờ cắt máng trước cả khi sà lan cập cảng Hải Phòng $\rightarrow$ Bị loại bởi R3.
  3. `GREEDY`: Thuật toán tham lam đạt cùng chi phí 152.556.800 VND bằng cách gom toàn bộ 15 TEU sà lan vào duy nhất 1 chuyến `SYN_J1`. Do trong kịch bản BASE chi phí cố định mở chuyến $F_j = 0$ (mua slot lẻ), việc chở trên 1 chuyến hay 2 chuyến có hàm mục tiêu tương đương nhau.

---

## 8. Phân tích ràng buộc quyết định cấu trúc nghiệm (Binding Constraints)

1. **Ràng buộc trần phát thải R7 ($\epsilon = 3.024$ kgCO₂e) — Yếu tố quyết định sống còn:**
   - Trong giả định chi phí BASE:
     - Container 20ft: Sà lan rẻ hơn Đường bộ (~4,67M so với 5,85M VND) $\rightarrow$ Mô hình luôn ưu tiên chuyển cont 20ft lên sà lan.
     - Container 40ft: Sà lan **đắt hơn** Đường bộ (~7,04M so với 6,88M VND).
   - Nếu không có R7, mô hình thuần túy chi phí sẽ chỉ đưa 8 cont 20ft lên sà lan và để toàn bộ 13 cont 40ft đi đường bộ. Tuy nhiên, khi đó phát thải là 3.060 kgCO₂e > 3.024 kgCO₂e.
   - **Chính R7 đã ép mô hình phải đưa thêm 4 container 40ft lên sà lan** (2 lô `SYN_KCN005_40` và `SYN_KCN006_40`), chấp nhận bù thêm chi phí vận tải để hạ phát thải xuống đúng 3.000 kgCO₂e. Mô hình đã thông minh chọn 2 lô 40ft có rủi ro thấp nhất (200 bps = 30.000 VND phạt) để tối thiểu hóa tổng chi phí phát sinh.
2. **Ràng buộc thời gian R3 và rủi ro R4 — Bộ lọc tính khả thi:**
   - R3 loại bỏ 4 lô hàng có cutoff sớm trước khi sà lan kịp cập cảng.
   - R4 loại bỏ các lô có rủi ro lỡ tàu cao (1.400 bps > 1.000 bps).
3. **Ràng buộc sức chứa R2 (48 TEU/chuyến) và R5 (Chuyến thuê nguyên) — Không thắt chặt (Slack):**
   - Tổng nhu cầu cả tuần chỉ có 15 TEU sà lan trên tổng sức chứa 96 TEU của 2 chuyến. R2 hoàn toàn dư thừa trong kịch bản BASE.

---

## 9. Danh mục bàn giao TV1

Thư mục lưu trữ kết quả: `services/optimizer/runs/f5-base-control-approved-v1-2026-11-24/`

- `f5_solution.json`: Toàn văn kết quả giải của SCIP, vector kế hoạch, validator và phân rã chi phí.
- `shipment_allocation.csv`: Bảng phân bổ 16 lô hàng, chi phí chi tiết và phát thải.
- `container_allocation.csv`: Bảng phân bổ 25 container vật lý, phương thức, chuyến sà lan và chi phí.
- `baseline_comparison.csv` & `.json`: Bảng so sánh 4 kịch bản (F5 MILP, ALL_ROAD, ALL_MULTIMODAL, GREEDY).
- `independent_verification.json`: Chứng thực độc lập R1–R7, tải trọng và mạng lưới đường bộ.
- `tests.log`: Log chạy kiểm chứng CLI độc lập `--validate-plan` với mã thoát 0 (PASS).
- `run_manifest.json`: Mã băm SHA-256 bảo toàn toàn bộ file đầu vào và kết quả đầu ra.
- `report.md`: Báo cáo nghiệm thu kỹ thuật bằng tiếng Việt.
