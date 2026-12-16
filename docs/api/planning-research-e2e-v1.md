# Planning Research E2E v1

Phạm vi: test-only, `APPROVED_RESEARCH_ONLY`. Không chứng minh MILP thực thi, Python HTTP tương thích, hoặc nguồn vận hành đã được duyệt. Không thêm public POST hay bật worker trong ứng dụng.

## Luồng kiểm thử

`apps/backend/src/plans/planning-research-e2e.integration.spec.ts` dùng các thành phần thật hiện có:

1. `prepareBaseResearchRun` đọc `data/research/research-dataset-v1-2026-11-24/runs/base-control-approved-v1-2026-11-24/`, gồm `decision.json`, `manifest.json`, `run_manifest.json`, `verification.json`, `f5_input.json`, `preparation.json`, `tv1_parameters.approved.csv` và các nguồn được adapter khóa hash.
2. Trust anchor Backend xác minh đúng `TV1_BASE_CONTROL_APPROVED_20261124`, approval, artifact/source hashes và lineage; tạo `planning-research-source-package.v1`, chạy Source Authority, F5 Mapper/Boundary và Preparation. Không dùng scenario BASE REVIEW.
3. Repository reserve snapshot bất biến trong PostgreSQL; kiểm replay/conflict và concurrent reservation.
4. Worker `runOnce()` claim, kiểm snapshot và commit dispatch marker; HTTP server loopback đọc marker từ DB trước khi trả response. Không khởi chạy polling lifecycle.
5. Dùng `F5HttpAdapter` và `NodeF5HttpTransport` thật. Server kiểm nguyên `f5_input` bằng snapshot đã chuẩn bị, trả fixture `TEST_ONLY_NO_SOLVER`: `TIMEOUT`, `TIME_LIMIT`, metrics null, không có assignments/trip costs.
6. Repository lưu terminal `timed_out` và attempt/result digest; kiểm chống finalize lần hai. Nest application test dùng controller/service GET thật để đọc snapshot, status, solverVersion, null totals và allocations rỗng.
7. Sau mỗi test, xóa riêng allocations/attempts/plans theo scope UUID của suite, trong transaction; xác minh không còn các bản ghi đó. Đóng worker, HTTP server, Nest app và Prisma khi kết thúc.

Các flags integration/worker chỉ bật trong `ConfigService` của test gọi `runOnce()`. Không đổi cấu hình triển khai. Mock HTTP không chạy Python và không phải kết quả tối ưu thành công.

## Giới hạn domain bindings

| Model | Kết quả đối chiếu |
|---|---|
| `Tuyen` | Cần FK tới hai `DiemNut`; external IDs chưa tự chứng minh có domain rows trong DB. |
| `LoHang` | Cần FK origin/destination; UUID nghiên cứu deterministic hiện chỉ là binding trong snapshot. |
| `ChuyenSaLan` | Cần `routeId` và `season` bắt buộc. Nguồn không cho phép suy diễn season từ ngày hoặc nhãn BASE. |
| `KeHoach` | Có thể reserve snapshot chuẩn bị mà không tạo các shipment/trip domain rows. |
| `PhanBo` | Cần shipment FK và trip FK khi đi barge; không tạo allocations khi thiếu nguồn domain hợp lệ. |

Evidence cụ thể: `apps/backend/prisma/schema.prisma` khai báo `ChuyenSaLan.season: Season`; `data/research/capacity-v1-2026-11-23/model_config.json` ghi season còn thiếu/chưa xác minh và LOW/BASE/HIGH không phải mùa đã hiệu chuẩn. Vì vậy test không seed chuyến bằng giá trị tự chọn. Toàn bộ 16 shipments, 2 trips, 25 containers, 38 TEU và 53 tham số vẫn được xác minh trong snapshot/payload.

Atomic finalization ở luồng BASE này chỉ được chứng minh cho response không có nghiệm. Test PostgreSQL repository hiện có chứng minh transaction allocations thành công, duplicate protection và rollback khi FK lỗi bằng fixture test riêng; đó không phải FK-binding của BASE hay nghiệm MILP thật. Gate còn thiếu: TV2/Backend cung cấp và duyệt source-backed domain projection, bao gồm season, rồi bổ sung E2E allocation/readback với chính bộ BASE.

## Recovery và failure coverage

| Coverage | Suite |
|---|---|
| Concurrent reservation, cùng fingerprint replay, khác fingerprint conflict | Research E2E |
| Dispatch marker đã commit trước HTTP | Research E2E |
| Mock TIMEOUT, reset kết nối, malformed HTTP response; không dispatch lại | Research E2E |
| Crash trước marker: hết lease được reclaim, worker cũ bị fenced | Research E2E |
| Crash sau marker: `failed` + `EXECUTION_OUTCOME_UNKNOWN`, không gửi HTTP | Research E2E |
| Hết lease trong lúc HTTP: recovery xử lý ambiguous, response cũ không ghi đè | Research E2E |
| Duplicate finalization | Research E2E và repository integration |
| DB trigger chặn sửa snapshot/hash; rollback atomic allocations; concurrent claims | Repository integration hiện có |
| HTTP deadline, retry tối đa một lần, không retry timeout/reset | Adapter tests hiện có |

Research suite có 7 tests; repository suite có 35 tests. Không nhân bản các tests invariants đã có và không dùng mocks thay cho PostgreSQL concurrency.

## Chạy lại trong DB cô lập

Chỉ dùng container test mới, không dùng DB phát triển có dữ liệu, DB dùng chung hoặc production. Worker scan không scope theo test nên database phải dành riêng cho lượt chạy và chạy tuần tự (`--runInBand`). URL phải loopback và tên DB kết thúc `_test`. Không chạy hai test processes đồng thời trên cùng DB.

Ví dụ từ thư mục gốc repository (cần Docker/PostGIS):

```sh
docker run -d --rm --name planning-research-e2e-test \
  -p 127.0.0.1:55439:5432 \
  -e POSTGRES_DB=planning_research_test \
  -e POSTGRES_PASSWORD=isolated_test_only \
  postgis/postgis:16-3.5
docker exec planning-research-e2e-test pg_isready -U postgres
cd apps/backend
export DATABASE_URL='postgresql://postgres:isolated_test_only@127.0.0.1:55439/planning_research_test'
export PLANNING_DURABLE_TEST_DATABASE_URL="$DATABASE_URL"
export PLANNING_RESEARCH_E2E_REQUIRED=1
npx --no-install prisma migrate deploy
npm test -- --runTestsByPath \
  src/plans/planning-execution.repository.integration.spec.ts \
  src/plans/planning-research-e2e.integration.spec.ts --runInBand
docker stop planning-research-e2e-test
```

Chờ `pg_isready` thành công trước migrate. Password trên chỉ là credential container dùng một lần. Port bận thì chọn port loopback khác. Dừng container cả khi test thất bại; `--rm` xóa container/DB test. Không reset DB tồn tại.

CI `.github/workflows/ci.yml`, job `planning-durable-postgres`, giữ nguyên migrate-from-empty, SQL object checks và upgrade preservation; thêm research suite vào lệnh PG hiện có. `PLANNING_RESEARCH_E2E_REQUIRED=1` làm suite lỗi ngay nếu thiếu URL, thay vì âm thầm skip. Unit run không có URL vẫn được phép skip các opt-in PostgreSQL suites; CI PG và lượt xác minh tích hợp bắt buộc chạy chúng.

## Python và public POST gates

Trong cây source hiện tại, `services/optimizer/src/bargelink_optimizer/app.py` chỉ có `GET /health`; `milp.py:solve_plan()` ném `NotImplementedError("TODO W3: milp")`. Chưa có `POST /internal/v1/f5/solve`, request/response implementation hoặc đường chạy MILP thật cho harness này. Các dependencies solver trong package không chứng minh implementation đã có.

TV1 cần cung cấp endpoint theo `planning-optimizer-http.v1`/`f5-offline.1`, solver thật, correlation/hash/precision/status/retry behavior và kiểm thử HTTP interoperability. Baseline TV5 không phải xác nhận TV1 đã triển khai.

Public POST vẫn gated bởi auth principal/idempotency scope; projection và source-read/reservation transaction nhất quán; source-backed domain bindings/cost inputs; Python interoperability và deployment/mTLS gates. Milestone này không thay các quyết định D1–D14, schema/migrations hoặc source approval.
