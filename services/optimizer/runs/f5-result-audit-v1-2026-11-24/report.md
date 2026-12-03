# TV1 – F5 RESULT AUDIT (kiểm toán kết quả F5 BASE RUN)

**Phạm vi:** `f5-base-control-approved-v1-2026-11-24` (BASE đã lưu, không bị sửa). **Trạng thái dữ liệu:** `synthetic`, `logistics_ready=false`.
**Kết luận ngắn:** nghiệm số học của BASE được xác nhận (`F5_BASE_RUN_VALIDATED_SYNTHETIC`), nhưng `report.md` gốc có nhiều con số/diễn giải sai và phải coi là **bị audit này thay thế**. F5 BASE **chưa chứng minh giá trị của MILP** vì GREEDY đạt đúng cùng chi phí.

Mọi con số dưới đây được tính lại từ assignment + `f5_input.json` bằng `audit.py` (Fraction, không tin tổng đã lưu). Không có số nào là số liệu thực địa.

## 1. Số liệu đã khớp

| Hạng mục | Kết quả audit |
|---|---|
| Hash 9 file trong `run_manifest.json` | 9/9 khớp |
| Tổng chi phí | 152.556.800 = tiền mặt 151.686.800 + rủi ro 870.000 + cố định 0 (tính lại từ từng lô) |
| Validator R1–R7 trên BASE | hợp lệ, 0 vi phạm; khớp validator đã lưu |
| 16 lô / 25 container | `shipment_allocation.csv` 16 dòng, `container_allocation.csv` 25 dòng, đơn giá/CO₂e/TEU từng dòng khớp tính lại |
| Container theo phương thức | Sà lan 7×20ft + 4×40ft = 11 cont = 15 TEU; đường bộ 5×20ft + 9×40ft = 14 cont = 23 TEU; tổng 12×20ft + 13×40ft = 25 cont = 38 TEU |
| CO₂e BASE | 3.000 kgCO₂e ≤ ε = 3.024 |
| ALL_ROAD | 3.780 kgCO₂e, vi phạm R7 (+756) |
| Chạy lại solver | cùng OPTIMAL, cùng chi phí, cùng assignment (chỉ `elapsed_s` đổi) |
| Bảo toàn | BASE, dữ liệu TV2 đã duyệt và mã optimizer giữ nguyên byte trước/sau (xem `protected_inputs.json`) |

## 2. Số liệu sai trong `report.md` gốc và nguyên nhân

| Báo cáo gốc | Audit | Nguyên nhân |
|---|---|---|
| Bỏ R7 → "8 cont 20ft lên sà lan", CO₂e **3.060** | Bỏ R7 → **7** cont 20ft, 0 cont 40ft, CO₂e **3.360** | Chỉ 7/12 container 20ft có cặp hợp lệ: 3 lô 20ft (KCN003, KCN004, KCN008; 5 container) bị loại bởi R3/R4 (p = 1.400 bps > β = 1.000; KCN003/KCN008 còn trượt R3). 3.780 − 7×60 = 3.360. Không cách nào cho ra 3.060 từ dữ liệu này; con số 3.060 và "8 cont" không có phép tính hỗ trợ |
| ALL_MULTIMODAL "~1.620 kgCO₂e" | 1.890 (tổng CO₂e nhỏ nhất của các cặp lô–chuyến, bỏ qua R3) | Con số cũ không tái lập được |
| Cửa sổ deadline đường bộ "17–77 h", xe chạy "2,5–3,5 h" | cửa sổ **11–77 h**; thời gian đường bộ **8,0 h** cho cả 16 lô | Dùng sai tham số; cả 16 lô vẫn đạt deadline (cửa sổ nhỏ nhất 11 h ≥ 8 h) nên kết luận "đạt" đúng nhưng lý do sai |
| Drayage "0,5–1,5 h", đệm 18 h | Phải lấy từ `drayage_h`/`terminal_buffer_h` từng cặp; mọi lô sà lan qua R3 và cutoff ICD | Diễn giải tổng quát hóa không có số đối chiếu |
| "Đảm bảo 100% cho cả 25 container" từ 16 lô | Chỉ đúng vì mô hình coi mọi container trong lô có cùng `ready_at`, `cutoff_at`, thời gian đi | Đây là tính chất của mô hình/fixture, không phải bằng chứng vật lý (mục 5) |
| Gross "~230 tấn" là của BASE | Đó là GREEDY (15 TEU trên J1). BASE: J1 90 t + J2 140 t = 230 t, tách đúng 2 chuyến | Gộp nhầm; tổng vẫn 230 t, đều ≪ 1.000 t |
| `baseline_comparison.csv`: ALL_MULTIMODAL "R3_TIMELINESS" | Solver trả `NO_FEASIBLE_OPTION:SYN_KCN003_20` (không có cặp hợp lệ), không phải vi phạm validator | Khác nhãn, cùng kết luận vô nghiệm |

## 3. Vai trò R7 — chênh lệch 3.060 và 3.360

- Thiết kế đối chứng riêng (`without-r7/f5_input.json`, scenario `AUDIT_BASE_R7_REDUNDANT_20261124`): đặt ε = tổng CO₂e toàn đường bộ (3.780). Điều này tương đương bỏ R7 vì mọi cặp sà lan có CO₂e ≤ đường bộ. Fixture này chỉ để audit, **không** phải scenario được duyệt.
- Kết quả đối chứng: OPTIMAL, **151.915.200 VND**, 7 cont 20ft sà lan (1 chuyến SYN_J2, 7 TEU), 5 ROAD_20 + 13 ROAD_40, **3.360 kgCO₂e**. Đối chiếu dưới R7 của BASE: vi phạm R7 (3.360 > 3.024).
- Vậy R7 **ràng buộc thật** và buộc thêm 2 lô 40ft (SYN_KCN005_40, SYN_KCN006_40, mỗi lô p = 200 bps) lên sà lan: chi phí tăng **641.600 VND**, CO₂e giảm 360 kg, về 3.000 ≤ 3.024.
- Lý do cần đúng 2 lô: mỗi lô 40ft ×2 cont giảm 180 kg; cần giảm ≥ 336 kg ⇒ ≥ 2 lô.

## 4. GREEDY có thực sự bằng MILP không?

- Kiểm tra độc lập: GREEDY hợp lệ R1–R7, 7 lô sà lan giống hệt MILP, chi phí 152.556.800 = MILP, CO₂e 3.000. Chạy lại `evaluate_baseline` ra đúng cùng plan, nên **báo cáo không tính sai**.
- Khác biệt duy nhất: GREEDY dồn 15 TEU vào SYN_J1, MILP chia J1 5 TEU / J2 10 TEU. Vì `F_j = 0`, `K = 0` và R2 còn rất dư (15/96 TEU), hai cách có cùng hàm mục tiêu. Có thể xem là nghiệm tối ưu thay thế (đồng điểm).
- Kết luận: trên BASE, **GREEDY bằng MILP về mục tiêu**; BASE **không** chứng minh MILP tốt hơn luật kinh nghiệm. Không được dùng BASE để quảng bá giá trị F5/F7.

## 5. Giải thích 16 lô và 25 container

- 16 lô = 8 KCN × {20ft, 40ft}; các lô có 1 hoặc 2 cont (đếm lại: 12 cont 20ft, 13 cont 40ft = 25).
- Kiểm tra deadline đường bộ chạy theo lô (16 lần). Với 25 container, kết luận chỉ hợp lệ **trong mô hình**, giả định mọi container cùng lô giống hệt nhau về thời điểm sẵn sàng, cutoff và thời gian đi; thực tế chưa có dữ liệu từng container.
- Hai lô 40ft lên sà lan chia 4 container cùng tính; không có lô bị chia đôi (lô không chia nhỏ trong mô hình).

## 6. Thay các cách diễn đạt quá mức

| Không dùng | Dùng |
|---|---|
| "thời gian chạy thực tế", "xe tải di chuyển thực tế" | "thời gian chạy giả định (synthetic) của fixture" |
| "khả thi vận hành", "KHẢ THI (OPTIMAL)" | "thỏa R1–R7 của mô hình trên dữ liệu synthetic; khả thi vận hành CHƯA được chứng minh" |
| "không thể thực hiện được trong thực tế" (ALL_MULTIMODAL) | "không có cặp lô–chuyến hợp lệ trong fixture" |
| "đảm bảo 100% về mặt toán học và vật lý" | "đạt trong mô hình; chưa có kiểm chứng vật lý" |
| mục 9 "ROAD ACCESS ĐẠT" (OSM) | "tuyến nằm trong allowlist giả định; quyền xe container và tải trục chưa kiểm chứng" (`road_axle_status = NEEDS_VERIFICATION_NOT_TESTED_BY_THIS_MODEL`) |
| "Chi phí vận tải/mức giá" như thật | "số liệu synthetic/estimated; xem `source_registry.csv`" |

`report.md` gốc **không bị sửa** (nằm trong manifest đã băm); bản này là bản đính chính.

## 7. Hash và tái lập

- 9/9 hash BASE khớp. `protected_inputs.json` lưu hash toàn bộ file BASE, dữ liệu duyệt, mã optimizer và `scratch/`; chạy lại audit cho `originals_unchanged = true`.
- Chạy lại solver (Python 3.11 venv riêng, OR-Tools 9.15.6755, Pydantic 2.14.1, SCIP): cùng OPTIMAL/chi phí/assignment; hai file nghiệm khác byte chỉ ở `elapsed_s` ⇒ **đừng dùng hash byte của file nghiệm làm tiêu chí tái lập**; dùng plan + chi phí.
- Phiên bản: BASE và hai lần chạy lại đều ghi `SCIP 10.0.0 [LP solver: SoPlex 8.0.0]`. Venv audit dùng OR-Tools 9.15.6755 (gói này nhúng SCIP 10.0.0); BASE không ghi phiên bản OR-Tools, nên chỉ xác nhận được trùng phiên bản SCIP, không xác nhận được trùng phiên bản OR-Tools.
- Kiểm tra bổ sung (29/11/2026): bộ test optimizer ở worktree F5 (`b192e68`) **321 passed, 1 xfailed**; `ruff check` và `mypy src` sạch; `audit.py` đã sửa 6 lỗi Ruff (chỉ style), chạy lại cho cùng kết quả (chỉ `elapsed_s` đổi).

## 8. Có thể chốt `F5_BASE_RUN_VALIDATED` chưa?

- **Có, với nhãn hẹp** `F5_BASE_RUN_VALIDATED_SYNTHETIC`: nghiệm tối ưu, hợp lệ R1–R7, khớp CSV/hash/tái lập.
- **Chưa** được dùng nhãn đó để nói về hiệu quả MILP, khả thi vận hành, hoặc số liệu thực; `report.md` gốc cần coi là lỗi thời.

## 9. Stress test cần để chứng minh giá trị MILP

1. `F_j > 0` (thuê chuyến): GREEDY dồn vs MILP cân chuyến; mở thêm chuyến chỉ khi cần.
2. Sức chở R2 chặt (K TEU gần nhu cầu), nhiều chuyến lệch giờ/lệch deadline.
3. Quét ε (3.780 → 2.400) và β (500–1.400 bps): vẽ đường Pareto chi phí–CO₂e; xem GREEDY vỡ ở đâu.
4. Khóa R6 (lô bắt buộc đi xe/sà lan) và R5 (K ≥ 1 chuyến thuê nguyên).
5. Đơn giá nhạy: 40ft sà lan rẻ hơn xe; thay đổi penalty π.
6. Tập ngẫu nhiên nhiều seed (≥ 30) và 120 lô; đo gap chi phí và tỉ lệ GREEDY vô nghiệm/vi phạm.
7. Lô bị loại khỏi sà lan do R3/R4 nhiều hơn/ít hơn; tie-breaking.
8. Monte Carlo 1.000/10.000 mẫu cho p_lj (khi có Monte Carlo).

Các stress test phải dùng fixture synthetic riêng (như `without-r7/`), không sửa BASE.
