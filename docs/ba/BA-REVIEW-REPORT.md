# Báo cáo rà soát BA Red River BargeLink

Ngày: 11/12/2026. Snapshot: `main@60902e9`. BA hiện hành: `0.4-review`. Nhánh biên tập: `docs/ba-current-system-review`.

Người dùng đã thống nhất nguyên tắc **không áp ngưỡng container cứng**, dùng chi phí và ràng buộc của core hiện có. Đây là quyết định về cách mô tả bài toán; không phê duyệt thêm nguồn dữ liệu, contract, chính sách ε/Δ hoặc UAT. Quyết định được ghi trong AGENTS.md.

## 1. Phạm vi và kết luận

Đã đối chiếu BA với mã nguồn hiện tại, tài liệu API TV1/TV5, MILP, dữ liệu Hybrid, DATA-20A và Source Lock. [BA-TV4.md](BA-TV4.md) được tổ chức lại thành phần nghiệp vụ chính và phụ lục đặc tả. Các khẳng định về hiện trạng dựa trên code; kết quả chạy ngày trước được ghi là bằng chứng lịch sử. Lượt này không chạy ứng dụng, solver, OCR, browser E2E hoặc UAT.

BA phù hợp hơn với snapshot nghiên cứu hiện tại, nhưng **chưa đủ căn cứ nghiệm thu sản phẩm vận hành**. Luồng demo BASE, luồng đọc kế hoạch đã lưu và luồng tạo kế hoạch tuần vận hành có mức hoàn thành khác nhau. Không tự phê duyệt nghiệp vụ, đổi contract, thuật toán hoặc dữ liệu.

Không tìm thấy đề cương gốc trong danh sách tài liệu hiện có; OQ-01 vẫn giữ thiếu nguồn. Không suy diễn nội dung ngoài Git. Các đặc tả FR F1–F13 được đối chiếu theo chức năng với controller, service và component tương ứng; sự tồn tại của code không được ghi thành kết quả test mới.

## 2. Thông tin lỗi thời đã sửa

Vị trí cũ dưới đây tính theo BA trước biên tập tại snapshot.

| Vị trí cũ / khẳng định | Bằng chứng trong snapshot | Cách cập nhật |
|---|---|---|
| Dòng 107, OQ-06: F4 trên main là «stub 6 dòng», chưa merge | [F4 core](../../services/optimizer/src/bargelink_optimizer/breakeven.py), [router](../../services/optimizer/src/bargelink_optimizer/breakeven_api.py), [app](../../services/optimizer/src/bargelink_optimizer/app.py) | Ghi đã có core/API, tách việc tích hợp/kiểm thử/UAT/phê duyệt |
| FR-F4-01/02 dẫn spec như nguồn hiện hành | `docs/model/f4-breakeven-spec.md` không có trong snapshot; [contract tổng quát](../api/optimizer-contract.md) vẫn là DRAFT v0.1 | Đánh dấu nguồn lịch sử; dùng code và typed adapter để mô tả hành vi, không nâng trạng thái contract |
| FR-F5-01, UC-05: chỉ có cheapest | [HTTP v2](../../services/optimizer/src/bargelink_optimizer/http_v2.py), [multiobjective](../../services/optimizer/src/bargelink_optimizer/multiobjective.py), [TV5 adapter](../api/tv5-f5-v2-internal-adapter-v1.md) | Phân biệt v1/v2, đủ ba mode v2, ε/Δ tường minh; chính sách vẫn chưa duyệt |
| FR-F6-01, bảng endpoint/nghiệm thu: API đọc chỉ là đề xuất | [PlansController](../../apps/backend/src/plans/plans.controller.ts), [apiDataService](../../apps/frontend/src/services/apiDataService.ts) | Ghi API đọc và tích hợp Frontend đã có; không suy ra public POST đã có |
| BA chưa mô tả demo thông suốt F4/F5 | [Research controller](../../apps/backend/src/research-optimizer/research-optimizer.controller.ts), [service](../../apps/backend/src/research-optimizer/research-optimizer.service.ts), [panel](../../apps/frontend/src/components/planning/ResearchOptimizerPanel.tsx) | Bổ sung đường local, tắt mặc định, fixture/BASE, không lưu kế hoạch |
| F7 viết «baseline đã có trong code» mà không giới hạn nhánh | `f7_baselines.py`, `f7_benchmark.py` không có trong main; API mode báo chưa tích hợp | Giữ yêu cầu/định nghĩa lịch sử, ghi NEEDS_CONFIRMATION; không khẳng định F7 chạy trên main |
| F11/OQ-14: hệ số NOT_PROVIDED | [DATA-20A](../../data/research/emission-factors-v1-2026-12-08/README.md), [emissions.py](../../services/optimizer/src/bargelink_optimizer/emissions.py) | Đã có nguồn nghiên cứu; chưa duyệt mức phù hợp tuyến, fleet/mass mapping và ranh giới |
| NFR-06: chưa có bộ 30 tuần | [Hybrid README](../../data/research/hybrid-scenarios-v1-2026-12-11/README.md), `solver_results.csv` trong gói | Ghi có gói/báo cáo offline; không gọi là đã hoàn thành F7 hoặc admission HTTP |
| F3 overlay/TC nói phải chờ implementation confirm/reject | [EIR workflow](../api/tv5-eir-workflow-api-v1.md), [controller](../../apps/backend/src/eir-workflow/eir-workflow.controller.ts) | Ghi đã có local workflow có guard, chưa browser/production-ready; UAT vẫn NOT_RUN |
| FR-F2-01: chưa có căn cứ kiểm ready/cut-off | [ShipmentsService](../../apps/backend/src/shipments/shipments.service.ts) kiểm cutoffAt > readyAt | Phân biệt validation có trong code và phê duyệt nghiệp vụ |
| Gọi identity-routing 22/11 là «mới nhất» | Có ROAD-FINAL/ROAD-LEGAL và inventory/Hybrid mới hơn | Đổi thành mốc lịch sử, không trộn trạng thái khác phiên bản |

## 3. Mâu thuẫn được làm rõ bằng bằng chứng

- **F4 và F5:** F4 đánh giá một lô, F5 phân bổ đồng thời nhiều lô/chuyến. Điểm hòa vốn không phải ràng buộc 20 container, không thay sức chở và không cho phép vi phạm cut-off. Phân biệt phí thuê nguyên với mua chỗ định kỳ; không đặt chính sách mới.
- **Mục tiêu F5:** v2 balanced lấy ε từ `objective_params.epsilon_kgco2e`, không lấy trường legacy `model.emission_cap_kgco2e`; green dùng C_min+Δ. v1 và v2 có cách xử lý FEASIBLE/TIMEOUT khác nhau; không viết thành một hành vi chung.
- **Tiền và CO₂e:** VND lưu/hiển thị nguyên khác phân số chi phí kỳ vọng trên wire. CO₂e F5 là hệ số cả lô, không nhân lại container/TEU và không tự thêm hạng theo chuyến.
- **Rủi ro:** ROAD trực tiếp có thời gian kế hoạch cố định; feeder trong [simulation.py](../../services/optimizer/src/bargelink_optimizer/simulation.py) có phân phối riêng. Monte Carlo offline có mã không đồng nghĩa HTTP đã bật hoặc dự báo thực tế đã kiểm chứng. β=0 không tự làm mọi input vô nghiệm.
- **BASE/Hybrid/baseline:** BASE synthetic là bộ kiểm thử được duyệt cho nghiên cứu; Hybrid là dataset bán giả lập; ALL_ROAD/GREEDY là phương án tham chiếu thuật toán. Source Lock xác nhận toàn vẹn, không xác minh logistics ngoài thực tế.
- **Hybrid:** báo cáo lưu trong gói ghi 30 kịch bản, 19 được admission, 11 bị conservative gross precheck từ chối, 57 lượt giải trên phần được nhận. Không diễn giải 11 trường hợp là MILP vô nghiệm. Không sửa precheck để ép nhận dữ liệu. Kết quả này chưa chạy lại trong lượt biên tập.

## 4. Mâu thuẫn còn tồn tại và việc nhóm phải xác nhận

| Vấn đề | Bằng chứng / ảnh hưởng | Người xác nhận theo phạm vi hiện hành |
|---|---|---|
| Contract tổng quát ghi route/solver chưa triển khai | `optimizer-contract.md`, `milp-spec.md` còn lỗi thời; BA dùng code để mô tả hiện trạng, không sửa contract trong nhiệm vụ này | TV1/TV5 |
| Phê duyệt F4 `f4.1` | BA cũ ghi TV1 APPROVED ngày 01/11, nhưng bản contract main không chứa nội dung đó; đây là dẫn chứng lịch sử, chưa xác minh lại quyết định gốc | TV1/TV5/TV4 |
| Dedup EIR | FR-F3-09 cũ yêu cầu upload lại không tạo phiếu; local MVP chủ động cho document mới. Giữ yêu cầu gốc PENDING_APPROVAL, mô tả rõ hành vi thực có; không tự chốt unique SHA | TV4/TV5 |
| Thông báo Frontend F4/EIR lỗi thời | [BreakevenPanel](../../apps/frontend/src/components/planning/BreakevenPanel.tsx) nói Python chưa có; `apiDataService` nói chưa có EIR controller dù workflow local đã tồn tại. Các thông báo này không phải nguồn xác thực hiện trạng toàn hệ thống | TV6/TV5; chỉ ghi nhận, không sửa code |
| F7 baseline và tên «luật kinh nghiệm» | Chưa có mã baseline/endpoint trên main; chưa xác nhận GREEDY là tên nghiệp vụ chính thức | TV1/TV5/TV4 |
| Chính sách ε/Δ, null/0, container trộn, π | Giữ OQ-02…06 và D5/D6/D12/D14; code nhận một giá trị không tự thành quyết định nghiệp vụ | Owner trong sổ quyết định |
| Hybrid admission/mapping | [TV5 handoff](../../data/research/hybrid-scenarios-v1-2026-12-11/HANDOFF_TV5.md) ghi thiếu mapping trọng lượng/penalty/ngân sách chuyến, mùa/node và HTTP chỉ nhận BASE | TV1/TV2/TV5 |
| GLEC và mức phù hợp hệ số | Phạm vi dự án ghi v3.0; DATA-20A tham chiếu v3.3. Nguồn nước ngoài không xác nhận đội xe/tàu của tuyến nghiên cứu | TV1/TV2/TV5; không tự nâng phiên bản |
| Lịch/thời gian/mùa và tuyến thực tế | Nhiều giá trị synthetic/assumed, chưa logistics-ready; không đủ chứng minh hiệu ứng mùa, quyền đi container hoặc phân phối thời gian thực tế | TV2/TV1 |
| F10 thiếu UC, ngưỡng mẫu | Không tự tạo UC-12, không đặt min_samples mặc định | TV4/TV3/TV1 |
| F12 và F13 | What-if có UI nhưng nút chạy disabled; API chạy/lưu chưa hoàn chỉnh. F13 chưa xác minh luồng xuất và nội dung file | TV5/TV6/TV4 |
| Auth và nghiệm thu | Local guard không phải quyền reviewer; NFR và UAT sản phẩm chưa nghiệm thu | Nhóm theo owner |

## 5. Thay đổi cấu trúc và phạm vi ảnh hưởng

BA 0.4 được tổ chức lại toàn tài liệu thành 12 phần: tổng quan, bài toán/mục tiêu, phạm vi/actor, workflow, quy tắc/công thức, FR, NFR, UC, dữ liệu, hiện trạng/giới hạn, nghiệm thu và vấn đề mở. FR/NFR/UC nằm trực tiếp ở phần 6–8; phụ lục giữ nguồn/API, sơ đồ, từ điển, quyết định định tuyến, UI, UAT và RTM. Bỏ các bản mở đầu SRS/UC lặp, bảng quy đổi lịch sử trùng và hướng dẫn Git cleanup khỏi nội dung nghiệp vụ; bản gốc còn trong `60902e9:docs/ba/BA-TV4.md`.

Phần công thức thống nhất n* liên tục với n_min nguyên theo số chuyến: một loại container, phí theo lô/đơn vị/chuyến và rủi ro; không coi n* là TEU mặc định, không chỉ làm tròn và không coi mọi lượng lớn hơn n_min đều có lợi. F5 đã có phí mở chuyến z và phân bổ toàn tuần, không dùng n* như điều kiện thứ tám. Với balanced/green hoặc khóa lô, không khẳng định mọi chuyến được dùng đều phải tự tiết kiệm so với ROAD.

Làm rõ khác biệt phạm vi: F4 có thể tính chi phí của lô cần nhiều chuyến, còn F5 phân bổ nguyên lô vào một lựa chọn. F4 hòa vốn không chứng minh một lô có phương án sà lan khả thi trong F5; không mở rộng R1 thành chia lô.

Giữ đủ ID FR/NFR/UC/TC, BR-01…15, BC01…08, quy tắc định tuyến BR01…09, các câu hỏi OPEN và quyết định Q/P. OPEN được ánh xạ về các FR/OQ đang theo dõi, thay vì lập một bộ quyết định song song. FR F4/F5, UC-04/05, tiêu chí UI-04/05, tiêu chí nghiệm thu và 9 README liên quan được đồng bộ với nguyên tắc đã chốt. Các README nghiên cứu trong `data/` vẫn giữ byte gốc.

Báo cáo Word `Bao_cao_BA_Bai_toan_Red_River_BargeLink_v0.3.docx` được dùng làm tài liệu đối chiếu, không làm lệnh thay mô hình. Các đề xuất xe cứu hộ/Tswitch, q95 cho ROAD trực tiếp, phí lưu bãi theo thời gian, slack bỏ lô, mục tiêu λE, sức chở tối đa chung và baseline mới không được đưa thành tính năng hiện có. Không sửa file Word trong nhiệm vụ này.

TV1 cần xác nhận contract/policy/baseline và admission; TV5 cần xác nhận mapping, workflow vận hành và decision EIR; TV6 cần đồng bộ thông báo UI và phân biệt panel demo với luồng nghiệp vụ. TV4 giữ trách nhiệm duyệt BA/UAT. Không thay vai trò thành viên. Không sửa mã nguồn, nghiên cứu, schema, trạng thái APPROVED hoặc phạm vi P0/P1.

## 6. Kiểm tra tài liệu và truy vết

Kết quả kiểm tra thực chạy được ghi sau khi đối chiếu file cuối. Các kiểm tra cấu trúc không xác nhận đúng nghiệp vụ hoặc UAT.

| Kiểm tra thực chạy | Kết quả |
|---|---|
| So ID định nghĩa trước/sau | Giữ đủ 75 FR, 13 NFR, 11 UC, 37 TC; không thêm/xóa/trùng ID |
| Trường đặc tả FR | Mỗi FR vẫn đủ 9 trường: trạng thái, trigger, input, xử lý, output, lỗi, tiêu chí, nguồn, UC |
| RTM và ánh xạ FR → UC | Đủ 75 dòng; ánh xạ trước/sau không đổi; không có mã tham chiếu mới không định nghĩa |
| Quy tắc và tiêu chí kế thừa | Giữ 15 BR nghiệp vụ, 9 BR định tuyến, 8 BC, 10 OPEN, 8 UIQ, 47 AC, 21 OQ, 10 EX; 12 phần chính và anchor không trùng |
| Khoảng trống UC | 5 FR F10 vẫn chưa có UC; F14 optional và F15 ngoài phạm vi không có UC riêng; không che khoảng trống |
| NFR | Giữ đủ ID và liên kết tham chiếu trong bảng nghiệm thu; chưa đủ test matrix cấp NFR |
| Markdown | Bảng đúng số cột; code fence cân bằng; không có link file/anchor nội bộ bị hỏng trong hai tài liệu |
| Sơ đồ | Drawio có 4 trang, XML drawio/SVG đọc được; PNG đúng signature; asset không sửa. Chưa render/kiểm hình ảnh |
| Whitespace | `git diff --check` thành công |

Script kiểm tra cục bộ: `.cache/check_ba.py` (không thêm vào source hệ thống). Đây là kiểm tra cấu trúc tài liệu, không phải test ứng dụng hoặc UAT.

Giới hạn truy vết kế thừa: test TC001–TC023 chủ yếu liên kết mức F, chưa là bộ kiểm thử đủ từng FR; overlay TC024–TC037 bổ sung F3 nhưng vẫn NOT_RUN. Không nâng ma trận «CẦN RÀ SOÁT TỪNG FR» thành đã phủ đầy đủ. NFR chưa có ma trận test chi tiết riêng: chỉ có liên kết FR/NFR trong bảng nghiệm thu. Đây là việc cần TV4 hoàn thiện khi chuẩn bị ca kiểm thử, không được ghi mọi FR–UC–NFR đã bao phủ nghiệm thu.

## 7. Việc chưa thực hiện

Không chạy lại test hệ thống, solver, OCR, browser hoặc UAT; không băm lại toàn bộ dataset, không tải web xác minh nguồn ngoài repo, không tái dựng graph và không render lại sơ đồ. Không sửa các tài liệu kỹ thuật ngoài phạm vi BA. Không commit, push hoặc merge.
