# Thiết kế F5 stress test v1 (29/11/2026)

**Phạm vi:** fixture synthetic độc lập với BASE `f5-base-control-approved-v1-2026-11-24` và với bộ sinh F7. Không sửa BASE, dữ liệu TV2, thuật toán F5 hay baseline. Mọi số tiền/CO₂e là giá trị tròn giả định để tính tay, **không phải** giá hay số đo thực.

## Nguyên tắc chống thiên vị
1. Giá trị kỳ vọng được viết trong `stress_suite.py` bằng tính tay hoặc công thức đóng, trước khi đọc kết quả solver.
2. Fixture không bị chỉnh lại để MILP thắng GREEDY. Mỗi cơ chế có kèm fixture **đối chứng** nơi GREEDY được kỳ vọng hòa MILP (S02, S03C).
3. Fixture "cơ chế" (S01, S03) chỉ chứng minh điều gì xảy ra **khi** ràng buộc đó chặt; chúng không cho biết tần suất ràng buộc chặt trong thực tế.
4. Kiểm tra độc lập: `stress_lib.check_plan` tính lại R1–R7 và chi phí bằng Fraction từ file thô, không import validator F5; `brute_force` liệt kê toàn bộ phương án cho fixture nhỏ làm tham chiếu chính xác.

## Fixture lõi (45 file trong `fixtures/`)
| Mã | Số file | Mục tiêu | Hành vi kỳ vọng (viết trước) |
|---|---:|---|---|
| S01 fixed 4M | 1 | F_j>0, mở chuyến chỉ có lợi khi nhiều lô chia sẻ | MILP mở 1 chuyến, 41.040.000; GREEDY bỏ qua chuyến (lô đầu phải gánh toàn bộ F) = ALL_ROAD 46.400.000 |
| S02 fixed 1M (đối chứng) | 1 | F nhỏ hơn mức tiết kiệm 1 lô | GREEDY = MILP = 38.040.000 |
| S03 capacity 8 TEU | 1 | R2 chặt: 3 lô tranh 8 TEU (knapsack) | MILP 44.420.000; GREEDY (cutoff sớm trước) 47.940.000; ALL_MULTIMODAL không khả thi |
| S03C capacity 16 TEU (đối chứng) | 1 | R2 không chặt | GREEDY = MILP = 44.060.000 |
| S04 deadline | 1 | R3: lô chỉ đi được 1 chuyến hoặc không chuyến nào | D bắt buộc ROAD; cặp (A,J2), (C,J1) bị cấm; MILP 48.640.000 |
| S05 ×5 | 5 | Vô nghiệm có chủ đích: khóa vào chuyến trễ; ε dưới mức tối thiểu; K=0 + khóa chuyến thuê; khóa vượt sức chở; khóa mâu thuẫn | MILP INFEASIBLE; không baseline nào trả kế hoạch hợp lệ; brute force xác nhận |
| S06 ε ×7 | 7 | Quét ε = 2400…1199 kg | chi phí không giảm khi ε chặt; 92,24 → 93,28 triệu; INFEASIBLE chỉ tại 1199 |
| S07 β ×7 | 7 | Quét β = 0…10000 bps | chi phí không tăng khi β tăng; khớp công thức đóng |
| S08 K ×3 + 2 khóa | 5 | R5 và R6 | K=0: 44,06M; K≥1: 39,04M; khóa ROAD 41,38M (≥ không khóa); khóa JC2 giữ nguyên |
| S09 lưới 4×4 | 16 | Giá 40ft sà lan = 0,90–1,05 × giá xe; π = 0–15 triệu | chi phí không giảm khi giá hoặc π tăng; khớp công thức đóng |

Mỗi fixture có `seed` cố định trong `fixture_index.json` (seed chỉ đi vào cấu hình SCIP; fixture lõi dựng tay nên không ngẫu nhiên).

## Ràng buộc nào có thể trở thành chặt
- **Capacity (R2):** S03 (chặt), S04 (J1 chỉ 4 TEU), S08 (JS 2 TEU), regime B của thí nghiệm ngẫu nhiên.
- **Risk (R4/β, π):** S07 (β chặn lô theo p), S09 (π làm sà lan đắt hơn xe), S05 không dùng.
- **CO₂e (R7/ε):** S06 (ε từ 1920 trở xuống chặt), S05 (ε dưới mức tối thiểu), regime D.
- **Deadline (R3), K (R5), lock (R6):** S04, S05, S08.

## Thí nghiệm nhiều seed (đăng ký trước)
- Bộ sinh `random_instance(n, seed, regime)` riêng, 4 regime: **A** lỏng; **B** tổng sức chở = 40% nhu cầu; **C** F∈{2,4,6}M, nửa số chuyến thuê nguyên, K=⌈số chuyến/4⌉; **D** ε = min + 25%·(toàn đường bộ − min). Quy mô n = 10, 30, 60, 120.
- 30 seed cố định 20261201–20261230, chạy **một lần**, báo cáo toàn bộ (không bỏ seed). Seed `20260101–03` chỉ dùng để kiểm tra code, không dùng làm kết quả.
- Chỉ số: tỉ lệ khả thi mỗi phương pháp, chênh chi phí GREEDY − MILP (%) theo regime/quy mô, thời gian giải (mục tiêu ≤ 60 s ở 120 lô), tỉ lệ OPTIMAL, số lần kiểm tra chéo độc lập thất bại (kỳ vọng 0).
- Giả thuyết H0: MILP không rẻ hơn GREEDY. Báo cáo cả regime GREEDY hòa.
- Smoke (không phải kết quả): n=10 ×3 seed×4 regime và n=120 ×1 seed×4 regime chạy hết, 0 lỗi kiểm tra chéo, MILP OPTIMAL ≤ 0,81 s ở n=120.

## Kết quả kiểm tra fixture lõi
Chạy `python run_stress.py core` (SCIP 10.0.0): 45/45 fixture, 475 kiểm tra (kỳ vọng + kiểm tra chéo độc lập + brute force) đều đạt; 12 bất biến theo họ đạt. Brute force xác nhận 39 OPTIMAL và 6 INFEASIBLE trùng trạng thái/chi phí MILP.
Đây là kiểm chứng rằng fixture và kỳ vọng đúng, **không** phải bằng chứng MILP hiệu quả trong vận hành.

## Việc chưa làm
- Chạy 30 seed × 4 regime × 4 quy mô (chưa chạy; chỉ smoke).
- Thống kê tổng hợp (trung vị, khoảng tin cậy) và biểu đồ.
- Fixture dùng dữ liệu TV2 thật (cần quyết định riêng; hiện BASE là synthetic).
