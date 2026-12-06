# F5 offline synthetic — f5-offline.1 — TV1

Ngày triển khai: 17/11/2026. Phạm vi theo nhiệm vụ người dùng: chạy MILP offline trên synthetic, không phải hợp đồng API F5 đã được TV1/TV5 duyệt và không phải dữ liệu vận hành.

## 1. Phần được tái sử dụng

`toy_milp.py` đã có biến y/x/z, OR-Tools/SCIP, chi phí kỳ vọng và R1–R7 cho nhiều lô/nhiều chuyến. `toy_validator.py` đã kiểm tra độc lập bằng số học, thời gian và Fraction, cùng ví dụ tính tay ba lô/hai chuyến. Không viết lại các ràng buộc hoặc thay công thức.

Nâng cấp thêm: envelope kiểm dữ liệu/cấu phần phí, kết quả phân bổ theo ID, breakdown, validator kế hoạch lưu ra JSON, CLI, seed và fixture generator có provenance. `milp.solve_plan()` và `validator.validate_plan()` hiện là entry point offline; FastAPI app không thêm route.

## 2. Phạm vi và các quyết định giữ nguyên

- Chỉ `data_status=synthetic`, `model.status=synthetic`. `contract_version=f5-offline.1` riêng cho bài tập offline, không thay f4.1 hoặc bản đề xuất F5 public.
- Một ICD và một cảng đích trong mỗi input như toy; nhiều KCN, nhiều lô, nhiều chuyến. Không tự mở rộng mô hình đa ICD/đa đích.
- Mỗi lô giữ nguyên cả lô, chọn ROAD hoặc một chuyến MULTIMODAL. Có n20/n40; số container tính phí = n20+n40, TEU = n20+2*n40.
- Capacity chẵn theo sandbox hiện có; capacity lẻ còn ngoài phạm vi do quyết định D12 chưa chốt. Không bỏ guard cũ chỉ để chạy thêm input.
- K (`max_chartered_trips`) và ε (`emission_cap_kgco2e`) phải là số nguyên khai báo rõ; không tự định nghĩa ý nghĩa null. Capacity là giá trị đầu vào đã chọn theo kịch bản/mùa, không tự suy ra mùa hay sức chở.
- R7 dùng hệ số tổng theo lô/phương án nhập sẵn, chỉ để giữ ràng buộc gốc và kiểm thử. Không xây mô hình GLEC/CO2e, không suy ra hệ số phát thải từ khoảng cách.
- R3 kiểm sẵn sàng + drayage ≤ giờ chạy, giờ đến + buffer ≤ cut-off và đúng cảng. Dấu bằng được phép như toy. ROAD được giả định đã khả thi vận hành ở đầu vào; chưa có mô hình giờ xe tới cảng/rủi ro ROAD.
- R4 dùng p_bps/10000 nhập sẵn; p=β được phép. Không chạy Monte Carlo.
- Chỉ tối thiểu hóa chi phí kỳ vọng đã có trong MILP spec; chưa triển khai BALANCED/GREENEST, F7 hoặc quy tắc phá hòa nghiệp vụ mới.

Các giới hạn này phải được giải quyết qua quyết định nhóm trước khi tích hợp production; tám fixture không thay thế nghiệm thu hệ thống.

## 3. Chi phí và input

Các fixture trong `services/optimizer/tests/fixtures/f5/*.json` là request đầy đủ và có thể sửa để thử nghiệm.

- `model`: ToyInput có các hệ số MILP aggregate; dùng lại validation gốc về ID, UTC, số lượng, thời gian, capacity và khóa lô.
- `road_costs`: đúng một record mỗi shipment, basis VND/container.
- `multimodal_costs`: đúng một record mỗi cặp shipment/trip, basis VND/container.
- `trip_costs`: đúng một record mỗi trip, basis VND/trip.
- Mỗi record có components gồm code và amount_vnd nguyên không âm, khai báo rõ. Tổng components phải bằng hệ số aggregate tương ứng; thiếu record, null/giá lẻ/bool hoặc tổng lệch bị từ chối.

Trong fixture, ROAD tách TRUCK_DIRECT/TOLL/PORT_FEE. MULTIMODAL tách DRAYAGE/ICD/LIFTING/BARGE_VARIABLE/PORT_FEE; chi phí chuyến là BARGE_FIXED. Đây là nhãn phân rã synthetic, không phải catalog phí F5 được ban hành hoặc biểu phí thật.

Không có quy tắc tự gán giá, tự coi khoản thiếu là 0 hoặc tự áp dụng miễn/giảm phí. Các khoản đã bao gồm trong all-in phải được người chuẩn bị input tách đúng; unique code chỉ chặn trùng code, không chứng minh hai code khác nhau không trùng nghĩa. Không tự mang quy tắc catalog F4 sang F5.

Đơn giá áp dụng cho mọi container trong cùng lô. Để hai loại 20/40 có đơn giá khác nhau, chuẩn bị hai lô tương ứng; chưa thêm tariff PER_TEU hay phí chia sẻ F9 vào contract offline.

## 4. Solver, tiền và validator

- Tái sử dụng `solve_toy`, cố định một thread và seed SCIP khi chạy F5. Các hệ số xác suất được scale 10000 như toy. Kiểm phạm vi biểu diễn số nguyên chính xác của double trước solve.
- Tắt bước scale objective tự động của SCIP cho luồng seeded F5 vì mục tiêu đã scale nguyên. Regression test kiểm tra chênh chi phí 1/10000 VND. Tham số `misc/scaleobj` được mô tả trong [SCIP parameters](https://www.scipopt.org/doc/html/PARAMETERS.php).
- Từ chối biến nghiệm lệch quá xa giá trị nhị phân; đối chiếu objective với kế hoạch nhị phân trong bound tính từ residual thực và ULP, không lấy một phần trăm chi phí tùy ý làm sai số cho phép.
- `validator.validate_plan()` không gọi solver: kiểm shape/ID, dựng vector, gọi lại số học R1–R7 của toy_validator, cộng từng cost component và phạt kỳ vọng bằng Fraction, đối chiếu tổng công bố.
- `plan.expected_cost_vnd` và `total_vnd` trong breakdown là chuỗi số hữu tỉ chính xác, ví dụ `23500000` hoặc `40000000001/2500`. Không làm tròn để quyết định chọn phương án; UI hiển thị/làm tròn nằm ngoài tác vụ.
- Phí cố định tính một lần cho mỗi chuyến mở, không cộng theo số lô. Không thêm quy tắc tải tối thiểu hoặc cấm mở chuyến rỗng khi spec chưa quy định.

Kết quả OPTIMAL/FEASIBLE chỉ công bố plan sau khi validator đạt; FEASIBLE không được mô tả như đã tối ưu. INFEASIBLE/TIMEOUT/ERROR có plan=null; validator.checked=false khi không có nghiệm. Không đưa kế hoạch lỗi sang bước sử dụng.

Validator chứng minh khả thi và đúng số học trong giả định đầu vào, không chứng minh optimality. Tests ví dụ nhỏ dùng vét cạn độc lập để chứng nhận chi phí tối thiểu; SCIP vẫn là solver số thực, chưa có chứng minh số học chính xác cho mọi bài lớn.

## 5. Chạy offline

Từ thư mục `services/optimizer` của checkout TV1, dùng Python 3.11 đã cài dependency của service:

```powershell
python scripts/run_f5.py --input tests/fixtures/f5/mixed.json --output .cache/f5-mixed.json
python scripts/run_f5.py --input tests/fixtures/f5/mixed.json --validate-plan .cache/f5-mixed.json
python scripts/run_f5.py --input tests/fixtures/f5/infeasible.json
python scripts/gen_f5_fixtures.py --check
python -m pytest tests/test_f5_offline.py tests/test_f5_cli.py
```

Script bootstrap luôn import src của checkout chứa nó, tránh lấy nhầm editable install ở nhánh TV2. Có thể dùng `python -m bargelink_optimizer.f5_cli` sau khi cài service trong venv đúng checkout. Domain không đọc DB/CSV; chỉ CLI đọc input/ghi output JSON. Không gọi mạng.

Output: scenario/seed, trạng thái solver, phiên bản và thời gian, assignments, opened_trips, chi phí chính xác, breakdown, trip loads và kết quả validator. `--validate-plan` đọc result JSON hoặc plan JSON thuần và kiểm lại mà không solve. `--time-limit-ms` mặc định 60000; giới hạn là ngân sách solver, không cam kết thời gian toàn bộ CLI.

Exit code: 0 cho OPTIMAL/FEASIBLE hoặc plan validation đạt; 2 sai input/I/O; 3 INFEASIBLE/TIMEOUT; 4 ERROR hoặc plan validation không đạt. Không ghi đè input/saved plan khi output trùng đường dẫn.

## 6. Synthetic và truy vết

Seed cố định 20261117. Generator giữ hệ số ví dụ toy để tính tay và chia thành các cấu phần phí bằng random.Random(seed). Không lấy giá hoặc tọa độ logistics thật. Chạy generator không cờ sẽ sinh lại tám fixture và section SYN_F5 ở hai bảng metadata; `--check` chỉ đối chiếu.

Tám ca: all-road, all-multimodal, mixed, capacity, late-cutoff, infeasible, risk-excluded, r7-cap. Ca capacity dùng hai chuyến để tránh vượt tải; ca infeasible khóa lô vào chuyến capacity bằng 0. R7 dùng hệ số giả lập nhập sẵn.

752 trường số của fixture được đăng ký SYN_F5 trong source_registry và param_catalog. source_type/status=synthetic; note ghi seed/phương pháp, source_url là repo URI; evidence sidecar chứa đường dẫn trường và giá trị đối chiếu được. accessed_at là nhãn tạo artifact synthetic, không trình bày như thời gian truy cập web. Các dòng logistics có trước giữ nguyên byte; không lấy 76 dòng P0.4 từ stash.

## 7. Kiểm tra và tồn tại

Unit tests: R1–R7, biên thời gian/xác suất, thiếu/trùng/sai unit giá, tiền kỳ vọng có phần lẻ, capacity overflow, scheduled/chartered, ROAD-only và cấu trúc plan sai. Integration: subprocess CLI solve/export/validate, exit codes, input không bị ghi đè. Regression: nghiệm toy cũ/F4 giữ nguyên, vét cạn tám ví dụ, seed và provenance, mẫu 120 lô trộn 20/40.

Một mẫu synthetic 120 lô không thay benchmark nghiệm thu toàn miền dữ liệu hoặc kiểm chứng trên dữ liệu thật. Tests provenance P0.4 đang strict xfail từ trước do metadata trong stash; tác vụ này không sửa stash hoặc gỡ xfail để che thiếu sót. Xem báo cáo chạy thực tế và PROJECT_MEMORY.md ở worktree TV1.
