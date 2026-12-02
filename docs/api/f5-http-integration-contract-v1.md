# F5 HTTP Integration Contract v1

**Trạng thái: TV5 BASELINE v1 — ACCEPTED_BY_TV5**

**Optimizer compatibility:** PENDING_INTEGRATION_VERIFICATION

**Owner solver:** TV1; trạng thái này không ghi nhận TV1 phê duyệt hoặc đã triển khai HTTP contract.

**Phạm vi:** giao tiếp nội bộ NestJS Backend ↔ Python F5 Optimizer. Đây là baseline do TV5 chốt; TV1 chưa phê duyệt và endpoint chưa được triển khai.

## 1. Mục tiêu và căn cứ

Đây là baseline contract do Backend chốt để triển khai adapter và tổ chức xác minh với TV1. Backend gửi input đã chụp và kiểm tra sang F5, nhận kết quả có thể đối soát, rồi tự kiểm tra và lưu. Frontend không gọi Python; Optimizer không đọc hoặc ghi PostgreSQL. `ACCEPTED_BY_TV5` là trạng thái quyết định phía Backend, không có nghĩa TV1 đã chấp thuận, Python đã tương thích, hoặc tích hợp production đã được phê duyệt.

Phân biệt hai phiên bản:

| Phiên bản | Ý nghĩa | Trạng thái |
|---|---|---|
| `planning-optimizer-http.v1` | Envelope, HTTP semantics, correlation, response và error contract của Backend baseline này | ACCEPTED_BY_TV5; endpoint chưa tồn tại trong code; Python verification pending |
| `f5-offline.1` | JSON Schema của payload F5 offline tại `data/research/data-contract-v1-2026-11-24/f5-input.schema.json` | Schema hiện có; không phải HTTP API |

Envelope HTTP chứa `f5_input` lồng bên trong. Chỉ object `f5_input` phải tuân thủ `f5-offline.1` và `additionalProperties=false`; không thêm `request_id`, provenance hay metadata HTTP vào object này.

Căn cứ code/data hiện có:

- `apps/backend/src/integrations/python-health.client.ts` chỉ gọi `GET /health`; chưa có HTTP solve client.
- `services/optimizer/src/bargelink_optimizer/app.py` chỉ khai báo `GET /health`. `milp.py::solve_plan()` là stub `NotImplementedError`; chưa có solver HTTP request/response để coi là contract thực.
- `apps/backend/src/plans/f5-input-mapper.ts` hiện map dữ liệu tường minh sang `f5-offline.1`, chỉ cho phép `cheapest`, trả binding UUID ↔ F5 ID và gọi `validateF5InputBoundary` trước khi trả payload.
- `PlanStatus` đã có `queued`, `running`, `succeeded`, `feasible`, `infeasible`, `timed_out`, `failed`; `AssignmentMode` có `truck`/`barge`. `KeHoach` lưu JSON snapshots, total cost `Decimal(18,0)`, total CO₂e `Decimal(18,3)`; `PhanBo` lưu theo một shipment, cost nullable `Decimal(18,0)`, CO₂e nullable `Decimal(18,3)`, miss probability nullable `Decimal(5,4)`.
- BASE fixture `TV1_BASE_CONTROL_APPROVED_20261124` có schema `f5-offline.1`, `data_status=synthetic`, seed `20261124`, 16 shipments/2 trips/32 pairs. `decision.json` ghi `APPROVED_RESEARCH_ONLY`, `logistics_ready=false`, `milp_executed=false`. Không có solver output được dùng làm response thật trong tài liệu này.

Phê duyệt BASE cho phép phạm vi nghiên cứu synthetic nêu trong quyết định; không phê duyệt production data, endpoint HTTP, auth, status mapping hoặc semantics kết quả. D1–D14 trong `optimizer-contract-decisions.md` giữ nguyên trạng thái/owner hiện tại; baseline này không sửa quyết định thuộc TV1/TV2/TV4 và không đánh dấu quyết định chung.

## 2. Endpoint và phiên bản baseline

| Method | Path baseline | Mục đích | Trạng thái |
|---|---|---|---|
| `POST` | `/internal/v1/f5/solve` | Gửi một input snapshot đã kiểm tra và đợi kết quả solve | ACCEPTED_BY_TV5; chưa triển khai |
| `GET` | `/health` | Health check hiện có, không chứng minh solve contract/version tương thích | Đã triển khai |

`/internal/v1/f5/solve` là endpoint nội bộ giữa Backend worker và Optimizer. Không expose qua ingress/public API. Header `Content-Type: application/json` và `Accept: application/json` bắt buộc.

Headers baseline:

| Header | Quy tắc |
|---|---|
| TLS client certificate | Bắt buộc giữa service trong môi trường triển khai; local dev chỉ cho loopback và synthetic test data |
| `Content-Type: application/json` | Bắt buộc |
| `Accept: application/json` | Bắt buộc |

Correlation/idempotency nằm trong body để ký/hash một bộ field duy nhất; không yêu cầu thêm bản sao ở header.

`contract_version` bắt buộc là `planning-optimizer-http.v1`; `input_schema_version` bắt buộc là `f5-offline.1`. Thay đổi breaking ở envelope, status, response semantics hoặc lỗi cần HTTP contract major mới. F5 schema thay đổi độc lập: chỉ chấp nhận schema version được endpoint hỗ trợ; không âm thầm nâng hoặc chuyển payload. Unknown fields trong `f5_input` bị từ chối.

## 3. Request

### 3.1 DTO baseline

| Field | Kiểu | Bắt buộc | Quy tắc |
|---|---|---:|---|
| `contract_version` | string | Có | Hằng `planning-optimizer-http.v1` |
| `input_schema_version` | string | Có | Hằng `f5-offline.1` trong v1 |
| `request_id` | UUID string | Có | Mỗi lần dispatch duy nhất; trace qua log/request/response |
| `plan_id` | UUID string | Có | ID resource Backend; Optimizer chỉ echo, không truy cập DB |
| `idempotency_key` | string | Có | Logical solve key do Backend tạo; cùng key phải có cùng `input_sha256` |
| `input_sha256` | lowercase hex SHA-256 | Có | SHA-256 của RFC 8785 JSON Canonicalization Scheme bytes UTF-8 cho riêng `f5_input` |
| `objective_mode` | enum | Có | Chỉ `cheapest`; `balanced`/`green` bị từ chối |
| `time_budget_s` | integer | Có | Solver budget `1..60`; mặc định Backend gửi `45`; HTTP deadline là budget + `15` giây |
| `provenance` | object | Có | `data_status`, approval class/decision và snapshot evidence digest; chỉ synthetic research được duyệt |
| `f5_input` | object | Có | Toàn bộ payload `f5-offline.1`, không bớt field bắt buộc hoặc thêm field |

`input_sha256` tính trên RFC 8785 (JCS) canonical bytes của riêng `f5_input`; cả hai service tính lại, không hash envelope. Backend tạo `idempotency_key` ổn định cho một logical plan attempt; `request_id` UUID mới cho mỗi transmission. Response echo chính xác `request_id`, `plan_id`, key, schema versions và digest. Idempotency effect nằm ở Backend: Backend lưu key/hash trong snapshot/attempt metadata và chỉ finalize một response bằng conditional state transition + transaction. Python stateless, không truy cập DB, không cần lưu dedupe state; request trùng có thể được tính lại. Backend từ chối reuse key với hash khác trước dispatch và loại response lặp/sai correlation. Không hứa exactly-once execution.

`provenance` tối thiểu mang `data_status`, `approval_status`, `scenario_id`, `decision_id`, `input_snapshot_sha256`, `source_lock_sha256` và `precheck_evidence_sha256`. Hash chỉ là tham chiếu/đối soát, không thay thế bằng chứng. Backend lưu đầy đủ source bindings, source lock, scenario bindings, precheck records và UUID bindings trong input snapshot; Backend chạy boundary validator trước dispatch. Optimizer chỉ kiểm tra label/version/scenario consistency và chính sách synthetic; không tự xác minh nguồn logistics chỉ từ digest.

### 3.2 Complete request example

Ví dụ dưới đây là payload synthetic minh họa contract, không phải dữ liệu được duyệt, không phải BASE run và không phải request đã gửi tới Optimizer. Các UUID/hash là giá trị minh họa. `f5_input` chứa đầy đủ các nhóm bắt buộc của schema hiện tại.

```json
{
  "contract_version": "planning-optimizer-http.v1",
  "input_schema_version": "f5-offline.1",
  "request_id": "11111111-1111-4111-8111-111111111111",
  "plan_id": "22222222-2222-4222-8222-222222222222",
  "idempotency_key": "plan-22222222-attempt-1",
  "input_sha256": "c62e66269965b8034793c764ca2047cfb6986f251226a8f5f74f7537807c01d2",
  "objective_mode": "cheapest",
  "time_budget_s": 45,
  "provenance": {
    "data_status": "synthetic",
    "approval_status": "EXAMPLE_ONLY_NOT_APPROVED",
    "scenario_id": "ILLUSTRATIVE_NOT_APPROVED",
    "decision_id": "EXAMPLE_ONLY_NOT_A_REAL_DECISION",
    "input_snapshot_sha256": "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
    "source_lock_sha256": "cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc",
    "precheck_evidence_sha256": "dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd"
  },
  "f5_input": {
    "contract_version": "f5-offline.1",
    "scenario_id": "ILLUSTRATIVE_NOT_APPROVED",
    "data_status": "synthetic",
    "generation_method": "Contract example only; not a research run.",
    "seed": 1,
    "model": {
      "status": "synthetic",
      "reason": "Illustrative HTTP contract example only.",
      "industrial_parks": ["PARK_EXAMPLE"],
      "icd": "ICD_EXAMPLE",
      "terminal": "TERMINAL_EXAMPLE",
      "beta_bps": 1000,
      "max_chartered_trips": 0,
      "emission_cap_kgco2e": 1000,
      "shipments": [
        {
          "id": "SHIPMENT_EXTERNAL_001",
          "park": "PARK_EXAMPLE",
          "terminal": "TERMINAL_EXAMPLE",
          "n20": 1,
          "n40": 0,
          "ready_at": "2026-11-23T00:00:00Z",
          "cutoff_at": "2026-11-26T05:00:00Z",
          "truck_vnd_per_container": 5850000,
          "penalty_vnd_per_container": 1500000,
          "truck_kgco2e": 120
        }
      ],
      "trips": [
        {
          "id": "TRIP_EXTERNAL_001",
          "icd": "ICD_EXAMPLE",
          "terminal": "TERMINAL_EXAMPLE",
          "departure_at": "2026-11-24T08:00:00Z",
          "arrival_at": "2026-11-24T16:00:00Z",
          "capacity_teu": 48,
          "fixed_vnd": 0,
          "chartered": false
        }
      ],
      "pairs": [
        {
          "shipment": "SHIPMENT_EXTERNAL_001",
          "trip": "TRIP_EXTERNAL_001",
          "multimodal_vnd_per_container": 2500000,
          "p_bps": 1000,
          "drayage_h": 4,
          "terminal_buffer_h": 2,
          "kgco2e": 60
        }
      ],
      "locks": []
    },
    "road_costs": [
      {
        "shipment": "SHIPMENT_EXTERNAL_001",
        "basis": "VND/container",
        "components": [{"code": "ROAD_EXAMPLE", "amount_vnd": 5850000}]
      }
    ],
    "multimodal_costs": [
      {
        "shipment": "SHIPMENT_EXTERNAL_001",
        "trip": "TRIP_EXTERNAL_001",
        "basis": "VND/container",
        "components": [{"code": "MULTIMODAL_EXAMPLE", "amount_vnd": 2500000}]
      }
    ],
    "trip_costs": [
      {
        "trip": "TRIP_EXTERNAL_001",
        "basis": "VND/trip",
        "components": [{"code": "TRIP_EXAMPLE", "amount_vnd": 0}]
      }
    ]
  }
}
```

`f5_input` example follows F5 JSON shape; its synthetic values and scenario are illustrative only. `EXAMPLE_ONLY_NOT_APPROVED` intentionally makes this example **non-dispatchable**: a real request must carry a valid approval/evidence context allowed by server policy. In an actual request, the outer `provenance.scenario_id` must equal `f5_input.scenario_id`, and the boundary validation evidence must correspond to that exact frozen input. Do not treat this example as source data or approval.

## 4. Response

### 4.1 Success/terminal solve DTO baseline

HTTP `200` means the request was parsed and a terminal solver outcome was produced; it does not mean a feasible plan exists. The DTO below is the Backend v1 requirement. Python compatibility remains pending because current code has no solve response.

| Response field | Required shape |
|---|---|
| `solve_status` | `OPTIMAL`, `FEASIBLE`, `INFEASIBLE`, `TIMEOUT` |
| `termination_reason` | `OPTIMALITY_PROVEN`, `NO_FEASIBLE_SOLUTION`, `TIME_LIMIT` |
| `assignments[]` | `shipment_id`, `option` (`ROAD`/`MULTIMODAL`), `trip_id` (string for MULTIMODAL, null for ROAD), `assignment_cost_vnd`, `co2e_kg`, `miss_probability` |
| `opened_trip_costs[]` | `trip_id`, `cost_vnd`; one row for every selected trip |
| `metrics` | object `{total_cost_vnd,total_co2e_kg}` for OPTIMAL/FEASIBLE; null for INFEASIBLE/TIMEOUT |
| `diagnostics[]` | `{code,message}`; empty array allowed |

```json
{
  "contract_version": "planning-optimizer-http.v1",
  "input_schema_version": "f5-offline.1",
  "request_id": "11111111-1111-4111-8111-111111111111",
  "plan_id": "22222222-2222-4222-8222-222222222222",
  "idempotency_key": "plan-22222222-attempt-1",
  "input_sha256": "c62e66269965b8034793c764ca2047cfb6986f251226a8f5f74f7537807c01d2",
  "solver_version": "<TV1-defined-version>",
  "solve_status": "FEASIBLE",
  "termination_reason": "TIME_LIMIT",
  "assignments": [
    {
      "shipment_id": "SHIPMENT_EXTERNAL_001",
      "option": "ROAD",
      "trip_id": null,
      "assignment_cost_vnd": "5850000",
      "co2e_kg": "120",
      "miss_probability": null
    }
  ],
  "opened_trip_costs": [],
  "metrics": {
    "total_cost_vnd": "5850000",
    "total_co2e_kg": "120"
  },
  "diagnostics": []
}
```

Đây là **ví dụ hình dạng response minh họa**, không phải output solver thật, không phải kết quả BASE và không chứng minh solver đã chạy. `FEASIBLE` + `TIME_LIMIT` biểu diễn incumbent đầy đủ, đã được Backend kiểm tra, dù không đạt tối ưu trong budget. `TIMEOUT` + `TIME_LIMIT` chỉ dùng khi không có incumbent đầy đủ được contract chấp nhận; `OPTIMAL` dùng `OPTIMALITY_PROVEN`; `INFEASIBLE` dùng `NO_FEASIBLE_SOLUTION`.

Success response yêu cầu echo chính xác correlation, idempotency và input digest; `solver_version` bắt buộc. `OPTIMAL`/`FEASIBLE` bắt buộc có `assignments`, `opened_trip_costs` và `metrics` đầy đủ. `INFEASIBLE`/`TIMEOUT` bắt buộc có mảng assignments rỗng, `opened_trip_costs=[]`, `metrics=null`. `diagnostics` luôn là mảng (có thể rỗng). `assignment_cost_vnd`, `co2e_kg`, xác suất và tổng phải theo numeric grammar §5.4. Backend từ chối response sai request/hash/version, metric thiếu, ID lạ/lặp, thiếu shipment, sai mode-trip, số không parse được hoặc snapshot không khớp; không persist allocations từ response sai.

### 4.2 Infeasible và timeout response examples

Các ví dụ theo response baseline, không phải solver outputs đã quan sát.

```json
{
  "contract_version": "planning-optimizer-http.v1",
  "input_schema_version": "f5-offline.1",
  "request_id": "11111111-1111-4111-8111-111111111111",
  "plan_id": "22222222-2222-4222-8222-222222222222",
  "idempotency_key": "plan-22222222-attempt-1",
  "input_sha256": "c62e66269965b8034793c764ca2047cfb6986f251226a8f5f74f7537807c01d2",
  "solver_version": "<TV1-defined-version>",
  "solve_status": "INFEASIBLE",
  "termination_reason": "NO_FEASIBLE_SOLUTION",
  "assignments": [],
  "opened_trip_costs": [],
  "metrics": null,
  "diagnostics": []
}
```

```json
{
  "contract_version": "planning-optimizer-http.v1",
  "input_schema_version": "f5-offline.1",
  "request_id": "11111111-1111-4111-8111-111111111111",
  "plan_id": "22222222-2222-4222-8222-222222222222",
  "idempotency_key": "plan-22222222-attempt-1",
  "input_sha256": "c62e66269965b8034793c764ca2047cfb6986f251226a8f5f74f7537807c01d2",
  "solver_version": "<TV1-defined-version>",
  "solve_status": "TIMEOUT",
  "termination_reason": "TIME_LIMIT",
  "assignments": [],
  "opened_trip_costs": [],
  "metrics": null,
  "diagnostics": []
}
```

`TIMEOUT` không mang assignment một phần. Nếu F5 có incumbent hợp lệ khi dừng vì deadline, Python trả `FEASIBLE` + `TIME_LIMIT` với assignment coverage đầy đủ; Backend vẫn chạy validator độc lập. Backend không tự diễn giải assignments thiếu thành feasible.

### 4.3 Error DTO và HTTP status baseline

```json
{
  "contract_version": "planning-optimizer-http.v1",
  "request_id": "11111111-1111-4111-8111-111111111111",
  "plan_id": "22222222-2222-4222-8222-222222222222",
  "idempotency_key": "plan-22222222-attempt-1",
  "input_schema_version": "f5-offline.1",
  "input_sha256": "c62e66269965b8034793c764ca2047cfb6986f251226a8f5f74f7537807c01d2",
  "error": {
    "code": "INVALID_F5_INPUT",
    "message": "f5_input failed schema validation.",
    "retryable": false,
    "details": []
  }
}
```

| HTTP | Error code baseline | Xử lý Backend |
|---:|---|---|
| `400` | `INVALID_ENVELOPE`, `INVALID_F5_INPUT`, `UNSUPPORTED_SCHEMA_VERSION` | Không retry; đánh dấu attempt không hợp lệ/plan `failed`, giữ error snapshot đã sanitize |
| `401` / `403` | `UNAUTHENTICATED` / `FORBIDDEN` | Không retry tự động; cảnh báo cấu hình/auth |
| `422` | `UNSUPPORTED_OBJECTIVE`, `PROVENANCE_NOT_ALLOWED`, `UNSUPPORTED_F5_FEATURE` | Không retry; không persist allocation |
| `429` | `OPTIMIZER_BUSY` | Retry tối đa một lần chỉ khi `error.retryable=true` xác nhận request chưa được nhận; tôn trọng `Retry-After` |
| `500` | `SOLVER_INTERNAL_ERROR` | Không retry; sau error response hợp lệ, Backend đặt plan `failed` |
| `503` | `OPTIMIZER_UNAVAILABLE` | Retry tối đa một lần chỉ khi `error.retryable=true` xác nhận request chưa được nhận; nếu không, `failed` |
| `504` | `OPTIMIZER_DEADLINE_EXCEEDED` | Kết quả có thể chưa biết nếu connection timeout; không coi như `TIMEOUT` response nếu chưa nhận body |

`error.retryable` bắt buộc là boolean. `error.details` là mảng `{path: string|null, message: string}` đã sanitize; mảng có thể rỗng. HTTP `429/503` chỉ retry được khi `retryable=true` theo §7.2. Không trả stacktrace, DB details, secret hoặc source PII.

Solver terminal states `OPTIMAL`, `FEASIBLE`, `INFEASIBLE`, `TIMEOUT` là response `200` kèm `solve_status`, không phải HTTP transport errors. Solver/internal exception là failure envelope (`500 SOLVER_INTERNAL_ERROR`), không phải terminal assignment result. `409` không dùng trong v1: key/hash ownership là trách nhiệm Backend; Backend ngăn conflicting dispatch trước khi gửi.

## 5. Mapping kết quả sang Backend

### 5.1 Solver status → `PlanStatus`

| F5 `solve_status` | `PlanStatus` đích | Điều kiện |
|---|---|---|
| `OPTIMAL` | `succeeded` | Assignment coverage đúng, response/schema hợp lệ, Backend validation toàn bộ pass |
| `FEASIBLE` | `feasible` | Có incumbent đầy đủ, response hợp lệ và Backend validation pass; không tuyên bố tối ưu |
| `INFEASIBLE` | `infeasible` | Không persist allocations; lưu diagnostics/snapshot |
| `TIMEOUT` | `timed_out` | Không có incumbent được chấp thuận; không persist allocations |
| HTTP/service error | `running` trong bounded retry, sau đó `failed` | Retry chỉ theo §7.2; transport failure không phải `infeasible` |

`queued` → `running` là Backend lifecycle, không phải solver response. `FEASIBLE` với timeout incumbent chỉ hợp lệ khi assignment phủ đủ lô và qua toàn bộ validator; khi không có incumbent đầy đủ, dùng `TIMEOUT`. Mapping này là baseline Backend; Python phải triển khai/kiểm chứng, không phải phê duyệt chung và không sửa D1–D14.

### 5.2 Assignment và ID mapping

`option` chỉ nhận `ROAD` hoặc `MULTIMODAL`:

| Optimizer option | Prisma `AssignmentMode` | `bargeTripId` |
|---|---|---|
| `ROAD` | `truck` | `null` |
| `MULTIMODAL` | `barge` | Bắt buộc là trip external ID thuộc đúng input snapshot; Backend chuyển qua UUID binding |

Backend baseline chọn `ROAD = truck` và `MULTIMODAL = barge`; Prisma enum và check constraint tương thích. Python phải xác minh/triển khai ý nghĩa option tương ứng; không suy ra mode từ tên trip hoặc tuyến.

Optimizer chỉ nhận F5 external IDs. Backend giữ immutable binding `external_id ↔ database_uuid` trong snapshot (mapper hiện trả bindings tường minh); response external IDs resolve chỉ qua binding này, không parse/đoán UUID từ chuỗi. Reject ID không có binding, shipment/trip ngoài input, duplicate assignment, thiếu assignment, trip ở ROAD, thiếu trip ở MULTIMODAL, hoặc shipment được chia thành nhiều assignment.

### 5.3 Objective modes

Prisma enum có `cheapest`, `balanced`, `green`, nhưng schema `f5-offline.1` không có `objective_mode`; mapper hiện chỉ nhận `cheapest`. HTTP v1 chỉ nhận `cheapest`; Backend trả `422 UNSUPPORTED_OBJECTIVE` cho `balanced`/`green`. Cheapest được định nghĩa theo công thức chi phí kỳ vọng của mô hình dự án: road variable cost + multimodal variable cost và penalty risk + fixed cost một lần cho mỗi trip được dùng, subject to input constraints. Python phải xác nhận chính solver F5 thực hiện công thức này; nếu khác, không dispatch/không nhận output cho tới khi có verification. Không giả định `beta_bps` hoặc `emission_cap_kgco2e` tự biểu diễn balanced/green objective. Mode khác cần contract version sau, không thêm field ngầm vào v1.

### 5.4 Cost, fixed trip cost, emissions và risk

Các metric response dưới đây là field bắt buộc của Backend v1, không phải field hiện có trong Python. Đây là phần phải được implement/kiểm chứng trước khi coi endpoint tương thích:

- `assignment_cost_vnd`: exact variable cost cho nguyên shipment, không gồm fixed trip cost. Baseline formula `ROAD = containerCount × truck_vnd_per_container`; `MULTIMODAL = containerCount × (multimodal_vnd_per_container + penalty_vnd_per_container × p_bps / 10000)`. Dùng rational chính xác khi phần penalty tạo phân số.
- `opened_trip_costs[]`: đúng một record cho mỗi trip được chọn, gồm external `trip_id` và exact `cost_vnd` lấy từ tổng `trip_costs` tương ứng. Ghi fixed cost đúng một lần, kể cả amount bằng zero; không nhân theo shipment.
- `metrics.total_cost_vnd`: bắt buộc cho `OPTIMAL`/`FEASIBLE`, bằng chính xác tổng `assignment_cost_vnd` cộng `opened_trip_costs.cost_vnd`. Không có field `objective_value` riêng trong v1; không tính penalty lần hai.
- `assignment.co2e_kg`: bắt buộc cho từng shipment; `ROAD` bằng `truck_kgco2e`, `MULTIMODAL` bằng pair `kgco2e`. `metrics.total_co2e_kg` bắt buộc và bằng tổng các assignment emissions. Không suy emission từ distance/cost.
- `assignment.miss_probability`: bắt buộc dạng exact decimal cho `MULTIMODAL`, bằng `p_bps / 10000`; `ROAD` bắt buộc `null` (không áp dụng). Backend đối chiếu các giá trị này với input đã snapshot.

`PhanBo.costVnd` là `Decimal(18,0)`; fixed trip costs không gán cho row `PhanBo`. Lưu từng fixed trip amount trong `outputSnapshot.opened_trip_costs`. Lưu `PhanBo.costVnd`/`KeHoach.totalCostVnd` chỉ khi exact value nguyên và fit Decimal(18,0); rational không nguyên được giữ nguyên trong JSON snapshot, cột typed tương ứng là `null`. `PhanBo.co2eKg`/`KeHoach.totalCo2eKg` chỉ ghi khi khớp scale/range Decimal(18,3); probability chỉ ghi khi khớp Decimal(5,4). Planning Read API hiện serialize Decimal thành string và null thành JSON `null`; không làm tròn để lấp typed fields. Output status vẫn phải valid; metric không biểu diễn được không được thay thế bằng số suy đoán.

Tiền có thể không nguyên/rational trong solver. Gửi dưới dạng chuỗi canonical có quy ước rõ (`integer` hoặc `numerator/denominator`); Backend parse bằng số nguyên lớn, không qua JS float. Chỉ ghi DECIMAL scale 0 nếu mẫu số chia hết tử số và miền DB cho phép. CO₂e lưu scale tối đa 3, xác suất/risk scale tối đa 4; không làm tròn. Giá trị không biểu diễn được được giữ nguyên trong snapshot; không âm thầm đổi solver result hoặc dùng tolerance chưa được duyệt.

Input numeric projection cũng phải exact: `beta_bps = riskBeta × 10000` chỉ khi tích là nguyên `0..10000`; `seed` là nguyên `0..2147483647`; `max_chartered_trips` là số nguyên không âm. `f5-offline.1` nhận `emission_cap_kgco2e` dạng integer kg, trong khi DB `emissionLimitKg` có scale 3; chỉ chuyển khi giá trị kg là nguyên chính xác và an toàn cho JSON integer. Nếu `emissionLimitKg` là null/phân số kg, hoặc `maxCharteredTrips` null, Backend từ chối mapping cho tới khi có constraint biểu diễn tường minh; không tự điền cap, dùng zero, làm tròn hoặc bỏ giới hạn. Backend tạo/chọn seed tường minh trước snapshot, lưu trong `KeHoach.randomSeed` và từ chối seed ngoài miền F5.

## 6. Input validation và provenance

Trước khi gọi Optimizer, Backend phải:

1. Tạo canonical input snapshot và external ID ↔ UUID bindings từ các record đã chọn; không nhận cost, assignment, provenance label hoặc solver output từ client public.
2. Dựng đúng `f5-offline.1` qua F5 Input Mapper; schema strict, version chính xác, không field dư.
3. Gọi F5 Input Boundary Validator với approval/source lineage/precheck evidence khớp scenario và đúng input snapshot: UUID bindings; source lock/source bindings/scenario bindings; road-time, gross, trip-weight, ICD loading/cutoff checks; đủ pair/cost matrix.
4. Fail closed nếu thiếu/không khớp lineage, evidence, pair, cost, binding hoặc precheck. Không sửa, điền 0, chế cost/probability/emissions/time hay suy provenance.
5. Giữ rõ `APPROVED_RESEARCH_ONLY`: gate nghiên cứu synthetic cụ thể; không phải production approval, không phải phê duyệt endpoint/HTTP v1. Hiện F5 schema chỉ cho `data_status=synthetic`; production records không được relabel thành synthetic.

BASE fixture được đóng dấu cho đúng scenario/input và solver chưa chạy. Approval/validation của fixture không được tái dùng cho input khác; nếu snapshot thay đổi, lineage/precheck phải tương ứng và approval scope phải bao phủ scenario đó. Optimizer không được tự coi HTTP `provenance` digest là bằng chứng source đã được kiểm chứng; Backend là bên giữ đầy đủ evidence và audit snapshot.

Known unsupported/fail-closed cases: production/real/estimated khi F5 schema không hỗ trợ; balanced/green; mixed-size shipment khi một hệ số per-container không xác định được; route/fee ambiguity; thiếu cost components/precheck; giá hoặc decimal cần rounding; response không phủ nguyên lô chính xác.

Với `OPTIMAL`/`FEASIBLE`, thiếu assignment, total cost, total CO₂e, probability cho `MULTIMODAL` hoặc opened-trip record là invalid response: Backend từ chối toàn bộ result, không persist allocation và không tự tính metric thay Python. Lưu response đã sanitize cùng diagnostic trong `outputSnapshot`, chuyển plan sang `failed`. Validator có thể tính lại để đối soát nhưng không dùng kết quả đó để bù field thiếu. `INFEASIBLE`/`TIMEOUT` hợp lệ chỉ với assignments rỗng và metrics `null`.

## 7. Timeout, retries, correlation và idempotency

### 7.1 Execution model và timeout

Baseline chọn nội bộ `/solve` chạy request-response đồng bộ trong worker; public Planning POST (nếu sau này được duyệt) vẫn có thể `202` và worker xử lý bất đồng bộ. Đây là hai boundary khác nhau: client không chờ solver, worker có thể chờ internal HTTP trong giới hạn timeout. Không giữ PostgreSQL transaction mở qua HTTP/solve.

D13 trong decision log giữ trạng thái proposal và nội dung nguyên vẹn; Backend baseline riêng chọn `time_budget_s` mặc định 45 giây, tối đa 60 giây; deadline HTTP là `time_budget_s × 1000 + 15000 ms` (60 giây mặc định/75 giây tối đa). Health check timeout 3000 ms theo proposal hiện tại. Không diễn giải client-side HTTP timeout thành solver `TIMEOUT`; đó là kết quả không rõ nếu connection bị ngắt.

### 7.2 Retry/idempotency

- Backend retry tối đa một lần, chỉ với `429`/`503` có error `retryable=true` cam kết request chưa được nhận/chưa bắt đầu; giữ nguyên key/hash/seed, tạo `request_id` mới, tôn trọng `Retry-After` và retry trong cùng budget/lease. Nếu chưa thể khẳng định “not accepted”, không retry.
- Không retry `400`, `401`, `403`, `422` hoặc `500`.
- Sau `504`, client timeout, connection reset hoặc response hỏng, Backend không biết solve đã chạy chưa: không retry, không đổi seed/input; ghi attempt ambiguous/`failed`, lưu diagnostic và yêu cầu tạo plan mới sau reconcile vận hành.
- Optimizer stateless với DB; cùng request có thể bị tính lại. Backend chặn duplicate persistence bằng conditional state transition và transaction. Không hứa exactly-once execution.

`request_id` định danh transmission; `plan_id` resource Backend; `idempotency_key` định danh logical solve; `input_sha256` ngăn reuse key với payload khác. Log hai bên phải che token và không log PII/secret. Echo đủ fields trong cả success/error để backend reconcile.

## 8. Authentication, network và compatibility

### 8.1 Security boundary

Baseline yêu cầu private service network, chỉ Backend workload được gọi Optimizer, không public port tới frontend/client và mTLS hai chiều trong môi trường triển khai. Local development chỉ được dùng loopback với synthetic test data. CORS không phải kiểm soát service-to-service.

Python hiện chỉ có health endpoint; chưa có solve endpoint hoặc mTLS interoperability để kiểm chứng. Backend adapter TV5 mock-first đã được triển khai, cần `OPTIMIZER_URL`, `OPTIMIZER_CLIENT_CERT_FILE`, `OPTIMIZER_CLIENT_KEY_FILE`, `OPTIMIZER_CA_FILE` cho HTTPS mTLS; health client vẫn dùng `OPTIMIZER_TIMEOUT_MS`. Thiếu mTLS path trong HTTPS mode là lỗi cấu hình, không fallback unauthenticated. Solve HTTP deadline được tính từ `time_budget_s + 15s`, không dùng nhầm health timeout. Không xem health `{"status":"ok"}` là chứng minh HTTP contract/schema compatibility. Capabilities endpoint không bắt buộc v1; request/response phải echo đúng version pair.

**Ghi chú adapter TV5 mock-first:** Backend dùng Node HTTPS với `OPTIMIZER_CLIENT_CERT_FILE`, `OPTIMIZER_CLIENT_KEY_FILE`, `OPTIMIZER_CA_FILE` và xác minh chứng thư máy chủ mặc định; thiếu một trong ba file là lỗi cấu hình, không downgrade. HTTP chỉ được phép tới loopback khi `OPTIMIZER_ALLOW_INSECURE_LOOPBACK=true`; biến này chỉ dành cho local synthetic development và bị từ chối khi `NODE_ENV=production`. `.env.example` bật cờ này cho môi trường local. Deployment phải đặt cờ `false`, dùng private routing/network policy tới Optimizer và cung cấp mTLS material qua secret mount. Adapter chưa được kiểm chứng handshake/certificate rotation hay kết nối private-network thực tế; các bước đó vẫn là production gate. JCS dùng dependency Backend `canonicalize` (RFC 8785), không dùng serializer tự viết.

### 8.2 Compatibility/version policy

- HTTP contract version độc lập F5 schema version; yêu cầu exact supported pair.
- `planning-optimizer-http.v1` giữ strict request/response fields và enum; reject unknown field/status. Thêm/bỏ field hoặc đổi meaning/status/error/idempotency → v2.
- `f5-offline.1` đổi theo JSON Schema artifact riêng. Backend gửi schema version rõ; không được silently coerce/upgrade. Mỗi deploy hỗ trợ một tập cặp version được công bố.
- Thêm field tùy chọn backward-compatible chỉ sau khi cả NestJS/Python xử lý rõ; không biến optional thành required trong v1.
- Khi phiên bản không giao nhau, fail closed trước khi solve, trả `UNSUPPORTED_SCHEMA_VERSION` hoặc đánh dấu capability incompatible.

## 9. Trách nhiệm và vận hành

| NestJS Backend | Python F5 Optimizer |
|---|---|
| Chọn dữ liệu, provenance, IDs và mapping từ DB; giữ UUID↔external-ID bindings | Validate HTTP envelope, version, F5 schema và miền solver đã thống nhất |
| Boundary validation và solver-external prechecks trước dispatch | Solve đúng input, seed, objective/limits đã nhận; không tự lấy DB/source |
| Ghi input snapshot/hash trước khi gọi; gửi request correlation/idempotency | Echo correlation/hash/version; trả solver status, assignment/cost/emission/risk theo response đã duyệt |
| Kiểm tra response độc lập, resolve external IDs, enforce whole-shipment, FK/capacity/coverage và numeric precision | Không persist DB, không gọi public API; không đổi/rewrite input ngoài policy |
| Atomic persist terminal status, output snapshot và toàn bộ allocations hợp lệ | Trả diagnostics có cấu trúc, không trả stacktrace/secret |

### 9.1 Transaction/jobs

Không mở transaction trong lúc chờ Python. Baseline lifecycle proposal: transaction ngắn accept tạo `KeHoach(queued)` + canonical immutable snapshot; worker claim/đánh dấu `running`; HTTP solve ngoài transaction; Backend validate; transaction finalization compare-and-set ghi output snapshot, mọi allocations và terminal status nguyên tử.

Schema hiện không có idempotency key/hash riêng, request correlation, attempt count, lease owner/expiry hoặc worker dispatch metadata. `inputSnapshot`/`outputSnapshot` có thể giữ request/response audit nhưng không tự cung cấp claim/lease recovery. Durable recovery cần additive migration hoặc job infrastructure được nhóm phê duyệt. AGENTS.md cấm broker/microservice/Kubernetes; phương án tối thiểu là PostgreSQL `queued` plans + worker polling/claim + migration lease/attempt metadata. Đây là blocker/proposal cho lifecycle integration, không nằm trong contract-only task. Không coi in-memory queue là durable.

Nếu Optimizer không sẵn sàng, Backend không tạo assignments giả. Trước khi public `202`, lỗi ghi queued work trả đồng bộ; sau khi đã queued, worker áp đúng retry policy §7.2 rồi ghi `failed` cho outage terminal/ambiguous. Planning Read API tiếp tục trả trạng thái và snapshot theo DTO hiện hành; không biến outage thành `infeasible`.

## 10. Decision register — Backend baseline

Cả 11 quyết định dưới đây có trạng thái `ACCEPTED_BY_TV5`. Mỗi quyết định là baseline do Backend sở hữu; tương thích với Optimizer giữ `PENDING_INTEGRATION_VERIFICATION`. Không quyết định nào được ghi là TV1 đã duyệt.

### 10.1 Endpoint và versioning — `ACCEPTED_BY_TV5`

- **Chọn:** `POST /internal/v1/f5/solve`, `planning-optimizer-http.v1`, nested input `f5-offline.1`.
- **Lý do/tương thích:** version transport tách khỏi schema strict; route chưa tồn tại, `/health` giữ nguyên.
- **Backend enforce:** URL/config, exact version pair, fail closed mismatch.
- **Python verify:** implement route và echo contract/schema versions trong response. **Compatibility:** `PENDING_INTEGRATION_VERIFICATION`.

### 10.2 Request wrapper, hash và provenance ref — `ACCEPTED_BY_TV5`

- **Chọn:** wrapper có correlation, plan/key, digest, objective, budget, provenance ref và `f5_input` nguyên dạng. `input_sha256` là SHA-256 trên RFC 8785 JCS UTF-8 bytes của riêng `f5_input`.
- **Lý do/tương thích:** metadata không lọt vào F5 schema `additionalProperties=false`; Python không cần truy cập source/DB.
- **Backend enforce:** tạo hash/key và snapshot, kiểm version/scenario/provenance, không nhận provenance client public.
- **Python verify:** parse wrapper, tự tính lại JCS hash, kiểm consistency; không coi digest là source evidence. **Compatibility:** `PENDING_INTEGRATION_VERIFICATION`.

### 10.3 Objective — `ACCEPTED_BY_TV5`

- **Chọn:** chỉ `cheapest`; định nghĩa là tổng variable road + variable multimodal/risk penalty + fixed trip cost một lần cho từng trip dùng, subject to input constraints. `balanced`/`green` → `422 UNSUPPORTED_OBJECTIVE`.
- **Lý do/tương thích:** mapper chỉ nhận `cheapest`; `f5-offline.1` không có objective field; DB enum không chứng minh solver support.
- **Backend enforce:** reject mode khác và reconcile cost formula.
- **Python verify:** kiểm công thức/risk/beta/caps thực hiện của solver bằng test vector. Solver hiện stub nên chưa có verification. **Compatibility:** `PENDING_INTEGRATION_VERIFICATION`.

### 10.4 Mode và whole shipment — `ACCEPTED_BY_TV5`

- **Chọn:** `ROAD → truck`, `MULTIMODAL → barge`; chính xác một assignment nguyên lô mỗi shipment.
- **Lý do/tương thích:** Prisma enums/checks và `PhanBo` unique `(planId, shipmentId)` phù hợp; partial/split shipment không biểu diễn được và bị từ chối.
- **Backend enforce:** map qua binding external ID↔UUID; coverage, uniqueness, mode/trip, FK, capacity/precheck.
- **Python verify:** option meaning và guarantees về coverage; infeasible/timeout không trả partial assignments. **Compatibility:** `PENDING_INTEGRATION_VERIFICATION`.

### 10.5 Response fields — `ACCEPTED_BY_TV5`

- **Chọn:** response §4 là bắt buộc: echoed correlation/version/hash, `solver_version`, `solve_status`, complete assignments, `opened_trip_costs`, metrics, diagnostics. `objective_value` không thuộc v1.
- **Lý do/tương thích:** cần cho audit/Read API; Python hiện chưa có response DTO. Đây là requirement mới, không phải giả định fields đã tồn tại.
- **Backend enforce:** strict schema/echo/coverage/metric validation; thiếu field ở success → reject cả kết quả, không allocations, `failed` + sanitized diagnostic snapshot.
- **Python verify:** implement/confirm exact response schema; không bỏ metric bắt buộc. **Compatibility:** `PENDING_INTEGRATION_VERIFICATION`.

### 10.6 Costs, fixed trip costs, CO₂e, risk, precision — `ACCEPTED_BY_TV5`

- **Chọn:** assignment cost exclude fixed; `opened_trip_costs` ghi đúng một lần cho trip dùng; total = tổng assignments + opened trips. ROAD CO₂e lấy `truck_kgco2e`; MULTIMODAL lấy pair `kgco2e`; barge probability lấy `p_bps/10000`, ROAD probability `null`.
- **Lý do/tương thích:** không có fixed-cost attribution rule trên `PhanBo`; schema input đã tách units và emissions.
- **Backend enforce:** đối chiếu exact input coefficients và công thức §5.4; không chia fixed cost; không làm tròn. Decimal values vượt scale/range giữ snapshot, typed field null; metric bắt buộc thiếu/sai thì reject result. Planning Read API vẫn trả Decimal string/null.
- **Python verify:** trả decomposition/metrics exact và complete; fixed trip once; không bịa metric. **Compatibility:** `PENDING_INTEGRATION_VERIFICATION`.

Numeric grammar baseline: VND là chuỗi số nguyên không âm hoặc rational rút gọn `numerator/denominator`, mẫu số dương, không exponent/binary float. CO₂e là decimal string tối đa 3 chữ số thập phân; probability tối đa 4 trong `[0,1]`. `KeHoach.totalCostVnd`/`PhanBo.costVnd` chỉ ghi nếu exact integer fits `Decimal(18,0)`; CO₂e chỉ ghi nếu exact và fits `Decimal(18,3)`; probability fits `Decimal(5,4)`. Không có rounding hoặc `objective_value` riêng.

### 10.7 Status/error mapping — `ACCEPTED_BY_TV5`

- **Chọn:** `OPTIMAL→succeeded`, `FEASIBLE→feasible`, `INFEASIBLE→infeasible`, `TIMEOUT` không có incumbent đầy đủ → `timed_out`; invalid response/transport terminal → `failed`. `FEASIBLE` sau time limit chỉ hợp lệ khi incumbent phủ đủ shipment và qua validator.
- **Lý do/tương thích:** dùng đúng Prisma `PlanStatus`; không cần enum/migration mới.
- **Backend enforce:** terminal mapping; không gán outage thành infeasible; không allocations khi infeasible/timeout.
- **Python verify:** status enum, HTTP-vs-solver error, timeout incumbent semantics. **Compatibility:** `PENDING_INTEGRATION_VERIFICATION`.

### 10.8 Timeout/retry — `ACCEPTED_BY_TV5`

- **Chọn:** `time_budget_s` mặc định 45, max 60; HTTP deadline = budget + 15s. Tối đa một retry chỉ với `429`/`503 retryable=true` xác nhận request chưa được nhận/chạy; cùng key/hash/seed, request ID mới. Không retry `400/401/403/422/500`; không retry `504`, client timeout, reset hoặc response hỏng.
- **Lý do/tương thích:** bounded compute theo D13 proposal nhưng không sửa trạng thái D13; tránh chạy lại mơ hồ.
- **Backend enforce:** timeout/budget/retry cap; ambiguous attempt → failed + diagnostic, không đổi input/seed.
- **Python verify:** `retryable=true` chỉ trước admission; solver timeout trả `200 TIMEOUT` nếu response đến trong deadline. **Compatibility:** `PENDING_INTEGRATION_VERIFICATION`.

### 10.9 Correlation/idempotency — `ACCEPTED_BY_TV5`

- **Chọn:** `plan_id` ổn định; Backend tạo `idempotency_key` cho logical attempt; UUID `request_id` mới mỗi transmission; hash bind tới input.
- **Lý do/tương thích:** Python stateless/không DB; compute có thể lặp, persistence không được lặp; không hứa exactly-once execution.
- **Backend enforce:** bind key/hash trong snapshot/attempt, reject mismatch trước dispatch, conditional finalize một lần trong transaction.
- **Python verify:** echo correlation nguyên vẹn, stateless, không ghi DB. **Compatibility:** `PENDING_INTEGRATION_VERIFICATION`.

### 10.10 Provenance/auth/network — `ACCEPTED_BY_TV5`

- **Chọn:** chỉ research-approved `synthetic`; `APPROVED_RESEARCH_ONLY` không cho phép production, HTTP hay endpoint. Private network + mTLS hai chiều; local loopback chỉ synthetic tests.
- **Lý do/tương thích:** F5 schema hardcodes `synthetic`; validator hiện cần approval, lineage và prechecks; health client chưa có auth.
- **Backend enforce:** mapper + boundary validator/evidence trước dispatch; deployed config thiếu TLS là lỗi, không fallback unauthenticated.
- **Python verify:** enforce mTLS/schema/status gate; không dùng digest làm source proof, không truy DB. **Compatibility:** `PENDING_INTEGRATION_VERIFICATION`.

### 10.11 Worker/persistence boundary — `ACCEPTED_BY_TV5`

- **Chọn:** internal HTTP đồng bộ được gọi từ Backend worker; public API tương lai có thể async. Accept/claim/finalize là transaction ngắn, solve ngoài transaction. Ưu tiên PostgreSQL polling/claim worker; cần additive lease/attempt migration trước durable lifecycle.
- **Lý do/tương thích:** Prisma hiện thiếu lease/attempt/correlation fields; không thêm broker/microservice/Kubernetes theo AGENTS.
- **Backend enforce:** adapter không DB write; lifecycle chỉ enable sau atomic claim/finalize tests.
- **Python verify:** request-response đồng bộ, không tạo job ngầm, không persist, xử lý deadline/health. **Compatibility:** `PENDING_INTEGRATION_VERIFICATION`.

## 11. Compatibility assumptions và D1–D14

- `f5-offline.1` là input schema duy nhất; mapper/validator hiện có hỗ trợ synthetic research và `cheapest`.
- Python hiện chỉ có `GET /health`; `milp.py::solve_plan()` là stub. Route, response, error, auth, status và metrics trong tài liệu là baseline mới, chưa được kiểm chứng tương thích.
- Prisma và Planning Read API không đổi: status/mode enums hiện hữu, snapshot JSON, Decimal string/null, một allocation cho mỗi shipment.
- D1–D14 giữ nguyên status/owner. D1–D3 trong decision log thuộc F4; D8 synthetic, D9 numeric, D10 version, D13 timeout/async không bị tài liệu này sửa hoặc nâng trạng thái. Baseline này không biểu thị TV1/TV2/TV4 đồng ý.
- BASE signoff chỉ thuộc scenario nghiên cứu synthetic cụ thể; không phê duyệt HTTP hoặc production. `logistics_ready=false`, `milp_executed=false`.

## 12. Integration acceptance gates

Không qua gate thì chỉ được phát triển adapter/mock; không tuyên bố Python compatibility hoặc production readiness.

### Gate 1 — Mock HTTP conformance

- Kiểm request DTO, RFC 8785 hash, exact version pair, mTLS configuration boundary và request ID echo.
- Mock `OPTIMAL`, `FEASIBLE`, `INFEASIBLE`, `TIMEOUT`; HTTP 400/401/403/422/429/500/503/504; timeout/reset; missing fields/metrics; wrong hash/version; duplicate/unknown/missing shipment/trip; numeric boundaries.
- Assert status/error mapping, retry cap, no rounding, no partial allocation, sanitized snapshots, conditional single finalization.
- Mock values chỉ là test fixtures, không được ghi nhận là solver outputs thật.

### Gate 2 — Supported F5 offline inputs

- Pinned BASE input pass JSON Schema + boundary validator với approval/source lock/bindings/prechecks; hash khớp `f5_input.sha256`.
- Negative coverage: extra/missing fields, wrong version, provenance mismatch, UUID binding, pair/cost gaps, mixed-size, invalid beta/seed/emission, rational amounts và missing prechecks.
- Test này không chạy MILP và không chứng minh logistics readiness. Python phải chứng minh accept/reject tương ứng trước integration signoff.

### Gate 3 — Python endpoint implementation

- TV1 implement route/DTO/error/status, mTLS, schema validation, `cheapest` formula, exact metrics/IDs và no-DB behavior theo baseline.
- Python tests chứng minh whole-shipment, exact cost/risk/emission, fixed trip cost once, infeasible/timeout/error semantics.
- Ghi solver/build version. `/health` một mình không đạt gate. Hiện trạng gate: **NOT READY**.

### Gate 4 — Real HTTP interoperability

- Backend thật ↔ Python thật trong private network/mTLS; xác nhận request/response versions, JCS digest/correlation, solver version, auth fail, timeout/error behavior.
- Đối soát output bằng test vectors review; không dùng BASE approval làm solver output. Lưu test evidence/version/log correlation; kiểm tra log không có secret/PII.
- Gate này chứng minh interoperability test, không production approval.

### Gate 5 — Persistence/lifecycle integration

- Trước public async accept: duyệt durable worker mechanism và migration metadata lease/attempt/correlation/idempotency hoặc giải pháp bền vững tương đương.
- Test transaction ngắn accept snapshot, conditional claim, HTTP ngoài transaction, result validation, atomic output+allocations+terminal state.
- Test restart, duplicate response, stale worker, ambiguous timeout, retry exhaustion, rollback và Read API decimal/null/status behavior.
- Không đạt gate này thì không đưa public Planning POST vào production.

## 13. Implementation sequencing

1. **Backend mock-first adapter PR — READY TO START:** DTO/client, JCS hash, TLS/config boundary, response validation, status/error mapping, mock tests. Không tạo public Planning POST và không giả lập Python endpoint đã tồn tại.
2. **Python implementation PR (TV1):** implement route, response solver fields, objective/status semantics, input/domain validation, mTLS và Python tests.
3. **Interoperability PR:** chạy real HTTP/mTLS tests; giải quyết mọi mismatch trước khi enable worker.
4. **Lifecycle/persistence PR:** sau khi migration/job semantics được review; worker, claim/recovery, atomic finalize và PostgreSQL tests.
5. **Production enablement:** yêu cầu provenance/data policy ngoài synthetic và phê duyệt owner tương ứng; không suy từ contract baseline hoặc BASE approval.

## 14. Breaking-change policy

- Breaking HTTP envelope/header/auth/correlation/idempotency/status/error/response semantics/numeric grammar → `planning-optimizer-http.v2` và path `/internal/v2/...`; triển khai overlap/deprecation window được ghi rõ trước rollout.
- Breaking F5 schema → schema version mới, JSON Schema artifact + mapper/validator cập nhật; không tự đổi HTTP contract version hoặc nâng payload ngầm.
- Vì v1 strict, mọi thay đổi field request/response cần v2; không dựa vào consumer bỏ qua field lạ.
- Backend pin supported `(contract_version, input_schema_version)` pair; unknown field/status/version fail closed.
- Thay đổi D1–D14 do đúng owner cập nhật decision log, không suy từ baseline này.

## 15. Baseline status và repository evidence

Baseline đã được Backend chốt; sẵn sàng review nhóm và mock-first adapter development. Python compatibility là `PENDING_INTEGRATION_VERIFICATION`; real HTTP, durable persistence và production integration hiện **NOT READY**. Tài liệu không claim TV1 approval/implementation.

- `AGENTS.md` — owner/architecture, Python internal-only, infrastructure constraints.
- `docs/api/optimizer-contract.md`, `docs/api/optimizer-contract-decisions.md` — draft v0.1/D1–D14; trạng thái/owner không đổi.
- `docs/api/planning-write-api-v1.md`, `docs/api/planning-read-api-v1.md` — lifecycle, snapshot và Decimal/null API behavior.
- `apps/backend/src/plans/f5-input-mapper.ts`, `f5-input-boundary.ts` — current mapper/validator.
- `apps/backend/src/integrations/python-health.client.ts`, `services/optimizer/src/bargelink_optimizer/app.py`, `milp.py`, `services/optimizer/README.md` — health-only; solver stub.
- `apps/backend/prisma/schema.prisma` — current enums/status/typed persistence.
- `data/research/data-contract-v1-2026-11-24/f5-input.schema.json` — `f5-offline.1`.
- `data/research/research-dataset-v1-2026-11-24/runs/base-control-approved-v1-2026-11-24/decision.json`, `f5_input.json`, `f5_input.sha256` — pinned BASE; `milp_executed=false`.
