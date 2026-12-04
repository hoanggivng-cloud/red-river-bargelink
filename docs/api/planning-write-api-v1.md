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
- `data/research/data-contract-v1-2026-11-24/f5-input.schema.json` là JSON Schema thực của F5 offline input, phiên bản **`f5-offline.1`**. Nó chỉ nhận `data_status=synthetic`, cấm thuộc tính dư và không phải HTTP API.
- Run `TV1_BASE_CONTROL_APPROVED_20261124` có trạng thái `APPROVED_RESEARCH_ONLY`: 16 lô đồng nhất cỡ container, 25 container, 38 TEU, hai chuyến synthetic, 32 cặp, cost breakdown và precheck. Solver chưa chạy; `logistics_ready=false`. Phê duyệt này giới hạn ở so sánh nghiên cứu tổng hợp, không phê duyệt nguồn vận hành hay HTTP integration.
- `planning-optimizer-http.v1` là Backend baseline được `ACCEPTED_BY_TV5`; F5 HTTP adapter mock-first hiện có. Python solve endpoint/response compatibility vẫn `PENDING_INTEGRATION_VERIFICATION`; đây không phải phê duyệt của TV1 hoặc public Planning API. `f5-offline.1` là phiên bản schema input, độc lập với HTTP contract.

Đây là căn cứ repository tại thời điểm viết draft. D1–D14 trong decision log là các mục review; các mục liên quan F5 chưa được xem là đã phê duyệt chỉ vì xuất hiện trong tài liệu. Đặc biệt D1–D3 mô tả F4, không phải quyết định endpoint F5.

### 2.1 Nền tảng chuẩn bị đã triển khai

`apps/backend/src/plans/planning-preparation.ts` cung cấp pure preparation nội bộ, không phải DTO/controller HTTP. Nó kiểm request `cheapest`, UUID và tập ID đã đối chiếu với mapper input; chuyển risk beta, emission cap và seed chính xác; gọi F5 Input Mapper + Boundary Validator; tạo snapshot `planning-input-snapshot.v1` canonical JCS, SHA-256 và deep-freeze. Chỉ research synthetic có `APPROVED_RESEARCH_ONLY`, source lineage, UUID bindings và prechecks hợp lệ mới qua được. Lớp này không đọc PostgreSQL, không gửi Optimizer và không tạo queued plan.

Request fingerprint JCS được tính từ request đã chuẩn hóa: UUID shipment/trip đã sort, objective, beta chuẩn hóa 4 chữ số, emission cap integer, charter limit, seed, window UTC canonical đến millisecond và `basedOnPlanId=null`. Fingerprint không gồm timestamp capture hoặc dữ liệu server-side; mọi field persisted từ request đều phải được buộc vào fingerprint/snapshot. Snapshot hash riêng bao gồm toàn snapshot và lineage. Durable repository chỉ nhận `PlanningPreparationResult`; trước insert, nó xác minh cấu trúc/hash JCS, chạy lại F5 Boundary Validator với research approval/source lineage/prechecks/UUID bindings, và đối chiếu numeric constraints. `comparePlanningRequestFingerprints` là helper thuần; durable repository mới thực hiện unique reservation/replay/conflict trong PostgreSQL. `Idempotency-Key` thuộc Backend/public boundary; không chuyển key đó sang Python như một cam kết dedupe.

Giới hạn rõ: caller cung cấp records đã đọc/đối chiếu và `F5BoundaryContext`; validator xác minh cấu trúc/source lock/source binding/scenario scope/precheck coverage nhưng chưa đối chiếu từng giá trị số với source ledger. Mọi nguồn/cost/precheck phải được ghép với hàng nguồn có thẩm quyền trước khi gọi preparation; nếu không đủ binding thì chưa đủ điều kiện gọi public POST.

### 2.2 Source authority foundation

`docs/api/planning-source-authority-v1.md` và `planning-source-authority.ts` bổ sung hợp đồng gói chứng cứ `planning-research-source-package.v1` cùng verifier thuần, fail-closed. Verifier yêu cầu trust anchor do server quản lý, hash nội dung nguồn và JCS, lineage cho từng trường F5, UUID/external-ID bindings, approval evidence và prechecks gắn với đúng F5 input. Test evidence chỉ kiểm tra cơ chế; không cài trust anchor cho BASE và không tạo dữ liệu vận hành.

Các artifact BASE hiện có không đủ căn cứ để tạo reservation Backend: run manifest ghi `research_approved=true` nhưng `logistics_ready=false`; signoff sau đó ghi `research_approved=false`, `EXPORT_SIGNOFF=BLOCKED`, còn field audit là `PROPOSED_NOT_SIGNED`. `APPROVED_RESEARCH_ONLY` vì vậy không phải chấp thuận export hiện tại, nguồn vận hành hay HTTP integration. Prisma hiện chưa có authoritative values/bindings cho một số F5 costs, risk/emissions, hours, pairs và prechecks; `BieuPhi.per_teu` không được tự đổi sang cost/container. Xem coverage matrix và blockers trong source authority contract.

Do chưa có auth principal/tenant trong Backend, chưa thể xác định idempotency scope an toàn; không được dùng scope global. Planning POST tiếp tục **gated/NOT READY** cho tới khi có source approval được tin cậy, projector dữ liệu có thẩm quyền, auth ownership và các gate worker/Optimizer đã xác minh.

## 3. Kiến trúc đề xuất

### 3.1 Luồng xử lý

1. Client gửi `POST /api/v1/plans` với UUID các lô hàng/chuyến sà lan và tham số được hỗ trợ.
2. Backend xác thực DTO, kiểm tra tham chiếu, tính container/TEU, kiểm tra provenance, tuyến, lịch chuyến, sức chứa và biểu phí theo quy tắc đã chốt.
3. Trong giao dịch PostgreSQL ngắn, Backend đọc dữ liệu nguồn nhất quán, tạo plan trạng thái `queued`, lưu input snapshot và thông tin idempotency/job cần thiết.
4. Worker bền vững claim plan, chuyển `queued` sang `running`, commit giao dịch rồi gọi Optimizer ngoài transaction.
5. Backend kiểm tra response độc lập. Transaction ngắn khác ghi output snapshot, allocations hợp lệ và trạng thái cuối cùng nguyên tử; khi lỗi không để allocations dở dang.
6. Client theo dõi qua các GET hiện có.

**Durability:** HTTP `202 Accepted` tự nó không bảo đảm xử lý nền bền vững. PostgreSQL hiện có reservation, attempt/lease, dispatch marker, safe recovery và conditional finalization; worker nội bộ đã có nhưng mặc định tắt. Chưa có public POST hoặc durable outbox/dispatch API. Chỉ expose `202` sau khi Python interoperability, auth/idempotency ownership và operational gates được duyệt, triển khai và kiểm thử.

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
- `randomSeed`: tùy chọn chuỗi số nguyên để tránh mất chính xác JSON/BigInt; nếu bỏ trống, Backend đề xuất sinh một lần và ghi lại snapshot. Khi chuyển sang F5 `f5-offline.1`, seed bắt buộc là số nguyên `0..2147483647`; giá trị ngoài miền phải bị từ chối, không cắt hoặc đổi kiểu gây mất chính xác.
- `basedOnPlanId`: tùy chọn UUID nullable; chỉ biểu thị lineage, không sao chép snapshot/assignments ngầm.
- Không nhận `dataLabel`, tariff amount, assignments, TEU, tổng chi phí hoặc solver result do client gửi. Backend lấy/tính các giá trị này từ nguồn có thẩm quyền. Đây là public request proposal; nó không phải F5 input.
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

`PlanningWorker` poll qua `claimNext` với `FOR UPDATE SKIP LOCKED` và conditional update. Plan `running` hết lease chỉ được reclaim nếu attempt hiện tại có `dispatch_started_at IS NULL`; attempt có marker bị kết thúc `failed` kèm `EXECUTION_OUTCOME_UNKNOWN`, không gửi lại F5. Legacy `running` không có lease cũng được ghi ambiguity diagnostic và không redispatch. `PLANNING_WORKER_ENABLED=false` mặc định và phải bật tường minh cùng cờ operator `OPTIMIZER_INTEGRATION_VERIFIED=true`; cờ này không thay thế kiểm chứng Python thật.

## 6. Lựa chọn dữ liệu và snapshot

### 6.1 Quy tắc input selection đề xuất

- Backend tải chính xác shipment/trip theo UUID request, không mặc định lấy toàn bảng. Báo UUID thiếu; không tạo Location, Route, Tariff, Shipment hoặc trip ngầm.
- Tính `containerCount = containers20ft + containers40ft`; `teu = containers20ft + 2 × containers40ft`; không nhận TEU đầu vào. Số lượng nguyên, không âm, tổng container dương theo CHECK schema.
- Shipment phải có origin/destination FK hợp lệ. Route/mode phải khớp quan hệ được xác định; không dò theo tên. Vì `Tuyen` không unique theo cặp endpoint/mode, nhiều kết quả là mơ hồ và phải từ chối thay vì chọn tùy tiện.
- Trip phải tồn tại, có route, capacity dương và schedule hợp lệ. Tổng TEU theo trip không vượt `capacityTeu`; mode `barge` cần trip, `truck` phải để trip null.
- Chọn tariff theo route/mode/kind và interval `[validFrom, validTo)`; không fallback về phí hết hạn hoặc tự đặt 0. Chồng lấn/thiếu coverage cần lỗi cho tới khi policy D11 được duyệt.
- Route, tariff, shipment và trip được snapshot cùng provenance, timestamp và đơn vị. Dữ liệu đổi sau lúc tạo plan không được âm thầm thay snapshot.

**Blocker:** `FeeBasis.per_teu` trong DB không khớp trực tiếp fee basis F5 offline (`VND/container`, `VND/trip`), đặc biệt với mixed 20FT/40FT và charter cost theo trip. Không tự ánh xạ hay cộng fixed trip cost vào từng shipment.

F5 hiện biểu diễn một đơn giá `VND/container` cho mỗi shipment/alternative. Khi giá 20FT và 40FT khác nhau, một `LoHang` hỗn hợp không thể nhận một hệ số duy nhất mà vẫn giữ đúng chi phí. Run BASE đã duyệt dùng các lô đồng nhất theo cỡ; không chứng minh quy tắc chia một shipment production thành nhiều lô. Cho tới khi TV1 chốt semantics và Backend persistence hỗ trợ rõ việc đó, từ chối lô có cả `n20 > 0` và `n40 > 0` tại ranh giới F5. Không lấy trung bình giá hoặc âm thầm tách shipment.

### 6.2 Provenance

Backend lấy provenance từ DB, không tin nhãn client. Đề xuất production từ chối `synthetic`; môi trường demo/test chỉ cho phép bằng cấu hình server-side và kết quả phải giữ nhãn synthetic. Policy với `estimated` cần được duyệt theo loại trường. Không biến synthetic thành real bằng cách ghi lại provenance.

### 6.3 Input snapshot (PROPOSED)

`inputSnapshot` là canonical, versioned record của dữ liệu solver dùng. Đề xuất gồm `snapshotVersion`, version HTTP nội bộ (nếu sau này được duyệt), `f5InputSchemaVersion=f5-offline.1`, `requestId`, thời điểm chụp, objective/constraints/seed, danh sách shipment đã sort (DB UUID + F5 external ID, endpoints, ready/cutoff, n20/n40/count/TEU, provenance), candidate trips (DB UUID + F5 external ID, route, schedule, capacity, provenance), các pair/cost components được tạo, source row bindings, scenario/version/hash, assumptions, cùng kết quả kiểm tra trước solver. Snapshot phải phân biệt DB IDs (UUID) với F5 IDs (string), không dùng tên để join.

F5 input được tạo như một projection riêng, không nối sidecar vào payload vì schema đặt `additionalProperties=false`. Envelope bắt buộc: `contract_version`, `scenario_id`, `data_status`, `generation_method`, `seed`, `model`, `road_costs`, `multimodal_costs`, `trip_costs`. `model` có `status`, `reason`, `industrial_parks`, `icd`, `terminal`, `beta_bps`, `max_chartered_trips`, `emission_cap_kgco2e`, `shipments`, `trips`, `pairs`, và `locks` tùy chọn. Mỗi shipment cần ID/park/terminal, n20/n40, UTC ready/cutoff, truck VND/container, penalty VND/container và kgCO2e cả lô. Mỗi trip cần ID/ICD/terminal, UTC departure/arrival, capacity TEU, fixed VND/trip và `chartered`. `pairs` là đầy đủ Cartesian product shipment × trip; từng cặp chứa multimodal VND/container, p_bps, drayage/buffer giờ nguyên và kgCO2e cả lô. Ba nhóm cost cần breakdown `components` không rỗng: ROAD/MULTIMODAL theo `VND/container`, trip theo `VND/trip`; mỗi component có code duy nhất trong alternative và amount VND nguyên. Tổng component phải khớp đúng hệ số solver tương ứng.

| Planning request / Prisma | Canonical snapshot | Projection `f5-offline.1` |
|---|---|---|
| `shipmentIds` UUID → `LoHang` + node IDs | DB UUID ↔ F5 external ID; endpoint codes, n20/n40, ready/cutoff và provenance | `model.shipments[]`; một row đồng nhất cỡ cho mỗi input shipment; `road_costs[]` theo shipment và một `multimodal_costs[]`/`pairs[]` cho từng trip ứng viên |
| `bargeTripIds` UUID → `ChuyenSaLan` + `Tuyen` | DB trip UUID ↔ F5 trip ID; route, schedule, capacity, source lineage | `model.trips[]`; đầy đủ `model.pairs[]` và `trip_costs[]` theo trip |
| `riskBeta`, `maxCharteredTrips`, `emissionLimitKg`, seed | Lưu giá trị public và giá trị chuẩn hóa chính xác cùng giới hạn | `beta_bps` (nhân 10.000 chính xác), `max_chartered_trips`, `emission_cap_kgco2e`, `seed` |
| `BieuPhi`/các nguồn thành phần, không gửi từ client | Tariff IDs, fee basis, validity, provenance, scenario bindings và invoice-event ledger | `road_costs`, `multimodal_costs`, `trip_costs`; chỉ sau khi tổng component khớp; không map thẳng `per_teu` |
| `objectiveMode`, `requestId`, `planId` | Giữ nguyên yêu cầu và correlation trong snapshot | Không có field tương ứng trong schema offline; không chèn thêm. Objective/mode phải có HTTP semantics riêng được duyệt |

Đây là mapping khái niệm, chưa khẳng định mọi giá trị có thể đọc từ Prisma: pair risk/time/emission, bundle/event accounting, provenance theo source row và prechecks cần projection/sidecar có lineage rõ ràng.

Các số gửi vào schema này phải là integer chính xác, không âm khi schema yêu cầu; giới hạn bps là `0..10000`, seed là `0..2147483647`. BPS chuyển từ decimal chỉ khi nhân `10000` cho kết quả nguyên chính xác; không làm tròn. Trường Decimal DB có scale lớn hơn số nguyên F5 không được ép sang JS `number` ngoài miền integer chính xác. Emissions/cost fractional không được làm tròn ngầm; cần policy được duyệt hoặc fail validation.

Ba giá trị `beta_bps`, `max_chartered_trips`, `emission_cap_kgco2e` đều bắt buộc ở F5. Vì vậy request thiếu/null `maxCharteredTrips` hoặc `emissionLimitKg` không được tự đổi thành `0`, “unbounded” hay một default khác; projection phải từ chối cho đến khi có giá trị và semantics được duyệt. Seed cũng bắt buộc trong F5: nếu public request bỏ seed, chỉ dùng seed do Backend sinh theo policy đã duyệt, ghi lại trong snapshot và kiểm giới hạn trước khi tạo payload.

JSONB không enforce shape; cần versioned DTO/schema validator. Decimal/BigInt là chuỗi, timestamp UTC ISO-8601. Sort theo UUID để canonical hash ổn định. Migration `20261203000000_planning_durable_execution_v1` thêm snapshot SHA-256 và trigger cấm sửa input snapshot/hash sau insert. Backend tính/kiểm hash RFC 8785 JCS; DB kiểm hash syntax và immutability, không tự băm JSON.

### 6.4 Output snapshot (PROPOSED)

Lưu contract version, correlation/request ID, solver version, status, assignments raw/canonical, diagnostics, metrics và Backend validator result. Giữ rational cost string nguyên dạng dù không biểu diễn chính xác được trong typed VND columns. Không lưu traceback/secret. Kết quả lỗi/infeasible nên có sanitized output snapshot nếu có response; không tạo allocation giả.

## 7. Internal Optimizer boundary

Request/response nội bộ có baseline riêng `planning-optimizer-http.v1`, được định nghĩa trong `docs/api/f5-http-integration-contract-v1.md`; F5 input bên trong dùng `f5-offline.1`. F5 HTTP adapter mock-first đã có trong `apps/backend/src/integrations/`; Python solve endpoint và interoperability còn pending. Chỉ tài liệu F5 HTTP contract là nguồn cho endpoint, envelope, errors, timeout và retry; các ví dụ DTO cũ của draft này không phải wire contract.

### 7.1 Request boundary

Adapter nhận snapshot F5 đã chuẩn bị và metadata theo HTTP baseline. Không gửi trực tiếp DTO Planning vào Python, không nối UUID/sidecar vào strict `f5_input`, và không tạo mặc định cho cost, pair, provenance hoặc precheck.

### 7.1.1 Quy tắc chuyển đổi và kiểm tra F5 input

- F5 external IDs là chuỗi; mỗi shipment/trip phải bind duy nhất tới DB UUID trong snapshot. Kiểm UUID ở public/DB boundary, kiểm uniqueness/reference ở F5 boundary; không join bằng tên node. Phải giữ mapping hai chiều để chuyển assignment về đúng `LoHang`/`ChuyenSaLan`.
- Mỗi lô được gán đúng một phương án nguyên lô theo mô hình F5; không chia container hoặc tạo assignment giả để giải quyết hỗn hợp cỡ. Một lô mixed-size bị từ chối nếu không có cách biểu diễn chi phí đồng nhất đã được TV1 duyệt.
- Tạo đủ pair cho mọi shipment × trip, kể cả pair không khả thi; F5 dùng dữ liệu đó cho R3/R4. Từ chối ID trùng, pair trùng/thừa/thiếu hoặc tham chiếu ngoài danh sách.
- Mỗi shipment phải có đúng một road-cost breakdown; mỗi pair đúng một multimodal breakdown; mỗi trip đúng một trip-cost breakdown. Components không rỗng, amount là integer VND chính xác, mã component không trùng trong alternative và tổng bằng hệ số tương ứng. Chi phí không có nguồn/binding hoặc ledger sự kiện trùng bị từ chối; không thay thiếu bằng 0.
- `f5-offline.1` chỉ nhận synthetic. Production không được đổi `real`/`estimated` thành `synthetic`; validation hiện tại chỉ cho phép run nghiên cứu khi caller đưa approval/source-lineage tương ứng. Provenance nguồn phải ở sidecar/snapshot, không thêm field ngoài schema F5.
- F5 không tự kiểm ROAD deadline, gross/capacity theo kg, quyền tuyến hay ICD receipt/cutoff/loading. Phải có chứng cứ precheck ngoài solver cho lô/chuyến đang dùng; thiếu chứng cứ hoặc kết quả fail thì không chuyển input sang solver. Bằng chứng precheck của BASE là cho fixture đóng băng, phải tính lại khi đổi lô/thời gian/chuyến.

Implementation boundary hiện có trong `apps/backend/src/plans/f5-input-mapper.ts` chỉ là pure projection nội bộ: caller truyền records, UUID bindings, cost components và `F5BoundaryContext` đã có tường minh; mapper tạo payload `f5-offline.1`, gọi `validateF5InputBoundary` rồi trả payload cùng UUID bindings. Mapper sort các collection theo F5 ID để output ổn định, không đọc DB, không gọi HTTP và không áp đặt default. Tiền đầu vào là chuỗi integer/rational chính xác; chỉ giá trị biểu diễn được thành integer JSON an toàn mới được chuyển, không làm tròn. Hiện chỉ `objectiveMode=cheapest` được map vì offline schema không có trường objective mode và chưa có semantics cho mode khác. Validator hiện giới hạn mapper ở research input `synthetic`, `APPROVED_RESEARCH_ONLY`, source lineage và precheck đầy đủ; điều này không cấp quyền dùng dữ liệu production. Đây không phải public POST hay F5 HTTP adapter.

Mapper yêu cầu mọi database ID có external ID duy nhất; pair/cost/lock tham chiếu database ID rồi mới resolve qua binding, không suy ra external ID từ UUID. Mapper không tự chứng minh một giá trị số bắt nguồn từ đúng source row: caller phải cung cấp sidecar/source bindings và precheck đúng với snapshot; hiện validator kiểm tra cấu trúc, scenario binding và độ phủ nhưng chưa đối chiếu từng amount/time/emission với source ledger. Việc kiểm tra lineage theo giá trị cần quy tắc nguồn/conversion đã duyệt trước khi dùng cho integration.

### 7.2 Response boundary

Dùng đúng response/status/metric/assignment mapping trong F5 HTTP baseline. HTTP adapter kiểm tra response và map nó thành dữ liệu nội bộ; phần này chưa persist, chưa tạo `PhanBo`, và không biến mock response thành plan tối ưu hóa thật.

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

Backend sở hữu idempotency reservation ở repository foundation: key được lưu dạng SHA-256 theo scope, fingerprint canonical được so sau unique conflict; cùng key/fingerprint replay plan cũ, cùng key/fingerprint khác trả conflict. Scope hiện do caller cung cấp vì auth/owner model chưa có. Public POST vẫn chưa tồn tại; retention và response replay policy cần chốt trước expose API.

Migration `20261203000000_planning_durable_execution_v1` và `20261204000000_planning_dispatch_safety_v1` bổ sung idempotency/lease metadata, attempt history, dispatch marker, correlation IDs và snapshot hash/trigger. Chi tiết invariant, rollout và recovery ở `docs/api/planning-execution-durable-v1.md`. Repository dùng DB uniqueness/CAS và transaction ngắn, không dùng in-memory map. Lease claim, renewal, dispatch gate và finalization dùng `clock_timestamp()` của PostgreSQL. Đây không tạo exactly-once solver execution; HTTP/Python compatibility vẫn pending.

Migration foundation dùng `idempotencyScope VARCHAR(128)`, digest key/fingerprint, `leaseOwner VARCHAR(128)`, `leaseExpiresAt`, `activeRequestId`, `attemptCount`, `finalizedAt`, snapshot SHA-256 và `KeHoachAttempt`. Scope chưa gắn principal/tenant; không tuyên bố cô lập caller. Reservation dùng unique scope+key digest; claim/finalize dùng conditional update và transaction. Xem bảng invariant ở `docs/api/planning-execution-durable-v1.md`. Key retention vẫn cần policy trước public API.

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
| Có worker nội bộ và safe dispatch recovery, nhưng chưa có public POST/outbox | Chưa xác minh Python interoperability, ownership scope và vận hành production | Hoàn tất các deployment gates, rồi mới expose durable acceptance API. |
| `PlanStatus` không có `cancelled`/`retrying` | Không biểu diễn cancel/retry riêng | Không hỗ trợ cancel; retry tạo plan mới; xác nhận policy. |
| JSONB không enforce shape; trigger khóa snapshot/hash sau insert | Shape cần application validation; DB không tự kiểm digest với JSON | Versioned validator + JCS hash verification ở Backend; trigger ngăn mutation. |
| VND scale 0 không chứa fractional expected cost | Typed totals có thể không biểu diễn chính xác | Snapshot giữ rational; chốt nullable-vs-schema extension và rounding trước. |
| `PhanBo.costVnd` theo shipment, fixed trip cost tính một lần | Attribution không duy nhất | Snapshot giữ breakdown; TV1/TV4 chốt rule. |
| `FeeBasis.per_teu` khác basis offline F5 | Sai chi phí, nhất là mixed containers/charter | TV1 xác nhận input model/công thức trước tích hợp. |
| F5 schema chỉ nhận synthetic; approved BASE là research-only | Không thể dùng approval này để cho phép dữ liệu sản xuất/HTTP | Giữ gate môi trường và provenance fail-closed; cần contract/policy riêng trước production. |
| F5 yêu cầu pair matrix, cost arrays và precheck ngoài solver | Pure mapper/preparation đã tạo payload từ input tường minh; Prisma chưa cung cấp projection/lineage cho mọi giá trị | Hoàn thiện nguồn dữ liệu và đối soát từng cost/pair với source row trước khi gọi Optimizer. |
| F5 giới hạn integer/bps/seed và một đơn giá mỗi cỡ-lô | Decimal DB hoặc mixed-size shipment có thể mất chính xác/sai giá | Chỉ chuyển đổi exact; từ chối mixed-size cho đến khi semantics được duyệt. |
| Route không unique theo endpoint/mode; tariff overlap không bị DB chặn | Input có thể ambiguous | Chọn theo UUID/kiểm tra ambiguity; chốt D11 tariff selection. |
| Python chưa có F5 solve endpoint; compatibility còn pending | Mock không chứng minh được wire/auth/solver semantics | TV1 implement/verify endpoint theo Backend baseline; chạy interoperability và solver tests trước integration thật. |

Migration additive hiện có trong branch; đã chạy trên PostgreSQL tạm biệt lập cho kiểm thử migration và concurrency, chưa apply vào shared/production DB. Triển khai sau review; thay đổi schema tiếp theo vẫn cần approval và compatibility review.

## 11. Acceptance tests đề xuất

1. Sau khi có durable acceptance/lifecycle được duyệt, request hợp lệ mới tạo đúng một `queued` plan và input snapshot; trả `202`, Location đọc được bằng GET. Foundation hiện tại không thực hiện bước này.
2. UUID sai, mảng rỗng/trùng, objective không hỗ trợ trả `400`/`422`; không tạo plan.
3. Shipment/trip thiếu trả lỗi xác định; không tạo plan hay partial snapshot.
4. Mixed 20FT/40FT tính đúng count/TEU; từ chối container rỗng/âm/non-integer.
5. Foundation hiện chỉ kiểm tra request fingerprint: cùng fingerprint được phân loại replay, khác fingerprint conflict. Future persistence phải ràng buộc idempotency key và fingerprint trong PostgreSQL, gồm kiểm thử request đồng thời; hành vi này chưa được triển khai.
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

1. **PR A — Contract/decision approval:** xác nhận public Planning DTO/lifecycle/auth và data projection; không thay đổi D1–D14.
2. **PR B — Durable execution foundation:** review migration, idempotency reservation, claim/lease/recovery/finalization và PostgreSQL concurrency tests; code nền và test DB cục bộ đã có.
3. **PR C — Public durable acceptance:** DTO/auth/replay semantics, monitoring và policy vận hành; worker v1 đã có nhưng chỉ bật sau integration gates.
4. **PR D — Python interoperability:** implement/verify Python endpoint theo accepted TV5 HTTP baseline; kiểm request/response/errors/mTLS/timeout với contract tests.
5. **PR E — Result validation/persistence:** validate assignments, numeric/provenance, atomic snapshot+allocation; E2E timeout/retry/concurrency/rollback.

Không gộp lifecycle, adapter và persistence trước khi endpoint contract và migration được review.

## 14. Câu hỏi cần TV1 xác nhận

1. Backend baseline đã chọn `cheapest` cho HTTP v1; TV1 cần xác nhận solver thực thi đúng objective và semantics whole-shipment, một ICD/một cảng đích, road-only trước interoperability.
2. Xác nhận/triển khai Python route theo Backend baseline `POST /internal/v1/f5/solve`, envelope/error DTO, auth/mTLS và sync response; compatibility status hiện vẫn pending.
3. Baseline Backend map `ROAD`/`MULTIMODAL` lần lượt sang `truck`/`barge` và cấm split-shipment; TV1 cần xác minh solver semantics có khớp mapping đó không.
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
| D10 | Versioning | `planning-optimizer-http.v1` là baseline nội bộ do TV5 chấp nhận; tách khỏi schema offline `f5-offline.1`. Python conformance vẫn pending; trạng thái chính thức trong decision log không bị ghi đè | TV1 |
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
| Dùng durable idempotency + lease metadata trước production async | TV5; cần review rollout/policy | PROPOSED | Foundation schema/repository đã có trên branch; worker vận hành, scope auth, retention và deployment policy còn thiếu. |

## 17. Trạng thái review

Tài liệu này vẫn là **PROPOSED** cho public Planning Write API; foundation pure preparation đã triển khai nhưng không phê duyệt/không expose POST. F5 HTTP baseline đã `ACCEPTED_BY_TV5`, adapter mock-first đã có; Python compatibility vẫn pending. Offline synthetic fixtures chỉ là bằng chứng nghiên cứu, không phải dữ liệu vận hành hay kết quả solver.
