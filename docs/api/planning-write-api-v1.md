# Planning Write API v1

**Trạng thái: PROPOSED — TV5 Design Draft**
**Phạm vi:** thiết kế contract để nhóm review; chưa phải contract được phê duyệt và chưa mô tả API đã triển khai.

Tài liệu này đề xuất phần ghi cho Planning v1 dựa trên schema và API đọc hiện có. Nội dung ghi **PROPOSED** cần TV1/Technical Lead xác nhận trước khi triển khai. Tài liệu không thay thế hoặc tự cập nhật quyết định chính thức trong `docs/api/optimizer-contract-decisions.md`.

## 1. Phạm vi và ngoài phạm vi

Đề xuất bổ sung khả năng tạo một lần chạy kế hoạch, theo dõi lifecycle và đọc kết quả qua API hiện có. Backend NestJS sở hữu public API, lựa chọn dữ liệu, snapshot, kiểm tra kết quả và ghi PostgreSQL. Python Optimizer chỉ nhận input và trả kết quả; không kết nối hoặc ghi trực tiếp vào PostgreSQL.

Phạm vi không gồm chỉnh sửa phân bổ thủ công, sửa/xóa snapshot, xuất Excel, F4 break-even, xác thực/ủy quyền (hiện chưa có auth contract), hoặc chạy solver đồng bộ trong request HTTP. Không tạo kết quả giả nếu Optimizer không sẵn sàng.

## 2. Căn cứ hiện có và giả định thiết kế

- Prisma `PlanStatus` hiện có `queued`, `running`, `succeeded`, `feasible`, `infeasible`, `timed_out`, `failed`; enum không tự định nghĩa chuyển trạng thái.
- `KeHoach` lưu `objectiveMode`, `riskBeta`, `emissionLimitKg`, cửa sổ thời gian, seed, solver version, `inputSnapshot`, `outputSnapshot`, tổng chi phí VND và tổng CO₂e. `inputSnapshot` bắt buộc, `outputSnapshot` và các tổng có thể null.
- `PhanBo` lưu một dòng cho mỗi cặp `(planId, shipmentId)` theo unique constraint; có `AssignmentMode` `truck`/`barge`, trip nullable, cost nullable, CO₂e và miss probability. CHECK hiện có yêu cầu trip cho mode `barge`, không có trip cho `truck`.
- `LoHang` lưu số container nguyên `containers20ft`, `containers40ft`; TEU suy ra là `containers20ft + 2 × containers40ft`. Không có cột TEU trùng lặp.
- `BieuPhi.amountVnd` là `Decimal(18,0)`, trong khi fee basis có `per_teu`; không được giả định trực tiếp rằng mọi phí tương ứng với định dạng đầu ra của solver.
- API đọc hiện có là `GET /api/v1/plans`, `GET /api/v1/plans/:id` và `GET /api/v1/plans/:id/allocations`. Response serialize Decimal/BigInt thành chuỗi, ngày giờ thành ISO UTC. Contract nằm tại `docs/api/planning-read-api-v1.md`.
- `docs/model/f5-offline-spec.md` và mã Python offline là bài tập solver với synthetic data, không phải HTTP API đã được duyệt. Fixture dùng các khái niệm như `ROAD`/`MULTIMODAL`, `shipment_id`, `trip_id`, `f5-offline.1` và chi phí rational; không được coi đây là contract production.

Đây là căn cứ repository tại thời điểm viết draft. D1–D14 trong decision log là các mục review; các mục liên quan F5 chưa được xem là đã phê duyệt chỉ vì xuất hiện trong tài liệu. Đặc biệt D1–D3 mô tả F4, không phải quyết định endpoint F5.

## 3. Kiến trúc đề xuất

### 3.1 Luồng xử lý

1. Client gửi `POST /api/v1/plans` với UUID các lô hàng/chuyến sà lan và tham số được hỗ trợ.
2. Backend xác thực DTO, kiểm tra tham chiếu, tính container/TEU, kiểm tra provenance, tuyến, lịch chuyến, sức chứa và biểu phí theo quy tắc đã chốt.
3. Trong giao dịch PostgreSQL ngắn, Backend đọc dữ liệu nguồn nhất quán, tạo plan trạng thái `queued`, lưu input snapshot và thông tin idempotency/job cần thiết.
4. Worker bền vững claim plan, chuyển `queued` sang `running`, commit giao dịch rồi gọi Optimizer ngoài transaction.
5. Backend kiểm tra response độc lập. Transaction ngắn khác ghi output snapshot, allocations hợp lệ và trạng thái cuối cùng nguyên tử; khi lỗi không để allocations dở dang.
6. Client theo dõi qua các GET hiện có.

**Durability:** HTTP `202 Accepted` tự nó không bảo đảm xử lý nền bền vững. Cần durable queue/outbox hoặc dùng hàng `ke_hoach` trạng thái `queued` làm durable work queue với worker polling, claim nguyên tử, lease và khôi phục worker. Đề xuất tối thiểu là PostgreSQL-backed queue dùng `ke_hoach`, nhưng cần bổ sung metadata lease/attempt (§9). Không giữ transaction mở trong lúc chờ solver.

### 3.2 Responsibility matrix

| Trách nhiệm | NestJS Backend (đề xuất) | Python Optimizer (đề xuất) |
|---|---|---|
| Public DTO, UUID, authorization khi auth tồn tại | Sở hữu | Không áp dụng |
| Chọn dữ liệu và provenance | Sở hữu; không nhận dữ liệu vận hành tùy ý từ client | Kiểm tra input schema và domain constraints |
| Tạo input snapshot, seed, plan lifecycle | Sở hữu | Không ghi DB |
| Tối ưu và báo feasibility/status | Không tự tính thay solver | Sở hữu |
| Kiểm tra độc lập assignments, FK, capacity, coverage | Sở hữu lớp kiểm tra trước persist | Trả validator diagnostics; không thay lớp kiểm tra Backend |
| Persist allocations/output snapshot | Sở hữu trong transaction | Không ghi PostgreSQL |
| Public response và theo dõi trạng thái | Sở hữu | Không gọi client trực tiếp |

Phân chia này là đề xuất, cần TV1/Technical Lead xác nhận trách nhiệm validator và persistence.

## 4. Public API contract đề xuất

### 4.1 Endpoints

| Method | Path | Trạng thái | Mô tả |
|---|---|---|---|
| `POST` | `/api/v1/plans` | PROPOSED | Tạo plan durable, trả `202` sau khi plan/job được ghi bền vững. |
| `GET` | `/api/v1/plans` | Đã có | Giữ nguyên contract đọc, pagination và filter `status` theo enum Prisma. |
| `GET` | `/api/v1/plans/:id` | Đã có | Giữ nguyên contract đọc plan/snapshot. |
| `GET` | `/api/v1/plans/:id/allocations` | Đã có | Giữ nguyên contract đọc phân bổ. |

Không đề xuất `DELETE`, cancel, retry hoặc endpoint cập nhật allocations trong v1. Schema không có trạng thái `cancelled`, contract hủy solver chưa có, và retry một run có thể làm mơ hồ lịch sử. Muốn chạy lại nên tạo plan mới, dùng `basedOnPlanId` làm lineage nếu được chấp thuận.

### 4.2 Request DTO (PROPOSED)

```json
{
  "shipmentIds": ["11111111-1111-4111-8111-111111111111"],
  "bargeTripIds": ["22222222-2222-4222-8222-222222222222"],
  "objectiveMode": "cheapest",
  "riskBeta": "0.2500",
  "emissionLimitKg": null,
  "maxCharteredTrips": null,
  "randomSeed": "42",
  "basedOnPlanId": null
}
```

Ví dụ chỉ minh họa synthetic, không đại diện dữ liệu logistics thực.

Validation đề xuất:

- `shipmentIds`: bắt buộc, mảng UUID không rỗng, không trùng. Giới hạn số phần tử cần benchmark và chốt; không tự áp một giới hạn nghiệp vụ.
- `bargeTripIds`: tùy chọn; rỗng/thiếu có nghĩa road-only **chỉ khi** Optimizer xác nhận semantics này. UUID phải hợp lệ và không trùng.
- `objectiveMode`: enum Prisma; v1 ban đầu chỉ cho `cheapest` theo giới hạn bài tập F5 offline, chờ TV1 xác nhận. `balanced`/`green` không được âm thầm chấp nhận khi chưa có semantics/weights.
- `riskBeta`: chuỗi decimal, miền `[0,1]`, tối đa scale 4 theo DB `Decimal(5,4)`; ý nghĩa và default cần TV1 xác nhận.
- `emissionLimitKg`: `null` hoặc chuỗi decimal không âm, tối đa scale 3 theo DB `Decimal(18,3)`. Chưa chốt `null` có nghĩa là không giới hạn hay không truyền constraint.
- `maxCharteredTrips`: tùy chọn số nguyên không âm. Ý nghĩa `null` và cách tương thích solver cần TV1 xác nhận; không tự đổi `null` thành 0.
- `randomSeed`: tùy chọn chuỗi số nguyên để tránh mất chính xác JSON/BigInt; nếu bỏ trống, Backend đề xuất sinh một lần và ghi lại snapshot. Giới hạn seed cần đối chiếu Optimizer.
- `basedOnPlanId`: tùy chọn UUID nullable; chỉ biểu thị lineage, không sao chép snapshot/assignments ngầm.
- Không nhận `dataLabel`, tariff amount, assignments, TEU, tổng chi phí hoặc solver result do client gửi. Backend lấy/tính các giá trị này từ nguồn có thẩm quyền.
- Cửa sổ thời gian đề xuất suy ra từ `min(readyAt)` và `max(cutoffAt)` của shipments được chọn. Không cho client ghi đè tới khi business contract quy định semantics.

### 4.3 Accepted response (PROPOSED)

Trả `202 Accepted` khi plan và công việc đã durable. Dùng response shape tương thích `PlanSummaryDto` hiện có; `Location` trỏ tới `/api/v1/plans/{id}`. Không phát minh `jobId` riêng nếu `planId` đã là định danh theo dõi.

```json
{
  "id": "33333333-3333-4333-8333-333333333333",
  "basedOnPlanId": null,
  "status": "queued",
  "objectiveMode": "cheapest",
  "riskBeta": "0.2500",
  "emissionLimitKg": null,
  "windowStart": "2026-01-10T00:00:00.000Z",
  "windowEnd": "2026-01-12T00:00:00.000Z",
  "randomSeed": "42",
  "solverVersion": null,
  "totalCostVnd": null,
  "totalCo2eKg": null,
  "createdAt": "2026-01-10T00:00:00.000Z",
  "updatedAt": "2026-01-10T00:00:00.000Z"
}
```

Mọi giá trị trong ví dụ là illustrative/synthetic. Decimal và BigInt serialize dạng chuỗi; DateTime dạng ISO-8601 UTC. Các GET tiếp tục theo DTO đã phát hành; thay đổi GET cần tương thích ngược.

### 4.4 Status/error mapping (PROPOSED)

Giữ envelope của `HttpExceptionFilter` (`statusCode`, `error`, `message`, `path`, `timestamp`, `code` nếu có). `code` dưới đây là tên đề xuất:

| HTTP | `code` đề xuất | Trường hợp |
|---|---|---|
| `400` | `VALIDATION_ERROR` | DTO sai, UUID sai định dạng, Decimal/seed không hợp lệ, ID lặp. |
| `404` | `SHIPMENT_NOT_FOUND`, `BARGE_TRIP_NOT_FOUND`, `PLAN_NOT_FOUND` | Tham chiếu không tồn tại. |
| `409` | `IDEMPOTENCY_CONFLICT`, `PLAN_STATE_CONFLICT`, `AMBIGUOUS_ROUTE_OR_TARIFF` | Cùng key khác payload, claim/finalization race, dữ liệu nguồn mơ hồ. |
| `422` | `UNSUPPORTED_OBJECTIVE`, `INPUT_NOT_FEASIBLE`, `PROVENANCE_NOT_ALLOWED` | Request có cấu trúc hợp lệ nhưng không được hỗ trợ. |
| `503` | `PLANNING_QUEUE_UNAVAILABLE` | Không thể ghi durable work/plan; request chưa được nhận. |

Sau khi nhận `202`, timeout hoặc lỗi solver là trạng thái resource (`timed_out`/`failed`) đọc qua GET, không phải HTTP 504 của request đã kết thúc. Mapping cần TV1/Technical Lead phê duyệt.

### 4.5 Pagination/filter compatibility và Swagger

Không đổi pagination hiện tại của GET. `status` filter dùng đúng `PlanStatus`; không bổ sung alias. Swagger cho POST mô tả `202`, `Location`, DTO UUID/decimal string/nullability, error envelope và synthetic example. Nên mô tả các status hiện có nhưng ghi rõ state transitions là đề xuất đến khi duyệt.

## 5. Lifecycle và recovery đề xuất

### 5.1 Trạng thái và chuyển tiếp

```text
queued -> running -> succeeded
                  -> feasible
                  -> infeasible
                  -> timed_out
                  -> failed
queued ----------> failed
```

- `succeeded`: solver báo `OPTIMAL`, response hợp lệ, Backend validation thành công.
- `feasible`: solver báo `FEASIBLE`, response hợp lệ, nhưng chưa chứng minh tối ưu.
- `infeasible`: solver báo `INFEASIBLE`; không có allocations.
- `timed_out`: solver/deadline hết thời gian; không có allocations trừ khi contract định nghĩa rõ feasible incumbent khi timeout.
- `failed`: lỗi không thể khôi phục, response sai contract hoặc retry exhausted.
- `queued`/`running` không terminal; các trạng thái kết quả và `failed` là terminal trong đề xuất này. Không chuyển terminal ngược về `queued`/`running`.

`OPTIMAL`, `FEASIBLE`, `INFEASIBLE`, `TIMEOUT`, `ERROR` mapping ở trên là đề xuất cần TV1 xác nhận, không phải enum HTTP đã thống nhất.

### 5.2 Hủy và timeout

Không hỗ trợ hủy v1 vì `PlanStatus` không có `cancelled` và chưa có cơ chế cancel/interrupt. Worker áp deadline hữu hạn; khi hết hạn đánh dấu `timed_out` bằng cập nhật có điều kiện trên trạng thái/lease. Cần thống nhất timeout, solver có thể trả feasible incumbent hay không và thời hạn lease.

### 5.3 Khôi phục

Worker khởi động lại tìm plan `queued` chưa claim và plan `running` có lease hết hạn. Claim/finalize bằng compare-and-set để chỉ một worker sở hữu attempt. Không có metadata lease/attempt thì không thể phân biệt worker chết với solver còn chạy chỉ dựa trên `status=running`; đây là blocker schema cho recovery an toàn.

## 6. Lựa chọn dữ liệu và snapshot

### 6.1 Quy tắc input selection đề xuất

- Backend tải chính xác shipment/trip theo UUID request, không mặc định lấy toàn bảng. Báo UUID thiếu; không tạo Location, Route, Tariff, Shipment hoặc trip ngầm.
- Tính `containerCount = containers20ft + containers40ft`; `teu = containers20ft + 2 × containers40ft`; không nhận TEU đầu vào. Số lượng nguyên, không âm, tổng container dương theo CHECK schema.
- Shipment phải có origin/destination FK hợp lệ. Route/mode phải khớp quan hệ được xác định; không dò theo tên. Vì `Tuyen` không unique theo cặp endpoint/mode, nhiều kết quả là mơ hồ và phải từ chối thay vì chọn tùy tiện.
- Trip phải tồn tại, có route, capacity dương và schedule hợp lệ. Tổng TEU theo trip không vượt `capacityTeu`; mode `barge` cần trip, `truck` phải để trip null.
- Chọn tariff theo route/mode/kind và interval `[validFrom, validTo)`; không fallback về phí hết hạn hoặc tự đặt 0. Chồng lấn/thiếu coverage cần lỗi cho tới khi policy D11 được duyệt.
- Route, tariff, shipment và trip được snapshot cùng provenance, timestamp và đơn vị. Dữ liệu đổi sau lúc tạo plan không được âm thầm thay snapshot.

**Blocker:** `FeeBasis.per_teu` trong DB không khớp trực tiếp fee basis F5 offline (`VND/container`, `VND/trip`), đặc biệt với mixed 20FT/40FT và charter cost theo trip. Không tự ánh xạ hay cộng fixed trip cost vào từng shipment.

### 6.2 Provenance

Backend lấy provenance từ DB, không tin nhãn client. Đề xuất production từ chối `synthetic`; môi trường demo/test chỉ cho phép bằng cấu hình server-side và kết quả phải giữ nhãn synthetic. Policy với `estimated` cần được duyệt theo loại trường. Không biến synthetic thành real bằng cách ghi lại provenance.

### 6.3 Input snapshot (PROPOSED)

`inputSnapshot` là canonical, versioned record của dữ liệu solver dùng. Đề xuất gồm `snapshotVersion`, `contractVersion`, `requestId`, thời điểm chụp, objective/constraints/seed, danh sách shipment đã sort (UUID, endpoints, ready/cutoff, n20/n40/count/TEU, provenance), candidate trips (UUID, route, schedule, capacity, provenance), route/tariff được chọn (UUID, basis, amount dạng decimal string, currency/unit, validity, provenance) và version mapping/normalization.

JSONB không enforce shape; cần versioned DTO/schema validator. Decimal/BigInt là chuỗi, timestamp UTC ISO-8601. Sort theo UUID để canonical hash ổn định. Sau tạo, snapshot không sửa; hiện DB không có trigger ngăn update nên đây là invariant ở service layer.

### 6.4 Output snapshot (PROPOSED)

Lưu contract version, correlation/request ID, solver version, status, assignments raw/canonical, diagnostics, metrics và Backend validator result. Giữ rational cost string nguyên dạng dù không biểu diễn chính xác được trong typed VND columns. Không lưu traceback/secret. Kết quả lỗi/infeasible nên có sanitized output snapshot nếu có response; không tạo allocation giả.

## 7. Internal Optimizer boundary (PROPOSED, chưa tồn tại như HTTP contract)

Đề xuất internal request/response có `contractVersion` độc lập public API, `requestId` và `planId` UUID correlation. Endpoint/path, auth, content type, timeout và payload cần TV1 xác nhận; không suy ra từ offline CLI/fixture.

### 7.1 Request concept

```json
{
  "contractVersion": "f5.v1",
  "requestId": "44444444-4444-4444-8444-444444444444",
  "planId": "33333333-3333-4333-8333-333333333333",
  "objective": {"mode": "cheapest", "riskBeta": "0.2500"},
  "constraints": {"emissionLimitKg": null, "maxCharteredTrips": null},
  "randomSeed": "42",
  "shipments": [{"shipmentId": "11111111-1111-4111-8111-111111111111", "containers20ft": 2, "containers40ft": 1, "teu": 4}],
  "trips": [{"tripId": "22222222-2222-4222-8222-222222222222", "capacityTeu": 100}],
  "costInputs": []
}
```

Example synthetic; `f5.v1`, field names và `costInputs` shape là proposal. `costInputs` để rỗng vì tariff mapping chưa được chốt.

### 7.2 Response concept

Các trường đề xuất: `contractVersion`, `requestId`, `solverVersion`, `solveStatus` (`OPTIMAL|FEASIBLE|INFEASIBLE|TIMEOUT|ERROR`), `assignments[]` với `shipmentId`, `assignmentMode` (`truck|barge`), nullable `tripId`, exact cost representation, `co2eKg`, `missProbability`; opened trip IDs/fixed costs nếu cần; objective metrics; validator result và diagnostics. Infeasible/no-solution có thể có assignments rỗng. Cần xác định timeout có thể trả feasible incumbent và diagnostics là warning hay fatal.

Offline identifiers `ROAD`/`MULTIMODAL` phải map tường minh sang DB `truck`/`barge` sau khi TV1 xác nhận semantics. `ROAD` có thể tương ứng `truck`; không được mặc định `MULTIMODAL` tương đương `barge` nếu chưa xác nhận route/trip semantics. Error response đề xuất có `code`, `message`, `retryable`, `requestId`; không trả raw traceback.

## 8. Persistence, allocation validation và concurrency

### 8.1 Short transactions

1. **Accept transaction:** đọc nhất quán các hàng nguồn + insert `KeHoach(queued, inputSnapshot, …)` + idempotency metadata, commit.
2. **Claim transaction:** conditional transition sang `running`, ghi attempt/lease, commit.
3. **Solver call:** ngoài mọi DB transaction.
4. **Finalize transaction:** kiểm tra lease/status hiện tại; xác nhận coverage, shipment/trip FK, mode, route, capacity, numeric range; insert mọi `PhanBo`, output snapshot, totals, solver version và trạng thái cuối atomically. Lỗi rollback toàn bộ finalize transaction.

Không persist allocations dở dang. `infeasible`/`timed_out`/`failed` chỉ lưu status/snapshot, không có allocations trừ khi TV1 contract cho phép persist feasible incumbent.

### 8.2 Result validation

Đề xuất mỗi shipment đầu vào xuất hiện chính xác một lần (whole shipment), không thiếu/lặp/thêm ID. DB unique `(planId, shipmentId)` chỉ chặn duplicate, không bảo đảm coverage. Kiểm tra mode-trip, trip thuộc candidate list, TEU tổng theo trip, và metrics. One ICD/one port, whole-shipment và mode assignment cần TV1 xác nhận, không suy ra approval từ offline exercise.

### 8.3 Idempotency và concurrent worker

`Idempotency-Key` public đề xuất bắt buộc. Cùng key/cùng canonical request hash trả cùng plan; cùng key/khác hash là `409`. Concurrent duplicate chỉ tạo một plan. Worker claim/finalize compare-and-set theo lease/attempt; retry cùng request Optimizer cần correlation/idempotency phía TV1 hoặc Backend phải reconcile trước khi gọi lại.

Schema hiện không có idempotency key/hash, lease owner/expiry, attempt count hoặc optimizer request ID unique. Cần additive migration (ví dụ nullable unique key + request hash + lease fields/attempt + request correlation). Không dùng in-memory map; không tuyên bố exactly-once qua HTTP. Đảm bảo thực tế đề xuất là at-least-once dispatch với idempotent accept/finalize nếu Optimizer hỗ trợ correlation/idempotency. Cần duyệt schema change/semantics trước.

## 9. Numeric precision và VND reconciliation

### 9.1 Chi phí

- DB `DECIMAL(18,0)` lưu VND nguyên; solver offline có thể trả rational string. Giữ rational canonical (numerator/denominator dạng chuỗi) trong `outputSnapshot`; không chuyển qua JS `number`.
- Đề xuất không làm tròn tự động. Ghi `totalCostVnd`/`PhanBo.costVnd` chỉ khi giá trị là VND nguyên chính xác và trong miền Decimal(18,0). Nếu rational không nguyên, giữ cột typed nullable và snapshot chính xác. Read API hiện sẽ trả tổng `null` dù plan có kết quả; cần TV1/Technical Lead chốt chấp nhận hay schema mở rộng trước production.
- `PhanBo.costVnd` phải cộng khớp `KeHoach.totalCostVnd`, nhưng fixed charter cost phát sinh một lần theo trip không có attribution duy nhất nếu chưa có rule. Snapshot giữ breakdown. Không nhân fixed cost cho mỗi shipment hoặc giả định tổng bằng tổng per-shipment.
- Nếu typed total bắt buộc có giá trị, lựa chọn khác là schema lưu numerator/denominator hoặc decimal scale phù hợp kèm rounding policy được duyệt. Migration ảnh hưởng Read DTO/query/reporting/downstream; không thêm chỉ để thuận tiện.

### 9.2 CO₂e, risk, seed

- `totalCo2eKg`/`PhanBo.co2eKg`: `DECIMAL(18,3)`; không tự round vượt scale.
- `missProbability`: `DECIMAL(5,4)`, miền `[0,1]`.
- `riskBeta`: `DECIMAL(5,4)`; `emissionLimitKg`: `DECIMAL(18,3)`.
- `randomSeed` là BigInt; truyền/serialize dạng chuỗi, không đổi seed lớn thành Number.
- Đề xuất Backend tính lại tổng từ breakdown khi có thể rồi đối soát solver metrics theo tolerance do TV1 định nghĩa. Chưa có tolerance nên không tự chọn epsilon. Mismatch là invalid result/`failed`, không tự sửa output.

## 10. Schema limitations và thay đổi có thể cần

| Giới hạn thực tế | Tác động | Hướng tối thiểu |
|---|---|---|
| Không có durable queue/lease/retry/idempotency fields | Restart và request cạnh tranh không recover chắc chắn | PostgreSQL-backed queued worker + additive metadata migration hoặc queue service vận hành được; cần duyệt. |
| `PlanStatus` không có `cancelled`/`retrying` | Không biểu diễn cancel/retry riêng | Không hỗ trợ cancel; retry tạo plan mới; xác nhận policy. |
| JSONB không enforce shape/immutability | Snapshot có thể drift hoặc update nhầm | Versioned service validation; trigger chỉ nếu được duyệt. |
| VND scale 0 không chứa fractional expected cost | Typed totals có thể không biểu diễn chính xác | Snapshot giữ rational; chốt nullable-vs-schema extension và rounding trước. |
| `PhanBo.costVnd` theo shipment, fixed trip cost tính một lần | Attribution không duy nhất | Snapshot giữ breakdown; TV1/TV4 chốt rule. |
| `FeeBasis.per_teu` khác basis offline F5 | Sai chi phí, nhất là mixed containers/charter | TV1 xác nhận input model/công thức trước tích hợp. |
| Route không unique theo endpoint/mode; tariff overlap không bị DB chặn | Input có thể ambiguous | Chọn theo UUID/kiểm tra ambiguity; chốt D11 tariff selection. |
| Chưa có testable internal F5 HTTP contract | Không thể viết adapter chắc chắn | TV1 chốt versioned endpoint/request/response/error/SLO trước adapter. |

Không thay đổi schema trong tài liệu này. Mọi migration nêu trên là đề xuất riêng cần approval và compatibility review.

## 11. Acceptance tests đề xuất

1. Request hợp lệ tạo đúng một `queued` plan và input snapshot; trả `202`, Location đọc được bằng GET.
2. UUID sai, mảng rỗng/trùng, objective không hỗ trợ trả `400`/`422`; không tạo plan.
3. Shipment/trip thiếu trả lỗi xác định; không tạo plan hay partial snapshot.
4. Mixed 20FT/40FT tính đúng count/TEU; từ chối container rỗng/âm/non-integer.
5. Cùng idempotency key/body tạo một plan; cùng key/body khác conflict; thử request đồng thời trên PostgreSQL.
6. Worker claim chỉ thuộc một consumer; restart lấy queued/expired lease đúng policy, không finalize hai lần.
7. Optimizer unavailable, timeout, `INFEASIBLE`, `ERROR` map status theo contract; không allocations giả.
8. Response thiếu/extra/duplicate shipment, sai trip/mode, vượt capacity, sai precision/correlation bị từ chối; finalize rollback toàn bộ.
9. Valid assignments và snapshot/output persist atomically; Read APIs trả relation đúng.
10. Input snapshot giữ source/provenance/version/seed/tariff/trip; update attempt bị chặn service boundary.
11. Rational VND integral/non-integral/boundary không dùng float; không implicit rounding; CO₂e/risk scale boundaries.
12. `synthetic` bị từ chối trên production config; demo/test chỉ theo flag và giữ provenance; `estimated` theo policy được duyệt.
13. Lỗi giữa insert allocations và terminal update rollback toàn bộ, không còn partial success.
14. Regression `GET /plans`, `GET /plans/:id`, `GET /plans/:id/allocations`, Health và REST modules.

Integration tests chỉ dùng PostgreSQL development đã xác minh, synthetic fixtures thuộc test và cleanup theo UUID/key sở hữu; không reset/truncate database.

## 12. Error cases và Swagger

Validation message nêu field/path, không lộ SQL, stack trace hoặc dữ liệu nhạy cảm. Solver diagnostics được sanitize trong snapshot; không trả raw traceback public. Sau network ambiguity, client retry POST bằng cùng `Idempotency-Key`. Swagger phải đánh dấu v1 là proposed trước khi contract được duyệt.

## 13. Implementation PR roadmap (sau approval)

1. **PR A — Contract/decision approval:** TV1 xác nhận payload, lifecycle, solver status, numeric/provenance/tariff semantics; cập nhật đúng decision IDs, không sửa quyết định F4.
2. **PR B — Durable plan acceptance:** migration metadata, DTO, idempotent create, queued persistence, Swagger và unit/PostgreSQL tests; chưa gọi Optimizer.
3. **PR C — Worker lifecycle:** durable claim/lease/recovery, metrics/correlation; transaction ngắn.
4. **PR D — Optimizer adapter:** chỉ khi TV1 có HTTP endpoint/versioned request/response/error contract; contract tests với Python.
5. **PR E — Result validation/persistence:** validate assignments, numeric/provenance, atomic snapshot+allocation; E2E timeout/retry/concurrency/rollback.

Không gộp lifecycle, adapter và persistence trước khi endpoint contract và migration được review.

## 14. Câu hỏi cần TV1 xác nhận

1. F5 v1 giới hạn `cheapest`, whole-shipment, một ICD/một cảng đích không? Có road-only khi không truyền trip không?
2. HTTP endpoint thực sự chạy là gì: method/path, auth, payload, response, error schema, contract version, OpenAPI? Có job API riêng hay endpoint sync?
3. Mapping `ROAD`/`MULTIMODAL` sang `truck`/`barge`? `MULTIMODAL` có nghĩa một trip cụ thể hay chuỗi legs?
4. Optimizer cần shipment/trip fields nào; route/port/ICD constraints biểu diễn thế nào?
5. `FeeBasis.per_teu` tính mixed 20/40 ra sao? Fixed charter cost tính một lần theo trip và output breakdown thế nào? Xử lý tariff overlap/coverage?
6. Ý nghĩa/range/default của `riskBeta`, `emissionLimitKg`, `maxCharteredTrips`; `null` khác 0/không giới hạn thế nào?
7. Mapping `OPTIMAL`, `FEASIBLE`, `INFEASIBLE`, `TIMEOUT`, `ERROR`; timeout có thể trả feasible incumbent? Validator failure có status riêng?
8. Chi phí trả dạng nào (rational numerator/denominator, decimal string, scale)? Nếu không nguyên VND, typed total null có chấp nhận hay cần rounding rule? Tolerance đối soát?
9. Units/precision emissions và risk; có đảm bảo fit `DECIMAL(18,3)` và `DECIMAL(5,4)`?
10. Provenance `real`/`estimated`/`synthetic`: loại nào được solver nhận, giới hạn demo và cách gắn nhãn output?
11. Có `requestId` idempotency phía Optimizer? Retry cùng ID, dedupe, cancellation, deadline, restart và status query được hỗ trợ không?
12. Solver version, seed semantics, timeout SLO, diagnostics và observability fields cần persist/return thế nào?
13. Whole-shipment coverage có bắt buộc mọi shipment được gán đúng một lần? Có assignment không dùng/truck fallback không?

## 15. Decision log cross-reference (không thay đổi quyết định hiện hữu)

| Mục hiện hữu | Nội dung liên quan | Trạng thái trong draft này | Owner đề xuất |
|---|---|---|---|
| D1–D3 | Quyết định/contract F4 trong decision log | Không áp dụng F5; không suy rộng | TV1 + TV5 xác nhận ranh giới |
| D5 | Container mix / whole shipment | PROPOSED, chưa chốt production | TV1 + TV4 |
| D6 | `K`, `epsilon`/risk, null constraint | UNRESOLVED | TV1 + TV4 |
| D8 | Synthetic data | PROPOSED: production reject, demo flag riêng | Technical Lead + TV1 |
| D9 | Numeric representation | Proposal cũ không tự quyết F5 rational-to-VND | TV1 + TV5 + TV4 |
| D10 | Versioning | PROPOSED internal `f5.v1`; chưa có interface proof | TV1 |
| D11 | Tariff structure | UNRESOLVED: basis/validity/overlap | TV1 + TV2 + TV5 |
| D12 | Capacity | Schema có capacity/checks; solver mapping cần xác nhận | TV1 + TV5 |
| D13 | Seed, timeout, async/job proposal | PROPOSED durable async; cần endpoint/recovery/SLO approval | TV1 + TV5 + Technical Lead |
| D14 | Penalty/cost semantics | UNRESOLVED; không suy ra từ F4 | TV1 + TV4 |

Các trạng thái trên là đánh giá của draft, không sửa trạng thái chính thức. Owner cần ghi phê duyệt vào decision log hiện hành trước khi implementation phụ thuộc.

## 16. Quyết định thiết kế do TV5 đề xuất

| Quyết định đề xuất | Owner | Trạng thái | Lý do |
|---|---|---|---|
| Public POST trả `202` sau durable persistence; solver async | TV5; Technical Lead + TV1 duyệt | PROPOSED | Không giữ HTTP/DB transaction trong solver run; `202` không tự tạo durability. |
| Dùng plan UUID làm resource/job tracking | TV5; cần duyệt | PROPOSED | Tái dùng GET hiện có, giảm endpoint. |
| Không có cancel/retry endpoint v1 | TV5; cần duyệt | PROPOSED | Chưa có cancel semantics; retry bằng plan mới giữ lịch sử. |
| Không tự làm tròn rational VND | TV5; TV1/TV4/Lead duyệt | PROPOSED | Bảo toàn kết quả, tránh sai lệch tài chính âm thầm. |
| Không nhận provenance, cost, assignment từ client | TV5; cần duyệt | PROPOSED | Backend chọn nguồn; solver là nguồn kết quả. |
| Bổ sung idempotency + lease metadata trước production async | TV5; cần duyệt schema change | PROPOSED | Schema hiện thiếu thông tin dedupe/recovery. |

## 17. Trạng thái review

Tài liệu này là đề xuất kiến trúc để review nhóm, chưa phải phê duyệt F5 và chưa đủ cơ sở để triển khai public Planning Write API hoặc Python adapter. Sau khi TV1 trả lời §14, TV5 cập nhật contract và đề nghị Technical Lead chốt thay đổi trong decision log chính thức. Offline synthetic fixtures chỉ là bằng chứng cho bài tập solver, không phải dữ liệu vận hành hay HTTP contract.
