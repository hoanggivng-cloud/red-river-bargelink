# F4 – Hòa vốn nhanh một lô (xe thẳng vs đa phương thức) — DRAFT v0.3

Owner TV1. Lõi tính toán **đã triển khai** trong `services/optimizer/src/bargelink_optimizer/breakeven.py` (hàm thuần, không HTTP). Giao diện HTTP/NestJS **chưa** có, chờ TV5 duyệt D1–D10 ở [data-contract-proposal.md](data-contract-proposal.md); không thay [optimizer-contract.md](../api/optimizer-contract.md). Mọi số dưới đây là **TEST DATA synthetic** ([fixture](../../services/optimizer/tests/fixtures/f4_breakeven_synthetic.json)), không phải cước thật.

v0.3 thay v0.2: TRUCK/BARGE → ROAD/MULTIMODAL; chi phí khai báo theo khoản phí có `basis` + `unit`; có phí chung COMMON; lô trộn 20/40; số chuyến sà lan rời rạc chính xác với sức chở lẻ.

## 1. Phạm vi

- A. **ROAD**: xe thẳng KCN → TC-HICT.
- B. **MULTIMODAL**: xe KCN → ICD Quế Võ, xếp dỡ ICD, sà lan → TC-HICT.
- Một lô, 20FT và/hoặc 40FT. Lô trả trọn chi phí chuyến sà lan nó mở (như F_j·z_j trong [milp-spec.md](milp-spec.md)); chia chi phí chuyến là F9.
- Rủi ro lỡ tàu chỉ ở nhánh MULTIMODAL (π·p mỗi container), đúng hàm mục tiêu MILP.

## 2. Mô hình chi phí

Mỗi khoản phí (`CostItem`): `item_id` duy nhất, `applies_to` ∈ {ROAD, MULTIMODAL, COMMON}, `basis`, `unit`, `amount_vnd` (null = chưa biết), `status` ∈ {real, estimated, synthetic}, `container_type` (tùy chọn, chỉ PER_CONTAINER), `source_id`.

| basis | unit bắt buộc | Cách cộng |
|---|---|---|
| PER_CONTAINER | `VND/container` | × số container (đúng loại nếu có `container_type`) |
| PER_TEU | `VND/TEU` | × TEU (20FT = 1, 40FT = 2, từ `units.py`) |
| PER_TRIP | `VND/trip` | × số chuyến sà lan; chỉ MULTIMODAL |
| PER_LOT | `VND/lot` | một lần mỗi lô |

**Không tính trùng phí chung**: khoản cả hai phương án cùng trả (ví dụ phí làm hàng tại TC-HICT) khai báo **một lần** với `applies_to=COMMON`. Nó được cộng một lần vào mỗi tổng và triệt tiêu trong ΔC. `item_id` trùng → `DUPLICATE_COST_ITEM`. Danh mục khoản nào là COMMON cần TV1 + TV2 + TV5 chốt khi có cước thật.

## 3. Công thức

Ký hiệu: n_t số container loại t, T = Σ n_t·TEU(t), Q sức chở chuyến (TEU), p, π, β.

```text
u_A,t   = Σ PER_CONTAINER(A, t) + TEU(t)·Σ PER_TEU(A)          A ∈ {ROAD, MULTIMODAL, COMMON}
L_A     = Σ PER_LOT(A)
F       = Σ PER_TRIP(MULTIMODAL)
m       = barge_trips(n20, n40, Q)
C_common     = L_COMMON + Σ_t n_t·u_COMMON,t
C_road       = L_ROAD + Σ_t n_t·u_ROAD,t + C_common
C_multimodal = L_MULTI + Σ_t n_t·u_MULTI,t + π·p·Σ_t n_t + F·m + C_common
ΔC           = C_road − C_multimodal        (> 0: đa phương thức rẻ hơn)
Hòa vốn      : ΔC = 0
```

**Số chuyến rời rạc** (không tuyến tính). Chia TEU gộp ⌈T/Q⌉ là sai khi Q lẻ, vì một cont 40ft không dùng được TEU lẻ cuối. Với k = ⌊Q/2⌋ cont 40ft mỗi chuyến:

```text
m = 0                                    nếu lô rỗng
m = None (không chở được)               nếu Q < 1, hoặc có 40FT và Q < 2
m = max(⌈T/Q⌉, ⌈n40/k⌉)                 nếu có 40FT
m = ⌈T/Q⌉                               nếu chỉ có 20FT
```

Đã chứng minh bằng vét cạn phân bổ trong test (Q = 0…7, n20, n40 = 0…4).

**Hòa vốn theo số lượng** (lô một loại t, c = ⌊Q/TEU(t)⌋ cont mỗi chuyến):

```text
a = u_ROAD,t − u_MULTI,t − π·p          biên tiết kiệm / container
b = L_ROAD − L_MULTI                    chênh phí cố định theo lô
Δ(n) = b + a·n − F·⌈n/c⌉
n*    = (F − b)/a  khi a > 0            (liên tục, bỏ qua sức chở; để giải thích)
n_min = min { n ≥ 1 : Δ(n) ≥ 0 }        (dạng đóng theo từng bậc chuyến)
```

Cách tìm n_min không quét vô hạn:

- a ≤ 0: Δ không tăng theo n, nên chỉ cần thử n = 1.
- a > 0, g = c·a − F:
  - g > 0: bậc khả thi đầu tiên là k = max(1, ⌈−b/g⌉).
  - g ≤ 0: chỉ bậc k = 1 có thể khả thi, khi g + b ≥ 0.
  - Có k thì n_min = max((k−1)c + 1, ⌈(kF − b)/a⌉).

Kết quả được so với vét cạn trên 3.000 bộ tham số synthetic (seed 20261025).

`multimodal_win_ranges`: các khoảng n ∈ [1, `scan_max_containers`] có Δ(n) ≥ 0, chỉ trả khi request có trường này. Tập này có thể **đứt đoạn** vì bậc chuyến (C8a).

`max_miss_probability_for_breakeven` p* = p + ΔC/(π·N), với N = tổng container; null khi π = 0. Trả giá trị thô: p* < 0 nghĩa là không p nào đủ.

Lô trộn 20/40: vẫn tính chi phí, ΔC và khuyến nghị, nhưng không định nghĩa "số lượng hòa vốn" (n_min = null, có ghi chú) vì không có một trục số lượng duy nhất.

## 4. Trạng thái, lỗi, làm tròn

Lỗi (`BreakevenInputError.code`), không có kết quả:

- `INVALID_INPUT`:
  - tổng container = 0, hoặc số container âm;
  - chi phí âm, NaN hoặc kiểu bool;
  - p hoặc β ngoài [0,1];
  - loại container ≠ 20FT/40FT, hoặc trường lạ;
  - PER_TRIP ngoài MULTIMODAL, hoặc `container_type` trên basis khác PER_CONTAINER.
- `COST_UNIT_MISMATCH`: `unit` không khớp `basis`, hoặc không phải VND.
- `DUPLICATE_COST_ITEM`: cùng `item_id` khai báo hai lần.
- `SYNTHETIC_NOT_ALLOWED`: có input synthetic mà không truyền `allow_synthetic=True`. Đây là mặc định an toàn để dữ liệu test không lọt vào production.

Trạng thái (theo thứ tự):

1. `INSUFFICIENT_DATA` khi có khoản phí, rủi ro hoặc sức chở là null, hoặc một phương án không có khoản phí nào. Mọi số là null; không nội suy.
2. `BARGE_CAPACITY_INFEASIBLE`: khuyến nghị ROAD.
3. `BARGE_RISK_INFEASIBLE` khi p > β (R4): khuyến nghị ROAD, vẫn trả chi phí.
4. `NO_BREAKEVEN` khi lô một loại và không có n ≥ 1 nào thỏa Δ(n) ≥ 0.
5. `OK`.

Khuyến nghị: MULTIMODAL nếu ΔC > 0, ROAD nếu ΔC < 0, INDIFFERENT nếu ΔC = 0 (không tự phá hòa, D7).

**Làm tròn**: tính bằng `Fraction` chính xác; input số nhận int, chuỗi thập phân, Decimal (float đổi qua `str`, khuyến nghị gửi chuỗi). So sánh và khuyến nghị dùng giá trị chính xác. Chỉ `to_dict()` làm tròn: VND về số nguyên theo ROUND_HALF_UP (0,5 làm tròn ra xa 0; −28.200.000,5 → −28.200.001); n* và p* trả dạng chuỗi chính xác "a/b". Vì làm tròn từng trường, tổng các trường đã làm tròn có thể lệch 1 VND so với ΔC.

`data_status` = trạng thái kém nhất của các input (synthetic > estimated > real).

## 5. Tính tay (TEST DATA)

Base: 20 × 40FT. Các khoản phí:

| item_id | Phương án | Basis | Số tiền |
|---|---|---|---|
| R_TRUCK | ROAD | PER_CONTAINER | 6.000.000 |
| M_DRAYAGE | MULTIMODAL | PER_CONTAINER | 1.500.000 |
| M_ICD_HANDLING | MULTIMODAL | PER_CONTAINER | 1.200.000 |
| M_BARGE_FREIGHT | MULTIMODAL | PER_TEU | 500.000 |
| M_BARGE_TRIP | MULTIMODAL | PER_TRIP | 30.000.000 |
| C_PORT_TERMINAL | COMMON | PER_CONTAINER | 2.000.000 |

Thông số khác: Q = 100 TEU, p = 0,05, π = 10.000.000, β = 0,10.

**C2 (đa phương thức rẻ hơn)**, đơn vị triệu VND:

- u_ROAD = 6,0; u_MULTI = 1,5 + 1,2 + 2 × 0,5 = 3,7; π·p = 0,5; u_COMMON = 2,0.
- m = max(⌈40/100⌉, ⌈20/50⌉) = 1.
- C_common = 20 × 2,0 = 40.
- C_road = 20 × 6,0 + 40 = 160.
- C_multi = 20 × 3,7 + 20 × 0,5 + 30 × 1 + 40 = 74 + 10 + 30 + 40 = 154.
- ΔC = +6 → MULTIMODAL.
- a = 6,0 − 3,7 − 0,5 = 1,8; b = 0; n* = 30/1,8 = 50/3 ≈ 16,67.
- n_min = 17. Kiểm tra: Δ(16) = 28,8 − 30 = −1,2 (C4a); Δ(17) = 30,6 − 30 = +0,6 (C4b).
- p* = 0,05 + 6/(10 × 20) = 0,08.

**C1 (xe rẻ hơn)**, n = 10: C_road = 60 + 20 = 80; C_multi = 37 + 5 + 30 + 20 = 92; ΔC = −12 → ROAD.

**C3 (bằng nhau)**, n = 15, F = 27: C_road = 90 + 30 = 120; C_multi = 55,5 + 7,5 + 27 + 30 = 120; ΔC = 0 → INDIFFERENT; n* = 27/1,8 = 15.

**C5a (không hòa vốn)**, R_TRUCK = 4,0: a = 4,0 − 4,2 = −0,2 ≤ 0 và Δ(1) = −0,2 − 30 < 0 → NO_BREAKEVEN. C_road = 80 + 40 = 120; C_multi = 154; ΔC = −34.

**C5b**, Q = 30, n = 15: c = 15; g = 15 × 1,8 − 30 = −3 < 0 và g + b < 0 → NO_BREAKEVEN. C_road = 120; C_multi = 15 × 4,2 + 30 + 30 = 123.

**C7 (lô trộn)**, 10 × 20FT + 10 × 40FT, Q = 25. Đơn giá theo loại:

| Khoản | 20FT | 40FT |
|---|---|---|
| Xe thẳng | 4,0 | 6,0 |
| Drayage | 1,0 | 1,5 |
| Xếp dỡ ICD | 1,2 | 1,2 |
| Cước sà lan | 0,5 | 1,0 |

- T = 30 TEU.
- m = max(⌈30/25⌉, ⌈10/12⌉) = max(2, 1) = 2.
- C_road = 40 + 60 + 40 = 140.
- C_multi = (10 + 15) + 24 + (5 + 10) + 20 × 0,5 + 2 × 30 + 40 = 25 + 24 + 15 + 10 + 60 + 40 = 174.
- ΔC = −34 → ROAD. Không có n_min vì là lô trộn.
- p* = 0,05 − 34/200 = −0,12.

**C8 (bậc chuyến)**, Q = 40, nên c = 20 cont 40ft mỗi chuyến:

- n = 25: m = 2; C_road = 200; C_multi = 25 × 4,2 + 60 + 50 = 215; ΔC = −15 → ROAD.
- n = 34: C_road = 272; C_multi = 142,8 + 60 + 68 = 270,8; ΔC = +1,2 → MULTIMODAL.
- Khoảng thắng trong [1, 60]: bậc 1 cần n ≥ 16,67 → [17, 20]; bậc 2 cần n ≥ 33,3 → [34, 40]; bậc 3 cần n ≥ 50 → [50, 60].

**C8c (sức chở lẻ)**, 3 × 40FT, Q = 3: ⌈6/3⌉ = 2 nhưng ⌈3/⌊3/2⌋⌉ = 3, nên m = 3.

- C_road = 24.
- C_multi = 3 × 4,2 + 90 + 6 = 108,6.
- ΔC = −84,6.

**X6 (phí cố định theo lô của xe)**, R_TRUCK = 4,0 cộng R_LOT_FEE = 40 (PER_LOT):

- b = 40, a = −0,2.
- Δ(n) = 10 − 0,2n khi n ≤ 50 → đa phương thức chỉ thắng lô nhỏ, khoảng [1, 50]; n = 51 cần 2 chuyến → Δ < 0.
- Với n = 20: C_road = 80 + 40 + 40 = 160; C_multi = 154; ΔC = +6.

**X7 (phí chung triệt tiêu)**, C_PORT_TERMINAL = 9.999.999 thì ΔC vẫn = +6.000.000.

**X8 (làm tròn)**, n = 1, M_DRAYAGE = "1500000.5":

- C_multi chính xác = 36.200.000,5 → 36.200.001.
- ΔC chính xác = −28.200.000,5 → −28.200.001.

Toàn bộ case trong fixture (C1–C10, X1–X8) khớp `calculate_breakeven` tuyệt đối khi chạy pytest.

## 6. Cách gọi (Python)

```python
from bargelink_optimizer.breakeven import calculate_breakeven, parse_input
result = calculate_breakeven(parse_input(payload))      # real/estimated inputs
result.to_dict()                                        # rounded, JSON-ready
```

`parse_input` từ chối trường lạ. Route HTTP chưa thêm (chờ D1, D3).

## 7. Khác biệt cần lưu ý cho MILP

- R2 trong milp-spec dùng tổng TEU (Σ t_l·x_lj ≤ Q_j). Với Q lẻ và nhiều cont 40ft, điều này lạc quan hơn thực tế (C8c). Cần chốt: Q luôn chẵn, hoặc thêm ràng buộc slot 40ft.
- F4 tính lô trả trọn chuyến; MILP chia chuyến giữa nhiều lô. Hai kết quả chỉ trùng khi chuyến chỉ chở một lô.
