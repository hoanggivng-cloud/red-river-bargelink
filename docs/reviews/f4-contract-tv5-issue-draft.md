# [PROPOSED] Chốt contract F4 Break-even giữa NestJS và Python trước khi tích hợp

## Trạng thái và mục đích

**DRAFT / PROPOSED — chưa có hiệu lực, không phải approval.** Ngày soạn: 01/11/2026. Đây là nội dung để TV1/TV2 tự đọc và đăng Issue nếu phù hợp; Agent chưa đăng hoặc cập nhật GitHub Issue.

Mục tiêu: TV1 và TV5 thống nhất giao diện F4 trước khi viết adapter HTTP và tích hợp. Phạm vi quyết định chính: **D1, D2, D3, D7, D9, D10, D11**. D8 và các quy tắc nghiệp vụ chỉ được nhắc như dependency; không coi D1–D14 đã được duyệt.

## Bối cảnh và kết quả review

- Contract chính thức `docs/api/optimizer-contract.md` vẫn DRAFT v0.1. Nhật ký `docs/api/optimizer-contract-decisions.md:7` ghi chưa mục nào được chốt.
- Nhánh đang checkout: `docs/contract-decisions-d1-d14`, commit `91d6136`. F4 nằm trên `feature/optimizer-f4`: commit F4 `50b64a7`, MILP toy/validator `86c4611`. Local và remote ref TV1 cùng `86c4611`; chưa merge vào main theo lịch sử local. Không xác minh remote trực tiếp trong lần soạn này.
- Core F4 có tính phí, validation, exact arithmetic, recommendation, missing inputs và synthetic guard; Python app chỉ có health, chưa có F4 HTTP route.
- Backend có global validation, exception filter và health client; chưa có public F4 endpoint/DTO/client.
- **Có bản F4 spec v0.3 chưa commit trong `stash@{0}`**, cùng sửa đổi Data Contract và dữ liệu. Bản đã commit còn v0.2, mô tả một số tên trường/phạm vi cũ. Cần đối chiếu chọn lọc; không apply/pop toàn bộ stash để làm F4.
- Các file routing untracked và `docs/TV4_Road_Routing_Review.docx` cần bảo toàn. Draft này không thay đổi stash, routing hoặc production code.
- **Tests: NOT_RUN trong phiên review/soạn draft.** Có source test/fixture không đồng nghĩa test đã PASS. Nội dung GitHub Issue #3: **NOT_VERIFIED**; chỉ biết tham chiếu từ nhật ký trong repo.

### Căn cứ repository

Các số dòng code sau thuộc **commit `86c4611`**, được đọc bằng `git show`, không phải scaffold trên nhánh hiện tại:

| File | Dòng / nội dung |
|---|---|
| `services/optimizer/src/bargelink_optimizer/breakeven.py` | 36–60: alternatives, basis/unit và data status; 149–213: response/serialization; 291–320: duplicate/unit validation; 336–378: synthetic/missing data; 385–424: tính phí; 473–478: recommendation; 501–558: parser keys |
| `services/optimizer/src/bargelink_optimizer/app.py` | 1–8: chỉ GET health |
| `services/optimizer/tests/test_breakeven.py` | 56–108: expected results, errors và win ranges; 141 trở đi: packing, brute-force breakeven, mixed lot và decimal strings |
| `services/optimizer/tests/fixtures/f4_breakeven_synthetic.json` | 2–21: nhãn synthetic, base payload; C3: hòa; C9j: ID trùng; X1: thiếu phí; X7: COMMON; X8: half-up |
| `docs/model/data-contract-proposal.md` | 7–12: provenance/architecture; 104–109: validation; 129–138: đề xuất D1–D10 |
| `docs/model/f4-breakeven-spec.md` | Bản commit v0.2; bản `stash@{0}:docs/model/f4-breakeven-spec.md` v0.3 sát implementation hơn, vẫn DRAFT |

Căn cứ trên HEAD `91d6136`: `apps/backend/src/common/http-exception.filter.ts:21–40` chưa xuất domain `code`; `apps/backend/src/setup.ts:6–12` có prefix và validation; `apps/backend/src/integrations/python-health.client.ts:7–23` chỉ gọi health. Test health Backend đang mock Python, không chứng minh F4 integration thật.

## Bảng các quyết định F4 cần chốt

Mọi phương án trong bảng là **PROPOSED**, không thay thế trạng thái chính thức.

| ID | Nguyên tắc đề xuất giữ | Điểm chưa khớp / cần chốt | TV1 cần làm sau approval | TV5 cần làm sau approval | Test hiện có / còn thiếu |
|---|---|---|---|---|---|
| D1 | Public `POST /api/v1/hoa-von`; internal `POST /v1/breakeven`; frontend chỉ gọi NestJS | Schema public và internal giống nhau tới đâu; ai ghép nguồn và chọn giá | Adapter HTTP mỏng, schema request/response | Controller, service, DTO, optimizer client | Có health/domain tests; thiếu F4 HTTP và real integration |
| D2 | Backend chọn nguồn/giá; optimizer nhân lượng và cộng phí một nơi | Ai tính km × đơn giá; quy tắc all-in; khoản bắt buộc; breakdown | Breakdown và validation theo mô hình được duyệt | Payload builder, không cộng lại tổng | Có COMMON/duplicate ID tests; thiếu trùng ngữ nghĩa, thiếu hẳn khoản phí, breakdown |
| D3 | 400 DTO; 422 domain; 502 upstream; 504 transport timeout; domain outcomes trả 200 | Envelope có `code`; thống nhất `missing_inputs`; upstream sai schema; phân biệt absent và null | Map lỗi parser/domain/HTTP schema | Giữ code qua filter, map upstream/timeout | Có domain codes; thiếu HTTP mapping xuyên hai service |
| D7 | Hòa chính xác trả `recommendation=INDIFFERENT`, `status=OK` | Không đưa INDIFFERENT vào status; lựa chọn người dùng là trường riêng nếu lưu | Giữ exact comparison, schema enum | Không tự đổi recommendation khi làm tròn | Có fixture hòa; cần test gần hòa/serialization |
| D9 | Fraction/Decimal nội bộ; tiền output nguyên half-up; tỷ số chuỗi hữu tỉ | VND input có cho phần lẻ không; precision/scale; tổng vượt JS safe integer; đối soát các trường làm tròn | Validation giới hạn và serialization theo contract | Decimal strings, explicit BigInt serialization, kiểm number an toàn | Có decimal/half-up tests; thiếu biên số lớn và TS–Python round-trip |
| D10 | Version bắt buộc request/response; lưu snapshot nếu có persistence | Envelope, version unsupported/missing, health version | Kiểm/echo version tại adapter; core hiện reject field lạ | Gửi đúng version và kiểm response version | Chưa có version tests |
| D11 | Cost item có applies_to/basis/unit/amount/status/provenance | Danh sách TV5 thiếu `unit`; enum data status; hiệu lực; nguồn bắt buộc; COMMON thực tế | Schema cost item; không tự đọc DB/CSV | Chọn bản hiệu lực, lưu source metadata | Có basis/unit tests; thiếu provenance/overlapping tariff tests |

### Các nguyên tắc cần ghi rõ

- `COMMON` khai báo một lần và được tính một lần trong **mỗi** phương án, không phải cộng thêm lần nữa vào delta. Chỉ phân loại COMMON khi cùng nghĩa, giá và điều kiện áp dụng.
- ID trùng được core phát hiện; hai ID khác nhau cho cùng khoản phí hoặc phí đã nằm trong all-in **chưa được tự phát hiện**. Cần danh mục/coverage metadata được duyệt, không hứa loại bỏ mọi double counting chỉ bằng unique ID.
- Giá trị bắt buộc `null` dẫn tới `INSUFFICIENT_DATA`; thiếu cấu trúc request có thể là validation error. Cần danh mục bắt buộc để phát hiện khoản phí bị bỏ hẳn. Không dùng 0 thay cho chưa biết.
- Core hiện trả `missing_inputs`; giữ tên này là đề xuất để tránh đổi tên không cần thiết.
- Data status hiện là `real/estimated/synthetic`. `VERIFIED/CANDIDATE` nếu cần phải là chiều xác minh riêng; không đổi enum ngầm.
- Core chưa có breakdown; nguồn và hiệu lực chưa được echo đầy đủ. Những trường mẫu mới dưới đây cần triển khai sau approval.

## JSON mẫu — tất cả đều PROPOSED

Các ví dụ sau là **đề xuất giao diện, chưa phải payload gọi được hiện nay**. `contract_version="0.2-proposed"` chỉ là nhãn draft, không phải version đã phát hành. Không thêm trường `PROPOSED` vào JSON vì parser/schema cần được chốt riêng.

### Request nội bộ NestJS → Python — PROPOSED

Đề xuất dùng envelope chứa version/request ID và `input` cho domain. Backend ghép payload; public DTO không mặc nhiên nhận mọi field nội bộ. Không nhận quyền `allow_synthetic` từ frontend. Cách bật synthetic nội bộ để chạy ví dụ này còn chờ TV1/TV5 thống nhất; mặc định vẫn chặn.

Số liệu lấy từ base fixture F4 đã có, **SYNTHETIC TEST DATA, không phải giá cước thật**. `source_id=null` giữ đúng tình trạng fixture test không có nguồn vận hành; không phù hợp cho dữ liệu thật. Provenance test được truy qua fixture path và commit; production phải thống nhất source metadata riêng.

```json
{
  "contract_version": "0.2-proposed",
  "request_id": "SYN-F4-C2",
  "input": {
    "lot_id": "SYN-BASE",
    "containers": { "40FT": 20 },
    "cost_items": [
      { "item_id": "R_TRUCK", "applies_to": "ROAD", "basis": "PER_CONTAINER", "unit": "VND/container", "amount_vnd": 6000000, "status": "synthetic", "source_id": null },
      { "item_id": "M_DRAYAGE", "applies_to": "MULTIMODAL", "basis": "PER_CONTAINER", "unit": "VND/container", "amount_vnd": 1500000, "status": "synthetic", "source_id": null },
      { "item_id": "M_ICD_HANDLING", "applies_to": "MULTIMODAL", "basis": "PER_CONTAINER", "unit": "VND/container", "amount_vnd": 1200000, "status": "synthetic", "source_id": null },
      { "item_id": "M_BARGE_FREIGHT", "applies_to": "MULTIMODAL", "basis": "PER_TEU", "unit": "VND/TEU", "amount_vnd": 500000, "status": "synthetic", "source_id": null },
      { "item_id": "M_BARGE_TRIP", "applies_to": "MULTIMODAL", "basis": "PER_TRIP", "unit": "VND/trip", "amount_vnd": 30000000, "status": "synthetic", "source_id": null },
      { "item_id": "C_PORT_TERMINAL", "applies_to": "COMMON", "basis": "PER_CONTAINER", "unit": "VND/container", "amount_vnd": 2000000, "status": "synthetic", "source_id": null }
    ],
    "barge_capacity_teu": 100,
    "capacity_status": "synthetic",
    "risk": {
      "miss_probability": "0.05",
      "penalty_vnd_per_container": 10000000,
      "risk_beta": "0.10",
      "status": "synthetic"
    }
  }
}
```

Các basis hợp lệ đề xuất: `PER_CONTAINER → VND/container`, `PER_TEU → VND/TEU`, `PER_TRIP → VND/trip` (chỉ MULTIMODAL), `PER_LOT → VND/lot`. Chưa đề xuất basis theo km; cần trả lời ai chuẩn hóa trước.

### Response thành công, HTTP 200 — PROPOSED

Giữ tên trường core; thêm version/request ID và breakdown. Các dòng breakdown là số tiền đã nhân lượng, đơn vị VND; COMMON xuất một dòng nhưng tham gia cả hai tổng. Expected penalty là dòng riêng, không giả thành cost item nguồn. Tất cả số bên dưới suy ra từ fixture trên.

```json
{
  "contract_version": "0.2-proposed",
  "request_id": "SYN-F4-C2",
  "result": {
    "lot_id": "SYN-BASE",
    "status": "OK",
    "recommendation": "MULTIMODAL",
    "data_status": "synthetic",
    "containers": { "20FT": 0, "40FT": 20 },
    "total_teu": 40,
    "barge_trips": 1,
    "road_cost_vnd": 160000000,
    "multimodal_cost_vnd": 154000000,
    "common_cost_vnd": 40000000,
    "delta_vnd": 6000000,
    "unit_margin_vnd_per_container": 1800000,
    "fixed_difference_vnd": 0,
    "trip_fixed_cost_vnd": 30000000,
    "breakeven_containers_continuous": "50/3",
    "breakeven_min_containers": 17,
    "max_miss_probability_for_breakeven": "2/25",
    "multimodal_win_ranges": null,
    "missing_inputs": [],
    "notes": [],
    "breakdown": {
      "items": [
        { "item_id": "R_TRUCK", "applies_to": "ROAD", "total_vnd": 120000000 },
        { "item_id": "M_DRAYAGE", "applies_to": "MULTIMODAL", "total_vnd": 30000000 },
        { "item_id": "M_ICD_HANDLING", "applies_to": "MULTIMODAL", "total_vnd": 24000000 },
        { "item_id": "M_BARGE_FREIGHT", "applies_to": "MULTIMODAL", "total_vnd": 20000000 },
        { "item_id": "M_BARGE_TRIP", "applies_to": "MULTIMODAL", "total_vnd": 30000000 },
        { "item_id": "C_PORT_TERMINAL", "applies_to": "COMMON", "total_vnd": 40000000 }
      ],
      "expected_penalty_vnd": 10000000
    }
  }
}
```

`result` envelope và `breakdown` là mới, chưa có trong implementation. Cần TV5 xác nhận có dùng cùng envelope public/internal không. Không yêu cầu UI tự cộng breakdown để quyết định recommendation.

### Response thiếu dữ liệu, HTTP 200 — PROPOSED

Đây là **trích đoạn minh họa** response khi đặt `R_TRUCK.amount_vnd=null`, không phải schema đầy đủ. Các trường nhận diện/lượng có thể còn giá trị; các kết quả tiền/hòa vốn và recommendation không được giả định thành 0. Cần chốt đầy đủ nullability trong schema.

```json
{
  "contract_version": "0.2-proposed",
  "request_id": "SYN-F4-MISSING",
  "result": {
    "lot_id": "SYN-BASE",
    "status": "INSUFFICIENT_DATA",
    "recommendation": null,
    "data_status": "synthetic",
    "road_cost_vnd": null,
    "multimodal_cost_vnd": null,
    "delta_vnd": null,
    "missing_inputs": ["cost_items[R_TRUCK].amount_vnd"]
  }
}
```

### Error public, HTTP 422 — PROPOSED

Ví dụ biến thể gửi hai cost item cùng ID. `request_id`, `code` và `details` là đề xuất bổ sung vào envelope Backend; filter hiện tại chưa giữ các trường này. Version có thể null khi request thiếu hoặc sai version; cần chốt hành vi, không echo version không được hỗ trợ như đã chấp nhận.

```json
{
  "contract_version": "0.2-proposed",
  "request_id": "SYN-F4-DUPLICATE",
  "statusCode": 422,
  "error": "Unprocessable Entity",
  "code": "DUPLICATE_COST_ITEM",
  "message": "Khoản phí bị khai báo trùng trong yêu cầu.",
  "details": { "item_id": "C_PORT_TERMINAL" },
  "path": "/api/v1/hoa-von"
}
```

| Tình huống | HTTP public đề xuất | Body / lưu ý |
|---|---|---|
| Sai DTO public | 400 | Envelope validation thống nhất, chi tiết field; mã validation còn chờ TV5 |
| Domain reject | 422 | Giữ INVALID_INPUT/COST_UNIT_MISMATCH/DUPLICATE_COST_ITEM/SYNTHETIC_NOT_ALLOWED |
| Missing/unsupported version | Cần TV1/TV5 chốt | Mã máy đọc được; không gọi tính toán với version không hỗ trợ |
| Python không kết nối được/lỗi 5xx | 502 | OPTIMIZER_UNAVAILABLE; không lộ stacktrace nội bộ |
| Python response sai schema | Cần TV1/TV5 chốt | Đề xuất 502 với mã riêng hoặc mã upstream đã thống nhất |
| Quá thời gian chờ HTTP | 504 | OPTIMIZER_TIMEOUT; chưa chốt số timeout chính thức |
| Không hòa vốn/thiếu dữ liệu/không đủ capacity hoặc vượt risk | 200 | Giữ domain status; không biến thành lỗi transport |

### Quy tắc số học/serialization — PROPOSED

- Xác suất/β qua internal JSON dùng chuỗi thập phân; core tính chính xác, không dùng số đã làm tròn để quyết định.
- Tiền output là số nguyên VND half-up; n* và p* là chuỗi số nguyên hoặc phân số, không ép thành float.
- Nếu dùng JSON number cho tiền thì phải kiểm safe integer cả input, output và tổng; không chỉ từng đơn giá. Xử lý vượt giới hạn và precision/scale cần chốt trước triển khai.
- Core đang chấp nhận tiền có phần lẻ, trong khi DC đề xuất VND nguyên. TV1/TV5 phải chọn quy tắc tại API và phân biệt đơn giá, chi phí kỳ vọng, giá trị lưu trữ/hiển thị.
- Làm tròn từng field có thể gây lệch 1 VND khi đối soát tổng/delta; cần chốt giá trị canonical và cách kiểm breakdown. Không tự thay đổi recommendation để khớp số đã làm tròn.
- BigInt ở Prisma cần serialization rõ ràng; không gửi BigInt trực tiếp trong JSON. Chưa cần tạo domain tables chỉ để kiểm thử đường gọi F4, trừ khi snapshot persistence được đưa vào acceptance.

## Câu hỏi TV5 cần trả lời

1. Có dùng envelope version/request ID/input/result như mẫu không? Public DTO do người dùng gửi khác internal payload ở các trường nào?
2. Với biểu phí theo km, Backend gửi đơn giá và quãng đường hay thành tiền chuẩn hóa? Ai thực hiện phép nhân, lưu công thức và provenance?
3. Có bổ sung `unit` bắt buộc và giữ enum `real/estimated/synthetic` không? Verification status có tách riêng không?
4. Làm thế nào chọn giá theo ngày vận chuyển/dịch vụ; xử lý bản giá hết hạn hoặc chồng lấn? Public F4 cần ngày nào để chọn đúng giá?
5. Danh mục khoản phí bắt buộc, không áp dụng và đã bao gồm trong all-in được biểu diễn thế nào? Cách ngăn hai ID khác nhau đại diện cùng phí?
6. Có thống nhất `missing_inputs`, giữ domain `code` qua exception filter và phân biệt absent/null không?
7. Có giữ `INDIFFERENT` trong recommendation, dùng ROAD/MULTIMODAL và lưu lựa chọn thủ công riêng không?
8. Chọn precision/scale, giới hạn tiền, xử lý overflow và quy tắc đối soát số làm tròn nào? Breakdown cần thêm source/unit/quantity hay chỉ total?
9. Missing/unsupported version và upstream sai schema dùng HTTP/code nào? Response error version/request ID được điền thế nào khi request không hợp lệ?
10. Cơ chế nội bộ cho phép chạy synthetic test là gì khi frontend không được bật cờ? Ai cấu hình môi trường demo, và timeout F4 sẽ được đo/chọn thế nào?
11. Integration test thật sẽ khởi chạy NestJS/Python bằng cấu hình nào? TV5 có yêu cầu lưu snapshot trong P0 F4 hay để hạng mục riêng?

## Các điểm cần TV1/TV2/TV4 xác nhận

### TV1 — kỹ thuật và mô hình

- Xác nhận bảy D sau khi TV5 trả lời; không coi bảng PROPOSED là approval.
- Version envelope, schema response/error và numeric policy; giới hạn payload/scan cần được định nghĩa có căn cứ để API không quét không giới hạn.
- Core hỗ trợ lô trộn nhưng một số chỉ số hòa vốn là null; quyết định public API mở phạm vi nào sau xác nhận TV4.
- Bổ sung adapter, breakdown và tests; không kéo MILP/F5 async vào phạm vi F4.
- Đối chiếu spec v0.3 trong stash với implementation trước khi cập nhật tài liệu hiện có.

### TV2 — dữ liệu

- Mẫu cost item có unit/currency/status/source và bảng ánh xạ biểu phí; không tạo số vận hành để điền chỗ thiếu.
- Phân loại COMMON/ROAD/MULTIMODAL theo điều kiện thật, gồm VAT, minimum charge, all-in và hiệu lực.
- Tách fixture synthetic với dữ liệu có evidence; null nguồn trong ví dụ chỉ dành test, không gắn real hoặc VERIFIED.
- Capacity, rủi ro/π và các đầu vào còn thiếu phải giữ thiếu hoặc synthetic rõ ràng. Integration synthetic không chứng minh khả năng lập kế hoạch bằng dữ liệu thật.

### TV4 — nghiệp vụ

- F4 có cho lô trộn không; lô trả trọn chi phí các chuyến mở, không phân bổ chia sẻ F9 trong P0?
- π theo container và chỉ cộng rủi ro nhánh MULTIMODAL có đúng phạm vi demo/nghiệm thu không?
- Khi hòa, thiếu dữ liệu hoặc nhánh sà lan không khả thi, thông điệp/khuyến nghị cần trình bày thế nào? ROAD recommendation không phải chứng nhận tuyến xe đã khả thi vận hành.
- Cho phép synthetic demo ở môi trường nào, nhãn gì và có chấp nhận nghiệm thu integration bằng synthetic riêng với nghiệm thu dữ liệu thật không?

## Checklist hoàn tất việc chốt contract

Các ô dưới đây cố ý để trống. Chốt contract và chạy integration là hai mốc khác nhau.

- [ ] TV1/TV5 xác nhận bằng văn bản từng D1/D2/D3/D7/D9/D10/D11; ghi owner/ngày và điều kiện còn treo.
- [ ] TV4 xác nhận phạm vi nghiệp vụ F4; TV2 xác nhận cách diễn giải khoản phí và nguồn.
- [ ] Chốt public/internal request, response, error schema; version, nullability, enum, unit và provenance.
- [ ] Chốt breakdown, quy tắc all-in/COMMON/completeness và trách nhiệm chuẩn hóa phí.
- [ ] Chốt numeric policy: tiền nguyên/phần lẻ, Decimal strings, half-up, safe integer và overflow.
- [ ] Chốt missing/unsupported version, validation error, upstream schema error và HTTP mapping.
- [ ] Chốt quyền synthetic, nhãn, snapshot nếu thuộc scope; không cho frontend tự bật.
- [ ] Đối chiếu chọn lọc spec v0.3 trong stash, bảo toàn toàn bộ dữ liệu/routing/WIP.
- [ ] Sau approval, cập nhật contract/decision log/spec hiện có; không tạo tài liệu contract song song.
- [ ] TV1/TV5 thống nhất kế hoạch triển khai và test acceptance trước khi sửa code.

### Mốc triển khai kế tiếp, chưa thực hiện

- [ ] TV1: domain tests bổ sung → Python HTTP adapter/tests.
- [ ] TV5: DTO/public API/client/error mapping và tests.
- [ ] Test NestJS gọi Python thật: thành công, hòa, missing data, duplicate/unit error, version, synthetic guard và transport failures.
- [ ] Ghi kết quả chạy theo commit/config; chỉ kết luận **F4 Integration PASS — synthetic** khi test thật đáp ứng contract được duyệt. Mock-only và source test chưa chạy không đủ.
- [ ] Đánh giá readiness dữ liệu thật riêng sau khi TV2 có evidence phù hợp.

**Hiện trạng cuối draft: contract chưa được phê duyệt; integration chưa được kiểm thử trong phiên này; không có quyết định nào được Agent đánh dấu APPROVED.**
