# Đề xuất hợp đồng dữ liệu Optimizer v0.2 — PROPOSAL (TV1)

Trạng thái: **đề xuất của TV1, chưa có hiệu lực**. Không thay [optimizer-contract.md](../api/optimizer-contract.md) (DRAFT v0.1, TV1 + TV5 chốt) cho tới khi TV5 duyệt. Không đổi Prisma, API NestJS hay file dữ liệu TV2. Công thức tham chiếu: [milp-spec.md](milp-spec.md), [f4-breakeven-spec.md](f4-breakeven-spec.md).

## 1. Nguyên tắc

1. Đơn vị nằm trong tên trường (`_vnd_per_container`, `_vnd_per_trip`, `_teu`, `_km`, `_h`, `_kgco2e`); không có trường số không đơn vị.
2. `null` = chưa biết. Optimizer **không** nội suy, không dùng giá trị mặc định cho số liệu vận hành; thiếu dữ liệu bắt buộc → `INSUFFICIENT_DATA` hoặc lỗi, không trả kế hoạch.
3. Mỗi số vận hành mang `provenance`: `source_id` (khóa `data/source_registry.csv`), `status` ∈ {`real`, `estimated`, `synthetic`} (AGENTS.md mục 5). Kết quả trả `data_status` = trạng thái kém nhất.
4. Trường lạ bị từ chối (`extra="forbid"`), có `contract_version` để không đổi hợp đồng ngầm.
5. ID là chuỗi giữ nguyên từ TV2 (`KCN001`, `ICD001_GATE`, `ROAD_KCN001_ICD001_GATE`). Thời gian ISO-8601 UTC có `Z`.
6. Python không truy cập DB/CSV; NestJS đọc, ghép payload, gửi và lưu kết quả (AGENTS.md mục 3).

## 2. Input đề xuất (F5 – lập kế hoạch tuần)

```jsonc
{
  "contract_version": "0.2-proposal",
  "request_id": "string",
  "scenario": {
    "season": "DRY | FLOOD",                 // enum cần chốt (D4)
    "objective_mode": "CHEAPEST | BALANCED | GREENEST",
    "risk_beta": 0.10,                        // [0,1]
    "emission_cap_kgco2e": null,              // R7 ε; null = tắt
    "max_chartered_trips": null,              // R5 K; null = không giới hạn? (D6)
    "random_seed": 0, "time_budget_s": 60
  },
  "nodes": [{ "node_id": "ICD001_GATE", "facility_id": "ICD001", "node_type": "ICD_GATE",
              "latitude": 21.116857, "longitude": 106.260613,
              "verification_status": "PENDING" }],
  "shipments": [{ "shipment_id": "string", "origin_node_id": "KCN001", "dest_facility_id": "PORT001",
                  "container_type": "20FT | 40FT", "container_count": 12,
                  "ready_at": "2026-11-02T01:00:00Z", "cutoff_at": "2026-11-04T10:00:00Z",
                  "penalty_vnd_per_container": null }],
  "road_legs": [{ "route_id": "ROAD_KCN001_ICD001_GATE", "origin_node_id": "KCN001", "dest_node_id": "ICD001_GATE",
                  "distance_km": 16.818366758, "duration_h": null,
                  "calculation_status": "SUCCESS", "verification_status": "PENDING",
                  "truck_access_status": "UNVERIFIED", "graph_sha256": "…", "provenance": {} }],
  "barge_trips": [{ "trip_id": "string", "origin_node_id": "ICD001_BERTH", "dest_node_id": "PORT001_BERTH",
                    "departure_at": null, "arrival_at": null, "capacity_teu": null,
                    "fixed_cost_vnd_per_trip": null, "is_chartered": false, "provenance": {} }],
  "cost_items": [{ "shipment_id": "string", "option": "TRUCK | BARGE", "trip_id": null,
                   "component": "TRUCK_DIRECT | DRAYAGE | HANDLING | BARGE_VARIABLE | TOLL | PORT_FEE",
                   "amount_vnd_per_container": null, "provenance": {} }],
  "miss_probabilities": [{ "shipment_id": "string", "trip_id": "string", "probability": null,
                           "method": "MONTE_CARLO", "samples": 1000, "seed": 0 }],
  "emission_factors": [{ "mode": "ROAD | BARGE", "kgco2e_per_teu_km": null, "standard": "GLEC v3.0", "provenance": {} }],
  "locked_assignments": [{ "shipment_id": "string", "option": "TRUCK | BARGE", "trip_id": null }]
}
```

## 3. Output đề xuất

```jsonc
{
  "contract_version": "0.2-proposal", "request_id": "string",
  "solve_status": "OPTIMAL | FEASIBLE | INFEASIBLE | TIMEOUT | INSUFFICIENT_DATA | INVALID_INPUT",
  "data_status": "real | estimated | synthetic",
  "assignments": [{ "shipment_id": "string", "option": "TRUCK | BARGE", "trip_id": null,
                    "expected_cost_vnd": 0, "miss_probability": null, "co2e_kg": null }],
  "opened_trips": ["trip_id"],
  "total_cost_vnd": 0, "total_co2e_kg": null, "objective_value": 0, "objective_scale": "VND",
  "violations": [{ "rule": "R1…R7", "shipment_id": null, "trip_id": null, "message": "string" }],
  "solver": { "name": "string", "version": "string", "seed": 0, "elapsed_s": 0.0 },
  "missing_inputs": [{ "field": "string", "entity_id": "string" }]
}
```

INFEASIBLE/TIMEOUT/INSUFFICIENT_DATA không trả `assignments` như kế hoạch tối ưu. Có violation thì NestJS không chuyển kế hoạch sang UI như hợp lệ (giữ quy tắc v0.1).

F4 dùng input riêng, nhỏ hơn (lõi Python đã có, chưa có route HTTP): xem [f4-breakeven-spec.md](f4-breakeven-spec.md) v0.3. F4 dùng `ROAD | MULTIMODAL | COMMON` và khoản phí có `basis`/`unit`; nếu TV5 duyệt, `option`/`component` ở trên nên đổi theo cùng cách (D11).

## 4. Ánh xạ CSV TV2 → optimizer

| Nguồn TV2 | Cột | Trường optimizer | Ghi chú |
|---|---|---|---|
| `processed/nodes_candidates.csv` | node_id, type, latitude, longitude, verification_status | `nodes[]` | 12 node, đều PENDING. `type` (KCN/ICD/BERTH/TERMINAL) ≠ node_type chi tiết |
| `processed/logistics_node_details.csv` | node_id, facility_id, node_type | `nodes[].facility_id`, `node_type` | Chỉ 4 node ICD/PORT; KCN chưa có facility_id |
| `processed/routes.csv` | route_id, origin_id, dest_id, distance_km, duration_h, calculation_status, verification_status, truck_access_status, graph_sha256, source_url, accessed_at | `road_legs[]` | duration_h NULL toàn bộ. Tuyến KCN→PORT001_GATE là xe thẳng; KCN→ICD001_GATE là drayage |
| `processed/waterway_research.csv` | waterway_distance_km, waterway_duration, barge_schedule | `barge_trips[]` | Tất cả NULL, PENDING_VERIFICATION |
| `source_registry.csv` | source_id, status, confidence_level | `provenance` | Có dòng ROAD_* cho distance_km (derived/estimated/low) |
| `param_catalog.csv` | param_id, unit | Kiểm tra đơn vị | Chỉ có tọa độ, khoảng cách, thông tin KCN |
| — (F2, người dùng nhập) | — | `shipments[]` | Không thuộc TV2 |
| — | — | `cost_items[]`, `miss_probabilities[]`, `emission_factors[]`, `capacity_teu` | **Chưa có nguồn nào**: giữ NULL |

## 5. Thiếu và xung đột

| # | Vấn đề | Ảnh hưởng | Đề xuất |
|---|---|---|---|
| G1 | Không có cước xe, phí nâng hạ, phí cảng/BOT, cước và phí cố định sà lan có nguồn | F4/F5 không tính được số thật | TV2 thu theo nguồn công khai (quyết định 19/10/2026); trước đó INSUFFICIENT_DATA |
| G2 | `duration_h` NULL, không có phân phối thời gian | Không có p_lj → R3, R4, Monte Carlo không chạy được | TV2/TV3: thời gian từ EIR (F3) hoặc nguồn công khai có năm |
| G3 | Không có lịch, sức chở sà lan theo mùa | R2, R5 không có dữ liệu | TV2 thu nguồn đơn vị khai thác |
| G4 | Không có hệ số phát thải | R7, F11, mode GREENEST | TV2 lấy GLEC v3.0 có trích dẫn |
| G5 | Khoảng cách tính tới cổng; tuyến sà lan nối BERTH | Cần liên kết GATE↔BERTH cùng facility | Dùng `facility_id`; chi phí di chuyển trong ICD/cảng là `HANDLING`, không cộng km |
| G6 | `distance_km` 9 chữ số thập phân; tọa độ có đơn vị `degree` | Chỉ hiển thị, không ảnh hưởng | Giữ nguyên, làm tròn khi trình bày |
| G7 | Không có `facility_id` cho KCN, không có cổng KCN đã xác minh | Điểm đi là điểm đại diện, chưa phải cổng | Giữ `verification_status` trong payload; NestJS cảnh báo |
| G8 | 2 tuyến KCN004/005→ICD đi qua cạnh `access=no` (chênh +18 m/+25 m) | Khoảng cách chưa hợp lệ chính sách | Chờ duyệt chính sách routing; không tự sửa |
| G9 | optimizer-contract v0.1 để mở "n_l là container hay TEU" | Sai đơn vị chi phí ×2 với 40ft | Đề xuất: n_l = **container** (chi phí), t_l = **TEU** (sức chở), như milp-spec |
| G10 | Season: AGENTS.md ghi "mùa khô / mùa lũ", chưa có enum | Q_j(s) không xác định | Đề xuất `DRY`/`FLOOD`, ranh giới ngày theo nguồn thủy văn |
| G11 | Rủi ro lỡ tàu chỉ có ở nhánh sà lan (π·p) | Xe được giả định không lỡ tàu | Ghi rõ giả định; TV1 + TV4 xác nhận |

## 6. Quy tắc kiểm tra

- VND: số nguyên ≥ 0 (JSON number; < 2^53). Xác suất, β: [0,1]. TEU, container_count: số nguyên; container_count ≥ 1, capacity_teu ≥ 0.
- `container_type` ∈ {20FT, 40FT}; t = 1/2 lấy từ `units.py`, không nhận TEU do client gửi.
- km > 0 khi `calculation_status=SUCCESS`; ngược lại `distance_km=null`.
- `ready_at < cutoff_at`; mọi thời gian có `Z`.
- `origin_node_id`, `dest_node_id`, `trip_id`, `shipment_id` tham chiếu tồn tại trong payload; locked assignment phải trỏ tới phương án hợp lệ.
- Mọi số vận hành không null phải có `provenance.status`; `synthetic` không đi chung với kế hoạch production nếu chưa bật cờ demo (D8).

## 7. Rà soát R1–R7 trước khi làm MILP (chưa triển khai)

| Rule | Dữ liệu cần | Hiện có? |
|---|---|---|
| R1 một phương án/lô | shipments | Từ F2, chưa có |
| R2 sức chở theo mùa | capacity_teu, season | Không |
| R3 phù hợp cảng/thời gian | dest facility, ready/cutoff, duration | duration NULL |
| R4 p_lj ≤ β | miss_probabilities | Không |
| R5 số chuyến thuê nguyên ≤ K | is_chartered, K | Không, K chưa chốt |
| R6 khóa lô | locked_assignments | F8 (P1) |
| R7 E ≤ ε | emission_factors, ε | Không |

Kết luận: MILP chưa đủ dữ liệu để chạy production. Chỉ làm ví dụ tính tay synthetic 3 lô/1–2 chuyến (milp-spec) sau khi chốt mục 8.

## 8. Quyết định cần TV5 (và TV2/TV4) duyệt

| ID | Quyết định | Đề xuất TV1 |
|---|---|---|
| D1 | Route nội bộ F4 | `POST /v1/breakeven` trên optimizer; NestJS public route do TV5 đặt |
| D2 | Ai ghép chi phí từ thành phần (km × đơn giá, phí BOT…) | NestJS gửi thành phần + provenance; optimizer cộng và kiểm tra (logic tính tiền một chỗ, có test Python) |
| D3 | Mã lỗi | 422 `INVALID_INPUT`; 200 với `status`/`solve_status` cho INSUFFICIENT_DATA, INFEASIBLE, TIMEOUT |
| D4 | Enum mùa | `DRY`, `FLOOD` |
| D5 | n_l | container; t_l TEU |
| D6 | R5 K và R7 ε khi `null` | null = không ràng buộc; cần TV4 xác nhận trong UAT |
| D7 | Phá hòa khi S = 0 | Trả `INDIFFERENT`, UI quyết định; MILP phá hòa bằng thứ tự xác định |
| D8 | Dữ liệu synthetic trong production | Chỉ chạy với cờ `allow_synthetic=true`, kết quả gắn nhãn |
| D9 | Kiểu số | VND integer; xác suất/km/h JSON number; không dùng chuỗi tiền tệ |
| D10 | Phiên bản | Trường `contract_version` bắt buộc; đổi breaking tăng minor trong giai đoạn draft |
| D11 | Mô hình khoản phí (F4 v0.3) | `applies_to` ROAD/MULTIMODAL/COMMON; `basis` PER_CONTAINER/PER_TEU/PER_TRIP/PER_LOT với unit cố định; phí chung khai báo một lần (COMMON); danh mục khoản COMMON chốt cùng TV2 |
| D12 | R2 với sức chở lẻ | Q_j chẵn, hoặc thêm ràng buộc số cont 40ft ≤ ⌊Q_j/2⌋ trong MILP (F4 đã xử lý chính xác) |
