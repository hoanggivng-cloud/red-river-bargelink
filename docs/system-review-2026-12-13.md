# Rà soát luồng hệ thống — 13/12/2026

Phạm vi: mã local trên `main`, HEAD `8aff8e7ae980ca1f0dede62c44ed6d74b21b7d03`. Đã đọc AGENTS và PROJECT_MEMORY, đối chiếu Git; trước kiểm tra chỉ PROJECT_MEMORY có thay đổi được giữ nguyên. Không fetch remote, không đổi code nghiệp vụ, DB, gate, stash, commit hoặc push. Kết quả dưới đây là kiểm tra mã và lệnh chạy hôm nay; không dùng kết quả lịch sử để báo PASS.

**Kết luận: chưa hoàn thiện luồng vận hành đầu cuối.** Có các luồng Mock, BASE HTTP nghiên cứu, Hybrid offline và API đọc/CRUD riêng. Những nhánh này chưa tạo thành một luồng chung từ lô trong DB đến nghiệm tối ưu được lưu, đọc lại, so baseline và xuất báo cáo. Các khóa chủ động là ranh giới hiện tại, không phải lỗi cần bỏ khóa để ép chạy.

## Các khoảng trống ưu tiên cao

| Mức | Phát hiện và tác động | Bằng chứng hiện tại | Hướng xử lý / owner |
|---|---|---|---|
| P0 | F2 → F5 → lưu plan chưa nối ở API công khai. Chọn lô DB chưa thể sinh một plan được lưu và mở lại ở F6. | `apps/backend/src/plans/plans.controller.ts` chỉ có GET; `apps/frontend/src/services/apiDataService.ts` trả lỗi 501 cho `createWeeklyPlan`. Backend có worker/repository nội bộ, không có nghĩa browser đã gọi được luồng này. | TV1/TV5/TV6 thống nhất contract ghi, quyền và nguồn input; nối execution, validation và transaction lưu kết quả. |
| P0 | F4 trên lô Backend chưa dùng được. | Nút submit trong `apps/frontend/src/components/planning/BreakevenPanel.tsx` bị disabled khi `dataMode === 'api'`. BASE research adapter riêng ghim dữ liệu nghiên cứu; không tính trực tiếp từ lô DB đang chọn. | TV1/TV2/TV5/TV6 chốt mapping giá, tuyến, đơn vị, sức chở và nguồn hợp lệ. |
| P0 | F3 browser chưa hoàn tất upload → OCR → sửa → xác nhận/từ chối. | `LiveEirHistory.tsx` khóa fieldset; dataService EIR chưa nối API mutation. Backend có workflow được gate và bảo vệ riêng. | TV3/TV5/TV6 nối quyền/operator identity và UI với workflow hiện có. |
| P0 | F7 chưa có baseline vận hành trên cùng plan/input. | `getPlanComparisonBaselines` trong `apiDataService.ts` trả 501. Hybrid UI so ba objective mode evidence offline; không thay thế all-road và heuristic trên lô DB. | TV1/TV5/TV6 nối baseline và kiểm tra cùng input/snapshot/đơn vị. |
| P0 | F6 Hybrid chưa có Gantt được xác minh. | `apps/frontend/src/utils/hybridResearch.ts` đặt `ganttEligible: false`, ghi thiếu căn cứ lịch/độ trễ. Bản đồ có marker, chưa chứng minh route geometry thật. | TV2 xác minh lịch/tuyến; TV1/TV5/TV6 chốt và render trường thời gian có nguồn. |
| P0 | Dữ liệu TV2 nghiên cứu chưa đủ điều kiện làm input vận hành. | Importer/handover giữ PENDING, inactive và logisticsReady=false; shipment service từ chối TV2 chưa fieldVerified/logisticsReady. Seed không tạo domain data. | TV2/TV5 xử lý readiness theo bằng chứng và contract; không tự nâng cờ. Chưa đọc được DB hiện tại nên không khẳng định số lượng row hôm nay. |

## Các điểm chưa khớp và chức năng tiếp nối

1. **F3 contract chưa đồng bộ:** `apps/frontend/src/types/eir.ts` vẫn `0.2-proposed`, transaction chỉ GATE_OUT/GATE_IN; Mock validation/fixtures dùng version đó. Backend extraction/validation dùng `0.3-proposed`; Python hỗ trợ thêm BARGE_LOAD/BARGE_DISCHARGE. Đây là chênh lệch ở workspace Mock/F3; không kết luận API đọc EIR live đang parse sai. Trước khi nối mutation phải thống nhất schema và semantics gate-to-gate/berth-to-berth. Thông báo `eirApiNotImplemented` còn nói Backend chưa có EIR controller và docs v0.2, đã lỗi thời.
2. **F10 chưa lấy dữ liệu EIR live:** `MockEirTravelTimePanel.tsx` import request/response JSON đóng gói. Python có thống kê confirmed, nhưng chưa chứng minh luồng EIR confirm trong DB → thống kê live → cập nhật mô hình thời gian optimizer. F10 fixture identity hôm nay PASS, không còn dùng lỗi fixture lịch sử để báo FAIL.
3. **Tọa độ khác snapshot:** `researchNodes.ts` dùng PORT001_BERTH = 20.790485/106.912229; DATA-18C `coordinate_decisions.csv` = 20.802075/106.905131. Hai nguồn/version đang tách biệt, không phải tự động sai vì khác nhau; cần owner chốt nguồn khi hợp nhất map và optimizer, không tự ghi đè dữ liệu nghiên cứu đã ghim.
4. **P1 chưa hoàn tất vận hành:** F8 lock chỉ Mock; F9 API chia phí chưa có contract endpoint; F12 A/B offline không chạy What-if mới; F13 xuất được evidence nghiên cứu nhưng chưa chứng minh xuất plan vận hành mới lưu. Ưu tiên khép P0 trước.
5. **Khả năng dựng lại demo:** seed hiện chỉ in thông báo, không tạo domain data. DB snapshot demo không nằm trong repo; hướng dẫn chưa được chạy trên clone sạch. Không thể cam kết máy khác sẽ có dashboard/EIR/lô như máy từng nghiệm thu.

## Kiểm tra thực chạy hôm nay

| Kiểm tra | Kết quả | Phân loại |
|---|---|---|
| Frontend lint | PASS | ESLint chạy xong, không báo lỗi. |
| Frontend typecheck và build | FAIL | Thiếu `leaflet`/type declarations trong môi trường cài đặt hiện tại; package đã khai báo trong package.json. |
| Frontend toàn bộ tests, rerun ngoài sandbox | 124 PASS / 6 SKIP / 1 FAIL | File `f1-f2-live-api.test.mjs` không load được `exceljs` từ Backend, lỗi setup. Lần đầu sandbox chặn spawn EPERM; không coi đó là lỗi ứng dụng. |
| Backend lint/typecheck/build | FAIL | Generated Prisma client cũ, thiếu enum/model; thiếu packages như canonicalize, exceljs, @fast-csv/parse và @types/multer. Build báo 195 lỗi. Chưa kết luận đây là 195 lỗi logic. |
| Backend Jest | 16 suite PASS / 42 FAIL / 3 SKIP; 125 test PASS / 3 SKIP | Nhiều suite không load được do dependencies/generated client; tổng test không bao gồm test chưa load. |
| Optimizer Ruff | PASS | Toàn service. |
| Optimizer pytest toàn bộ | BLOCKED | 8 collection errors, thiếu `rfc8785`/`jsonschema` trong .venv hiện tại. |
| Optimizer focused `test_breakeven.py`, `test_units.py` | 129 PASS | Không thay cho test MILP/HTTP/interop/performance. |
| OCR Ruff | FAIL | B008 tại `services/ocr/src/bargelink_ocr/validation.py:98`, default argument `ReviewConfig()`. |
| OCR pytest toàn bộ | BLOCKED | 12 collection errors; thiếu python-multipart và dependencies công cụ/fixtures. 3 skip tại collection. |
| OCR focused ISO6346/validation/contract examples/stats | 72 PASS, 1 warning | Pydantic serializer cảnh báo transaction_type string trong test stats. Không thay cho OCR ảnh/HTTP/performance. |
| TV2 inventory `build_inventory.py --check` | PASS | 8 source entries khớp hashes/counts đã ghim. |
| Evidence checker | PASS_WITH_LOCAL_ONLY_NOT_VERIFIED | 17.317 tham chiếu PASS, 27 LOCAL_ONLY_ABSENT, không có FAIL; các tham chiếu thiếu hợp lệ chưa được xác minh, không phải 27 file duy nhất. Kiểm file/hash không đồng nghĩa mọi số liệu đã được thẩm định ngữ nghĩa. |
| HTTP localhost:3000 health/shipments/plans/locations và :5173 | Không kết nối được | Không có live E2E/browser/DB verification trong lượt này; không xác định là server dừng hay mạng bị hạn chế từ kết quả này. |

Full frontend log và evidence log nằm local tại `.cache/system-review-2026-12-13-{frontend,evidence}.log` (không dùng làm artifact commit). Môi trường có dependency drift so với lock/metadata; chưa cài lại dependencies, generate Prisma hay bật service trong lượt kiểm tra này.

## Thứ tự hoàn thiện và nghiệm thu

1. Dựng môi trường test riêng đúng lock/dependencies, generate Prisma từ schema hiện tại; rerun build/lint/tests để xác định lỗi code còn lại. Không migrate/seed vào DB đang dùng chung.
2. TV2/TV5 chốt nguồn dữ liệu đủ điều kiện cho luồng thử nghiệm được gắn nhãn rõ; TV3/TV5/TV6 đồng bộ OCR contract và quyền xác nhận.
3. TV1/TV5/TV6 nối một lát cắt F2 → request mapping → F5 → validator → lưu plan/assignments/snapshot → F6 đọc lại. Giữ whole-lot và R1–R7; không thêm ngưỡng container cứng từ F4.
4. Nối all-road/heuristic F7, Gantt có nguồn và xuất báo cáo từ cùng plan đã lưu. Nối EIR confirmed vào thống kê và mô hình thời gian bằng quy tắc đã duyệt.
5. Chạy một kịch bản trình duyệt đầu cuối trên DB test riêng, reload vẫn đọc đúng plan, đối chiếu tổng chi phí/CO2e/TEU/allocations/export và 0 vi phạm. Chạy riêng tiêu chí 120 lô/60s, Monte Carlo trước/sau, OCR 100 phiếu/accuracy/latency; các tiêu chí này chưa được kiểm trong lượt này.
