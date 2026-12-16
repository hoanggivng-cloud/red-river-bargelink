# Red River BargeLink — Tổng quan đề án

Đối chiếu ngày **16/12/2026**, mã nguồn **origin/main@18cb942** đã fetch. Đây là mô tả hiện trạng mã nguồn và bằng chứng đã lưu; phiên biên tập này không chạy lại dịch vụ hoặc UAT. Yêu cầu chi tiết, UC và truy vết nằm trong [BA-TV4](BA-TV4.md).

## A. Bài toán nghiên cứu

Điều phối viên cần phân bổ container xuất khẩu theo tuần từ KCN Bắc Ninh đến TC-HICT trong bộ dữ liệu nghiên cứu. Hai lựa chọn là xe tải trực tiếp đến cảng hoặc xe tải đến ICD Quế Võ rồi ghép chuyến sà lan. Phạm vi đề án rộng hơn vẫn là hành lang Hải Phòng/Lạch Huyện; TC-HICT chưa phải quyết định thu hẹp mọi cảng vận hành.

Sà lan phát sinh chặng feeder, nâng hạ, lịch và sức chở; xe tải có chi phí và thời gian riêng. Vì vậy, không chọn phương án chỉ từ cước chặng chính hoặc một số container tối thiểu chung. F4 tính chi phí/hòa vốn để tham khảo; F5 phân bổ đồng thời tập lô và chuyến.

## B. Mục tiêu

- Tối thiểu tổng chi phí logistics kỳ vọng hoặc đánh giá phương án ít CO₂e hơn theo giới hạn người dùng chọn.
- Đáp ứng lịch, cut-off, sức chứa TEU, tải trọng, mức rủi ro và điều kiện ghép chuyến.
- Truy vết dữ liệu, giả định, đầu vào solver và phân bổ được lưu; trình bày rõ phần chưa xác minh.

Không cam kết trước mức tiết kiệm. Kết quả synthetic hoặc bán giả lập không chứng minh hiệu quả vận hành của doanh nghiệp.

## C. Pipeline hệ thống

```mermaid
flowchart TD
  S[Hybrid Dataset + source registry + manifest] --> I[Importer kiểm nguồn / hash / định danh]
  I --> DB[(PostgreSQL / PostGIS)]
  UI[React: chọn scenario / lô / tham số] --> API[NestJS: kiểm DB / snapshot / admission]
  DB --> API
  API --> F4[F4 Total Logistics Cost / hòa vốn]
  API --> OPT[F5 Python: OR-Tools / SCIP MILP]
  OPT --> V[Validator độc lập]
  V --> CHECK[NestJS đối soát kết quả]
  CHECK --> SAVE[Lưu plan / allocations / attempt]
  SAVE --> F6[F6 bảng và bản đồ hành trình]
  SAVE --> F7[F7 TLC: MILP so ALL_ROAD]
  F6 --> EX[F13 Excel / bản in PDF]
```

**F4 chạy độc lập, không phải bước bắt buộc trước F5.** F4 không tạo plan hoặc lấy ngưỡng hòa vốn để chặn chuyến. NestJS ánh xạ ledger sang lõi `f4.1`, kiểm tổng và trả chi phí/ngưỡng khi đủ dữ liệu. TLC công khai các phí và giả định; charter tính một lần cho chuyến/toàn tập lô, không tự chia xuống lô.

F5 nhận ID lô thuộc scenario đã nhập, mode và beta; balanced cần trần CO₂e ε, green cần ngân sách tăng thêm Δ. Browser không gửi hệ số giá tùy ý. NestJS kiểm snapshot nguồn và dữ liệu DB; Python tải lại gói đã ghim và kiểm input hash, giải rồi validator độc lập kiểm nghiệm. NestJS đối soát trước transaction lưu. Reload bằng Plan ID đọc lại kết quả; replay cùng idempotency key và input không tạo thêm plan.

Lõi hiện dùng OR-Tools với SCIP. Cheapest tối thiểu chi phí; balanced tối thiểu chi phí dưới trần phát thải; green tối thiểu CO₂e dưới ngân sách C_min + Δ. Các bước tie-break giữ nguyên mục tiêu chính. Bộ ε/Δ chưa là chính sách vận hành được nhóm phê duyệt.

F5 mặc định dùng Hybrid gốc (`LEGACY`); TLC là lựa chọn thử nghiệm rõ ràng. Registry và chính sách tải trọng thử nghiệm tách riêng, không thay admission mặc định hay phê duyệt nguồn. Lô nhập tùy ý ở F2 chưa tự trở thành đầu vào của scenario đã ghim.

Frontend chỉ gọi NestJS `/api/v1`; Python không truy cập DB. Ngoài luồng Backend có Mock trên giao diện và Hybrid offline đọc evidence đã ghim; hai luồng này không đồng nghĩa solver vừa chạy hoặc plan vừa được lưu.

Nguồn: [research workflow](../research-planning-flow.md), [Backend service](../../apps/backend/src/research-planning/research-planning.service.ts), [Python adapter](../../services/optimizer/src/bargelink_optimizer/research_planning.py), [MILP](../../services/optimizer/src/bargelink_optimizer/milp.py), [multiobjective](../../services/optimizer/src/bargelink_optimizer/multiobjective.py).

## D. Các chức năng chính

Trong bảng, **READ** là nhóm permission đọc catalog/shipment/plan/research/report của ADMIN, PLANNER, VIEWER. Không phải mọi GET hiện có đều kiểm session/permission; xem ranh giới tại mục F.

| Chức năng | Hiện trạng thực tế | Vai trò và giới hạn |
|---|---|---|
| F1 Danh mục | Có CRUD, bản đồ và provenance cho địa điểm/tuyến/phí | READ; chưa role nào được cấp ghi; chưa CRUD đầy đủ mọi loại danh mục đích |
| F2 Lô hàng | Có form/Excel, dry-run, validation và transaction | READ; quyền ghi/import chưa cấp; nhập lô không tự admission F5 |
| F3 EIR | Có session upload → OCR → pending → validate → confirm/reject → audit PostgreSQL | mục tiêu: PLANNER upload và duyệt (người confirm khác người upload); ADMIN đọc; code v2 còn dùng role kỹ thuật cũ, xem BA 6.14; synthetic/test gate riêng |
| F4 Hòa vốn/TLC | Chọn scenario/lô → Backend kiểm chuyến → so chi phí/ngưỡng/độ nhạy | PLANNER tính; thiếu phí chặn kết luận; không lưu plan |
| F5 Kế hoạch tuần | Hybrid → NestJS → MILP → validator → persist | PLANNER tạo khi gate bật; LEGACY mặc định, TLC opt-in |
| F6 Kết quả | KPI, bảng phân bổ và hành trình trên bản đồ từ plan đã lưu hoặc evidence offline | READ; hình học OSM khác schematic; không dùng lịch giả định làm Gantt vận hành |
| F7 So sánh | TLC có ALL_ROAD và MILP cùng input/ledger; có evidence offline riêng | READ; baseline vi phạm R7 là tham chiếu có cảnh báo; chưa có heuristic runtime tổng quát |
| F8 Khóa lô | Core có R6, Mock có xử lý | Chưa có API khóa/chạy lại cho browser; chưa cấp action role |
| F9 Chia phí | Có helper/view theo TEU khi đủ dữ liệu | READ xem; quy tắc nghiệp vụ còn chờ duyệt; không tự phân bổ charter TLC |
| F10 Thống kê EIR | Có Python ghép cặp/thống kê và Mock/local-demo | Chưa phải luồng thống kê đầy đủ từ session EIR; ngưỡng mẫu và UC còn chờ chốt |
| F11 CO₂e | Có chỉ số theo plan/evidence và đường chi phí–CO₂e | READ; tổng hợp tuần và applicability hệ số vận hành chưa nghiệm thu |
| F12 What-if | Có đối chiếu hai scenario/mode offline đã ghim | Mapping cán bộ quản lý chờ duyệt; chạy/lưu What-if mới vẫn khóa |
| F13 Xuất | Có Excel và bản in A4/PDF từ kết quả đang xem | READ có report:read; xuất ở client, chưa có export API guard riêng |
| F14 Session/RBAC | Có đăng nhập, cookie/session, CSRF, permission và revoke | Ma trận mục F; MVP kỹ thuật đã có, chưa owner approval nghiệp vụ |

F1–F7 là P0; F8–F13 là P1 theo phạm vi gốc. F14 vốn tùy chọn nhưng đã được triển khai kỹ thuật; F15 ePort vẫn ngoài phạm vi. Các trạng thái “có code” không thay UAT.

Chi tiết mục tiêu, đầu vào, xử lý, đầu ra, role, bằng chứng và giới hạn từng F tại [BA mục 10](BA-TV4.md#implementation-status).

## E. Kết quả nghiên cứu và mức bằng chứng

| Loại bằng chứng | Kết quả có thể kết luận | Giới hạn |
|---|---|---|
| Mock giao diện | Kiểm bố cục/trạng thái/thao tác bằng dữ liệu mô phỏng | Không chứng minh đã gọi OCR/solver hoặc ghi PostgreSQL |
| Optimizer offline Hybrid | Gói ghi 30 scenario; admission bảo thủ nhận 19, từ chối 11; 57 lượt giải ba mode trên phần nhận ghi OPTIMAL | Kết quả lịch sử bán giả lập; không phải 30 tuần vận hành đã nghiệm thu |
| Backend E2E planning | Evidence P2-1 ghi PLANNER chạy HYB_MEDIUM_WET_R3 cheapest: 26 phân bổ, 287.041.000 VND, 8.184 kgCO₂e; POST 201 và persisted GET | Kết quả riêng của fixture/LEGACY; không phải mức tiết kiệm TLC hay benchmark hiệu năng tổng quát |
| Backend E2E EIR | M5.1 ghi upload text-PDF → Python thật → reviewer khác uploader confirm → audit verified/synthetic | JPEG thiếu engine trả 503; chưa chứng minh OCR ảnh/scan thành công, chưa có durable preview/download bản gốc |
| UAT và vận hành | TC001–TC052 trong BA giữ NOT_RUN, trừ trạng thái ngoài phạm vi được ghi riêng tại RTM | Không có đo hiệu quả doanh nghiệp hoặc xác nhận production trong báo cáo này |

Nguồn số liệu: [Hybrid README](../../data/research/hybrid-scenarios-v1-2026-12-11/README.md), [solver_results.csv](../../data/research/hybrid-scenarios-v1-2026-12-11/solver_results.csv), [browser regression JSON — p2_planning/P2-1](../evidence/tv6-full-consolidation/browser-regression-results.json), [M5.1 validation](../api/f14-m51-validation.md). Đây là đọc bằng chứng đã lưu, không phải số đo mới ngày biên tập.

Bộ consolidation JSON còn FAIL T5b/T7 ở phase2; không kết luận toàn bộ E2E xanh. Ca upload lại cùng byte không được mặc định dedup: contract cho phép hai upload tường minh tạo UUID khác. Ca self-review phải dùng payload/snapshot hợp lệ để kiểm 403 đúng policy, không dùng lỗi 400 payload làm bằng chứng. TV5/TV6 cần phân loại hoặc chạy lại các ca này trước nghiệm thu; báo cáo không tự sửa evidence hay trạng thái test.

F7 chỉ trình bày mức chênh lệch theo snapshot và giả định đã chọn. Nếu ALL_ROAD vi phạm ε, phải nói rõ tham chiếu không khả thi; chênh lệch không phải cam kết tiết kiệm vận hành.

## F. Phân quyền

Phân quyền nghiệp vụ chốt 3 vai trò (BA mục 6.14, `f14-mvp-rbac.v3-target`, OWNER_APPROVED bởi TV1 ngày 16/12/2026): điều phối viên → PLANNER, quản trị hệ thống → ADMIN, cán bộ quản lý/giảng viên → VIEWER. Đại diện ICD/sà lan không phải role hệ thống; lịch chuyến do ADMIN nhập.

| Role | Quyền mục tiêu | Không được |
|---|---|---|
| ADMIN | Quản lý user/gán role; revoke phiên; ghi danh mục (`catalog:write`); đọc nhóm READ và EIR | Không tạo/chốt kế hoạch, không ghi lô, không upload/review EIR |
| PLANNER | Đọc nhóm READ và EIR; ghi/import lô; tính F4/TLC; tạo và chốt kế hoạch F5; EIR upload/validate/confirm/reject | Không quản lý user, không ghi danh mục; không confirm phiếu EIR do chính mình upload |
| VIEWER | Đọc nhóm READ; phiên của mình | Không EIR, không tính/tạo/ghi |

**Trạng thái triển khai:** code hiện vẫn là `f14-mvp-rbac.v2` với 7 role kỹ thuật (thêm OCR_UPLOADER, EIR_REVIEWER, CATALOG_EDITOR, SHIPMENT_EDITOR — role kỹ thuật cũ, ánh xạ sang PLANNER/PLANNER/ADMIN/PLANNER theo bảng ánh xạ BA mục 6.14). Hợp nhất code là IMPLEMENTATION_PENDING, xem [kế hoạch](rbac-migration-plan.md).

Các role hợp quyền khi server gán nhiều role. Self-review vẫn bị chặn dù một user có cả hai role EIR. Thao tác phụ thuộc capability, permission, feature gate và resource policy; auth không chứng minh OCR engine sẵn sàng hoặc dữ liệu đã xác minh.

**Giới hạn bảo vệ đọc:** BusinessAuthorizationGuard hiện bỏ qua GET/HEAD/OPTIONS; nhiều GET danh mục/lô/kế hoạch vẫn theo đường đọc cũ, scenario có gate loopback riêng. EIR session GET có kiểm `eir:read`. Vì vậy registry/ẩn nút không đủ để khẳng định toàn bộ API đọc đã được RBAC bảo vệ. Excel dry-run là kiểm tra không ghi, không tương đương permission import.

Nguồn: [permission registry](../../apps/backend/src/auth/auth.permissions.ts), [business guard](../../apps/backend/src/auth/business-authorization.guard.ts), [auth controller](../../apps/backend/src/auth/auth.controller.ts), [session EIR](../../apps/backend/src/eir-workflow/eir-session.controller.ts). [D1–D9](../decisions/f14-mvp-implementer-decisions-v1.md) vẫn **IMPLEMENTER_DECIDED**, không phải OWNER_APPROVED. Quyền ghi danh mục/lô, mapping cán bộ quản lý/what-if và đại diện ICD/sà lan giữ **PENDING_APPROVAL**, cần TV4/TV5 và nhóm quyết định.

## G. Giới hạn ảnh hưởng nghiệm thu

- **Nguồn và giả định:** Hybrid/TLC giữ synthetic/PENDING/logistics_ready=false; cần phê duyệt applicability phí, tải trọng, mùa, risk và CO₂e trước vận hành. Phê duyệt auth không thay phê duyệt dữ liệu.
- **Workflow chưa nối đủ:** F2 lô tùy ý chưa vào scenario tối ưu; session EIR chưa tự hiệu chỉnh time-model/risk; F8/general F7/What-if mới chưa có API hoàn chỉnh.
- **EIR/runtime:** Chưa có durable source preview/download ở session workflow; OCR ảnh/scan thành công, chỉ tiêu tốc độ/độ đúng còn cần tập đo và nghiệm thu riêng.
- **Quyền và triển khai:** Cần owner review D1–D9, mapping actor và quyền ghi, bảo vệ đọc đồng nhất nếu mở rộng; HTTPS/shared topology, privacy/retention và dependency review chưa được báo cáo này chứng nhận.
- **Nghiệm thu:** Cần chạy TC/UAT đúng build, đối soát các FAIL còn lưu và ghi evidence; không lấy hình ảnh UI, CI lịch sử hoặc một ca E2E thay cho toàn bộ tiêu chí P0/NFR.

[BA/UAT/RTM](BA-TV4.md#uat) là nơi giữ yêu cầu và kết quả nghiệm thu; báo cáo này không thay đổi Data Contract, dataset hoặc chính sách phê duyệt.
