# Optimizer contract

**DRAFT v0.1 – TV1 + TV5 chốt**. HTTP nội bộ; W1 chỉ `GET /health` → `{"status":"ok"}`. Route nghiệp vụ, mã lỗi, ID, kiểu dữ liệu và đơn vị cấp trường chưa chốt, chưa triển khai.

| Request field | Ý nghĩa dự kiến |
|---|---|
| shipments | Danh sách lô, số container/TEU, điểm đi/đích, sẵn sàng, cut-off |
| barge_schedules | Chuyến, lịch, cảng, sức chở theo mùa, thuê nguyên |
| fees | Phí cố định/chuyến và biến đổi/lô, nguồn/ngày hiệu lực |
| risk_beta | Ngưỡng xác suất lỡ tàu trong [0,1] |
| objective_mode | Rẻ nhất / cân bằng / xanh nhất; enum/weights TODO |
| time_distributions | Phân phối thời gian, nguồn, seed, mùa |
| emission_factors | Hệ số CO₂e, nguồn, ranh giới tính toán |
| locked_assignments? | Phân bổ bị khóa; tùy chọn |

| Response field | Ý nghĩa dự kiến |
|---|---|
| assignments | Phương án từng lô: xe hoặc chuyến sà lan |
| total_cost_vnd | Tổng chi phí VND; phân biệt kỳ vọng/thực trả TODO |
| total_co2e_kg | Tổng kgCO₂e |
| miss_probability | Xác suất lỡ tàu theo từng lô |
| objective_value | Giá trị mục tiêu và cách scale TODO |
| solve_status | Tối ưu / khả thi / vô nghiệm / timeout; enum TODO |
| violations | Kết quả validator độc lập R1–R7 |

TV1 + TV5 cần chốt thêm R5 số chuyến thuê tối đa, R7 epsilon, n_l là số container hay TEU, penalty mỗi container, seed và ngân sách thời gian. Không tự thêm field chưa thống nhất. Vô nghiệm/timeout không trả kế hoạch như đã tối ưu. UTC ISO-8601 cho thời gian, hiển thị Asia/Ho_Chi_Minh; đơn vị TEU/VND/giờ/km/kgCO₂e. Không chuyển kế hoạch có violation sang UI như hợp lệ.
