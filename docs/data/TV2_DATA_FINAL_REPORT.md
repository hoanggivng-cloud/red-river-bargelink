# TV2 DATA-FINAL — tổng kết và bàn giao

Ngày chốt: 10/12/2026. Nhánh: `feature/tv2-data-integration`.
Verdict: **TV2_SCOPE_COMPLETE_WITH_EXTERNAL_BLOCKERS**.
Phạm vi nghiên cứu TV2 đã hoàn tất; chưa xác nhận dữ liệu vận hành, hosted CI hay nghiệm thu của toàn nhóm. Theo chỉ thị trực tiếp của người dùng, **không tự push**; phát hành GitHub chờ người dùng thực hiện.

## 1. Tổng quan nhiệm vụ TV2

TV2 chuẩn bị dữ liệu logistics có nguồn, phân biệt dữ liệu công khai/ước lượng/giả lập, bảo toàn provenance và bàn giao đầu vào nghiên cứu cho optimizer TV1 và Backend TV5 trên tuyến Bắc Ninh–Hải Phòng.

## 2. Phạm vi đã thực hiện

Hoàn thành các gói tọa độ, đường bộ, rà soát quy định, tham số thời gian, phát thải và lớp kiểm soát nguồn; tích hợp và kiểm tra compatibility. DATA-FINAL chỉ chốt tài liệu, không thêm nguồn, mở rộng dataset, sửa thành phần đã đạt, đổi BASE hoặc kích hoạt dữ liệu nghiên cứu.

## 3. Sáu gói đã hoàn thành

| Gói | Commit nguồn | Sản phẩm bàn giao |
|---|---|---|
| DATA-13/18 | `8b319a4` | Source Lock v2, bảo vệ pipeline, khôi phục evidence và kiểm C13 |
| DATA-18P | `eeab7c3` | Hồ sơ quyết định tọa độ 12 node và kế hoạch áp dụng sau phê duyệt |
| ROAD-FINAL | `6523906` | Rà soát 16 tuyến, giới hạn xe và connector nghiên cứu |
| ROAD-LEGAL | `c99c788` | Đối chiếu quy định, điều kiện phương tiện và bàn giao pháp lý |
| DATA-19 | `8d3b098` | Time Parameters và HANDOFF_TV1, chưa operational-ready |
| DATA-20A | `98435a6` | Hệ số CO₂e ứng viên, boundary/conversion và Mode A mapping |

Cả sáu commit là tổ tiên của HEAD; giữ lịch sử tích hợp sẵn có, không merge lại. Đường dẫn, ancestry và manifest nằm trong [audit liên gói](TV2_DATA_INTEGRATION_AUDIT.json) và [handoff](TV2_DATA_INTEGRATION_HANDOFF.md).

## 4. Source Lock và Pipeline Guard

Đã PASS ở CLOSE và kiểm lại trong DATA-FINAL: Source Lock v2 builder `--check`, Guard A/B, các snapshot lịch sử và hash external. Không cập nhật hash để bỏ qua sai lệch. `acquisition.json` không đổi byte; khác biệt EOL lịch sử được Guard dựng LF→CRLF trong bộ nhớ và chỉ chấp nhận khi khớp hash đã khóa.

## 5. Tọa độ 12 node

12 node vẫn PENDING/chưa xác minh thực địa, `logistics_ready=false`. KCN005 chưa xác minh cổng; connector KCN006 chưa áp vào vận hành; PORT001_BERTH là điểm suy ra từ nguồn HICT, không phải cổng/cầu bến được xác minh thực địa. Phê duyệt dùng cho nghiên cứu không tương đương VERIFIED vận hành.

## 6. Mười sáu tuyến đường bộ

| Trạng thái ROAD-FINAL | Số tuyến |
|---|---:|
| VERIFIED | 0 |
| UNVERIFIED | 7 |
| RESTRICTED | 7 |
| BLOCKED_ORIGIN_CONNECTOR | 2 |

Baseline routing và dữ liệu processed giữ nguyên. Đường OSM tìm được không chứng minh quyền lưu thông của xe container. Allowlist node VERIFIED còn rỗng nên network/B4 vận hành vẫn **BLOCKED_BY_DATA**, không phải lỗi tái lập của gói nghiên cứu.

## 7. Quy định giao thông

ROAD-LEGAL đã bàn giao phạm vi đối chiếu, nguồn pháp lý và thông tin phương tiện còn thiếu. Chưa chốt tuyến vận hành qua khu vực hạn chế, cập nhật tag Cầu Hồ hoặc thay connector KCN006. Cần owner xác nhận phạm vi quy định và thông số xe trước khi lựa chọn; không sửa graph khóa hay tự kết luận quyền xe container.

## 8. DATA-19 — Time Parameters

Gói nghiên cứu có 35 dòng tái lập bằng builder `--check`; không có thời lượng REAL_VERIFIED. Phân phối synthetic chỉ dùng có nhãn và opt-in. Thiếu độ trễ khởi hành sà lan, lịch chuyến có ngày, cut-off ICD và phê duyệt mùa; không điền thiếu bằng 0. Không kích hoạt Monte Carlo HTTP v2, không thêm hash vào approved registry. Xem [bàn giao DATA-19](../../data/research/time-parameters-v1-2026-12-08/HANDOFF_TV1.md).

## 9. DATA-20A — CO₂e

Gói có 38 dòng tái lập, giữ `CANDIDATE_PENDING_REVIEW`, `approved=false`, `activated_on_backend=false`. Hệ số intensity phải được chuyển đổi theo khối lượng net, khoảng cách và boundary đã duyệt thành kgCO2e nguyên cho cả lô; không nhân số container lần hai. Giữ mapping Mode A; Mode B chưa triển khai. GLEC version, boundary, rounding và các tham số ứng viên vẫn chờ duyệt. Xem [emission contract](../../data/research/emission-factors-v1-2026-12-08/tv1_emission_contract.json).

## 10. DATA-INTEGRATION và ba regression

Commit triển khai `f5969c4` và commit kết quả `38b9b09` đã lưu trong Git. Hai assertion DATA-18P được sửa theo bất biến thực tế: data vẫn khóa `8b319a4`; app kiểm tại merge-base HEAD–origin/main để không coi Backend kế thừa main là hồi quy TV2. Giữ kiểm route/FK/distance; tám mutation tests chứng minh vẫn bắt sửa/xóa/thêm/staged/committed data, code ứng dụng riêng và ref thiếu.

Manifest node chỉ đổi checksum test có [revision cũ/mới](TV2_DATA_INTEGRATION_TEST_REVISION.json), không đổi checksum dữ liệu/evidence. Test docs-clean giữ nguyên và đã PASS sau commit. [So sánh baseline](TV2_DATA_INTEGRATION_BASELINE_COMPARISON.json) ghi rõ nhánh DATA-18P gốc PASS; main chưa có suite nên chỉ áp nguyên assertion cũ để đối chiếu, không coi đó là suite native.

## 11. Kết quả kiểm thử cuối

| Phạm vi đã thực chạy trong CLOSE | Kết quả |
|---|---|
| Full TV2 tại integration, commit triển khai | **386 PASS / 0 FAIL / 4 SKIP** |
| Full TV2 tại checkout sạch cùng commit | **386 PASS / 0 FAIL / 4 SKIP** |
| Ba regression sau commit kết quả `38b9b09` | **3 PASS** |
| Integration có chỉ định source TV1 | **27 PASS** |
| Optimizer trong integration | **48 PASS** |
| Backend compatibility | **5 suite / 65 PASS** |

Không cộng các bộ chồng lặp thành tổng PASS chung. Số/lệnh/môi trường thực chạy nằm trong [test results](TV2_DATA_INTEGRATION_TEST_RESULTS.json). DATA-FINAL chỉ đổi tài liệu: không tuyên bố đã chạy lại toàn suite; sau commit tài liệu sẽ kiểm lại ba regression yêu cầu Git/docs sạch.

Bốn SKIP trong full suite:

| Test | Lý do |
|---|---|
| `test_f5_readiness.py::test_reproducible_and_preserves_input_bytes` | Thiếu F5Input ở đường dẫn checkout TV1 lịch sử |
| `test_f5_readiness.py::test_new_contract_field_requires_review` | Cùng điều kiện dependency checkout TV1 lịch sử |
| `test_f5_readiness.py::test_removed_contract_field_requires_review` | Cùng điều kiện dependency checkout TV1 lịch sử |
| `test_tv2_integration.py::test_data19_against_tv1_mc_time_model_v1` | Probe tùy chọn không bật trong full suite; đã chạy riêng trong 27 test integration PASS |

Data dùng Python 3.13.5; solver dùng Python 3.11.17. Chưa xác nhận Linux/hosted CI. Các suite legacy contract thiếu facade là BLOCKED_BY_DEPENDENCY, không được tính vào tổng full TV2 hoặc đổi thành SKIP/PASS.

## 12. BASE verification

Probe solver thật được kiểm lại trong DATA-FINAL với source TV1 `2197e02`, đọc BASE nguyên bản từ integration:

| Mode | Chính sách | VND | kgCO2e |
|---|---|---:|---:|
| cheapest | không áp legacy cap | 151915200 | 3360 |
| balanced | ε=3024 kgCO2e | 152556800 | 3000 |
| green | δ=500000 VND | 152236000 | 3180 |

Green phụ thuộc δ nêu rõ, không phải default tự duyệt. Legacy HTTP v1 áp cap BASE nên đạt 152556800 VND / 3000 kgCO2e, 0 violation. Không sửa payload, MILP, hệ số synthetic hoặc Source Lock TV1.

## 13. Giới hạn dữ liệu và evidence

C13 kiểm lại: 17317 tham chiếu PASS, **27 LOCAL_ONLY_ABSENT/chưa xác minh**, không cộng 27 vào PASS; đây là số tham chiếu, không phải số file. Không có file khai báo LOCAL_ONLY bị Git theo dõi. Không phát hành lại toàn văn chưa rõ quyền phân phối.

External phải giữ đúng bản gốc, không nằm trong Git:

| Artifact | SHA-256 đã kiểm lại |
|---|---|
| road.graphml | `63115a4f3c41e1bd25916cc789182942b2f2443ecfeef0bf1d67372ae2787c16` |
| corridor.osm.pbf | `a404a72828e014de439e3d7b2e9155ab4b89d68246fa1e1bc00abc94bee1a565` |

Snapshot OSM, dữ liệu công khai lịch sử và giả định synthetic không tạo ra xác suất, cước hoặc quyền lưu thông vận hành đã xác minh. Không nâng nhãn VERIFIED/APPROVED.

## 14. Bàn giao TV1/TV5

| Owner | Đầu vào / việc đã bàn giao | Điều kiện bên ngoài còn lại |
|---|---|---|
| TV1 | F5 field mapping, contract, BASE pins, Source Lock v2, DATA-19, DATA-20A | Merge facade F5Input repo-native; xử lý khóa F5 v1 trỏ worktree; thống nhất consumer EOL; duyệt time/emission provenance trước kích hoạt |
| TV1 + TV2 + owner | Road-access manifest và integration plans | Manifest còn bị contract TV1 ghim hash: chỉ `--check`; thay tọa độ/connector hoặc tái sinh route cần quyết định và version/lock mới đồng bộ, không sửa trực tiếp bản khóa |
| TV5 | Backend schema mapping, resolve code→UUID, synthetic/research/approval boundary | `BACKEND_V2_ADAPTER_NOT_IMPLEMENTED`; DataLabel không thay approval; cần contract/provenance gate trước nạp candidate vào Backend |

Chi tiết theo trường, lệnh tái hiện, expected/actual và điều kiện kích hoạt nằm trong [handoff TV1/TV5](TV2_DATA_INTEGRATION_HANDOFF.md) và [compatibility table](tv2-integration-compatibility.csv). Không sửa API, migration hoặc code TV1/TV5; không tuyên bố HTTP v2 E2E PASS.

## 15. Kết luận và phát hành thủ công

**TV2_SCOPE_COMPLETE_WITH_EXTERNAL_BLOCKERS**: phạm vi kỹ thuật/nghiên cứu đã hoàn tất và regression TV2 đã đóng; còn điều kiện nguồn thực tế, quyền dùng evidence, approval và dependency TV1/TV5 đã bàn giao. Không xác nhận dữ liệu vận hành. Không tạo nhiệm vụ mới sau DATA-FINAL.

DATA-FINAL chỉ bổ sung báo cáo này và phần xác nhận bàn giao; không tạo PR, merge, rebase, reset, clean, thao tác stash hoặc push. Chỉ thị trực tiếp của người dùng thay bước push trong brief bằng **người dùng push thủ công**. Vì chưa push commit cuối nên không dùng verdict TV2_RESEARCH_DATA_DONE hoặc xác nhận remote đã nhận.

Sau commit cuối, người dùng chạy:

```powershell
git -C "E:\DATTSM\.cache\worktrees\tv2-data-integration" push origin feature/tv2-data-integration
git -C "E:\DATTSM\.cache\worktrees\tv2-data-integration" rev-parse HEAD
git -C "E:\DATTSM\.cache\worktrees\tv2-data-integration" ls-remote origin refs/heads/feature/tv2-data-integration
git -C "E:\DATTSM\.cache\worktrees\tv2-data-integration" status -sb
```

Chỉ sau push thành công mới đối chiếu SHA remote bằng SHA HEAD và trạng thái không còn ahead/behind. Thông tin `origin/*` hiện có là cache; độ mới GitHub chưa được xác minh qua mạng. Nhánh đích: [feature/tv2-data-integration](https://github.com/hoanggivng-cloud/red-river-bargelink/tree/feature/tv2-data-integration); link không chứng minh commit cuối đã push.
