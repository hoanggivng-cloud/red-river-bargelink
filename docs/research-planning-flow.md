# Luồng lập kế hoạch nghiên cứu có lưu DB

Phạm vi: người dùng giao nối dữ liệu và luồng chọn lô → tối ưu → lưu kế hoạch → kết quả ngày 14/12/2026. Đây là luồng **nghiên cứu bán giả lập**, không phải phê duyệt vận hành hay dữ liệu đơn hàng thật.

## Dữ liệu và kiến trúc

```text
TV2 source packages + Hybrid manifest đã ghim
  → import có kiểm SHA-256, transaction và khóa định danh
  → PostgreSQL: danh mục, lô, chuyến, hệ số giá, research_scenario
  → React chọn scenario/lô trong DB + mode + beta + epsilon/delta
  → NestJS kiểm source snapshot và đối chiếu các bản ghi DB
  → Python nội bộ tải lại source đã ghim, dựng đúng subset, kiểm input hash
  → MILP hiện có + validator độc lập
  → NestJS đối soát coverage/chi phí/CO₂e/rủi ro/lịch/sức chở/giới hạn
  → transaction lưu kết quả + assignments + attempt
  → GET /plans/:id và /plans/:id/allocations → F6 hiện có
```

Không sửa BASE CONTROL, các API F5 v1/v2 đã đóng băng hay gói evidence offline. Endpoint nội bộ mới là `/internal/v1/research-planning/solve`, không nhận payload hệ số tùy ý từ browser. Nó chỉ nhận ID scenario, ID lô nguồn, tham số mode/beta và hash input đã chọn; scenario đầu nguồn phải qua admission trước khi giải subset. Scenario bị từ chối không được thay bằng BASE hoặc một scenario khác.

`ResearchScenario` giữ full source snapshot + manifest hash + UUID bindings. Trọng lượng, penalty, điều kiện producer, provenance và tham số không có cột domain riêng được giữ trong snapshot này và snapshot kế hoạch. `LoHang`/`ChuyenSaLan` lưu các trường domain có sẵn. API đối chiếu lô/chuyến DB với nguồn trước solve và kiểm thời điểm cập nhật trước finalization; dữ liệu đã sửa bị từ chối, không âm thầm dùng hệ số cũ.

## Mapping nghiên cứu

- 30 scenario có 671 bản ghi lô, 1.666 container và 2.694 TEU cộng qua các kịch bản. Không coi tổng này là một tuần hoặc đơn hàng doanh nghiệp thật.
- Địa điểm DATA-18C giữ nguyên estimated/inactive/PENDING/unverified/logisticsReady=false; importer không nâng trạng thái.
- Nguồn lô dùng terminal `PORT001`; mapping domain nghiên cứu chỉ rõ điểm đến road là `PORT001_GATE`. Tuyến sà lan synthetic riêng nối `ICD001_BERTH` → `PORT001_BERTH`; không điền khoảng cách/tuyến hình học còn thiếu. Nguồn tọa độ Hybrid lịch sử và DATA-18C khác nhau được giữ tách provenance, không ghi đè để ép khớp.
- Lô, chuyến và các hệ số chi phí nhập vào domain đều `synthetic`. `BieuPhi` trong gói này là hệ số kịch bản đã tổng hợp, không phải báo giá vận hành và không được cộng lại như các phí thành phần. Chi phí rủi ro và phí mở chuyến do F5 tính theo input snapshot, không lấy một tổng dashboard làm hệ số.
- Mùa `dry`/`wet` map cùng enum domain cho nghiên cứu; không phê duyệt mapping vận hành DATA-19. Giờ chuyến là giả định; F6 không vẽ Gantt cho snapshot `research-planning.v1` như lịch chạy thật.
- Không sinh EIR đã xác nhận hoặc giả tạo plan/assignment để lấp bảng. Plan/assignment chỉ được tạo sau lần chạy solver thật; kết quả vô nghiệm/timeout không có phân bổ.

## Dựng môi trường riêng

Chạy PostgreSQL/PostGIS trước. Tạo **DB riêng** tên bắt đầu `bargelink_tv2_live_`; importer từ chối host khác `127.0.0.1` và tên DB khác prefix này. Không nới guard của importer TV2 để nhập vào DB chung.

Ví dụ PowerShell, thay port/credentials theo DB local đã chọn:

```powershell
cd E:\DATTSM\apps\backend
$env:DATABASE_URL='postgresql://bargelink:change_me@127.0.0.1:55440/bargelink_tv2_live_research_20261214'
npm ci
npx prisma migrate deploy
node -r ts-node/register scripts/import-tv2-coordinates.ts
node -r ts-node/register scripts/import-tv2-research-routes.ts
npm run research:import
```

Nhập lại cùng source snapshot bỏ qua scenario đã có, không tạo trùng. Snapshot khác hash phải báo conflict. Nếu người dùng đã sửa bản ghi domain, importer không tự ghi đè; solve sẽ yêu cầu đối chiếu lại dữ liệu đó.

Khi dùng Compose, `.env` gốc đặt `POSTGRES_DB` đúng DB nghiên cứu đã tạo, `RESEARCH_PLANNING_ENABLED=true`, và CORS/API URL tương ứng. DB đang tồn tại không tự tạo database mới khi đổi biến `POSTGRES_DB`; phải tạo DB riêng và migrate/import trước. Áp app bằng:

```cmd
docker compose up -d --no-deps --build optimizer backend frontend
```

`--no-deps` tránh tái tạo DB đang dùng. Compose mount `data/` read-only vào `/research/data` ở NestJS và Optimizer. Chạy host thì dùng `RESEARCH_DATA_ROOT` (NestJS) và `F5_RESEARCH_ROOT` (Python) trỏ repo root. Python và Backend đều phải có `RESEARCH_PLANNING_ENABLED=true`; Backend chỉ chấp nhận cờ ở development/test. Default vẫn false. Không bật worker BASE cho luồng đồng bộ này.

## API và thao tác giao diện

1. `GET /api/v1/research-planning/scenarios` trả scenario đã nhập và các lô hiện có trong DB, nhãn synthetic, tham số tham khảo.
2. Trong **Backend → Lập kế hoạch → Kế hoạch tuần**, chọn scenario, chọn các lô cùng scenario, mode và beta. Balanced yêu cầu epsilon kgCO₂e; green yêu cầu delta VND. Không dùng ngưỡng container cứng.
3. `POST /api/v1/research-planning/plans`: `scenarioId`, `shipmentIds` (UUID domain, duy nhất, tối đa 120), `mode`, `betaBps`, optional `epsilonKgco2e`/`deltaVnd` và `idempotencyKey` UUID.
4. Browser chỉ gửi tham số và UUID, không gửi hệ số giá/phát thải. NestJS dựng input từ source đã ghim và kiểm DB. Python giải trong budget 45s; HTTP deadline 60s và browser 70s.
5. Cùng idempotency key + cùng request trả kế hoạch cũ, không gọi solver/lưu phân bổ lần hai; khác input bị 409. Sau lỗi/crash không tự redispatch. Lần chạy hết lease được đánh failed khi replay; chọn **Chuẩn bị lần chạy mới** để dùng key mới.
6. **Mở kết quả đã lưu** dùng API đọc hiện có. Reload hoặc mở lại bằng Plan ID vẫn đọc snapshot/assignments đã persist. Dashboard tổng hợp toàn bộ DB, không chỉ scenario đang chọn.

Gate nghiên cứu không thay thế đăng nhập thật. Container Backend publish loopback theo Compose; không bật tính năng này trong production hoặc tự mở ra LAN công cộng. Luồng EIR browser, F4 trên lô vận hành, baseline F7, what-if và operator authentication có phạm vi riêng, không được coi đã hoàn thành bởi tác vụ này.

## F4 Total Logistics Cost theo giả định nghiên cứu

**Backend → Lập kế hoạch → Hòa vốn nhanh → Mô phỏng TLC có giả định** dùng overlay `data/research/f4-total-logistics-v1-2026-12-14/` trên Hybrid gốc. [Bảng phí, phạm vi và mapping](../data/research/f4-total-logistics-v1-2026-12-14/README.md) ghi rõ từng khoản, trạng thái SOURCE_BASED/DERIVED/ASSUMED/MISSING, bao gồm hay tính riêng. Overlay có manifest/hash riêng; 99 nguồn/giả định được bổ sung vào registry, giữ nguyên các dòng cũ. Không thay dữ liệu Hybrid hoặc trạng thái PENDING.

- `POST /api/v1/research-planning/total-cost/options`: `scenarioId`, `shipmentIds`, `betaBps`. Backend kiểm DB/source và điều kiện từng lô/tổng tập lô, trả chuyến phù hợp.
- `POST /api/v1/research-planning/total-cost`: thêm `tripId`, `profileId=TLC_RESEARCH_SEPARATE_V1`. Không nhận giá hoặc provenance do browser tự khai.
- Tập lô cùng KCN/tuyến giá; hỗ trợ 20/40ft trong tổng tiền. Với lô trộn không tự tạo một n_min scalar. Tập khác tuyến/penalty policy cần TV1 thống nhất contract trước; không ngầm lấy giá bình quân.
- NestJS ánh xạ ledger sang contract f4.1 không đổi, gọi HTTP lõi TV1 cho baseline và từng sensitivity, kiểm khớp từng aggregate/tổng tiền/chênh lệch trước khi trả. Không đọc fixture làm kết quả runtime.
- Charter tính một phí chuyến cho toàn tập lô, không cộng giá slot và không phân bổ xuống lô. Sensitivity `CAPACITY_STEP` kiểm bậc hai chuyến với nhu cầu giả định vượt một sức chở; không đặt thêm chuyến thật hay nới F5 R5.
- Kết quả **ASSUMED_NOT_VERIFIED**, đủ số trong phạm vi giả định, không phải báo giá. Khoản MISSING chỉ được coi bao gồm/không phát sinh khi ghi rõ giả thuyết; không gán giá thiếu bằng 0. Giá lịch sử 2024–2026 giữ cho tuần 2027 bằng giả định.
- F4 TLC bổ sung phí chưa có trong hệ số F5 Hybrid hiện tại. Hai màn hình chưa đồng nhất phạm vi chi phí; không so trực tiếp tổng tiền hoặc dùng n_min sửa phân bổ F5.

Ví dụ thực chạy `HYB_MEDIUM_WET_R3`: L002 (2×20ft, KCN007), J1: ROAD 12.880.400 VND, đa phương thức 11.703.920 VND, chênh 1.176.480 VND/9,13%, n_min=1. Tập L002+L011 (3×20ft), C1: ROAD 19.320.600 VND, charter 121.295.880 VND; n_min=46 container/46 TEU, khi stress phí charter thấp/cao thì 37/55. Đây là mô phỏng có nguồn và giả định, không phải tiết kiệm đã xác minh. Giả thuyết TTL đã bao gồm phí nhận xe HICT/nhiên liệu có thể đảo kết luận của lô định kỳ; phải xem độ nhạy.

Kiểm tra live TLC (chỉ tính toán/đọc, không ghi kế hoạch):

```powershell
cd E:\DATTSM\apps\frontend
$env:BARGELINK_TLC_LIVE_API_URL='http://127.0.0.1:3000/api/v1'
node --test tests/research-total-cost.test.mjs
```

## F4 chỉ dữ liệu nguồn, không bổ sung giả định

Trong **Backend → Lập kế hoạch → Hòa vốn nhanh → Chỉ dữ liệu nguồn**, chọn Scenario → Lô hàng → Chuyến. `GET /research-planning/breakeven/options?scenarioId=...&shipmentId=...&betaBps=1000` trả điều kiện và chuyến được chọn; `POST /research-planning/breakeven` chỉ nhận `scenarioId`, `shipmentId`, `tripId`, `betaBps`. Không nhận bảng phí tùy ý từ browser. Backend đối chiếu DB/package và kiểm tra lại điều kiện trước khi gọi lõi TV1 `/v1/breakeven` f4.1; F4 không ghi kế hoạch hay thay phân bổ F5.

Kết quả gồm assessment so sánh chi phí, chênh lệch VND/%, ngưỡng động và đơn vị, metadata version/hash/nguồn, cùng hệ số tham khảo tách riêng. Thiếu khoản phí bắt buộc hoặc chưa xác nhận phạm vi phí thì assessment `INSUFFICIENT_DATA`, không khuyến nghị hay công bố ngưỡng. Với Hybrid immutable hiện tại, H13/H14 và phí nhận xe/nhiên liệu/nâng hạ còn thiếu ánh xạ phạm vi, nên chưa có tổng/điểm hòa vốn Hybrid đầy đủ. Không lấy kết quả fixture thay vào chỗ thiếu.

Định kỳ mua slot không bị cộng phí thuê chuyến. Charter hiển thị tổng phí chuyến để tham khảo; phần phân bổ cho lô và tổng đa phương thức để trống khi chưa có quy tắc chia phí. f4.1 chưa hỗ trợ phân bổ phí nhiều lô; TV1 cần quyết định contract trước khi TV5 ánh xạ. Chuyến phù hợp theo lịch/gross giả định nghiên cứu không đồng nghĩa có chỗ hoặc đã được duyệt vận hành. n_min chỉ có ý nghĩa trong phạm vi đơn giá/loại container/risk cố định; thay nhu cầu phải kiểm tra lại sức chứa/lịch/gross. Không dùng n_min chặn F5.

Kiểm thử F4 live riêng, chỉ tính toán và đọc dữ liệu, không chạy bộ test F5 tạo kế hoạch:

```powershell
cd E:\DATTSM\apps\frontend
$env:BARGELINK_F4_LIVE_API_URL='http://127.0.0.1:3000/api/v1'
node --test tests/research-breakeven.test.mjs
```

Python F4 cần opt-in `OPTIMIZER_ALLOW_SYNTHETIC=true` cho dữ liệu synthetic; Compose gắn cờ này với research planning đã bật, chỉ dùng nội bộ. Không thay đổi trạng thái phê duyệt dữ liệu. Các test đủ phí/sensitivity dùng bản sao fixture synthetic được ghi rõ là kiểm thử, không phải kết quả Hybrid vận hành.

## Kiểm tra

- Backend: lint, typecheck, build, Jest; `research-result.spec.ts` kiểm response thật trong evidence và các sai lệch hash, coverage, coefficient, risk, tổng, phí mở chuyến, scope/status; controller tests kiểm validation và gate.
- Python: `pytest tests/test_research_planning.py` chạy core thật cho ba mode, subset, vô nghiệm, digest và lô sai; `ruff check .`.
- Frontend: lint/typecheck/build và full Node tests. Live opt-in test đi qua production API client và F6 adapter:

```powershell
cd E:\DATTSM\apps\frontend
$env:BARGELINK_RESEARCH_PLANNING_LIVE_API_URL='http://127.0.0.1:3000/api/v1'
node --test tests/research-planning.test.mjs
```

Live test tạo plan thật trong DB nghiên cứu; kiểm cả ba mode, đọc lại, idempotency, subset, vô nghiệm và foreign scenario ID. Không chạy test ghi trên production/shared DB. Kết quả thực chạy từng phiên ghi ở PROJECT_MEMORY và evidence riêng; các lệnh trong tài liệu không tự mang nghĩa PASS.
