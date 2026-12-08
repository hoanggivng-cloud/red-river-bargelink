# MILP specification — DRAFT v0.1

Owner TV1; TV5 thống nhất dữ liệu, TV4 nghiệm thu. Chưa triển khai solver.

## Ký hiệu
L: tập lô; J: tập chuyến; y_l ∈ {0,1}: lô l đi xe; x_lj ∈ {0,1}: lô l đi chuyến j; z_j ∈ {0,1}: mở chuyến j.
n_l: lượng container tính chi phí; t_l: lượng TEU sức chở (20ft=1, 40ft=2). c^R_l: cước xe mỗi container; F_j: chi phí mở chuyến; c^B_lj: biến phí sà lan cửa-đến-cửa mỗi container; π_l: phạt lỡ tàu mỗi container; p_lj: xác suất lỡ tàu. Q_j(s): sức chở theo mùa; β: mức rủi ro; K: tối đa chuyến thuê nguyên; E: kgCO₂e; ε: giới hạn phát thải. Đơn vị/ranh giới phí cần TV1 + TV2 + TV5 xác nhận.

## Mục tiêu chi phí kỳ vọng
```text
min Σ_l n_l c^R_l y_l + Σ_j F_j z_j
    + Σ_l Σ_j n_l (c^B_lj + π_l p_lj) x_lj
```
Objective mode cân bằng/xanh nhất cần chốt trọng số hoặc epsilon-constraint, không tự coi công thức chi phí là đủ ba mode.
TV1-08 (offline, PROPOSED): ba mode dùng ε-constraint trên cùng mô hình — cheapest min C; green min E s.t. C ≤ C_min + Δ; balanced min C s.t. E ≤ ε; Δ/ε truyền tường minh, chưa có giá trị chính thức. Chi tiết `services/optimizer/MULTIOBJECTIVE_V1.md`. HTTP v1 vẫn chỉ `cheapest`. `OPTIMAL` chỉ khi mục tiêu nguyên dựng lại từ nghiệm khớp best bound của solver (không còn số nguyên nào ở giữa); `FEASIBLE` không bao giờ được coi là tối ưu.

## Ràng buộc
- R1: y_l + Σ_j x_lj = 1 với mỗi lô.
- R2: Σ_l t_l x_lj ≤ Q_j(s) z_j; không phân bổ khi chuyến chưa mở.
- R3: x_lj = 0 nếu không phù hợp cảng đích hoặc thời gian (sẵn sàng/cut-off).
- R4: x_lj = 0 nếu p_lj > β.
- R5: Σ_j thuộc chuyến thuê nguyên z_j ≤ K.
- R6: cố định lựa chọn của lô đã khóa; báo vô nghiệm nếu khóa mâu thuẫn.
- R7: E ≤ ε nếu kịch bản bật giới hạn phát thải.

Monte Carlo: 1.000 mẫu trước tối ưu, 10.000 mẫu đánh giá sau tối ưu; seed tái lập, phân phối phải có nguồn. CO₂e dự kiến theo GLEC v3.0 / ISO 14083. Validator độc lập rà R1–R7 trước hiển thị. TODO W3 TV1: tính tay 3 lô/1–2 chuyến và kiểm tra vô nghiệm/timeout; không tuyên bố solver đã đạt chỉ tiêu.
