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


---

## F4 – APPROVED f4.1 (TV1, 01/11/2026). TV5 phản đối trong 24h qua issue; sau đó có hiệu lực. Thay đổi tiếp theo = f4.2.

**APPROVED f4.1 – TV1 01/11/2026.** TV5 có 24 giờ để phản đối bằng issue. Không có phản đối thì contract có hiệu lực. Mọi thay đổi sau đó phải nâng lên `f4.2`. Phần v0.1/F5 phía trên không thuộc phạm vi f4.1.

### 1. Phạm vi

F4 so sánh ROAD trực tiếp (xe KCN → cảng) với MULTIMODAL (xe KCN → ICD, nâng hạ, sà lan → cảng) cho một lô; lô trả toàn bộ phí các chuyến sà lan dedicated nó mở. Không chia phí F9, không giải lịch tuần/F5/MILP. Recommendation ROAD không phải chứng nhận tuyến xe đã khả thi vận hành.

Nguồn domain: `services/optimizer/src/bargelink_optimizer/breakeven.py` (enum, công thức, validation); HTTP: `services/optimizer/src/bargelink_optimizer/breakeven_api.py`; fixture `services/optimizer/tests/fixtures/f4_breakeven_synthetic.json`.

### 2. Routes và timeout

| Route | Trách nhiệm |
|---|---|
| POST /api/v1/hoa-von | Public NestJS: DTO (400), quyền, chọn phí từ DB, kiểm `valid_from`/`source_id`, sinh `request_id`, gán `allow_synthetic`, gọi Python |
| POST /v1/breakeven | Internal Python: kiểm cấu trúc, version, synthetic guard, tính toán, trả kết quả; không truy cập DB/CSV, không truy vấn nguồn |

Frontend không gọi Python. NestJS → Python timeout **10 giây**. Chỉ retry **1 lần** khi lỗi kết nối (chưa gửi được request). Không retry khi timeout.

### 3. Request (body phẳng)

Object từ chối trường lạ ở mọi cấp. JSON bool không là integer; không coercion số từ chuỗi.

| Field | Kiểu / bắt buộc | Quy tắc |
|---|---|---|
| contract_version | string, bắt buộc | Đúng `"f4.1"`. Thiếu hoặc khác → 422 `UNSUPPORTED_VERSION` |
| request_id | string UUID v4, bắt buộc | NestJS sinh; Python trả lại nguyên giá trị |
| lot_id | string không rỗng, bắt buộc | Shipment ID |
| containers | object, bắt buộc | Key `20FT`/`40FT`, JSON integer ≥0, loại thiếu = 0; tổng 1–500 container. Cho phép lô trộn. TEU tự quy đổi: 20FT = 1, 40FT = 2; không nhận TEU nhập tay |
| cost_items | array, bắt buộc | 1–200 phần tử theo mục 4 |
| barge_capacity_teu | integer ≥0 hoặc null, bắt buộc | Capacity gồm hai field `barge_capacity_teu` + `capacity_status`. null → INSUFFICIENT_DATA; 0 → BARGE_CAPACITY_INFEASIBLE |
| capacity_status | `real`/`estimated`/`synthetic`, bắt buộc | Loại nguồn capacity |
| risk | object, bắt buộc | Đủ 4 field bên dưới |
| scan_max_containers | integer 1–500, tùy chọn | Bỏ qua → `multimodal_win_ranges = null` |
| allow_synthetic | boolean, bắt buộc | Xem mục 8 |

Risk: `miss_probability`, `risk_beta` là JSON string thập phân trong [0,1], tối đa 6 chữ số thập phân (ví dụ `"0.05"`), hoặc null; `penalty_vnd_per_container` là JSON integer VND, 0–10¹², hoặc null; `status` là `real`/`estimated`/`synthetic`. Cả 4 key bắt buộc. Không nhận phân số `a/b` hay JSON number cho xác suất.

Giới hạn: body ≤ 256 KB (262 144 byte), `cost_items` ≤ 200, tổng container ≤ 500. Vượt → 400 tại NestJS, 422 `INVALID_INPUT` tại Python.

### 4. Cost item

| Field | Kiểu / bắt buộc | Quy tắc |
|---|---|---|
| item_id | string không rỗng, bắt buộc | Tự do, duy nhất trong request (trùng → 422 `DUPLICATE_COST_ITEM`). `risk_expected_penalty` dành riêng cho breakdown, không dùng trong request |
| cost_code | string, bắt buộc | Thuộc danh mục cố định bên dưới, đúng cặp với `scope` |
| scope | `ROAD`/`MULTIMODAL`/`COMMON`, bắt buộc | COMMON khai một lần, cộng vào cả hai tổng |
| applies_to | `"20"`/`"40"`/`"ALL"`, bắt buộc | Loại container khoản phí áp dụng. `"20"`/`"40"` chỉ cho `PER_CONTAINER`; basis khác phải là `"ALL"` |
| basis | `PER_CONTAINER`/`PER_TEU`/`PER_TRIP`/`PER_LOT`, bắt buộc | `PER_TRIP` chỉ cho MULTIMODAL |
| unit | `VND/container`/`VND/TEU`/`VND/trip`/`VND/lot` theo basis, bắt buộc | Không khớp basis → 422 `COST_UNIT_MISMATCH` |
| amount_vnd | JSON integer hoặc null, bắt buộc | Số nguyên VND, 0 ≤ amount ≤ 10¹²; số lẻ, float hoặc chuỗi → 400 (NestJS) / 422 `INVALID_INPUT` (Python). Với `APPLIES`: null → INSUFFICIENT_DATA. Với `NOT_APPLICABLE`/`INCLUDED_IN`: phải là null |
| status | `real`/`estimated`/`synthetic`, bắt buộc | Loại nguồn, không phải verification |
| applicability | `APPLIES`/`NOT_APPLICABLE`/`INCLUDED_IN`, bắt buộc | Chỉ `APPLIES` được cộng vào tổng |
| included_in | string, bắt buộc khi và chỉ khi `INCLUDED_IN` | `item_id` của một khoản `APPLIES` cùng `scope`, có `applies_to` là `"ALL"` hoặc bằng `applies_to` của khoản này (khoản all-in); sai → 422 `INVALID_INPUT` |
| source_id | string không rỗng hoặc null, tùy chọn | Python chỉ kiểm kiểu, không truy vấn nguồn |

Danh mục `cost_code` cố định theo `scope`:

| scope | Bắt buộc | Tùy chọn |
|---|---|---|
| ROAD | `truck_kcn_port`, `expressway_fee`, `port_infra_fee` | — |
| MULTIMODAL | `truck_kcn_icd`, `lift_icd`, `barge_freight`, `barge_discharge_port`, `port_infra_fee` | — |
| COMMON | — | `terminal_handling` |

Cặp (`scope`, `cost_code`) ngoài bảng → 422 `INVALID_INPUT`. Một `cost_code` có thể có nhiều item (ví dụ cước xe riêng `"20"` và `"40"`). Phí chuyến sà lan dedicated khai với `cost_code = barge_freight`, `basis = PER_TRIP`; cước sà lan theo TEU là `barge_freight`, `basis = PER_TEU`.

Khoản bắt buộc kiểm theo (`scope`, `cost_code`) và phải phủ mọi loại container có trong lô: với mỗi loại có số lượng > 0, phải có item cùng `scope`, `cost_code` với `applies_to` là loại đó hoặc `"ALL"`, ở bất kỳ `applicability` nào. Thiếu → `status = INSUFFICIENT_DATA`, `missing_inputs` có `cost_items[<scope>.<cost_code>.<20|40>]`. Khoản `APPLIES` có `amount_vnd = null` → INSUFFICIENT_DATA, `missing_inputs` có `cost_items[<item_id>].amount_vnd`.

Tính trùng: hai item cùng `scope`, `cost_code` có `applies_to` giao nhau (`"ALL"` giao mọi loại) → 422 `DUPLICATE_COST_ITEM` nếu một trong hai không phải `APPLIES`, hoặc cả hai `APPLIES` cùng `basis`.

Dữ liệu thật: port_infra_fee không được NOT_APPLICABLE ở cả ROAD và MULTIMODAL; MULTIMODAL áp dụng mức giảm 50% theo NQ 21/2022 HĐND Hải Phòng.

Kiểm tra nguồn và hiệu lực: NestJS kiểm `valid_from` và `source_id` khi chọn phí từ DB và chỉ đưa vào request phí đã qua kiểm tra; khoản bắt buộc không có phí hợp lệ được gửi `amount_vnd = null`. Python chỉ kiểm cấu trúc, không truy vấn nguồn. `valid_from` không thuộc body.

### 5. Tính toán, làm tròn và số

1. Tính chính xác (Fraction), không dùng float. Quyết định status/recommendation so sánh giá trị chính xác.
2. Số lượng theo basis: `PER_CONTAINER` = số container khớp `applies_to` (`"ALL"` = mọi container); `PER_TEU` = `total_teu`; `PER_TRIP` = `barge_trips`; `PER_LOT` = 1.
3. MULTIMODAL có thêm dòng dẫn xuất `risk_expected_penalty` = `penalty_vnd_per_container × miss_probability × số container`.
4. Tiền đầu ra là số nguyên, làm tròn half-up **từng dòng breakdown**. `common_cost_vnd` = tổng dòng COMMON; `road_cost_vnd` = dòng ROAD + `common_cost_vnd`; `multimodal_cost_vnd` = dòng MULTIMODAL + `common_cost_vnd`; `delta_vnd` = `road_cost_vnd − multimodal_cost_vnd`. Mỗi dòng và mỗi tổng ≤ 10¹⁵; vượt → 422 `INVALID_INPUT`.
5. Các giá trị giải thích `unit_margin_vnd_per_container`, `fixed_difference_vnd`, `trip_fixed_cost_vnd`: integer, làm tròn half-up.
6. Tỷ số (`breakeven_containers_continuous`, `max_miss_probability_for_breakeven`): object `{"ratio": "a/b", "ratio_decimal": "<chuỗi thập phân>"}` hoặc null. `ratio` là phân số tối giản, số nguyên ghi không mẫu (`"15"`). `ratio_decimal` làm tròn half-up 6 chữ số thập phân, bỏ số 0 thừa.
7. Lô trộn 20FT + 40FT: tính đủ chi phí theo basis và `applies_to`; `unit_margin_vnd_per_container`, `breakeven_containers_continuous`, `breakeven_min_containers`, `multimodal_win_ranges` = null, `notes` ghi lý do.

### 6. Response (HTTP 200)

| Field | Kiểu và ý nghĩa |
|---|---|
| contract_version | `"f4.1"` |
| request_id | Giá trị nhận được |
| lot_id, containers, total_teu | string; object đủ `20FT`/`40FT`; integer |
| status | Xem bảng status |
| recommendation | `ROAD`/`MULTIMODAL`/`INDIFFERENT`/null; trường riêng, không gộp vào status. `INDIFFERENT` khi hai tổng chính xác bằng nhau. null chỉ khi INSUFFICIENT_DATA |
| data_status | `real`/`estimated`/`synthetic`; trạng thái kém nhất của phí, risk, capacity |
| barge_trips | integer/null |
| road_cost_vnd, multimodal_cost_vnd, common_cost_vnd, delta_vnd | integer/null; theo mục 5.4 |
| unit_margin_vnd_per_container, fixed_difference_vnd, trip_fixed_cost_vnd | integer/null |
| breakeven_containers_continuous, max_miss_probability_for_breakeven | object tỷ số/null; theo mục 5.6 |
| breakeven_min_containers | integer/null; lượng nhỏ nhất thắng, không bảo đảm mọi lượng lớn hơn đều thắng |
| multimodal_win_ranges | array cặp integer `[min,max]` inclusive/null |
| breakdown | array, **bắt buộc (P0)** |
| missing_inputs | array string, luôn có |
| notes | array string, luôn có; không dùng làm code nghiệp vụ |

Status (đúng enum `Status` trong `breakeven.py`):

| status | Ý nghĩa | recommendation |
|---|---|---|
| OK | Tính đủ; lô một loại có lượng hòa vốn, hoặc lô trộn | Theo dấu delta chính xác |
| NO_BREAKEVEN | Lô một loại, không có lượng container nào để MULTIMODAL thắng | Theo dấu delta chính xác |
| BARGE_RISK_INFEASIBLE | `miss_probability > risk_beta`; MULTIMODAL bị loại | ROAD |
| BARGE_CAPACITY_INFEASIBLE | Capacity không chở được một container của lô; `multimodal_cost_vnd`, `barge_trips` = null | ROAD |
| INSUFFICIENT_DATA | Thiếu khoản bắt buộc hoặc giá trị null; mọi kết quả chi phí/hòa vốn null | null |

Breakdown: mỗi dòng gồm `item_id`, `scope`, `basis`, `quantity`, `unit_amount_vnd`, `line_total_vnd`. Một dòng cho mỗi cost item theo thứ tự request, sau đó dòng `risk_expected_penalty` (scope MULTIMODAL, basis PER_CONTAINER). Khoản `NOT_APPLICABLE`/`INCLUDED_IN`: `unit_amount_vnd = null`, `line_total_vnd = 0`. INSUFFICIENT_DATA → `breakdown = []`. BARGE_CAPACITY_INFEASIBLE → chỉ dòng ROAD và COMMON. Tổng trong response bằng cộng các dòng breakdown; F6 dùng breakdown để giải thích kết quả và kiểm tra tính trùng.

### 7. Lỗi và mã HTTP

Error body: `contract_version` (`"f4.1"`), `request_id` (chuỗi nhận được; null nếu không có), `status: "ERROR"`, `code`, `message`, `missing_inputs` (array string, `[]`), `details` (object). `message` cố định theo `code`; xử lý máy dùng `code`/`details`; không xuất traceback.

| HTTP | Nơi | code | message | details |
|---|---|---|---|---|
| 200 | Python/NestJS | — | — | Mọi kết quả nghiệp vụ, kể cả INSUFFICIENT_DATA, NO_BREAKEVEN, BARGE_* |
| 400 | NestJS | `INVALID_INPUT` | — | DTO sai: JSON/kiểu/trường lạ, tiền không nguyên, vượt giới hạn payload |
| 422 | Python, NestJS chuyển nguyên | `INVALID_INPUT` | Dữ liệu đầu vào không hợp lệ. | `field` (đường dẫn hoặc null), `reason` |
| 422 | Python, NestJS chuyển nguyên | `COST_UNIT_MISMATCH` | Đơn vị không khớp basis. | `field`, `expected`, `received` |
| 422 | Python, NestJS chuyển nguyên | `DUPLICATE_COST_ITEM` | Khoản phí bị khai trùng. | `field`, `reason` |
| 422 | Python/NestJS | `UNSUPPORTED_VERSION` | Phiên bản contract không được hỗ trợ. | `received_version`, `supported_versions` |
| 422 | Python | `SYNTHETIC_NOT_ALLOWED` | Dữ liệu mô phỏng chưa được cho phép. | `allow_synthetic`, `data_status` |
| 500 | Python | `INTERNAL_ERROR` | Lỗi nội bộ optimizer. | `{}`; NestJS map thành 502 |
| 502 | NestJS | `OPTIMIZER_INVALID_RESPONSE` | — | Python trả sai schema (kể cả 5xx) |
| 502 | NestJS | `OPTIMIZER_UNAVAILABLE` | — | Lỗi kết nối sau 1 lần retry |
| 504 | NestJS | `OPTIMIZER_TIMEOUT` | — | Quá 10 giây; không retry |

Thứ tự kiểm tại Python: kích thước body và JSON object → version → trường lạ, kiểu, giới hạn, unit, danh mục, applicability, trùng → synthetic guard → khoản bắt buộc và giá trị null → tính toán. Version được kiểm trước trường lạ, nên body của version khác luôn nhận `UNSUPPORTED_VERSION`.

### 8. Synthetic

Phải bật cả hai nơi:

1. NestJS chỉ gửi `allow_synthetic: true` khi env `ALLOW_SYNTHETIC=true` (chỉ bật ở test/demo); ngược lại gửi `false`. Client public không đặt được field này.
2. Python chỉ cho phép khi `allow_synthetic = true` **và** env `OPTIMIZER_ALLOW_SYNTHETIC=true`.

`data_status = synthetic` mà thiếu một trong hai → 422 `SYNTHETIC_NOT_ALLOWED`. Không dùng header. Cho phép synthetic không đổi `data_status`.

### 9. Chia trách nhiệm

| Owner | Phần việc |
|---|---|
| TV1 Python Optimizer | Schema f4.1, validation, version, danh mục `cost_code`, applicability, khoản bắt buộc, breakdown, làm tròn từng dòng, synthetic guard env, error schema, tests |
| TV5 NestJS Backend | DTO public, chọn phí từ DB và kiểm `valid_from`/`source_id`, gán `cost_code`, sinh `request_id`, `allow_synthetic` theo env, HTTP client 10 giây + retry, map lỗi 400/422/502/504, integration test gọi Python thật |

### 10. Examples — SYNTHETIC TEST DATA ONLY

File tại `docs/api/examples/f4/<case>.request.json` và `<case>.response.json`, sinh bằng `services/optimizer/scripts/gen_f4_examples.py`. Số liệu lấy từ fixture F4, không phải giá/capacity vận hành thật. `item_id` giữ theo fixture; `cost_code`: `R_TRUCK` = `truck_kcn_port`, `M_DRAYAGE` = `truck_kcn_icd`, `M_ICD_HANDLING` = `lift_icd`, `M_BARGE_FREIGHT` (PER_TEU) và `M_BARGE_TRIP` (PER_TRIP) = `barge_freight`, `C_PORT_TERMINAL` = `terminal_handling` (COMMON). Khoản bắt buộc fixture không có được khai nhưng không đổi tổng: `R_EXPRESSWAY`, `R_PORT_INFRA`, `M_PORT_INFRA` là `NOT_APPLICABLE`; `M_DISCHARGE` là `INCLUDED_IN M_BARGE_FREIGHT`.

| case | Fixture | HTTP | Kết quả |
|---|---|---|---|
| road | C1 | 200 | OK, ROAD |
| multimodal | C2 | 200 | OK, MULTIMODAL |
| indifferent | C3 | 200 | OK, INDIFFERENT |
| insufficient-data | X1 | 200 | INSUFFICIENT_DATA, `R_TRUCK.amount_vnd = null` |
| mixed-lot | C7 | 200 | OK, ROAD; 10 × 20FT + 10 × 40FT, cước xe theo `applies_to` `"20"`/`"40"` |
| invalid-unit | C10b | 422 | `COST_UNIT_MISMATCH` |
| fractional-amount | X8 | 422 | `INVALID_INPUT`, `amount_vnd = 1500000.5` |
| unsupported-version | C2, `contract_version = "f9.9"` | 422 | `UNSUPPORTED_VERSION` |
| synthetic-blocked | C2, `allow_synthetic = false` | 422 | `SYNTHETIC_NOT_ALLOWED` |
| port-infra-discount | P1 | 200 | OK, MULTIMODAL; `R_PORT_INFRA` = 250 000 VND/container, `M_PORT_INFRA` = 125 000 (giảm 50%), số synthetic |

Success examples giả định cả hai env synthetic đã bật.

### 11. Thay đổi sau f4.1

Mọi thay đổi field, kiểu, ngữ nghĩa, mã lỗi hoặc giới hạn sau khi f4.1 có hiệu lực phải phát hành `f4.2`; Python và NestJS từ chối version khác version đã triển khai bằng `UNSUPPORTED_VERSION`.
