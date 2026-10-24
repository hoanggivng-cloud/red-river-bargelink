# F4 – Hòa vốn nhanh một lô (xe thẳng vs sà lan) — DRAFT v0.2

Owner TV1. Trạng thái: **đề xuất, chưa triển khai**, chưa được TV5 duyệt giao diện. Công thức bám hàm mục tiêu trong [milp-spec.md](milp-spec.md) để F4 và F5 cho cùng một chi phí khi cùng dữ liệu. Không chứa số liệu thực; mọi ví dụ là **synthetic** (xem [fixture](../../services/optimizer/tests/fixtures/f4_breakeven_synthetic.json)).

## 1. Phạm vi

- Một lô, một loại container (20FT hoặc 40FT), chiều xuất khẩu KCN → cảng.
- Hai phương án: **xe thẳng** KCN → cổng cảng; **sà lan** KCN → ICD bằng xe (drayage) → sà lan → cảng.
- Lô **trả toàn bộ chi phí cố định** của các chuyến nó mở (DEDICATED), đúng như F_j·z_j trong MILP. Chia chi phí chuyến với lô khác là F9 (P1), không thuộc F4.
- Ngoài phạm vi: lô trộn 20/40 (tách thành hai lô), ghép nhiều lô, lịch/cut-off chi tiết (F5), CO₂e (F11; F4 trả `null` nếu chưa có hệ số).

## 2. Ký hiệu và đơn vị

| Ký hiệu | Trường đề xuất | Đơn vị | Ràng buộc |
|---|---|---|---|
| n | `container_count` | container | số nguyên ≥ 1 |
| t | suy từ `container_type` | TEU/container | 20FT→1, 40FT→2 (`units.py`) |
| c_R | `truck_cost_vnd_per_container` | VND/container | ≥ 0, cửa-đến-cửa xe thẳng |
| c_D | `drayage_cost_vnd_per_container` | VND/container | ≥ 0, xe KCN→ICD |
| c_H | `handling_cost_vnd_per_container` | VND/container | ≥ 0, nâng hạ/xếp dỡ ICD + cảng |
| c_B | `barge_variable_cost_vnd_per_container` | VND/container | ≥ 0 |
| F | `trip_fixed_cost_vnd_per_trip` | VND/trip | ≥ 0 |
| Q | `trip_capacity_teu` | TEU/trip | số nguyên ≥ 0, theo `season` |
| p | `miss_probability` | – | [0, 1], xác suất lỡ tàu khi đi sà lan |
| π | `penalty_vnd_per_container` | VND/container | ≥ 0 |
| β | `risk_beta` | – | [0, 1] |

Quan hệ với MILP: c^R_l = c_R; c^B_lj = c_D + c_H + c_B; π_l = π; p_lj = p; F_j = F; Q_j(s) = Q; n_l = n (**container**), t_l = n·t (**TEU**). Ranh giới cước (phí cao tốc/BOT, phí hạ tầng cảng, nâng hạ) phải giống nhau giữa c_R và nhánh sà lan; TV1 + TV2 + TV5 chốt danh mục khoản phí trước khi có số thực.

## 3. Công thức

```text
k   = floor(Q / t)                       # container tối đa mỗi chuyến
m(n)= ceil(n·t / Q)                      # số chuyến cần (khi k ≥ 1)
v   = c_D + c_H + c_B + π·p              # biến phí kỳ vọng sà lan / container
Δ   = c_R − v                            # biên tiết kiệm / container (chưa tính F)

C_R(n) = n·c_R
C_B(n) = n·v + F·m(n)
S(n)   = C_R(n) − C_B(n)                 # > 0: sà lan rẻ hơn
```

Kết quả hòa vốn:

- `breakeven_containers_continuous` n* = F / Δ (chỉ khi Δ > 0; bỏ qua sức chở). Dùng để giải thích, không để quyết định.
- `breakeven_min_containers` = số nguyên nhỏ nhất n ∈ [1, k] với n·Δ ≥ F (trong một chuyến); `null` nếu không có.
- `barge_win_ranges`: các khoảng n ∈ [1, `scan_max_containers`] có S(n) ≥ 0. Vì m(n) nhảy bậc, tập thắng **không liên tục** (ví dụ F4-F). Chỉ trả khi request có `scan_max_containers`.
- `max_miss_probability_for_breakeven` p* = (c_R − c_D − c_H − c_B − F·m(n)/n) / π với n của lô; `null` khi π = 0. Giá trị có thể < 0 (không p nào đủ) hoặc > 1 (luôn thắng); trả giá trị thô, UI diễn giải.

Quy tắc trạng thái (theo thứ tự):

1. Input sai kiểu/miền/trường lạ → lỗi `INVALID_INPUT` (HTTP 422), không có kết quả.
2. Thiếu bất kỳ đại lượng bắt buộc (NULL) → `INSUFFICIENT_DATA`; mọi số và `recommendation` là `null`. **Không nội suy, không mặc định.**
3. k < 1 → `BARGE_CAPACITY_INFEASIBLE`, `recommendation=TRUCK`.
4. p > β → `BARGE_RISK_INFEASIBLE` (R4), `recommendation=TRUCK`; vẫn trả chi phí để giải thích.
5. Δ ≤ 0 hoặc k·Δ < F (chuyến đầy cũng không bù F) → `NO_BREAKEVEN`.
6. Ngược lại `OK`.

`recommendation` ở bước 5–6: `BARGE` nếu S > 0, `TRUCK` nếu S < 0, `INDIFFERENT` nếu S = 0 (không tự phá hòa; xem quyết định D7).

Số học: tính bằng số hữu tỉ/Decimal chính xác, so sánh không dung sai. Chỉ làm tròn VND (half-up về số nguyên) ở đầu ra; số hữu tỉ không chẵn trả kèm dạng thập phân 6 chữ số.

## 4. Ví dụ tính tay (synthetic)

Base A: 40FT (t = 2), n = 20, c_R = 6.000.000, c_D = 1.500.000, c_H = 1.200.000, c_B = 1.000.000, F = 30.000.000, Q = 100, p = 0,05, π = 10.000.000, β = 0,10.

- v = 1,5 + 1,2 + 1,0 + 10 × 0,05 = 4,2 triệu; Δ = 6,0 − 4,2 = 1,8 triệu.
- k = floor(100/2) = 50; m(20) = ceil(40/100) = 1.
- C_R = 20 × 6,0 = 120 triệu; C_B = 20 × 4,2 + 30 = 114 triệu; S = +6 triệu → **BARGE**.
- n* = 30 / 1,8 = 16,67 → hòa vốn từ **17** container (17 × 1,8 = 30,6 ≥ 30; 16 × 1,8 = 28,8 < 30).
- p* = (6,0 − 3,7 − 30/20) / 10 = 0,08: sà lan còn có lợi khi p ≤ 8 %.

Biến thể:

| Case | Thay đổi | Tính | Kết quả |
|---|---|---|---|
| F4-B | n = 10 | C_R = 60; C_B = 42 + 30 = 72; S = −12 triệu | OK, TRUCK |
| F4-C | n = 15, F = 27 triệu | C_R = 90; C_B = 63 + 27 = 90; S = 0; n* = 15 | OK, INDIFFERENT |
| F4-D | c_R = 4,0 triệu | Δ = −0,2 triệu ≤ 0 | NO_BREAKEVEN, TRUCK |
| F4-E | p = 0,15 | p > β; v = 5,2; C_B = 134 > 120 | BARGE_RISK_INFEASIBLE, TRUCK |
| F4-F | Q = 40, n = 25 | k = 20, m = 2; C_B = 105 + 60 = 165 > 150 | OK, TRUCK; thắng ở n ∈ [17,20] ∪ [34,40] ∪ [50,60] |
| F4-F2 | Q = 40, n = 34 | m = 2; C_B = 142,8 + 60 = 202,8 < 204 | OK, BARGE |
| F4-G | Q = 30 | k = 15; 15 × 1,8 = 27 < 30 | NO_BREAKEVEN, TRUCK |
| F4-H | 20FT, đơn giá 20ft | Δ = 4,0 − 2,8 = 1,2; n* = 25; S(20) = 80 − 86 = −6 | OK, TRUCK |
| F4-I | F = 0, n = 1 | n* = 0; S = 6,0 − 4,2 = 1,8 | OK, BARGE |
| F4-J | c_R = NULL | – | INSUFFICIENT_DATA |
| F4-K | π = 0 | v = 3,7; S = 120 − 104 = 16; p* = null | OK, BARGE |
| F4-L | Q = 1 (40FT) | k = 0 | BARGE_CAPACITY_INFEASIBLE |
| F4-V1…V6 | n = 0; p = 1,2; 45FT; chi phí âm; β = 1,5; trường lạ | – | INVALID_INPUT |

(Đơn vị bảng: triệu VND.) Giá trị kỳ vọng đầy đủ nằm trong fixture và đã được đối chiếu bằng phép tính hữu tỉ độc lập: 0 sai lệch.

## 5. Kế hoạch triển khai và kiểm thử (sau khi TV5 duyệt giao diện)

1. `breakeven.py`: hàm thuần `calculate_breakeven(BreakevenInput) -> BreakevenResult`, Pydantic v2 `extra="forbid"`, Decimal/Fraction nội bộ; không I/O, không đọc CSV/DB.
2. `tests/test_breakeven.py`: chạy toàn bộ case trong fixture (tham số hóa), kiểm tra trạng thái, số, lỗi 422; thêm test thuộc tính: S(n) = n·Δ − F·m(n), tính đơn điệu trong một bậc chuyến, đối xứng thứ tự trường.
3. Route nội bộ `POST /v1/breakeven` chỉ sau khi TV5 chốt (D1–D3 ở [data-contract-proposal.md](data-contract-proposal.md)).
4. Echo `provenance` và tính `data_status` = trạng thái kém nhất (synthetic > estimated > real); có input synthetic thì kết quả gắn nhãn synthetic.
5. Kiểm tra: `ruff check .`, `mypy`, `pytest` trong `services/optimizer`.

Hiện chưa có cước xe, phí nâng hạ, cước/sức chở sà lan, phạt hay xác suất lỡ tàu có nguồn. F4 production sẽ trả `INSUFFICIENT_DATA` cho đến khi TV2 có các tham số này trong `source_registry.csv`.
