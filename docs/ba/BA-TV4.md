# Red River BargeLink — Phân tích nghiệp vụ và yêu cầu hệ thống

| Thuộc tính | Giá trị |
|---|---|
| Phiên bản | TV4-BA / 0.6-rbac-3-roles |
| Ngày đối chiếu | 16/12/2026 |
| Mã nguồn đối chiếu | `origin/main@18cb942` (đã fetch ngày 16/12/2026) |
| Trạng thái | DRAFT; nguyên tắc không áp ngưỡng container cứng đã được người dùng thống nhất; các phê duyệt khác giữ riêng |


**Lịch sử thay đổi**

| Phiên bản | Ngày | Thay đổi |
|---|---|---|
| 0.6-rbac-3-roles | 16/12/2026 | Phân quyền hợp nhất về 3 role nghiệp vụ ADMIN/PLANNER/VIEWER (`f14-mvp-rbac.v3-target`, OWNER_APPROVED bởi TV1) theo sơ đồ UC; thêm bảng ánh xạ từ 7 role kỹ thuật đang chạy, mục trạng thái triển khai (IMPLEMENTATION_PENDING) và [kế hoạch hợp nhất code](rbac-migration-plan.md); gán catalog:write cho ADMIN, shipment:write/import và EIR cho PLANNER; D10 được thay thế. |
| 0.5-main-alignment | 16/12/2026 | Đối chiếu `origin/main@18cb942` (phiên bản trước). |

Mục lục: [tổng quan](#overview) · [bài toán](#problem) · [phạm vi](#scope) · [quy trình](#workflows) · [quy tắc/công thức](#business-rules) · [chức năng](#srs) · [NFR](#non-functional) · [UC](#use-cases) · [dữ liệu](#research-data) · [giới hạn](#limits) · [nghiệm thu](#acceptance) · [vấn đề mở](#open-questions) · [RBAC](#rbac) · [UAT](#uat) · [RTM](#rtm) · [tổng quan đề án](RED-RIVER-BARGELINK-PROJECT-OVERVIEW.md).

<a id="overview"></a>

## 1. Tổng quan dự án

Red River BargeLink hỗ trợ điều phối viên forwarder lập kế hoạch vận chuyển container xuất khẩu theo tuần từ KCN Bắc Ninh đến cảng Hải Phòng/Lạch Huyện. Mỗi lô được phân bổ cho xe tải trực tiếp hoặc một chuyến sà lan qua ICD Quế Võ, dựa trên chi phí cửa-đến-cửa, rủi ro lỡ cut-off và phát thải CO₂e.

Đầu vào gồm lô hàng, tuyến, biểu phí, lịch/sức chở chuyến và tham số có nguồn hoặc giả định công bố. Đầu ra là phân bổ từng lô, chi phí kỳ vọng, phát thải và thông tin rủi ro; chỉ được gọi là hợp lệ sau khi kiểm ràng buộc. Các view và báo cáo giúp điều phối viên đánh giá phương án, không thay quyết định hay xác minh vận hành ngoài thực tế.

<a id="problem"></a>

## 2. Vấn đề nghiệp vụ và mục tiêu

Lô hàng có điểm đi, số lượng, thời điểm sẵn sàng và hạn hạ bãi khác nhau. Sà lan có thêm chặng xe đến ICD, nâng hạ và lịch chuyến; xe tải trực tiếp có điều kiện chi phí/thời gian riêng. Vì vậy, chỉ nhìn cước chặng chính hoặc số container chưa đủ để chọn phương án.

Hệ thống giải quyết hai câu hỏi:

- **F4:** với một lô hoặc tập lô đủ điều kiện và bộ chi phí cụ thể, phương án nào kinh tế và điểm hòa vốn được xác định thế nào?
- **F5:** với toàn bộ lô/chuyến trong tuần, phân bổ thế nào để đạt mục tiêu đã chọn và đáp ứng ràng buộc?

Không áp số container tối thiểu chung để ép chọn sà lan. Điểm hòa vốn là kết quả phân tích F4; F5 quyết định từ chi phí và các điều kiện của cả kế hoạch. Không cam kết trước mức tiết kiệm hoặc mặc định sà lan luôn tốt hơn xe tải.

<a id="scope"></a>

## 3. Phạm vi và đối tượng sử dụng

Container khô 20/40 ft, chiều xuất khẩu KCN → cảng, hành lang Bắc Ninh–ICD Quế Võ–Hải Phòng/Lạch Huyện; kế hoạch tuần với kịch bản mùa khô/mùa lũ. Điểm TC-HICT trong dữ liệu nghiên cứu không thu hẹp toàn bộ phạm vi thành một cảng MVP đã được duyệt.

Hai lựa chọn vật lý là xe tải trực tiếp KCN → cảng và xe tải KCN → ICD → sà lan → cảng. Phương án mua chỗ định kỳ và thuê nguyên chuyến được biểu diễn theo dữ liệu của từng chuyến; chưa chốt mọi chuyến mua chỗ phải tính /TEU hoặc miễn mọi phí cố định.

F1–F7 là P0; F8–F13 là P1 sau khi P0 đạt; F14 là hạng mục tùy chọn trong phạm vi gốc nhưng đã có MVP kỹ thuật; chưa được phê duyệt nghiệp vụ toàn nhóm. F15 ePort ngoài phạm vi. Không mở rộng sang GPS/IoT trực tiếp, đường sắt, hàng lạnh/rời, tự huấn luyện OCR, xe cứu hộ từ ICD, tối ưu lại theo thời gian thực hoặc dự báo ùn tắc xe tải.

| Mã | Actor | Vai trò | Nguồn / trạng thái |
|---|---|---|---|
| A1 | Điều phối viên forwarder | Nhập/import lô, xử lý EIR, tính hòa vốn, lập/chốt và xem kế hoạch, xuất báo cáo → role PLANNER | AGENTS; sơ đồ UC `5dc2200`; ma trận 3 role mục 6.14 (OWNER_APPROVED 16/12/2026) |
| A2 | Đại diện ICD/sà lan (ICD/Barge Representative) | Nguồn dữ liệu lịch/sức chở bên ngoài; không phải role hệ thống. Lịch/sức chở do ADMIN nhập vào danh mục | Quyết định 3 role 16/12/2026 (sơ đồ UC không có UC cho ICD/sà lan) |
| A3 | Quản trị hệ thống | Quản lý người dùng/role, thu hồi phiên, ghi danh mục, đọc mọi dữ liệu; không tạo/chốt kế hoạch → role ADMIN | Sơ đồ UC `5dc2200`; ma trận 3 role mục 6.14 |
| A4 | Cán bộ quản lý (Management Staff) / giảng viên | Chỉ đọc kết quả, so sánh, what-if đã có, CO₂e và báo cáo → role VIEWER | Sơ đồ UC `5dc2200`; ma trận 3 role mục 6.14 |

Optimizer/OCR là thành phần nội bộ, không phải người dùng hoặc actor kinh doanh độc lập. Vai trò module giữ theo AGENTS.md; actor nghiệp vụ không đồng nhất với role RBAC. Quyền thực thi lấy từ ma trận 3 role mục 6.14; source sau PR #102 dùng ba business role; chuyển từng account theo manifest được duyệt.

<a id="workflows"></a>

## 4. Quy trình nghiệp vụ

```mermaid
flowchart TD
  H[Hybrid + nguồn và manifest đã ghim] --> I[Importer kiểm hash và bindings]
  I --> DB[(PostgreSQL / PostGIS)]
  DB --> N[NestJS kiểm snapshot và dữ liệu DB]
  U[PLANNER chọn scenario / lô / tham số] --> N
  N --> F4[F4 TLC / hòa vốn: tính riêng, không lưu plan]
  N --> F5[F5 Python MILP OR-Tools / SCIP]
  F5 --> V[Validator độc lập + NestJS đối soát]
  V --> P[Lưu kế hoạch / phân bổ / attempt]
  P --> F6[F6 bảng / bản đồ / chi tiết]
  P --> F7[F7 TLC: MILP và ALL_ROAD]
  F6 --> R[F13 Excel / bản in PDF]
```

F4 là nhánh phân tích, không phải bước bắt buộc trước F5. Frontend chỉ gọi NestJS; Python không truy cập DB. Browser gửi ID và tham số, không tự khai hệ số giá/phát thải.

| Luồng | Xử lý và đầu ra | Giới hạn |
|---|---|---|
| WF01 — Danh mục/lô | F1/F2 có CRUD và Excel dry-run/import ở Backend | Không role nào được cấp quyền ghi danh mục/lô/import; dữ liệu lô nhập tùy ý chưa tự được admission vào ResearchScenario |
| WF02 — EIR session | PLANNER (người A) upload synthetic → NestJS → OCR → pending; PLANNER khác người upload (người B) validate và confirm/reject; lưu audit verified từ session | Gate riêng, DB test cô lập; không nâng synthetic thành real; không tự cập nhật thời gian/rủi ro F5 |
| WF03 — Kế hoạch | PLANNER chọn scenario đã nhập, lô, beta và mode; NestJS kiểm source/DB → Python giải → validator → transaction lưu → GET đọc lại | LEGACY mặc định; TLC opt-in; rejected không thay bằng BASE; cùng idempotency key/input trả plan cũ |
| WF04 — Kết quả | F6 đọc đúng Plan ID; bảng phân bổ ROAD/MULTIMODAL, bản đồ và thông tin chuyến | Hình học OSM khác đoạn minh họa; lịch nghiên cứu không hiển thị Gantt như lịch vận hành |
| WF05 — Kinh tế | F4 so chi phí/hòa vốn; F7 TLC so ALL_ROAD cùng snapshot và phạm vi phí | Baseline vi phạm R7 chỉ là tham chiếu có cảnh báo; chưa có heuristic runtime tổng quát |
| WF06 — Phân tích/xuất | F9/F11 theo dữ liệu hiện có; F12 đối chiếu evidence offline; F13 xuất từ kết quả đang xem | F8 API và chạy/lưu What-if mới chưa có; không thay dữ liệu thiếu bằng số giả |

Ngoài Backend còn có Mock trên giao diện và Hybrid offline đọc bằng chứng đã ghim. Hai luồng này không chứng minh đã chạy solver mới hoặc lưu PostgreSQL. Chỉ ghép lô–chuyến thỏa lịch, cảng, cut-off, rủi ro và sức chở; không dùng ngưỡng container cứng.

### 4.1 Điểm kiểm soát dữ liệu

| Mã | Điểm kiểm soát | Quy tắc xử lý | Trạng thái |
|---|---|---|---|
| BC01 | Dữ liệu container | Loại container phải thuộc phạm vi dữ liệu được hỗ trợ | SOURCE_BASED |
| BC02 | Quy đổi TEU | Container 20 ft = 1 TEU; container 40 ft = 2 TEU | SOURCE_BASED |
| BC03 | Điểm đi và điểm đến | Cần có thông tin tham chiếu hợp lệ | PROPOSED |
| BC04 | Thời gian vận chuyển | Không suy ra thời gian từ chiều dài tuyến đường | SOURCE_BASED |
| BC05 | Thông tin OCR | Phải được người dùng kiểm tra và xác nhận | SOURCE_BASED |
| BC06 | Trạng thái tuyến đường | Không chuyển CHANGED hoặc UNCHANGED thành VERIFIED nếu thiếu bằng chứng | SOURCE_BASED |
| BC07 | Chi phí | Phải có nguồn, hiệu lực, đơn vị; khả năng dùng vận hành còn thiếu | PENDING_APPROVAL |
| BC08 | Phát thải CO₂e | Có nguồn DATA-20A, cần duyệt mức phù hợp và phương pháp | PENDING_APPROVAL |

<a id="business-rules"></a>

## 5. Quy tắc nghiệp vụ và mô hình kinh tế

### 5.1 Quy tắc chung

| Mã | Quy tắc | Nguồn |
|---|---|---|
| BR-01 | Mọi bản ghi dữ liệu có nhãn dataLabel (real, estimated hoặc synthetic) và sourceName; dữ liệu synthetic không được trình bày như dữ liệu doanh nghiệp. | XLS, DB, OCRTP |
| BR-02 | Quy đổi TEU: 20ft = 1, 40ft = 2; TEU được tính ra, không nhập tay. | EIR, DEC D5, PLAN |
| BR-03 | Tiền lưu DB/hiển thị là VND nguyên; optimizer có thể trao đổi phân số chuẩn để giữ chi phí kỳ vọng chính xác; thời gian trao đổi theo ISO 8601; phiếu EIR không ghi múi giờ được hiểu là Asia/Ho_Chi_Minh. | DB, XLS, OCR |
| BR-04 | OCR chỉ đề xuất (pending); chỉ sau khi người dùng xác nhận mới thành confirmed; số container sai ISO 6346 chặn xác nhận. | OCR |
| BR-05 | Chỉ bản ghi EIR confirmed được dùng tính thời gian; không trộn real với synthetic; ít hơn min_samples thì không trả thống kê. | OCR |
| BR-06 | Mỗi lô được gán đúng một lựa chọn (xe tải hoặc một chuyến sà lan), phân bổ nguyên lô (R1). | MILP, PLAN |
| BR-07 | Ràng buộc kế hoạch R2–R7: sức chở, cảng đích và thời gian, xác suất lỡ tàu ≤ β, giới hạn chuyến thuê nguyên K, lô khóa, cap phát thải ε khi mode áp dụng (v1/R7 hoặc v2 balanced); v2 green dùng cap chi phí và cheapest không áp cap phát thải legacy. | MILP |
| BR-08 | Kết quả optimizer chỉ hiển thị là hợp lệ sau khi validator độc lập kiểm R1–R7. | README, MILP |
| BR-09 | Thiếu dữ liệu đầu vào (cước, lịch, π…) thì trả INSUFFICIENT_DATA, không điền giá trị mặc định. | DEC |
| BR-10 | Tuyến chưa có phê duyệt thì ở trạng thái chưa xác minh; không gắn VERIFIED; không suy duration từ khoảng cách. | ROUTE, AGENTS |
| BR-11 | K và ε để trống (null) nghĩa là không ràng buộc và khác 0 (đề xuất D6, chờ xác nhận). | DEC D6 |
| BR-12 | So sánh phương án dùng cùng bộ dữ liệu và giả định; không cam kết trước mức tiết kiệm. | UAT, README |
| BR-13 | Không lưu hoặc trả biển số, tên khách hàng, tên tài xế từ phiếu EIR. | OCR, EIR |
| BR-14 | Nhập Excel là insert-only, một transaction, không ghi đè bản ghi có sẵn. | XLS |
| BR-15 | Kế hoạch lưu random_seed, phiên bản solver và snapshot để tái lập. | DEC D13, DB |

<a id="economic-model"></a>

### 5.2 F4 — Hòa vốn theo chi phí, không theo ngưỡng cứng

F4 so xe tải trực tiếp với phương án xe tải–ICD–sà lan. Lõi một lô vẫn giữ nguyên; overlay TLC hỗ trợ tập lô đủ điều kiện, phí charter một lần cho tập lô và không chia xuống lô. Các khoản /container, /TEU, /lot, /trip phải được đổi đúng cơ sở tính; không dùng TEU thay số container mà giữ nguyên đơn giá.

Với **một loại container**, đặt n là số container; L_R và L_M là phí theo lô; c_R và c_M là biến phí quy về mỗi container; F là phí cố định mỗi chuyến; π là tiền phạt mỗi container; p là xác suất trễ đã cung cấp. Gọi k(n) là số chuyến cần theo sức chở. Bỏ qua khoản COMMON trả như nhau ở hai phương án:

```text
C_R(n) = L_R + n × c_R
C_M(n) = L_M + n × (c_M + π × p) + F × k(n)
a = c_R − c_M − π × p
b = L_R − L_M
```

Nếu xét một chuyến và a > 0, điểm liên tục là:

```text
n* = (F − b) / a = (F + L_M − L_R) / (c_R − c_M − π × p)
```

Đây là số **container của loại đang xét**, không mặc nhiên là TEU. Công thức giản lược F/Δc chỉ đúng khi phí theo lô triệt tiêu và Δc dùng cùng đơn vị, cùng phạm vi rủi ro. a ≤ 0 thì không áp phép chia trên để kết luận; core vẫn so chi phí chính xác và xác định có ngưỡng nguyên hay không.

Ngưỡng nguyên n_min được core tìm từ điều kiện:

```text
b + a × n − F × k(n) ≥ 0, với n nguyên dương
```

Với một loại container, sức chở c container/chuyến thì k(n)=ceil(n/c). Khi mở thêm chuyến, phí tăng theo bậc; không chỉ làm tròn n*, cũng không khẳng định mọi n≥n_min đều có lợi. Tại lượng thực tế vẫn phải tính lại tổng chi phí và điều kiện khả thi. Lô trộn 20ft/40ft được so tổng chi phí theo cơ cấu và sức chở, không trả một ngưỡng số container duy nhất.

F4 có thể tính chi phí của lô cần nhiều chuyến; đó không phải quyền chia lô trong F5. F5 vẫn gán nguyên lô cho xe tải hoặc một chuyến theo R1. Vì vậy, kết quả F4 có lợi về kinh tế không bảo đảm lô được xếp sà lan trong kế hoạch tuần.

Nếu F=0 theo biểu phí đầu vào, không có phần phí mở chuyến cần bù; vẫn có thể có chênh lệch phí theo lô, biến phí và rủi ro. Không vì mua chỗ định kỳ mà tự ép F=0 hoặc bỏ các phí hợp lệ. Không tự đặt tải tối thiểu; chỉ xem xét quy định của nhà khai thác trong một thay đổi có nguồn, được owner duyệt riêng.

Nguồn hành vi: `breakeven.py`, `barge_trips_required`, `min_breakeven_containers`, `calculate_breakeven` trong core TV1. Đây là diễn giải mô hình đã có, không đổi thuật toán/contract.

### 5.3 F5 — Phân bổ toàn tuần

F5 dùng y_l cho xe tải, x_lj cho lô đi chuyến j và z_j cho chuyến được sử dụng. n_l là số container; TEU_l = n20_l + 2×n40_l dùng kiểm sức chở. Với các hệ số chi phí theo input hiện tại:

```text
C = Σ_l n_l c^R_l y_l
  + Σ_j F_j z_j
  + Σ_l Σ_j n_l (c^B_lj + π_l p_lj) x_lj

R1: y_l + Σ_j x_lj = 1
R2: Σ_l TEU_l x_lj ≤ Q_j z_j
```

Các ràng buộc còn lại kiểm phù hợp cảng/lịch/cut-off (R3), rủi ro p≤β (R4), số chuyến thuê nguyên tối đa (R5), lô khóa (R6) và cap theo mode (R7). Prechecks ICD/trọng lượng hiện có vẫn bắt buộc; không gộp chúng thành một ngưỡng container tùy ý.

z_j không phải ngưỡng hòa vốn và không có nghĩa hệ thống tự thuê một phương tiện ngoài lịch. Core dùng biến này cho các chuyến trong input; R5 chỉ đếm chuyến có cờ thuê nguyên. Với mua chỗ, phí và đơn vị do input/contract quyết định. Không gọi F4 rồi dùng n* để chặn chuyến; chi phí cố định/biến đổi đã nằm trong F5.

Ở cheapest, chi phí mở chuyến được cân nhắc trong tổng chi phí khả thi. Với balanced/green, cap phát thải hoặc mục tiêu xanh có thể dẫn đến phương án đắt hơn; vì vậy không khẳng định «chỉ mở chuyến khi tiết kiệm riêng chuyến lớn hơn F» cho mọi mode hoặc khi có khóa.

| API/mode | Mục tiêu và cap hiện có |
|---|---|
| HTTP v1 — cheapest | Min C, áp `model.emission_cap_kgco2e` theo contract v1 |
| HTTP v2 — cheapest | Min C, không áp cap phát thải legacy; tie-break min E |
| HTTP v2 — balanced | Min C với E≤ε từ `objective_params.epsilon_kgco2e`; tie-break min E |
| HTTP v2 — green | Tìm C_min rồi min E với C≤C_min+Δ từ `delta_vnd`; tie-break min C |

Đây là epsilon-constraint nhiều giai đoạn, không phải cộng λE vào mục tiêu. ε/Δ phải tường minh và chưa là chính sách vận hành được duyệt. Mô hình không có slack bỏ lô, q95 bắt buộc cho mọi lựa chọn hoặc rescue/Tswitch.

<a id="srs"></a>

## 6. Yêu cầu chức năng

Các trạng thái DRAFT/TBD_CONTRACT/PENDING_APPROVAL trong FR là trạng thái yêu cầu/phê duyệt. Mục 10 ghi mức triển khai đã đối chiếu code; hai chiều này độc lập. Tiêu chí của chức năng chưa mở là yêu cầu đích, không phải kết quả đã đạt. Quyền tại mục 6.14 áp dụng cho mọi FR, không tự cấp quyền từ tên actor.

Các FR mô tả yêu cầu đích; phần [hiện trạng](#implementation-status) ghi mức có mã/API/tích hợp. DRAFT/TBD_CONTRACT/PENDING_APPROVAL không đổi thành APPROVED do tồn tại code. NEEDS_CONFIRMATION là thiếu căn cứ kết luận; TARGET là chỉ tiêu chưa nghiệm thu.

| F | Chức năng | Mức | Số FR | UC liên quan |
|---|---|---|---:|---|
| F1 | Quản lý danh mục | P0 – Bắt buộc | 8 | UC-01 |
| F2 | Nhập lô hàng (form / Excel) | P0 – Bắt buộc | 9 | UC-02 |
| F3 | Số hóa phiếu EIR (OCR) | P0 – Bắt buộc | 9 | UC-03 |
| F4 | Tính hòa vốn nhanh một lô | P0 – Bắt buộc | 5 | UC-04 |
| F5 | Lập kế hoạch tuần | P0 – Bắt buộc | 11 | UC-05 |
| F6 | Kết quả phân bổ | P0 – Bắt buộc | 7 | UC-06 |
| F7 | So sánh phương án | P0 – Bắt buộc | 5 | UC-06 |
| F8 | Khóa lô và chạy lại | P1 – Nên có | 3 | UC-07 |
| F9 | Chia chi phí sà lan theo TEU | P1 – Nên có | 2 | UC-08 |
| F10 | Thống kê thời gian vận chuyển từ EIR | P1 – Nên có | 5 | chưa có UC |
| F11 | Dashboard CO₂e | P1 – Nên có | 3 | UC-10 |
| F12 | What-if | P1 – Nên có | 3 | UC-09 |
| F13 | Xuất Excel / PDF | P1 – Nên có | 3 | UC-11 |
| F14 | Phiên đăng nhập và phân quyền | Optional gốc; MVP đã có code | 1 | UC-F14-01 |
| F15 | Kết nối ePort | Ngoài phạm vi | 1 | — |

### 6.1 F1 — Quản lý danh mục (P0 – Bắt buộc)

**FR-F1-01 — Tạo điểm nút (KCN, ICD, cảng)**

- Trạng thái: `DRAFT; TBD_CONTRACT`
- Kích hoạt: Quản trị hệ thống (ADMIN, catalog:write theo ma trận 3 role mục 6.14) thao tác khi gate ghi danh mục bật.
- Input: code, name, nodeType (industrial_cluster | icd | seaport | inland_port | other), province?, address?, longitude, latitude (WGS84), isActive, dataLabel, sourceName, sourceUrl?, sourceRetrievedAt?.
- Kiểm tra/xử lý: code duy nhất; nodeType thuộc enum; longitude/latitude nằm trong miền WGS84; dataLabel và sourceName bắt buộc.
- Output: Bản ghi mới xuất hiện trong danh mục, hiển thị nhãn dữ liệu.
- Lỗi: Mã trùng, enum sai, tọa độ ngoài WGS84, thiếu nguồn → từ chối, báo lỗi đúng trường, không lưu.
- Tiêu chí đạt: Đầu vào hợp lệ → bản ghi được lưu và hiển thị; mỗi trường hợp lỗi trong cột Lỗi đều bị từ chối với thông báo nêu đúng trường.
- Nguồn: Prisma DiemNut; locations.controller.ts/service.ts và CatalogWriteGuard; CRUD đã có, quyền ghi chưa cấp.
- UC: UC-01

**FR-F1-02 — Sửa / ngừng hoạt động điểm nút**

- Trạng thái: `DRAFT; PENDING_APPROVAL`
- Kích hoạt: Quản trị hệ thống (ADMIN, catalog:write theo ma trận 3 role mục 6.14) thao tác khi gate ghi danh mục bật.
- Input: Các trường của FR-F1-01; isActive.
- Kiểm tra/xử lý: Dùng isActive thay cho xóa cứng; bản ghi đang được tuyến/lô tham chiếu không bị xóa. Việc có cho phép xóa cứng hay không chưa có nguồn.
- Output: Bản ghi cập nhật; điểm ngừng hoạt động không còn là lựa chọn khi nhập lô mới.
- Lỗi: Sửa mã làm vỡ tham chiếu; xung đột dữ liệu → từ chối và nêu bản ghi liên quan.
- Tiêu chí đạt: Điểm ngừng hoạt động không xuất hiện trong danh sách chọn ở FR-F2-01; dữ liệu cũ vẫn xem được.
- Nguồn: DB (isActive); chưa có nguồn cho phần còn lại
- UC: UC-01

**FR-F1-03 — Quản lý tuyến (đường bộ / đường thủy)**

- Trạng thái: `DRAFT; TBD_CONTRACT`
- Kích hoạt: Quản trị hệ thống (ADMIN, catalog:write theo ma trận 3 role mục 6.14) thao tác khi gate ghi danh mục bật.
- Input: code, originCode, destinationCode, mode (road | waterway), distanceKm?, durationHours?, dataLabel, sourceName, sourceUrl?, sourceRetrievedAt?.
- Kiểm tra/xử lý: originCode và destinationCode phải tồn tại; distanceKm ≥ 0; durationHours > 0; để trống (null) nếu chưa có nguồn đáng tin; cho phép nhiều tuyến giữa cùng một cặp điểm.
- Output: Tuyến được lưu, liên kết hai điểm nút.
- Lỗi: Điểm không tồn tại, km âm, giờ ≤ 0, mode sai → từ chối kèm trường lỗi.
- Tiêu chí đạt: Tuyến hợp lệ lưu được với durationHours = null; tuyến sai bị từ chối đúng trường.
- Nguồn: DB (tuyen), XLS
- UC: UC-01

**FR-F1-04 — Hiển thị trạng thái xác minh tuyến đường bộ**

- Trạng thái: `DRAFT; PENDING_APPROVAL; NOT_PROVIDED`
- Kích hoạt: Người dùng mở chi tiết tuyến hoặc xem kết quả có tuyến đường bộ.
- Input: Tuyến đường bộ và kết quả định tuyến nghiên cứu.
- Kiểm tra/xử lý: Hiển thị trạng thái xác minh của tuyến (hiện có UNVERIFIED, KNOWN_PROHIBITION); không gắn VERIFIED khi chưa có phê duyệt; không suy durationHours từ khoảng cách. Chính sách định tuyến (Q1–Q7/P1–P6) chưa được phê duyệt: nội dung ở [decision-register.md](#decisions), tất cả PENDING_APPROVAL (OQ-15).
- Output: Nhãn trạng thái tuyến cạnh khoảng cách.
- Lỗi: Thiếu trạng thái → hiển thị «chưa xác minh», không ẩn.
- Tiêu chí đạt: Không tuyến nào hiển thị VERIFIED nếu chưa có quyết định được duyệt; tuyến KNOWN_PROHIBITION luôn có cảnh báo.
- Nguồn: ROUTE, AGENTS (nhật ký 22/11/2026)
- UC: UC-01

**FR-F1-05 — Quản lý biểu phí có hiệu lực**

- Trạng thái: `DRAFT; TBD_CONTRACT`
- Kích hoạt: Quản trị hệ thống (ADMIN, catalog:write theo ma trận 3 role mục 6.14) thao tác khi gate ghi danh mục bật.
- Input: code, name, mode, feeKind (linehaul | fixed_trip | variable | first_mile | last_mile | handling | other), basis (per_container | per_teu | per_trip), amountVnd, routeCode?, validFrom, validTo?, dataLabel, sourceName, sourceUrl?, sourceRetrievedAt?.
- Kiểm tra/xử lý: amountVnd là số nguyên không âm, tối đa 18 chữ số, không dùng số thực; routeCode nếu có phải tồn tại; khoảng hiệu lực [validFrom, validTo) không chồng lấn với cùng code và cùng tuyến (quy tắc đang chờ Technical Lead xác nhận).
- Output: Biểu phí được lưu theo phiên bản hiệu lực.
- Lỗi: Số tiền không phải số nguyên/âm, enum sai, hiệu lực chồng lấn → từ chối đúng trường.
- Tiêu chí đạt: Biểu phí hợp lệ lưu được; hai biểu phí cùng code chồng hiệu lực thì biểu phí sau bị từ chối.
- Nguồn: DB (bieu_phi), XLS (Assumptions)
- UC: UC-01

**FR-F1-06 — Quản lý chuyến sà lan**

- Trạng thái: `DRAFT; PENDING_APPROVAL`
- Kích hoạt: Quản trị hệ thống (ADMIN, catalog:write theo ma trận 3 role mục 6.14) thao tác khi gate ghi danh mục bật.
- Input: code, tuyến đường thủy, sức chở TEU, mùa, cờ thuê nguyên chuyến.
- Kiểm tra/xử lý: Tuyến phải là đường thủy; sức chở là số nguyên ≥ 1; enum mùa hiện chưa thống nhất (DB: dry/wet/all_year; D4: DRY/FLOOD); ràng buộc 40ft ≤ ⌊Q/2⌋ đang chờ TV1 (D12).
- Output: Chuyến sà lan được lưu và dùng cho kế hoạch.
- Lỗi: Sức chở ≤ 0 hoặc không nguyên, tuyến không phải đường thủy → từ chối.
- Tiêu chí đạt: Chuyến hợp lệ lưu được; sức chở lẻ không bị làm tròn.
- Nguồn: DB (chuyen_sa_lan), DEC D4, D12
- UC: UC-01

**FR-F1-07 — Quản lý nhà xe và tham số hệ thống**

- Trạng thái: `NOT_PROVIDED; TBD_CONTRACT`
- Kích hoạt: Quản trị hệ thống (ADMIN, catalog:write theo ma trận 3 role mục 6.14) thao tác khi gate ghi danh mục bật.
- Input: Chưa có: schema hiện không có bảng nhà xe; chỉ D4 nêu bảng cấu hình ranh giới mùa có source_id.
- Kiểm tra/xử lý: Backlog F1 liệt kê «nhà xe, tham số» nhưng thiết kế CSDL chưa có thực thể tương ứng; TV4 không tự đặt trường.
- Output: NOT_PROVIDED — chưa có thực thể và contract nên chưa xác định đầu ra; TV4 không tự đặt.
- Lỗi: NOT_PROVIDED — chưa có thực thể/contract nên chưa xác định lỗi; khi có contract sẽ bổ sung theo mẫu FR-F1-01 (mã trùng, enum sai, thiếu nguồn).
- Tiêu chí đạt: Chưa kiểm thử được cho đến khi TV5/TV1 bổ sung thực thể và contract.
- Nguồn: README (F1), DEC D4; thiếu trong DB
- UC: UC-01

**FR-F1-08 — Nhãn dữ liệu và giới hạn dùng dữ liệu chưa xác minh**

- Trạng thái: `DRAFT`
- Kích hoạt: Người dùng xem danh mục hoặc nhập dữ liệu.
- Input: dataLabel (real | estimated | synthetic) và sourceName của từng bản ghi.
- Kiểm tra/xử lý: Mọi bản ghi hiển thị nhãn; không dùng data/processed/locations.csv (tọa độ chưa xác minh) làm node vận hành; điểm nghiên cứu logistics_ready=false không được trình bày là điểm vận hành.
- Output: Danh mục hiển thị nhãn và nguồn của từng bản ghi.
- Lỗi: Bản ghi thiếu nhãn/nguồn → bị từ chối ở bước nhập.
- Tiêu chí đạt: Không có bản ghi nào hiển thị mà thiếu nhãn dữ liệu; dữ liệu synthetic luôn được gắn nhãn.
- Nguồn: XLS (Provenance), DB, ROUTE
- UC: UC-01

---

### 6.2 F2 — Nhập lô hàng (form / Excel) (P0 – Bắt buộc)

**FR-F2-01 — Nhập lô hàng bằng form**

- Trạng thái: `DRAFT; TBD_CONTRACT`
- Kích hoạt: Điều phối viên chọn «Thêm lô» ở màn hình Lô hàng.
- Input: originCode, destinationCode, containers20ft, containers40ft, readyAt, cutoffAt, referenceCode?, dataLabel, sourceName, sourceUrl?, sourceRetrievedAt?.
- Kiểm tra/xử lý: Điểm đi/đến tồn tại và đang hoạt động; số container là số nguyên ≥ 0 và tổng > 0; readyAt/cutoffAt theo ISO 8601 có múi giờ; TEU được tính ra (20ft = 1, 40ft = 2), không cho nhập tay; code ShipmentsService kiểm cutoffAt sau readyAt; phê duyệt nghiệp vụ độc lập với sự tồn tại của validation.
- Output: Lô được lưu và hiển thị kèm TEU tính ra.
- Lỗi: Thiếu trường, số âm/không nguyên, tổng = 0, thời gian sai định dạng → từ chối, báo đúng trường.
- Tiêu chí đạt: Lô 2 × 20ft + 1 × 40ft hiển thị 4 TEU; ba trường hợp lỗi tiêu biểu (thiếu trường, tổng = 0, thời gian sai) đều bị từ chối.
- Nguồn: XLS, DB (lo_hang), DEC D5, EIR (TEU)
- UC: UC-02

**FR-F2-02 — Lô trộn 20ft và 40ft**

- Trạng thái: `PENDING_APPROVAL`
- Kích hoạt: Người dùng nhập lô có cả hai cỡ container.
- Input: containers20ft > 0 và containers40ft > 0 trong cùng một lô.
- Kiểm tra/xử lý: Mẫu Excel hiện có hai cột số lượng trong một lô, nhưng D5 còn hỏi TV1 có cho trộn không; nếu không cho, schema phải khác.
- Output: Chấp nhận hoặc từ chối theo quyết định D5.
- Lỗi: PENDING_APPROVAL (D5). Nếu D5 không cho trộn: lô có cả hai cỡ bị từ chối kèm lý do; nếu D5 cho trộn: chấp nhận. Cả hai nhánh có test case và chỉ chạy sau khi D5 được chốt.
- Tiêu chí đạt: Có test case cho cả hai nhánh; chỉ chạy khi D5 chốt.
- Nguồn: XLS, DEC D5 (CHỜ TV1)
- UC: UC-02

**FR-F2-03 — Cung cấp mẫu Excel nhập liệu**

- Trạng thái: `DRAFT`
- Kích hoạt: Người dùng cần mẫu để nhập hàng loạt.
- Input: Yêu cầu lấy mẫu (không có dữ liệu đầu vào).
- Kiểm tra/xử lý: Mẫu nằm trong repository (docs/templates/excel-import-v1.xlsx), 4 sheet Locations, Routes, Tariffs, Shipments, chỉ có header, không có dữ liệu vận hành. API tải template chưa có.
- Output: Workbook mẫu với đúng tên sheet và thứ tự header.
- Lỗi: Mẫu thiếu sheet hoặc header sai thứ tự so với contract → mẫu không hợp lệ, không dùng để nhập. API tải mẫu chưa có (TBD_CONTRACT) nên mẫu được lấy từ repository.
- Tiêu chí đạt: Mở mẫu thấy đủ 4 sheet; header đúng thứ tự theo contract; không có dòng dữ liệu.
- Nguồn: XLS (Template)
- UC: UC-02

**FR-F2-04 — Kiểm tra workbook không ghi (dry-run)**

- Trạng thái: `DRAFT; TBD_CONTRACT`
- Kích hoạt: Người dùng tải .xlsx lên và bật chế độ chỉ kiểm tra.
- Input: File .xlsx; cờ dryRun = true.
- Kiểm tra/xử lý: Kiểm tra toàn bộ workbook và dữ liệu, không mở transaction ghi.
- Output: Báo cáo hợp lệ hoặc danh sách lỗi; không có bản ghi nào được tạo.
- Lỗi: Workbook hỏng/sai định dạng → báo lỗi, không ghi.
- Tiêu chí đạt: Sau dry-run thành công, số bản ghi trong cơ sở dữ liệu không đổi.
- Nguồn: XLS (Endpoint và chế độ chạy)
- UC: UC-02

**FR-F2-05 — Nhập Excel và ghi (insert-only, all-or-nothing)**

- Trạng thái: `DRAFT; TBD_CONTRACT`
- Kích hoạt: Người dùng tải .xlsx và xác nhận nhập.
- Input: File .xlsx; dryRun = false.
- Kiểm tra/xử lý: Chỉ ghi sau khi kiểm tra toàn bộ; xử lý sheet theo thứ tự Locations → Routes → Tariffs → Shipments; một transaction mức Serializable; không upsert, không ghi đè; FK dùng mã chính xác, không suy đoán theo tên.
- Output: Tất cả bản ghi được tạo hoặc không bản ghi nào được tạo.
- Lỗi: Trùng mã, FK không tìm thấy, xung đột đồng thời → rollback toàn bộ, báo conflict, không tự retry.
- Tiêu chí đạt: Một dòng lỗi giữa workbook làm toàn bộ lần nhập không ghi gì; dòng trùng bản ghi có sẵn không bị ghi đè.
- Nguồn: XLS (Thứ tự nhập, insert-only)
- UC: UC-02

**FR-F2-06 — Báo lỗi nhập theo từng ô**

- Trạng thái: `DRAFT; TBD_CONTRACT`
- Kích hoạt: Lần nhập hoặc dry-run phát hiện lỗi.
- Input: Kết quả kiểm tra.
- Kiểm tra/xử lý: Mỗi lỗi nêu sheet, row, field, message; các loại lỗi gồm sai tên/header sheet, thiếu hoặc sai kiểu, enum sai, tọa độ ngoài WGS84, mã trùng, FK không có, thời gian không hợp lệ.
- Output: Danh sách lỗi người dùng đọc và sửa được.
- Lỗi: Không xác định được sheet/dòng/trường của một lỗi → vẫn hiển thị message lỗi, không bỏ qua lỗi; workbook hỏng toàn bộ → báo lỗi chung theo FR-F2-04 (chưa có nguồn).
- Tiêu chí đạt: Mỗi lỗi hiển thị đúng sheet/dòng/trường; người dùng sửa và nhập lại thành công.
- Nguồn: XLS (Endpoint và chế độ chạy)
- UC: UC-02

**FR-F2-07 — Giới hạn và an toàn file Excel**

- Trạng thái: `DRAFT`
- Kích hoạt: Người dùng tải file lên.
- Input: File .xlsx.
- Kiểm tra/xử lý: Tối đa 5 MiB, 4 sheet, 14 cột, 5.000 dòng mỗi sheet và 20.000 dòng toàn workbook; từ chối sheet ẩn, công thức, hyperlink, macro/external link; không lưu file lâu dài.
- Output: File hợp lệ được xử lý; file vi phạm bị từ chối.
- Lỗi: Vượt giới hạn hoặc có nội dung chủ động → từ chối kèm lý do.
- Tiêu chí đạt: File có công thức hoặc vượt 5 MiB bị từ chối; file hợp lệ không còn được lưu sau khi xử lý.
- Nguồn: XLS (Giới hạn file)
- UC: UC-02

**FR-F2-08 — Nguồn gốc dữ liệu từng dòng nhập**

- Trạng thái: `DRAFT`
- Kích hoạt: Mỗi dòng trong workbook hoặc form.
- Input: dataLabel (real | estimated | synthetic), sourceName bắt buộc; sourceUrl, sourceRetrievedAt tùy chọn.
- Kiểm tra/xử lý: Từ chối dòng thiếu dataLabel hoặc sourceName; không mặc định synthetic; dữ liệu giả lập phải mang nhãn synthetic.
- Output: Mỗi bản ghi lưu cùng nhãn và nguồn.
- Lỗi: Thiếu nhãn/nguồn → lỗi theo dòng.
- Tiêu chí đạt: Dòng thiếu sourceName bị từ chối; dòng synthetic hiển thị nhãn ở màn hình Lô hàng.
- Nguồn: XLS (Provenance), DB
- UC: UC-02

**FR-F2-09 — Tiền phạt lỡ tàu theo lô (π)**

- Trạng thái: `PENDING_APPROVAL; TBD_CONTRACT`
- Kích hoạt: Người dùng nhập lô sẽ đưa vào kế hoạch có xét rủi ro.
- Input: penalty_vnd_per_container (BigInt, tùy chọn) theo đề xuất D14.
- Kiểm tra/xử lý: Đề xuất thêm cột vào lô và mẫu Excel; để trống thì optimizer trả INSUFFICIENT_DATA, không điền mặc định; nút «áp dụng cho tất cả» do người dùng bấm. Chờ TV4 và TV2 xác nhận.
- Output: Giá trị π lưu theo lô.
- Lỗi: Âm hoặc không nguyên → từ chối.
- Tiêu chí đạt: Lô không có π không được tự gán giá trị mặc định; kế hoạch báo thiếu dữ liệu.
- Nguồn: DEC D14 (CHỜ TV4 và TV2)
- UC: UC-02

---

### 6.3 F3 — Số hóa phiếu EIR (OCR) (P0 – Bắt buộc)

**FR-F3-01 — Tải lên phiếu EIR**

- Trạng thái: `DRAFT; TBD_CONTRACT`
- Kích hoạt: PLANNER chọn tải phiếu tại workspace session khi capability và gate cho phép.
- Input: Tệp PDF, JPEG hoặc PNG.
- Kiểm tra/xử lý: Kiểm tra signature/type và kích thước; workflow NestJS nhận PDF/JPEG/PNG tối đa 10 MiB theo cấu hình TV5. Giới hạn PDF 10 trang/raster 25 MP thuộc OCR contract gốc, phải kiểm ở đúng lớp. Backend cấp định danh, không nhận đường dẫn tùy ý từ client; không đưa local token vào browser.
- Output: Tệp được nhận và chuyển sang OCR; trạng thái xử lý hiển thị.
- Lỗi: Backend workflow có thể trả 400/413/415/422 theo lỗi dữ liệu, kích thước, media hoặc OCR; Python có envelope riêng. Không yêu cầu mọi lớp trả cùng một mã HTTP; đối chiếu contract từng boundary.
- Tiêu chí đạt: File hợp lệ được xử lý trong boundary local; file đổi đuôi/quá giới hạn bị từ chối theo contract đúng lớp, không gọi OCR/persist khi upload invalid.
- Nguồn: OCR (Endpoint, Lỗi)
- UC: UC-03

**FR-F3-02 — Trích xuất trường từ phiếu**

- Trạng thái: `DRAFT; PENDING_APPROVAL`
- Kích hoạt: Tệp EIR đã tải lên thành công.
- Input: Tệp đã nhận và file_id.
- Kiểm tra/xử lý: OCR trả extracted_fields: container_number, size_type_code, teu, issuer_code, transaction_type, event_time_utc, event_time_raw, vehicle_mode; confidence_by_field; mọi bản ghi trả về ở trạng thái pending (OCR chỉ đề xuất). Ghi chú nguồn: bản nháp SRS tham chiếu OCR v0.2 chưa được TV5 duyệt; baseline triển khai hiện tại được ghi tại F3 MVP overlay bên dưới.
- Output: Bản ghi đề xuất với điểm tin cậy từng trường.
- Lỗi: Engine OCR không khả dụng (503) → báo lỗi, không trả kết quả giả.
- Tiêu chí đạt: Mỗi bản ghi trả về có status = pending và đủ các trường nêu trên (có thể null).
- Nguồn: OCR (Nguyên tắc, ExtractResponse), EIR
- UC: UC-03

**FR-F3-03 — Hiển thị song song bản gốc và kết quả OCR**

- Trạng thái: `DRAFT`
- Kích hoạt: Bản ghi EIR pending sẵn sàng để xem.
- Input: Bản ghi pending và tệp gốc.
- Kiểm tra/xử lý: Workspace session đã có trên browser. Preview tệp local khi còn trong phiên upload; raw bytes không lưu bền vững, không có session API download bản gốc. Sau reload reviewer cần đối chiếu bản gốc riêng; hiển thị rõ giới hạn.
- Output: Màn hình đối chiếu cho người dùng.
- Lỗi: Không có bản xem trước → vẫn hiển thị trường và cảnh báo.
- Tiêu chí đạt: Trong upload session, xem được file và trường/điểm tin cậy; thiếu preview có cảnh báo. Không yêu cầu tải lại file gốc sau session khi không có storage thật.
- Nguồn: README (F3), OCR (confidence_by_field)
- UC: UC-03

**FR-F3-04 — Kiểm tra số container theo ISO 6346**

- Trạng thái: `DRAFT`
- Kích hoạt: Sau khi OCR hoặc khi người dùng sửa trường.
- Input: container_number và các trường liên quan.
- Kiểm tra/xử lý: Kiểm tra cú pháp và chữ số kiểm tra ISO 6346; lỗi chặn đặt can_confirm = false; mã lỗi gồm ISO6346_SYNTAX, ISO6346_CHECK_DIGIT, MISSING_FIELD, UNKNOWN_ISSUER, UNKNOWN_TRANSACTION, UNKNOWN_SIZE_TYPE, OUT_OF_SCOPE_EQUIPMENT, TEU_MISMATCH, INVALID_TIME, TIME_OUT_OF_RANGE; VEHICLE_UNKNOWN chỉ cảnh báo.
- Output: Danh sách validation_errors và can_confirm.
- Lỗi: Số sai ISO 6346 → khóa nút xác nhận cho đến khi sửa.
- Tiêu chí đạt: Số container sai check digit luôn có lỗi chặn và không xác nhận được; checksum đúng không được hiểu là container có thật.
- Nguồn: OCR (Nguyên tắc, mã lỗi), EIR, UAT
- UC: UC-03

**FR-F3-05 — Gợi ý sửa ký tự nhầm**

- Trạng thái: `DRAFT`
- Kích hoạt: Số container lỗi và có đúng một phương án sửa hợp lệ.
- Input: container_number sai.
- Kiểm tra/xử lý: Đề xuất thay O/0, I/1, S/5, B/8 chỉ khi đúng một phương án hợp lệ; không bao giờ tự áp dụng vào extracted_fields.
- Output: Gợi ý hiển thị cạnh trường; người dùng chọn áp dụng.
- Lỗi: Không có hoặc nhiều hơn một phương án → không gợi ý.
- Tiêu chí đạt: Gợi ý chỉ hiện khi duy nhất; dữ liệu không đổi cho đến khi người dùng đồng ý.
- Nguồn: OCR (Nguyên tắc)
- UC: UC-03

**FR-F3-06 — Người dùng sửa, xác nhận hoặc từ chối bản ghi**

- Trạng thái: `DRAFT; TBD_CONTRACT`
- Kích hoạt: Người dùng rà bản ghi pending.
- Input: extracted_fields đã chỉnh; quyết định xác nhận hoặc từ chối.
- Kiểm tra/xử lý: Confirm/reject ở cấp document trong local MVP, không partial page confirm. Backend kiểm lại mọi page candidate, can_confirm và event_time_confirmed; đối chiếu snapshot/revision trước khi chuyển trạng thái. Giữ original OCR, candidate, validation và confirmed fields riêng; confirmed/rejected là terminal, không giả lập reviewer identity.
- Output: Bản ghi confirmed hoặc rejected được lưu.
- Lỗi: can_confirm = false → từ chối xác nhận và nêu lỗi chặn.
- Tiêu chí đạt: Bản ghi có lỗi chặn không thể ở trạng thái confirmed; bản ghi confirmed lưu cả giá trị trích xuất và giá trị đã xác nhận.
- Nguồn: OCR (Nguyên tắc), DB (ban_ghi_eir)
- UC: UC-03

**FR-F3-07 — Bảo vệ thông tin cá nhân trên phiếu**

- Trạng thái: `DRAFT; PENDING_APPROVAL`
- Kích hoạt: Mọi lần xử lý phiếu.
- Input: Văn bản trên phiếu.
- Kiểm tra/xử lý: Biển số, tên khách hàng, tên tài xế không có trong response và log; chính sách che trên ảnh gốc do TV5 quyết định.
- Output: Dữ liệu trả về không chứa các thông tin này.
- Lỗi: Response hoặc log vẫn chứa biển số, tên khách hàng hoặc tên tài xế → ghi nhận test FAIL; giá trị đó không được lưu hoặc trả về (NFR-10).
- Tiêu chí đạt: Kiểm tra response và log của phiếu mẫu có biển số: không còn biển số.
- Nguồn: OCR, EIR
- UC: UC-03

**FR-F3-08 — Lỗi dịch vụ và timeout OCR**

- Trạng thái: `DRAFT; PENDING_APPROVAL`
- Kích hoạt: Gọi OCR quá thời gian hoặc dịch vụ lỗi.
- Input: Yêu cầu OCR.
- Kiểm tra/xử lý: Hiển thị lỗi rõ cho người dùng, cho phép thử lại; không trả kết quả giả. Ngân sách chờ và giới hạn đồng thời chưa chốt; timeout phía caller không hủy inference đang chạy.
- Output: Thông báo lỗi và trạng thái xử lý.
- Lỗi: 503 OCR_ENGINE_UNAVAILABLE, timeout → báo lỗi.
- Tiêu chí đạt: Khi tắt OCR engine, người dùng nhận lỗi rõ ràng và không có bản ghi giả nào được tạo.
- Nguồn: OCR (Việc cần TV5 quyết định)
- UC: UC-03

**FR-F3-09 — Lưu phiếu và bản ghi EIR**

- Trạng thái: `DRAFT; TBD_CONTRACT; PENDING_APPROVAL` — yêu cầu chống trùng gốc chưa được duyệt; local MVP không bảo đảm exactly-once theo SHA-256.
- Kích hoạt: Người dùng xác nhận hoặc từ chối bản ghi.
- Input: Metadata tệp, bản ghi OCR, quyết định người dùng.
- Kiểm tra/xử lý: Workflow local lưu một document và attempt OCR đầu tiên trong transaction, trước confirm/reject; giữ evidence gốc, snapshot và audit riêng. SHA-256 dùng kiểm tra nội dung, không unique. Explicit upload cùng byte có thể tạo document mới. Quy tắc dedup/idempotency nghiệp vụ cần nhóm quyết định, không tự coi là đã triển khai.
- Output: Bản ghi lưu được và truy xuất lại.
- Lỗi: Persist thất bại → rollback; không tự chạy lại OCR. Hành vi khi upload trùng là NEEDS_CONFIRMATION ở cấp nghiệp vụ; không gán lỗi trùng cho local MVP hiện cho phép document mới.
- Tiêu chí đạt: Theo local MVP: document/attempt/audit được lưu nhất quán, giữ lịch sử; lặp upload có thể tạo UUID mới. Tiêu chí gốc «không thêm phiếu khi tải lại» giữ PENDING_APPROVAL cho đến khi nhóm quyết định dedup, không áp làm tiêu chí đã đạt.
- Nguồn: `docs/api/tv5-eir-workflow-api-v1.md`, `f3-mvp-contract-v1.md`, EirWorkflowService/EirLifecycleService; yêu cầu dedup gốc còn chờ xác nhận.
- UC: UC-03

#### Hiện trạng F3 session và baseline lịch sử

Đường hiện hành là `/api/v1/eirs/session/documents`, được kiểm trực tiếp tại EirSessionController và các service/repository. [Baseline TV5 cũ](f3-mvp-contract-v1.md) chỉ giải thích luồng dev-token/legacy; các route đó vẫn đóng với verified actor. Không dùng giới hạn cũ để kết luận browser chưa có upload/review.

| FR | Hiện trạng và ranh giới |
|---|---|
| FR-F3-01…02 | PLANNER upload PDF/JPEG/PNG synthetic; Backend gọi Python, chỉ persist pending sau extraction thành công; thiếu image engine trả lỗi, không tạo success giả |
| FR-F3-03 | Preview local trong upload session; không có lưu/tải lại bản gốc bền vững trên session API |
| FR-F3-04…05 | Kiểm ISO 6346 và trường bắt buộc; suggestion chỉ đề xuất, candidate tách OCR gốc |
| FR-F3-06 | PLANNER khác người upload (so sánh user id) validate/confirm/reject; confirm toàn document, không partial page; pending → confirmed/rejected terminal; không tự retry quyết định |
| FR-F3-07…09 | Uploader/reviewer lấy từ session server; transaction recheck quyền, khóa document, kiểm attempt/hash/revision và ghi status+audit atomic. Không backfill legacy; hai upload tường minh cùng bytes vẫn có thể tạo hai UUID |

`EIR_SESSION_WORKFLOW_ENABLED` mặc định false; cần auth, loopback HTTP, dev/test và PostgreSQL cô lập có tên `_test`; cấm DB được bảo vệ theo validator. Không hỗ trợ shipmentId binding ở session workflow. Role kép upload+review vẫn bị cấm tự duyệt. Phiên đăng nhập không nâng nhãn synthetic/PENDING thành dữ liệu vận hành.

Nguồn: [session contract](../api/f14-eir-session-workflow-v1.md), [transaction/audit](../api/f14-eir-verified-audit-mvp-v1.md), [M5.1 validation](../api/f14-m51-validation.md). Kết quả kỹ thuật lịch sử không đổi UAT thành PASS; phê duyệt nghiệp vụ, OCR ảnh/scan và production vẫn riêng.

---

### 6.4 F4 — Tính hòa vốn nhanh một lô (P0 – Bắt buộc)

**FR-F4-01 — Tính hòa vốn nhanh một lô**

- Trạng thái: `DRAFT; PENDING_APPROVAL` — nguyên tắc không áp ngưỡng cứng đã được người dùng thống nhất; contract/mapping dữ liệu và UAT vẫn chờ xác nhận riêng.
- Kích hoạt: PLANNER chọn scenario → một hoặc nhiều lô đủ điều kiện → chuyến được Backend kiểm tra → tính so sánh.
- Input: Lô (điểm đi/đến, số 20ft/40ft, thời điểm), biểu phí và tuyến xe tải/sà lan hiệu lực. Theo contract f4.1 mỗi khoản phí là một cost item có `cost_code`, `scope` (ROAD/MULTIMODAL/COMMON), đơn vị và nhãn dữ liệu.
- Kiểm tra/xử lý: NestJS đối chiếu DB/source, dựng ledger và gọi lõi Python f4.1. Nhánh chỉ nguồn hỗ trợ một lô; TLC hỗ trợ tập lô theo điều kiện profile và công khai giả định/độ nhạy. Thiếu phí/phạm vi thì chặn kết luận. Không tạo kế hoạch hoặc dùng n* để chặn F5.
- Output: Tổng chi phí hai phương án, khuyến nghị và thông tin hòa vốn nếu xác định được; không trả một ngưỡng container mặc định cho mọi lô/chuyến.
- Lỗi: Optimizer lỗi hoặc timeout → thông báo, cho phép thử lại, không hiển thị số giả.
- Tiêu chí đạt: Với một lô mẫu, kết quả khớp tính tay trong phạm vi sai số đã thỏa thuận (3 lô theo UAT).
- Nguồn: F4ResearchWorkflow.tsx; research-total-cost.service.ts; research-planning.service.ts; breakeven.py/API f4.1. Xem mục 10 và phụ lục A.
- UC: UC-04

**FR-F4-02 — Công thức hòa vốn**

- Trạng thái: `DRAFT; PENDING_APPROVAL` — công thức đã có trong core; việc dùng đầu vào vận hành và nghiệm thu chưa được phê duyệt.
- Kích hoạt: Mỗi lần tính hòa vốn một lô.
- Input: Số container 20ft/40ft của lô, danh sách cost item theo `cost_code` (đường bộ: `truck_kcn_port`, `expressway_fee`, `port_infra_fee`; đa phương thức: `truck_kcn_icd`, `lift_icd`, `barge_freight`, `barge_discharge_port`, `port_infra_fee`; chung: `terminal_handling`), sức chở chuyến (TEU), xác suất lỡ tàu p, tiền phạt π, ngưỡng β.
- Kiểm tra/xử lý: Theo [mô hình kinh tế](#economic-model): chuẩn hóa phí về đúng loại container và đơn vị, cộng phí theo lô, số chuyến và rủi ro. Với một loại container, tính n* liên tục khi biên tiết kiệm dương và tính n_min nguyên theo số chuyến thực cần; không chỉ làm tròn n*. Với lô trộn 20ft/40ft, so tổng chi phí nhưng không trả ngưỡng số lượng một chiều. Không áp ngưỡng 20 container, không tự đổi đơn vị thành TEU, không tự thêm tải tối thiểu. So sánh bằng phân số chính xác; tiền đầu ra làm tròn half-up từng dòng theo f4.1.
- Output: Tổng chi phí hai phương án, khuyến nghị (ROAD / MULTIMODAL / INDIFFERENT theo contract f4.1), điểm hòa vốn, bảng chi tiết từng dòng chi phí.
- Lỗi: Thiếu khoản phí bắt buộc, p, π hoặc β → INSUFFICIENT_DATA, không nội suy; sai kiểu/miền/đơn vị/trùng khoản phí → lỗi 422 (INVALID_INPUT, COST_UNIT_MISMATCH, DUPLICATE_COST_ITEM, UNSUPPORTED_VERSION); dữ liệu synthetic khi chưa bật cờ cho phép → SYNTHETIC_NOT_ALLOWED.
- Tiêu chí đạt: Đối chiếu tổng chi phí, n* và n_min với tính tay; kiểm một loại/trộn loại, phí theo TEU/container, nhiều chuyến, biên tiết kiệm không dương, F=0 và rủi ro. Tại lượng thực tế, khuyến nghị phải dựa vào chi phí/khả thi, không suy từ câu «n ≥ n_min luôn có lợi». Thiếu dữ liệu không trả một ngưỡng mặc định.
- Nguồn: `services/optimizer/src/bargelink_optimizer/breakeven.py`, `breakeven_api.py`, `tests/test_breakeven.py`, `tests/test_breakeven_api.py`; contract tổng quát `docs/api/optimizer-contract.md` còn lỗi thời, xem OQ-06.
- UC: UC-04

**FR-F4-03 — Các trạng thái kết quả hòa vốn**

- Trạng thái: `DRAFT; PENDING_APPROVAL`
- Kích hoạt: Optimizer trả kết quả.
- Input: Phản hồi optimizer.
- Kiểm tra/xử lý: Hiển thị theo status trong code/contract f4.1: OK, NO_BREAKEVEN, INSUFFICIENT_DATA (kèm danh sách mục thiếu), BARGE_RISK_INFEASIBLE, BARGE_CAPACITY_INFEASIBLE.
- Output: Thông báo và số liệu tương ứng từng status.
- Lỗi: Status ngoài danh sách → hiển thị lỗi chung, ghi log.
- Tiêu chí đạt: Mỗi status có test case với thông báo tiếng Việt riêng.
- Nguồn: `breakeven.py` (enum Status), contract f4.1, DEC (Xử lý lỗi)
- UC: UC-04

**FR-F4-04 — Thiếu dữ liệu và dữ liệu giả lập**

- Trạng thái: `DRAFT; PENDING_APPROVAL`
- Kích hoạt: Dữ liệu đầu vào thiếu cước, lịch sà lan hoặc π.
- Input: Dữ liệu đầu vào hiện có.
- Kiểm tra/xử lý: Phân biệt thiếu trường tính toán với dữ liệu chưa được phép vận hành. Thiếu phí hoặc thông số cần thiết thì trả INSUFFICIENT_DATA; logistics_ready=false không tự động là một status F4. Python đã có cổng cho phép synthetic, mặc định từ chối; demo dùng fixture có nhãn khi cấu hình cho phép. Chưa có mapping biểu phí/rủi ro vận hành hoàn chỉnh.
- Output: Danh sách thông tin còn thiếu hoặc kết quả có nhãn synthetic.
- Lỗi: Thiếu đầu vào bắt buộc → INSUFFICIENT_DATA kèm mục thiếu. Synthetic khi chưa cho phép → SYNTHETIC_NOT_ALLOWED theo implementation; không tự điền giá hoặc xác suất.
- Tiêu chí đạt: Thiếu π hoặc cước → INSUFFICIENT_DATA nêu rõ mục thiếu; kết quả synthetic luôn có nhãn.
- Nguồn: DEC (D14, Xử lý lỗi), AGENTS, các báo cáo research
- UC: UC-04

**FR-F4-05 — Khoảng thời gian chờ và thử lại**

- Trạng thái: `DRAFT`
- Kích hoạt: Người dùng chờ kết quả hòa vốn.
- Input: Yêu cầu hòa vốn đang chạy.
- Kiểm tra/xử lý: Giao diện hiển thị đang tính, khóa submit khi pending và bỏ kết quả đã lỗi thời khi đổi lựa chọn. Retry là thao tác tường minh; không tự thay kết quả bằng Mock.
- Output: Kết quả hoặc lỗi trong thời gian đã định.
- Lỗi: Quá thời gian → báo timeout.
- Tiêu chí đạt: Bấm liên tiếp chỉ tạo một yêu cầu; timeout có thông báo rõ.
- Nguồn: F4ResearchWorkflow.tsx; researchTotalCost.ts; client f4.1.
- UC: UC-04

---

### 6.5 F5 — Lập kế hoạch tuần (P0 – Bắt buộc)

**FR-F5-01 — Tạo kế hoạch tuần**

- Trạng thái: `DRAFT; TBD_CONTRACT`
- Kích hoạt: Điều phối viên chọn tuần/tập lô và bấm «Lập kế hoạch» ở màn hình Lập kế hoạch.
- Input: Luồng research nhận scenarioId, shipmentIds, mode, betaBps và idempotencyKey; balanced cần epsilonKgco2e, green cần deltaVnd; TLC thêm costModelId/costVariant rõ ràng. K/seed/hệ số lấy từ snapshot nguồn, không nhận tùy ý từ browser. BASE HTTP v1/v2 là adapter khác.
- Kiểm tra/xử lý: PLANNER chọn lô thuộc scenario đã nhập; NestJS kiểm snapshot/UUID bindings, dựng subset và hash; Python tải lại nguồn, kiểm hash, giải MILP/validator. NestJS đối soát và lưu transaction kế hoạch/phân bổ/attempt. Ba mode giữ ε/Δ tường minh; không cần F4 hoặc n*. LEGACY mặc định, TLC thử nghiệm phải chọn rõ.
- Output: Theo yêu cầu đích: kế hoạch có trạng thái và snapshot để theo dõi. Hiện demo trả trực tiếp kết quả giải BASE, không tạo bản ghi kế hoạch queued/running.
- Lỗi: Thiếu lô, β ngoài [0,1], đầu vào thiếu dữ liệu (cước/lịch/π) → từ chối hoặc INSUFFICIENT_DATA, nêu mục thiếu.
- Tiêu chí đạt: Đầu vào hợp lệ tạo kế hoạch có seed; β = 1,2 bị từ chối; HTTP v1 từ chối `balanced`/`green`; HTTP v2 yêu cầu ε cho `balanced`, Δ cho `green`; không tự đặt giá trị chính sách.
- Nguồn: ResearchPlanningController/Service, research_planning.py, milp.py, multiobjective.py và validator.py; POST /research-planning/plans đã có; POST /plans tổng quát vẫn chưa có.
- UC: UC-05

**FR-F5-02 — Mỗi lô được gán đúng một lựa chọn (R1)**

- Trạng thái: `DRAFT`
- Kích hoạt: Optimizer cho kết quả.
- Input: Tập lô.
- Kiểm tra/xử lý: Mỗi lô đi xe tải hoặc đúng một chuyến sà lan, phân bổ nguyên lô. Không có lựa chọn «bỏ lô» bằng biến slack; không tự trả phần còn lại như kế hoạch đầy đủ nếu một lô không thể phân bổ hợp lệ.
- Output: Bảng phân bổ mỗi lô một lựa chọn.
- Lỗi: Lô không có lựa chọn khả thi → kế hoạch không khả thi.
- Tiêu chí đạt: Validator xác nhận mỗi lô có đúng một lựa chọn (R1) với toàn bộ test.
- Nguồn: MILP R1, PLAN
- UC: UC-05

**FR-F5-03 — Sức chở chuyến sà lan (R2)**

- Trạng thái: `DRAFT; PENDING_APPROVAL`
- Kích hoạt: Optimizer ghép lô vào chuyến.
- Input: Tổng TEU các lô trên chuyến và sức chở chuyến.
- Kiểm tra/xử lý: Tổng TEU không vượt capacity_teu của chuyến và chỉ gán khi chuyến được dùng. Không có tải tối thiểu hoặc sức chở tối đa chung tự đặt cho mọi chuyến. Sức chở lẻ vẫn kiểm bằng TEU, số 40ft không vượt ⌊Q/2⌋; precheck trọng lượng và constraint kg hiện có giữ nguyên. D12 vẫn chờ owner xác nhận nghiệp vụ.
- Output: Chuyến không bị quá tải.
- Lỗi: Vượt sức chở → vi phạm, kế hoạch không được hiển thị là hợp lệ.
- Tiêu chí đạt: Không có chuyến nào vượt sức chở trong các test case; bộ test optimizer đã có ca sức chở lẻ, quyết định D12 vẫn chờ TV1.
- Nguồn: MILP R2, DEC D12
- UC: UC-05

**FR-F5-04 — Phù hợp cảng đích và thời gian (R3)**

- Trạng thái: `DRAFT`
- Kích hoạt: Optimizer ghép lô.
- Input: Cảng đích, thời điểm sẵn sàng, cut-off, lịch chuyến.
- Kiểm tra/xử lý: Chỉ xét lô–chuyến đúng cảng, đủ điều kiện đưa hàng tới ICD trước hạn nhận/xếp và đến cảng theo thời điểm kế hoạch trước cut-off. Có thể ghép lô vào các chuyến khác nhau trong tuần khi input cho phép; không bắt ngày nào cũng đủ hàng, không tự dời hàng qua tuần hoặc cộng phí lưu bãi chưa được mapping. Hòa vốn không cho phép bỏ qua hạn giao.
- Output: Phân bổ tôn trọng thời gian.
- Lỗi: Vi phạm → kế hoạch không hợp lệ.
- Tiêu chí đạt: Test case lô tới sau chuyến khởi hành không bị ghép vào chuyến đó.
- Nguồn: MILP R3
- UC: UC-05

**FR-F5-05 — Ngưỡng rủi ro lỡ tàu (R4)**

- Trạng thái: `DRAFT`
- Kích hoạt: Người dùng đặt risk_beta.
- Input: risk_beta; xác suất lỡ tàu từng lô–chuyến.
- Kiểm tra/xử lý: Loại cặp có p_bps > beta_bps; bằng ngưỡng vẫn được. p là xác suất trễ theo time-model, không phải thời gian vận chuyển trung bình. HTTP hiện dùng precomputed risk; Monte Carlo offline có mã nhưng HTTP v2 chưa duyệt time-model. ROAD trực tiếp không có hạng phạt rủi ro ngẫu nhiên riêng trong core hiện tại; không thêm p_ROAD, q95 bắt buộc hoặc phương án cứu hộ.
- Output: Mỗi lô sà lan có xác suất ≤ β.
- Lỗi: Không còn phương án thỏa β → lô đi xe tải hoặc kế hoạch không khả thi.
- Tiêu chí đạt: Với β thấp, các lô đi sà lan đều có xác suất lỡ tàu ≤ β trong kết quả.
- Nguồn: MILP R4, `f5-offline.1` (p_bps, beta_bps)
- UC: UC-05

**FR-F5-06 — Giới hạn chuyến thuê nguyên (R5) và phát thải (R7)**

- Trạng thái: `PENDING_APPROVAL`
- Kích hoạt: Người dùng bật hoặc để trống K và ε.
- Input: K (Int?), ε (Decimal?).
- Kiểm tra/xử lý: Theo đề xuất D6: null nghĩa là không ràng buộc và khác với 0; giao diện hiển thị «Không giới hạn». TV4 cần xác nhận cách kiểm thử. Lưu ý: schema `f5-offline.1` đòi K và ε là số nguyên, optimizer chưa áp dụng null/mặc định của D6 (D6 chờ TV4).
- Output: Ràng buộc chỉ áp dụng khi có giá trị.
- Lỗi: K hoặc ε âm → từ chối.
- Tiêu chí đạt: Để trống K và ε thì không có ràng buộc tương ứng; nhập 0 là ràng buộc thật và khác để trống.
- Nguồn: MILP R5, R7; DEC D6 (CHỜ TV4)
- UC: UC-05

**FR-F5-07 — Chạy giải và trạng thái tác vụ**

- Trạng thái: `TBD_CONTRACT; PENDING_APPROVAL`
- Kích hoạt: Người dùng gửi kế hoạch.
- Input: Yêu cầu F5.
- Kiểm tra/xử lý: Luồng research hiện chạy đồng bộ: solver budget 45 giây, Backend HTTP deadline 60 giây, browser 70 giây. Lưu snapshot và attempt trước dispatch, đối soát trước finalization. Replay cùng key/input đọc lại; khác fingerprint trả 409; lease hết hạn không tự redispatch. Worker/POST /plans bất đồng bộ tổng quát là phạm vi riêng, chưa mở.
- Output: Người dùng thấy trạng thái tiến trình.
- Lỗi: failed hoặc timed_out → hiển thị lỗi và cho phép tạo lần chạy mới.
- Tiêu chí đạt: Trạng thái khớp bản ghi đã lưu; replay cùng idempotency key/input không tạo thêm plan/assignment; không coi timeout là nghiệm hợp lệ.
- Nguồn: DEC D13, PLAN, DB (plan_status)
- UC: UC-05

**FR-F5-08 — Validator độc lập trước khi hiển thị**

- Trạng thái: `DRAFT`
- Kích hoạt: Optimizer trả một phương án.
- Input: Phương án phân bổ.
- Kiểm tra/xử lý: Validator độc lập kiểm tra R1–R7; vi phạm → phương án không được trình bày như kết quả hợp lệ. Optimizer chỉ trả OPTIMAL/FEASIBLE sau khi nghiệm đã qua kiểm tra; theo contract, Backend còn tự kiểm tra kết quả trước khi lưu.
- Output: Phương án đã kiểm hoặc cảnh báo vi phạm.
- Lỗi: Có vi phạm → báo vi phạm cụ thể.
- Tiêu chí đạt: Validator bắt phương án sai và xác nhận 0 vi phạm theo mode/cap đã yêu cầu. Bằng chứng BASE trong repo là nghiên cứu synthetic, không thay UAT. Không coi n* của F4 là ràng buộc thứ tám hoặc coi có n* là bảo đảm có nghiệm F5.
- Nguồn: README, MILP, UAT
- UC: UC-05

**FR-F5-09 — Không có phương án khả thi, timeout, lỗi**

- Trạng thái: `DRAFT; PENDING_APPROVAL`
- Kích hoạt: Solver trả infeasible, timed_out hoặc failed.
- Input: Kết quả solver.
- Kiểm tra/xử lý: Không trả phân bổ giả khi thất bại. HTTP v1 phân biệt OPTIMAL, FEASIBLE, INFEASIBLE, TIMEOUT; FEASIBLE là nghiệm đầy đủ đã kiểm nhưng chưa chứng minh tối ưu. HTTP v2 chỉ trả phương án khi mọi giai đoạn chứng minh OPTIMAL; nghiệm chưa chứng minh trong ngân sách trả TIMEOUT, lỗi solver/đối soát trả SOLVER_ERROR. INFEASIBLE không đồng nghĩa dữ liệu bị từ chối ở admission. Khóa mâu thuẫn có thể gây vô nghiệm; mã khóa không tồn tại là lỗi đầu vào. Chỉnh tham số/chạy lại vận hành vẫn chờ API và chính sách.
- Output: Thông báo rõ và gợi ý điều chỉnh.
- Lỗi: Khóa lô mâu thuẫn → báo vô nghiệm.
- Tiêu chí đạt: Tập khóa vượt sức chở phải báo vô nghiệm; timeout/lỗi không hiện phương án như thành công. β=0 chỉ loại cặp có p>0, không tự làm toàn bộ kế hoạch vô nghiệm nếu còn lựa chọn hợp lệ.
- Nguồn: MILP R6, PLAN (giới hạn), DB
- UC: UC-05

**FR-F5-10 — Tái lập kết quả**

- Trạng thái: `DRAFT`
- Kích hoạt: Mỗi lần lập kế hoạch.
- Input: Seed, phiên bản solver, snapshot đầu vào.
- Kiểm tra/xử lý: Lưu random_seed, phiên bản solver, snapshot đầu vào/đầu ra cùng kế hoạch. Seed nằm trong `f5_input`; `input_sha256` (RFC 8785) và `idempotency_key` dùng để đối soát; Optimizer không giữ trạng thái nên gửi lại sẽ tính lại, không bảo đảm chạy đúng một lần. Nhiều nghiệm tối ưu cùng chi phí có thể khác nhau về chuyến giữa nền tảng/phiên bản, nên so sánh theo chi phí và chỉ số, không so từng lô.
- Output: Kế hoạch có thể giải thích lại.
- Lỗi: Không lưu được seed, phiên bản solver hoặc snapshot → kế hoạch không được ghi là tái lập được; chạy lại cùng đầu vào và seed cho kết quả khác ngoài sai số → ghi nhận lỗi tái lập (test FAIL).
- Tiêu chí đạt: Chạy lại cùng đầu vào và seed cho cùng kết quả trong sai số đã thỏa thuận.
- Nguồn: DB (ke_hoach), DEC D13, MILP
- UC: UC-05

**FR-F5-11 — Nhãn dữ liệu của kế hoạch**

- Trạng thái: `DRAFT; PENDING_APPROVAL`
- Kích hoạt: Kế hoạch dùng dữ liệu đầu vào có nhãn.
- Input: dataLabel của đầu vào.
- Kiểm tra/xử lý: Kế hoạch hiển thị nhãn dữ liệu đầu vào; kế hoạch dùng synthetic phải ghi rõ; dữ liệu nghiên cứu chưa được duyệt (research_approved = false, f5_ready = false) không được coi là đầu vào vận hành. Các adapter HTTP v1/v2 ghim BASE synthetic; research-planning adapter riêng nhận Hybrid theo registry/admission và vẫn trả synthetic/logistics_ready=false. Không dùng phạm vi BASE để phủ nhận Hybrid đã có.
- Output: Nhãn hiển thị trên kế hoạch.
- Lỗi: Đầu vào thiếu nhãn dữ liệu → bị từ chối ở bước nhập (FR-F1-08, FR-F2-08); kế hoạch dùng dữ liệu chưa được duyệt mà hiển thị là «dữ liệu thật» → lỗi hiển thị (test FAIL).
- Tiêu chí đạt: Mọi kế hoạch demo hiển thị nhãn SYNTHETIC; không có kế hoạch nào nêu «dữ liệu thật» khi dữ liệu chưa được duyệt.
- Nguồn: AGENTS, UAT, báo cáo TV1 scenario sign-off
- UC: UC-05

---

### 6.6 F6 — Kết quả phân bổ (P0 – Bắt buộc)

**FR-F6-01 — Xem danh sách và chi tiết kế hoạch**

- Trạng thái: `DRAFT; TBD_CONTRACT`
- Kích hoạt: Người dùng mở màn hình Kết quả.
- Input: Bộ lọc trạng thái, phân trang.
- Kiểm tra/xử lý: Đọc danh sách kế hoạch, chi tiết một kế hoạch và các phân bổ; API đọc đã có controller và Frontend gọi qua NestJS (GET /api/v1/plans, /plans/:id, /plans/:id/allocations), chỉ đọc, không tạo hoặc sửa phân bổ.
- Output: Danh sách phân trang và chi tiết kế hoạch.
- Lỗi: ID sai định dạng (400), kế hoạch không tồn tại (404).
- Tiêu chí đạt: Kế hoạch không tồn tại trả thông báo không tìm thấy; danh sách rỗng hiển thị trạng thái rỗng.
- Nguồn: PLAN
- UC: UC-06

**FR-F6-02 — Bảng phân bổ**

- Trạng thái: `DRAFT; TBD_CONTRACT`
- Kích hoạt: Người dùng mở một kế hoạch.
- Input: Phân bổ của kế hoạch.
- Kiểm tra/xử lý: Mỗi dòng nêu lô, lựa chọn (xe tải hoặc chuyến sà lan), TEU suy ra từ lô; phân bổ theo nguyên lô.
- Output: Bảng phân bổ.
- Lỗi: Không có phân bổ → trạng thái rỗng.
- Tiêu chí đạt: Tổng TEU trên bảng khớp tổng TEU của các lô trong kế hoạch.
- Nguồn: PLAN, DB (phan_bo)
- UC: UC-06

**FR-F6-03 — Bản đồ tuyến**

- Trạng thái: `DRAFT`
- Kích hoạt: Người dùng mở tab bản đồ.
- Input: Điểm nút, tuyến, phân bổ.
- Kiểm tra/xử lý: Dựng hành trình ROAD hoặc feeder → ICD → sà lan → cảng. Chặng có hình học trong roadRouteGeometries.v1.json dùng OSM; thiếu hình học dùng schematic và nhãn minh họa. Tên enum osm_verified chỉ nói nguồn hình học, không xác nhận quyền xe container hoặc logistics_ready.
- Output: Bản đồ có chú giải trạng thái.
- Lỗi: Thiếu tọa độ → ẩn điểm và nêu lý do.
- Tiêu chí đạt: Mọi tuyến chưa VERIFIED có nhãn cảnh báo trên bản đồ.
- Nguồn: README (F6), ROUTE
- UC: UC-06

**FR-F6-04 — Gantt chuyến sà lan**

- Trạng thái: `DRAFT`
- Kích hoạt: Người dùng mở tab Gantt.
- Input: Chuyến, lô được ghép.
- Kiểm tra/xử lý: Gantt chỉ theo dữ liệu lịch được hỗ trợ. Với snapshot research-planning.v1, giao diện thông báo lịch giả định và không hiển thị Gantt như lịch chạy thật. Không suy duration từ khoảng cách hoặc tự tạo giờ đến xe tải.
- Output: Biểu đồ Gantt.
- Lỗi: Thiếu dữ liệu thời gian → báo không đủ dữ liệu.
- Tiêu chí đạt: Số lô và TEU trên mỗi thanh khớp bảng phân bổ.
- Nguồn: README (F6)
- UC: UC-06

**FR-F6-05 — Xác suất lỡ tàu từng lô**

- Trạng thái: `DRAFT`
- Kích hoạt: Người dùng xem bảng hoặc chi tiết lô.
- Input: Kết quả mô phỏng rủi ro.
- Kiểm tra/xử lý: Hiển thị xác suất lỡ cut-off của lô đi sà lan theo nguồn đầu vào/đánh giá và đối chiếu β. Không đổi thời gian trung bình thành xác suất, không dùng số 0 để biểu thị ROAD đã được chứng minh không rủi ro, không tự hiển thị Tswitch hoặc khả năng cứu hộ chưa mô hình hóa.
- Output: Cột xác suất.
- Lỗi: Thiếu kết quả mô phỏng → «chưa có».
- Tiêu chí đạt: Lô đi sà lan có xác suất ≤ β.
- Nguồn: README (F6), MILP R4
- UC: UC-06

**FR-F6-06 — Cảnh báo và trạng thái kết quả**

- Trạng thái: `DRAFT; PENDING_APPROVAL`
- Kích hoạt: Kết quả có vấn đề hoặc dữ liệu chưa xác minh.
- Input: Trạng thái kế hoạch, vi phạm, trạng thái tuyến.
- Kiểm tra/xử lý: infeasible, timed_out, failed hiển thị rõ; kết quả chưa qua validator không hiển thị như hợp lệ; duration không hiển thị nếu chưa có dữ liệu; tuyến chưa VERIFIED có cảnh báo.
- Output: Cảnh báo nhìn thấy được.
- Lỗi: Trạng thái kế hoạch ngoài các giá trị đã biết (infeasible, timed_out, failed) → hiển thị cảnh báo chung và ghi log, không hiển thị như kết quả hợp lệ.
- Tiêu chí đạt: Mỗi loại cảnh báo trong cột Xử lý có ít nhất một test hiển thị.
- Nguồn: PLAN, ROUTE, AGENTS
- UC: UC-06

**FR-F6-07 — Thông tin tái hiện kết quả**

- Trạng thái: `DRAFT`
- Kích hoạt: Người dùng mở chi tiết kế hoạch.
- Input: Snapshot kế hoạch.
- Kiểm tra/xử lý: Hiển thị seed, phiên bản solver, nhãn dữ liệu đầu vào, thời điểm tạo.
- Output: Thông tin truy vết kế hoạch.
- Lỗi: Snapshot thiếu seed, phiên bản solver, nhãn dữ liệu hoặc thời điểm tạo → hiển thị «chưa có» cho trường thiếu, không tự điền giá trị.
- Tiêu chí đạt: Các trường truy vết có mặt ở mọi kế hoạch đã chạy.
- Nguồn: DB (ke_hoach), PLAN
- UC: UC-06

---

### 6.7 F7 — So sánh phương án (P0 – Bắt buộc)

**FR-F7-01 — So sánh với «toàn bộ đi xe tải»**

- Trạng thái: `IMPLEMENTED_RESEARCH; PENDING_APPROVAL` — có ALL_ROAD ở TLC và evidence offline; chưa có baseline API tổng quát cho mọi plan.
- Kích hoạt: Người dùng mở màn hình So sánh & xanh của một kế hoạch.
- Input: Kế hoạch tối ưu và bộ đầu vào của nó.
- Kiểm tra/xử lý: TLC dùng GET /research-planning/plans/:id/cost-comparison để đối chiếu MILP với ALL_ROAD cùng tập lô, input hash và phạm vi phí. Backend kiểm provenance và tính khả thi. ALL_ROAD vi phạm R7 được giữ làm tham chiếu có cảnh báo, không được gọi là phương án thay thế khả thi.
- Output: Chi phí, CO₂e và chênh lệch VND/% theo các chỉ tiêu thực có; kèm trạng thái feasibility, nguồn và giả định.
- Lỗi: Thiếu ledger/đầu vào hoặc hash không khớp thì không dựng số thay thế. Baseline có số nhưng vi phạm R7 được gắn cảnh báo; không giấu chi phí chỉ vì tham chiếu không khả thi.
- Tiêu chí đạt: Hai phương án dùng cùng đầu vào; bảng so sánh nêu nguồn và nhãn dữ liệu.
- Nguồn: research-cost-alignment.ts; research-planning.service.ts costComparison; research_cost_alignment.py; ExperimentalCostComparison.tsx.
- UC: UC-06

**FR-F7-02 — So sánh với các phương án cơ sở (baseline) khác**

- Trạng thái: `PENDING_APPROVAL; PARTIAL_OFFLINE` — evidence có baseline theo gói; không có heuristic runtime tổng quát đã xác minh.
- Kích hoạt: Người dùng chọn so sánh với baseline.
- Input: Cùng `F5Input` của kế hoạch tối ưu.
- Kiểm tra/xử lý: Đặc tả lịch sử nêu ALL_MULTIMODAL (ưu tiên toàn bộ sà lan, giữ khóa R6, không tự chuyển xe tải) và GREEDY (chọn phương án khả thi theo chi phí biên, có lựa chọn xe tải). Giữ hai định nghĩa để truy vết, chưa coi là implementation hiện tại. Mọi baseline phải qua R1–R7; heuristic dựng thất bại không chứng minh toàn bộ bài toán vô nghiệm. Tên «luật kinh nghiệm» ứng với baseline nào còn chờ TV1 (OQ-07).
- Output: Chi phí kỳ vọng, tỷ lệ TEU đi sà lan, số chuyến mở, hiệu suất chuyến và mức tiết kiệm của kế hoạch tối ưu so với từng baseline (chỉ khi cả hai đều qua validator).
- Lỗi: Baseline không qua validator hoặc không dựng được → trạng thái NO_FEASIBLE_PLAN kèm lý do (NO_FEASIBLE_OPTION / VALIDATOR_REJECTED), không hiển thị chi phí.
- Tiêu chí đạt: Sau khi có implementation/contract được thống nhất: đối chiếu baseline trên cùng input với phép tính độc lập; baseline không hợp lệ không có chỉ số tiết kiệm. Không lấy fixture giao diện làm kết quả chạy thuật toán.
- Nguồn: Evidence Hybrid/BASE được ghim và bộ đọc Frontend; apiDataService chỉ phản ánh API baseline tổng quát, không phủ nhận endpoint TLC riêng. TV1/TV4 cần chốt tên và phạm vi luật kinh nghiệm.
- UC: UC-06

**FR-F7-03 — Cùng điều kiện so sánh**

- Trạng thái: `DRAFT`
- Kích hoạt: Mọi lần so sánh.
- Input: Hai phương án.
- Kiểm tra/xử lý: So cùng tập lô, snapshot chi phí, rủi ro, phát thải, khóa và các cap áp dụng; nêu rõ VND, h, kgCO₂e. Không so một kế hoạch có bỏ lô với kế hoạch phân bổ đủ, không coi khác số container là cùng TEU. Baseline không hợp lệ phải ghi trạng thái riêng.
- Output: Bảng so sánh có đơn vị.
- Lỗi: Hai phương án không cùng lô/dữ liệu/giả định hoặc khác đơn vị → không hiển thị bảng so sánh, nêu lý do.
- Tiêu chí đạt: Số liệu hai cột cùng đơn vị và cùng cửa sổ lô.
- Nguồn: UAT, chưa có nguồn
- UC: UC-06

**FR-F7-04 — Không cam kết mức tiết kiệm**

- Trạng thái: `DRAFT`
- Kích hoạt: Hiển thị số liệu so sánh.
- Input: Kết quả so sánh.
- Kiểm tra/xử lý: Không hiển thị con số bối cảnh (98% xe tải, cước rẻ hơn 25–35%, tiết kiệm 15–18%) như kết quả của hệ thống; đánh giá trên 30 tuần kịch bản (3 mức demand × 2 mùa × 5 seed) không cam kết trước mức tiết kiệm.
- Output: Kết luận phản ánh số đo thực tế của kịch bản.
- Lỗi: Giao diện hiển thị con số bối cảnh (98% xe tải, rẻ hơn 25–35%, tiết kiệm 15–18%) như kết quả của hệ thống → lỗi nội dung (test FAIL).
- Tiêu chí đạt: Giao diện không chứa con số tiết kiệm nào không đến từ kết quả chạy.
- Nguồn: README (Bối cảnh), UAT
- UC: UC-06

**FR-F7-05 — Không có phương án khả thi để so sánh**

- Trạng thái: `DRAFT`
- Kích hoạt: Kế hoạch infeasible hoặc thiếu dữ liệu.
- Input: Trạng thái kế hoạch.
- Kiểm tra/xử lý: Nếu kế hoạch tối ưu không có nghiệm hoặc thiếu dữ liệu so sánh thì không trình bày mức tiết kiệm. Nếu chỉ ALL_ROAD vi phạm R7, vẫn có thể hiển thị tham chiếu và chênh lệch kèm cảnh báo; không khuyến nghị vận hành từ tham chiếu đó.
- Output: Thông báo thay cho bảng so sánh.
- Lỗi: Kế hoạch infeasible hoặc thiếu dữ liệu → không hiển thị bảng so sánh, nêu lý do (INSUFFICIENT_DATA nếu thiếu dữ liệu).
- Tiêu chí đạt: Kế hoạch infeasible không hiển thị số so sánh.
- Nguồn: chưa có nguồn
- UC: UC-06

---

### 6.8 F8 — Khóa lô và chạy lại (P1 – Nên có)

**FR-F8-01 — Khóa lô trong kế hoạch**

- Trạng thái: `DRAFT; PENDING_APPROVAL`
- Kích hoạt: Người dùng chọn một hay nhiều lô trên kết quả và bấm «Khóa».
- Input: Danh sách lô và lựa chọn hiện tại của chúng.
- Kiểm tra/xử lý: Lưu locked assignment để dùng khi chạy lại.
- Output: Lô hiển thị biểu tượng khóa.
- Lỗi: Lô không thuộc kế hoạch → từ chối.
- Tiêu chí đạt: Lô khóa được đánh dấu và có trong đầu vào của lần chạy lại.
- Nguồn: README (F8), MILP R6
- UC: UC-07

**FR-F8-02 — Chạy lại giữ nguyên lô đã khóa**

- Trạng thái: `DRAFT; TBD_CONTRACT`
- Kích hoạt: Người dùng bấm «Chạy lại».
- Input: Kế hoạch gốc, danh sách khóa, tham số.
- Kiểm tra/xử lý: Tạo kế hoạch mới tham chiếu kế hoạch gốc, giữ nguyên lựa chọn của lô đã khóa (R6).
- Output: Kế hoạch mới với lô khóa không đổi.
- Lỗi: Khóa mâu thuẫn → báo vô nghiệm.
- Tiêu chí đạt: Lô khóa ở kế hoạch mới có lựa chọn giống kế hoạch gốc.
- Nguồn: DB (ke_hoach_goc_id), MILP R6
- UC: UC-07

**FR-F8-03 — Khóa mâu thuẫn**

- Trạng thái: `DRAFT; PENDING_APPROVAL`
- Kích hoạt: Tập khóa không thể cùng thỏa ràng buộc.
- Input: Tập khóa.
- Kiểm tra/xử lý: Báo vô nghiệm; việc chỉ ra lô gây mâu thuẫn chưa có nguồn.
- Output: Thông báo vô nghiệm.
- Lỗi: Tập lô khóa không thể cùng thỏa ràng buộc (ví dụ tổng TEU khóa vượt sức chở chuyến) → thông báo vô nghiệm, nêu các lô khóa liên quan.
- Tiêu chí đạt: Tập khóa tổng TEU vượt sức chở chuyến cho thông báo vô nghiệm.
- Nguồn: MILP R6
- UC: UC-07

---

### 6.9 F9 — Chia chi phí sà lan theo TEU (P1 – Nên có)

**FR-F9-01 — Chia chi phí chuyến sà lan theo TEU**

- Trạng thái: `TBD_CONTRACT; DRAFT`
- Kích hoạt: Người dùng xem chi phí của một chuyến có nhiều lô.
- Input: Chi phí chuyến, TEU từng lô.
- Kiểm tra/xử lý: Chia chi phí theo TEU; công thức, phí chung/riêng và đơn vị chưa chốt (TV1, TV2).
- Output: Chi phí phân bổ từng lô.
- Lỗi: Thiếu dữ liệu chi phí → thông báo, không bịa.
- Tiêu chí đạt: Tổng chi phí chia cho các lô bằng chi phí chuyến (chưa có nguồn).
- Nguồn: README (F9)
- UC: UC-08

**FR-F9-02 — Dữ liệu thiếu khi chia chi phí**

- Trạng thái: `DRAFT`
- Kích hoạt: Chuyến thiếu biểu phí hiệu lực.
- Input: Chuyến, biểu phí.
- Kiểm tra/xử lý: Không chia khi thiếu cơ sở chi phí; nêu mục thiếu.
- Output: Thông báo thiếu dữ liệu.
- Lỗi: Chuyến thiếu biểu phí hiệu lực → không hiển thị phần chia chi phí, nêu lý do.
- Tiêu chí đạt: Chuyến không có biểu phí hiệu lực không hiển thị phần chia.
- Nguồn: chưa có nguồn
- UC: UC-08

---

### 6.10 F10 — Thống kê thời gian vận chuyển từ EIR (P1 – Nên có)

**FR-F10-01 — Ghép phiếu EIR để tính thời gian vận chuyển**

- Trạng thái: `DRAFT; PENDING_APPROVAL`
- Kích hoạt: Người dùng mở màn hình thống kê thời gian từ EIR.
- Input: Các bản ghi EIR đã xác nhận, quy tắc min_hours, max_hours, min_samples do bên gọi truyền.
- Kiểm tra/xử lý: Ghép phiếu GATE_OUT ở ICD với phiếu GATE_IN ở cảng theo container; chỉ dùng bản ghi confirmed; ngưỡng không hardcode trong dịch vụ; giá trị ngưỡng chưa chốt.
- Output: Các cặp thời gian vận chuyển.
- Lỗi: Phiếu thiếu đối ứng, trùng, thời gian âm hoặc ngoài khoảng bị loại và ghi lý do.
- Tiêu chí đạt: Cặp hợp lệ được ghép; bản ghi chưa confirmed không bao giờ nằm trong cặp.
- Nguồn: OCR (Travel times), README (F10)
- UC: chưa có (F10 không có UC trên sơ đồ UC cũ của nhóm; chờ nhóm xác nhận)

**FR-F10-02 — Lý do loại bản ghi**

- Trạng thái: `DRAFT`
- Kích hoạt: Bản ghi không đủ điều kiện.
- Input: Bản ghi EIR.
- Kiểm tra/xử lý: Ghi lý do: NOT_CONFIRMED, INVALID_CONTAINER, UNKNOWN_ISSUER, NOT_APPLICABLE, DUPLICATE, MISSING_COUNTERPART, NEGATIVE_TIME, OUT_OF_RANGE.
- Output: Danh sách bản ghi bị loại kèm lý do.
- Lỗi: Bản ghi bị loại mà không có lý do, hoặc số liệu không thỏa đẳng thức đối soát ở tiêu chí đạt → ghi nhận lỗi tính toán (test FAIL).
- Tiêu chí đạt: Số nhận = số confirmed + chưa confirmed và = 2 × số cặp + số bị loại.
- Nguồn: OCR (Travel times)
- UC: chưa có (F10 không có UC trên sơ đồ UC cũ của nhóm; chờ nhóm xác nhận)

**FR-F10-03 — Thống kê theo nhóm và nhãn dữ liệu**

- Trạng thái: `DRAFT; PENDING_APPROVAL`
- Kích hoạt: Người dùng xem thống kê.
- Input: Các cặp hợp lệ.
- Kiểm tra/xử lý: Thống kê theo (nơi đến, mùa, nhãn dữ liệu), không bao giờ trộn real với synthetic; ít hơn min_samples thì đánh dấu insufficient_data và không trả min/mode/max/histogram. Định dạng mode_hours là đề xuất chưa chốt với TV1.
- Output: Phân bố thời gian có nhãn.
- Lỗi: Không đủ mẫu → «không đủ dữ liệu».
- Tiêu chí đạt: Nhóm có ít mẫu hơn ngưỡng không hiển thị min/mode/max; cặp có một đầu synthetic được gắn synthetic.
- Nguồn: OCR (Travel times, summary)
- UC: chưa có (F10 không có UC trên sơ đồ UC cũ của nhóm; chờ nhóm xác nhận)

**FR-F10-04 — Không suy duration từ khoảng cách**

- Trạng thái: `DRAFT`
- Kích hoạt: Dữ liệu thời gian trống.
- Input: Tuyến không có thời gian.
- Kiểm tra/xử lý: durationHours để trống/unknown; không suy từ khoảng cách; dữ liệu mô phỏng cho TV1 là đầu vào có nhãn.
- Output: Hiển thị «chưa có dữ liệu».
- Lỗi: Tuyến không có timestamp → không hiển thị thời gian; không suy thời gian từ khoảng cách (BR-10).
- Tiêu chí đạt: Tuyến không có timestamp không hiển thị thời gian.
- Nguồn: AGENTS, ROUTE
- UC: chưa có (F10 không có UC trên sơ đồ UC cũ của nhóm; chờ nhóm xác nhận)

**FR-F10-05 — Dữ liệu EIR đang là synthetic**

- Trạng thái: `DRAFT`
- Kích hoạt: Mọi thống kê từ EIR hiện nay.
- Input: Phiếu mô phỏng.
- Kiểm tra/xử lý: Phiếu EIR hiện chỉ là mẫu mô phỏng do nhóm thiết kế (phương án B); thời gian trong phiếu là placeholder, không là thời gian vận chuyển thực; không suy ra kết quả trên phiếu thật.
- Output: Thống kê gắn nhãn synthetic.
- Lỗi: Thống kê dựa trên phiếu mô phỏng nhưng thiếu nhãn synthetic → lỗi hiển thị (test FAIL).
- Tiêu chí đạt: Mọi thống kê dựa trên phiếu mô phỏng nêu rõ nhãn synthetic.
- Nguồn: OCRTP, EIR
- UC: chưa có (F10 không có UC trên sơ đồ UC cũ của nhóm; chờ nhóm xác nhận)

---

### 6.11 F11 — Dashboard CO₂e (P1 – Nên có)

**FR-F11-01 — Chỉ số CO₂e theo kế hoạch**

- Trạng thái: `TBD_CONTRACT; PENDING_APPROVAL` — đã có hệ số nghiên cứu DATA-20A, chưa duyệt mức phù hợp vận hành.
- Kích hoạt: Người dùng mở dashboard CO₂e.
- Input: Kế hoạch và hệ số phát thải.
- Kiểm tra/xử lý: Hiển thị tổng kgCO₂e và kgCO₂e/TEU khi có dữ liệu truy vết. F5 hiện cộng hệ số phát thải cả lô `truck_kgco2e` hoặc `pairs[].kgco2e`, không nhân thêm số container/TEU. Producer phải phân bổ các thành phần vào hệ số trước khi gọi solver; schema không có hạng phát thải riêng theo chuyến. DATA-20A có nguồn hệ số, nhưng fleet/mass mapping và phạm vi áp dụng chưa duyệt; chưa được kết luận tuân thủ đầy đủ GLEC/ISO chỉ vì có công thức.
- Output: Chỉ số CO₂e có đơn vị và nguồn.
- Lỗi: Thiếu hệ số → không báo chỉ số thực tế.
- Tiêu chí đạt: Không hiển thị chỉ số CO₂e thực tế khi chưa có nguồn hệ số.
- Nguồn: `services/optimizer/src/bargelink_optimizer/emissions.py`, DATA-20A `data/research/emission-factors-v1-2026-12-08/`, README F11; xem OQ-14.
- UC: UC-10

**FR-F11-02 — Đường chi phí – CO₂e**

- Trạng thái: `DRAFT; TBD_CONTRACT`
- Kích hoạt: Người dùng xem biểu đồ đánh đổi.
- Input: Các phương án theo ε.
- Kiểm tra/xử lý: Hiển thị đường chi phí – CO₂e từ các lần chạy với ε khác nhau.
- Output: Biểu đồ đánh đổi.
- Lỗi: Thiếu điểm → báo không đủ dữ liệu.
- Tiêu chí đạt: Mỗi điểm trên đường tương ứng một kế hoạch có thể truy vết.
- Nguồn: README (F11), MILP R7
- UC: UC-10

**FR-F11-03 — Nhãn nguồn hệ số**

- Trạng thái: `DRAFT`
- Kích hoạt: Hiển thị chỉ số CO₂e.
- Input: Hệ số.
- Kiểm tra/xử lý: Nêu nguồn, phương pháp và giả định đi kèm chỉ số.
- Output: Chú thích nguồn.
- Lỗi: Chỉ số CO₂e không có chú thích nguồn → không hiển thị chỉ số đó.
- Tiêu chí đạt: Mỗi chỉ số có chú thích nguồn.
- Nguồn: chưa có nguồn
- UC: UC-10

---

### 6.12 F12 — What-if (P1 – Nên có)

**FR-F12-01 — Chọn tham số what-if**

- Trạng thái: `DRAFT; TBD_CONTRACT`
- Kích hoạt: Cán bộ quản lý mở màn hình What-if.
- Input: Giá dầu, cước, phí, tần suất sà lan.
- Kiểm tra/xử lý: Cho phép đổi các tham số trong giới hạn được phép (giới hạn chưa chốt).
- Output: Kịch bản what-if mới.
- Lỗi: Giá trị ngoài giới hạn → từ chối.
- Tiêu chí đạt: Tham số hợp lệ tạo kịch bản; giá trị ngoài giới hạn bị từ chối.
- Nguồn: README (F12); endpoint /what-if dự kiến (ARCH)
- UC: UC-09

**FR-F12-02 — Chạy và so sánh với kịch bản gốc**

- Trạng thái: `DRAFT`
- Kích hoạt: Người dùng chạy kịch bản.
- Input: Kịch bản.
- Kiểm tra/xử lý: Chạy lại kế hoạch với tham số đã đổi và so sánh; không ghi đè dữ liệu gốc.
- Output: Bảng so sánh.
- Lỗi: Không khả thi → thông báo.
- Tiêu chí đạt: Dữ liệu gốc không đổi sau what-if.
- Nguồn: README (F12)
- UC: UC-09

**FR-F12-03 — Ghi nhận kịch bản**

- Trạng thái: `TBD_CONTRACT; PENDING_APPROVAL`
- Kích hoạt: Người dùng lưu kịch bản.
- Input: Kịch bản.
- Kiểm tra/xử lý: Cách lưu và gắn nhãn kịch bản chưa chốt.
- Output: PENDING_APPROVAL — cách ghi nhận kịch bản chưa có nguồn xác định; không tự đặt.
- Lỗi: PENDING_APPROVAL — chưa xác định; không tự đặt cách xử lý lỗi khi lưu kịch bản.
- Tiêu chí đạt: Chưa kiểm thử được cho đến khi chốt cách ghi nhận kịch bản (PENDING_APPROVAL).
- Nguồn: chưa có nguồn (chưa có contract What-if; ARCH chỉ nêu endpoint /what-if dự kiến)
- UC: UC-09

---

### 6.13 F13 — Xuất Excel / PDF (P1 – Nên có)

**FR-F13-01 — Xuất kế hoạch ra Excel**

- Trạng thái: `TBD_CONTRACT`
- Kích hoạt: Người dùng bấm «Xuất Excel».
- Input: Kế hoạch.
- Kiểm tra/xử lý: Frontend đã có planReportXlsx.ts và dialog xuất Excel theo kết quả đang xem. Giữ scope, nguồn, nhãn synthetic và các chỉ tiêu có dữ liệu; không suy XLS import contract là bằng chứng export chưa có. Nội dung cuối để nghiệm thu vẫn cần TV4 xác nhận.
- Output: File .xlsx.
- Lỗi: Lỗi tạo file → báo lỗi.
- Tiêu chí đạt: File mở được và số liệu khớp màn hình.
- Nguồn: planReportXlsx.ts, planReport.ts, PlanReportDialog và ResultsPage; UAT TC021.
- UC: UC-11

**FR-F13-02 — Xuất báo cáo PDF**

- Trạng thái: `TBD_CONTRACT`
- Kích hoạt: Người dùng bấm «Xuất PDF».
- Input: Kế hoạch hoặc báo cáo.
- Kiểm tra/xử lý: Frontend dựng bản in A4 qua PlanReportPrint/openPlanReportPrint, người dùng lưu PDF bằng chức năng in của browser. Không mô tả đây là dịch vụ PDF Backend; giữ nhãn nghiên cứu và chỉ tiêu có dữ liệu.
- Output: File PDF.
- Lỗi: Lỗi tạo file → báo lỗi.
- Tiêu chí đạt: File mở được và số liệu khớp màn hình.
- Nguồn: PlanReportPrint.tsx, openPlanReportPrint.ts, ResultsPage; UAT TC021.
- UC: UC-11

**FR-F13-03 — Nhãn dữ liệu và thời điểm trên file xuất**

- Trạng thái: `DRAFT`
- Kích hoạt: Mọi file xuất.
- Input: Kế hoạch.
- Kiểm tra/xử lý: File ghi nhãn dữ liệu (real/estimated/synthetic), thời điểm tạo và phiên bản kế hoạch (chưa có nguồn).
- Output: File có phần thông tin nguồn.
- Lỗi: File xuất từ kế hoạch synthetic thiếu nhãn synthetic hoặc thời điểm tạo → coi là lỗi (test FAIL).
- Tiêu chí đạt: File từ kế hoạch synthetic hiển thị nhãn synthetic.
- Nguồn: planReport.ts/planReportXlsx.ts và report views; đối chiếu nội dung khi chạy TC021.
- UC: UC-11

---

<a id="rbac"></a>

### 6.14 F14 — Phiên đăng nhập và phân quyền

> Cập nhật triển khai sau PR #102 (main `489d6d5`, 17/12/2026): registry/runtime source đã là `f14-mvp-rbac.v3`, ba business role. Cutover tài khoản acceptance chưa thực hiện; mapping từng user vẫn cần phê duyệt. Single-role là quyết định triển khai MVP, không phải bằng chứng owner duyệt từng user. Các ghi chú v2 ở phần khác mô tả baseline trước PR #102.

**FR-F14-01 — Phân quyền người dùng**

- Trạng thái nghiệp vụ: ma trận 3 vai trò `f14-mvp-rbac.v3-target` là `OWNER_APPROVED` bởi trưởng nhóm (TV1) ngày 16/12/2026. Trạng thái source: `IMPLEMENTED` qua PR #102 — `f14-mvp-rbac.v3` (ADMIN, PLANNER, VIEWER). Triển khai/cutover từng môi trường và UAT phải được kiểm riêng; xem mục "Trạng thái triển khai" bên dưới.
- Mục tiêu: Xác định người đang thao tác; tách quản trị hệ thống/danh mục, điều phối nghiệp vụ và xem báo cáo; với EIR, người xác nhận/từ chối phải khác người đã tải phiếu lên.
- Kích hoạt/Input: Đăng nhập bằng username/password do quản trị cấp; role và permission lấy từ PostgreSQL/server, không nhận từ body hoặc trạng thái Frontend.
- Kiểm tra/xử lý: Phiên opaque server-side, cookie HttpOnly, Origin chính xác và CSRF cho mutation; kiểm active/authVersion/quyền. Idle 30 phút, absolute 8 giờ theo auth.security.ts. Logout, revoke hoặc thay đổi hiệu lực user làm request tiếp theo mất quyền. Không hứa hủy một tác vụ đã được authorize và đang chạy.
- Output: Current user, role, permissions, thời hạn phiên và controls theo capability ∩ permission; Backend vẫn kiểm quyền độc lập. Demo UI không phải danh tính đã xác thực.
- Lỗi: 401 thiếu/sai/hết hạn/thu hồi phiên; 403 thiếu quyền, sai Origin/CSRF hoặc tự duyệt EIR của chính mình; gate tắt giữ lỗi boundary 403/404 hiện có. Không replay mutation khi chưa rõ kết quả.
- Tiêu chí đạt: TC022 và TC038–TC052 theo 3 vai trò; kiểm cả UI và HTTP/DB, không có ghi dữ liệu ngoài quyền; UAT hiện `NOT_RUN`.
- Nguồn: [auth.permissions.ts](../../apps/backend/src/auth/auth.permissions.ts), AuthController/Service, BusinessAuthorizationGuard, EirSessionController; [quyết định F14](../decisions/f14-mvp-implementer-decisions-v1.md); [kế hoạch hợp nhất role](rbac-migration-plan.md).
- UC: UC-F14-01. Giữ UC-01…UC-11; không dùng lại UC-12 lịch sử.

#### Căn cứ

Repository không chứa bản đề xuất/đề cương gốc của đề tài. Căn cứ dùng cho ma trận này:

- [AGENTS.md](../../AGENTS.md) và [README](../../README.md): người dùng chính là "điều phối viên forwarder lập kế hoạch tuần"; F14 là hạng mục tùy chọn.
- Sơ đồ use case hiện hành [use-cases.drawio](diagrams/use-cases.drawio) (commit `5dc2200`, 08/12/2026) có đúng ba tác nhân: "Điều phối viên forwarder", "Quản trị viên (Admin)", "Cán bộ quản lý (Management Staff)"; chú thích sơ đồ ghi quyền chi tiết của Admin/Cán bộ quản lý còn chờ xác nhận và ICD/sà lan chưa có UC được chốt.
- SRS v0.1 (commit `266e2d8`, 21/11/2026) chỉ xác nhận có nguồn tác nhân Forwarder Coordinator; các vai trò ICD/sà lan, Admin, Management Staff, Transport Providers khi đó chưa được đối chiếu.
- Quyết định của trưởng nhóm (TV1) ngày 16/12/2026: chốt ba vai trò theo sơ đồ use case — Quản trị viên → ADMIN, Điều phối viên forwarder → PLANNER, Cán bộ quản lý → VIEWER (chỉ đọc); đại diện ICD/sà lan không là role hệ thống. Đây là quyết định của nhóm dựa trên sơ đồ, không phải trích dẫn từ đề tài gốc.

#### Ma trận permission — f14-mvp-rbac.v3-target

| Role | Tên nghiệp vụ | Phạm vi |
|---|---|---|
| ADMIN | Quản trị hệ thống | Quản lý người dùng, gán role, thu hồi phiên; ghi danh mục (KCN, tuyến, biểu phí, lịch/sức chở sà lan); đọc mọi dữ liệu. Không tạo/chốt kế hoạch vận chuyển |
| PLANNER | Điều phối viên | Ghi và import lô hàng; tính hòa vốn; chạy tối ưu, tạo và chốt kế hoạch; tải lên, kiểm tra, xác nhận/từ chối phiếu EIR (khi bật phần mở rộng OCR) |
| VIEWER | Người xem (cán bộ quản lý/giảng viên) | Chỉ đọc dữ liệu, kế hoạch, báo cáo |

| Quyền server | ADMIN | PLANNER | VIEWER |
|---|---|---|---|
| auth:session:read, auth:session:logout — xem phiên của mình/đăng xuất | ✓ | ✓ | ✓ |
| auth:users:manage — tạo/khóa user, gán role (mục tiêu, chưa có trong code) | ✓ | – | – |
| auth:sessions:revoke — thu hồi phiên theo user ID | ✓ | – | – |
| catalog:read, shipment:read, plan:read, research:read, report:read | ✓ | ✓ | ✓ |
| eir:read | ✓ | ✓ | – |
| catalog:write — KCN, tuyến, biểu phí, lịch/sức chở sà lan | ✓ | – | – |
| shipment:write, shipment:import | – | ✓ | – |
| research:calculate — F4 hòa vốn/TLC | – | ✓ | – |
| research:plan:create — F5 chạy tối ưu và lưu kế hoạch | – | ✓ | – |
| plan:finalize — chốt kế hoạch (mục tiêu, chưa có trong code) | – | ✓ | – |
| eir:upload, eir:validate | – | ✓ | – |
| eir:review — xác nhận/từ chối | – | ✓ | – |

Quy tắc tách nhiệm vụ EIR áp dụng ở mức người dùng, không cần role riêng: người xác nhận/từ chối một phiếu phải khác người đã tải phiếu đó lên (so sánh user id; Backend đã kiểm self-review). Không có wildcard ADMIN. Các quyền trước đây `PENDING_APPROVAL` (catalog:write, shipment:write, shipment:import) nay được gán như bảng trên.

**Ranh giới đọc:** nhóm permission READ là registry và căn cứ UI, không chứng minh mọi GET đã được bảo vệ. BusinessAuthorizationGuard bỏ qua GET/HEAD/OPTIONS; các GET danh mục/lô/kế hoạch hiện giữ đường đọc cũ, scenario read có gate loopback riêng. EIR session GET kiểm `eir:read` thật. Chưa có bảo vệ đọc thống nhất cho toàn bộ API; không tuyên bố role thiếu READ chắc chắn bị HTTP GET 403 ở mọi module. Excel dry-run là validation không ghi, không suy ra quyền import.

Quyền chỉ có tác dụng khi feature gate và điều kiện môi trường cùng cho phép; đăng nhập không tự mở catalog writes, research solver hay OCR engine. F14 mặc định tắt. Thực thể AuthUser/AuthSession/AuthEvent/AuthLoginThrottle đã có trong Prisma; chưa có CRUD quản trị user/role qua UI/API.

#### Ánh xạ từ các role đã triển khai

Các role kỹ thuật dưới đây tồn tại trong code/DB hiện tại; khi đọc tài liệu kỹ thuật, kiểm thử hoặc bằng chứng cũ, quy đổi theo bảng này.

| Role kỹ thuật (code v1/v2) | Role nghiệp vụ v3 | Ghi chú |
|---|---|---|
| ADMIN | ADMIN | Bổ sung catalog:write, auth:users:manage |
| PLANNER | PLANNER | Bổ sung shipment:write/import, eir:* |
| VIEWER | VIEWER | Không đổi |
| OCR_UPLOADER | PLANNER | Tải lên/kiểm tra EIR |
| EIR_REVIEWER | PLANNER | Xác nhận/từ chối EIR; giữ quy tắc người xác nhận ≠ người tải lên |
| CATALOG_EDITOR | ADMIN | Ghi danh mục |
| SHIPMENT_EDITOR | PLANNER | Ghi/import lô hàng |

#### Trạng thái triển khai

- Source main sau PR #102: `f14-mvp-rbac.v3`, đúng một business role ADMIN/PLANNER/VIEWER cho active account. Enum kỹ thuật legacy vẫn giữ trong PostgreSQL để bảo toàn lịch sử; không được runtime v3 authorize.
- Ma trận nghiệp vụ không đổi. Single-role và từ chối mixed catalog/shipment import không có đủ quyền là quyết định implementer MVP, không bổ sung phê duyệt BA hay mapping account.
- Acceptance 5196 tại lần kiểm chứng 17/12 vẫn source v2 và 14 migrations. Không suy source merge thành account cutover; migration15, manifest từng user, backup/rehearsal và bảo trì đều cần cho phép riêng. Xem [runbook kỹ thuật](../api/f14-rbac-v3-cutover-readiness.md).
- TC038–TC052 trên source v3 dùng ba business role; kết quả lịch sử trên v2 phải giữ nhãn baseline. Không tuyên bố UAT/production readiness từ việc merge.

---

### 6.15 F15 — Kết nối ePort (Ngoài phạm vi)

**FR-F15-01 — Kết nối ePort**

- Trạng thái: `PENDING_APPROVAL`
- Kích hoạt: Ngoài phạm vi — không mô tả vì không triển khai.
- Input: Ngoài phạm vi — không mô tả vì không triển khai.
- Kiểm tra/xử lý: Ngoài phạm vi; không triển khai trừ khi có quyết định thay đổi phạm vi.
- Output: Ngoài phạm vi — không mô tả vì không triển khai.
- Lỗi: Ngoài phạm vi, không triển khai nên không có xử lý lỗi.
- Tiêu chí đạt: Không có trong sơ đồ UC như chức năng đang triển khai.
- Nguồn: README (Phạm vi)
- UC: — F15 ngoài phạm vi; không có UC, không vẽ trên sơ đồ

### 6.16 Ngoại lệ và xử lý lỗi tổng hợp

Bảng này gom các tình huống lỗi bắt buộc theo nhóm và chỉ **trỏ tới FR**; nội dung xử lý chi tiết nằm trong mục «Lỗi» của từng FR, không lặp lại ở đây. Mã lỗi/HTTP chỉ trích dẫn từ tài liệu nguồn và vẫn mang nhãn của FR tương ứng.

| # | Nhóm ngoại lệ | FR áp dụng | Hành vi bắt buộc (tóm tắt) | UC |
|---|---|---|---|---|
| EX-01 | Thiếu trường bắt buộc / thiếu nhãn-nguồn dữ liệu | FR-F1-01, FR-F1-08, FR-F2-01, FR-F2-08, FR-F5-01 | Từ chối, báo đúng trường hoặc đúng dòng/ô; không lưu; với đầu vào kế hoạch thiếu dữ liệu: từ chối hoặc INSUFFICIENT_DATA, nêu mục thiếu | UC-01, UC-02, UC-05 |
| EX-02 | Dữ liệu sai định dạng hoặc giá trị | FR-F1-01, FR-F1-03, FR-F1-05, FR-F1-06, FR-F2-01, FR-F2-04, FR-F2-07, FR-F2-09, FR-F5-06, FR-F12-01 | Từ chối kèm lý do và vị trí lỗi; file Excel hỏng/vượt giới hạn không được ghi | UC-01, UC-02, UC-05, UC-09 |
| EX-03 | Số container sai ISO 6346 | FR-F3-04, FR-F3-05, FR-F3-06 | Khóa xác nhận (`can_confirm = false`) cho đến khi sửa; gợi ý sửa chỉ khi có đúng một phương án | UC-03 |
| EX-04 | Bản ghi EIR cần xác nhận (pending) | FR-F3-06, FR-F3-09, FR-F10-01, FR-F10-02 | Bản ghi pending/rejected không được dùng để ghép thời gian vận chuyển; bản ghi bị loại phải có lý do | UC-03 |
| EX-05 | Không có phương án khả thi / khóa mâu thuẫn | FR-F5-02, FR-F5-05, FR-F5-08, FR-F5-09, FR-F7-05, FR-F8-03, FR-F12-02 | Báo không khả thi hoặc vô nghiệm; kế hoạch vi phạm không hiển thị như hợp lệ; không so sánh khi không có phương án | UC-05, UC-06, UC-07, UC-09 |
| EX-06 | Timeout / dịch vụ nội bộ lỗi | FR-F3-02, FR-F3-08, FR-F4-01, FR-F4-05, FR-F5-07, FR-F5-09 | Báo lỗi hoặc timeout, cho thử lại/tạo lần chạy mới; không hiển thị kết quả giả (NFR-11). Ngưỡng timeout chưa chốt | UC-03, UC-04, UC-05 |
| EX-07 | Tuyến chưa VERIFIED | FR-F1-04, FR-F6-03, FR-F6-06 | Hiển thị trạng thái xác minh và cảnh báo; không gắn VERIFIED khi chưa có quyết định được duyệt; không suy thời gian từ khoảng cách (BR-10) | UC-01, UC-04, UC-05, UC-06 |
| EX-08 | Xung đột khi nhập / trùng | FR-F2-05, FR-F3-09, FR-F1-02 | Rollback toàn bộ khi nhập Excel xung đột, không tự thử lại; dedup EIR chờ duyệt, local MVP cho upload mới cùng byte; sửa mã làm vỡ tham chiếu bị từ chối | UC-01, UC-02, UC-03 |
| EX-09 | Thiếu dữ liệu để hiển thị chỉ số | FR-F6-02, FR-F6-04, FR-F6-05, FR-F9-01, FR-F10-03, FR-F11-01, FR-F11-02 | Hiển thị «không đủ dữ liệu / chưa có»; không bịa số (đặc biệt CO₂e khi chưa có nguồn hệ số) | UC-06, UC-08, UC-10 |
| EX-10 | Lỗi tạo file xuất | FR-F13-01, FR-F13-02 | Báo lỗi tạo file; file tạo ra phải mở được | UC-11 |

---

<a id="non-functional"></a>

## 7. Yêu cầu phi chức năng

Giữ nguyên các mục tiêu nghiệm thu; số đo nghiên cứu hoặc test kỹ thuật không tự chuyển TARGET thành PASS.

| Mã | Chủ đề | Yêu cầu | Trạng thái | Nguồn | Owner đo/xác nhận |
|---|---|---|---|---|---|
| NFR-01 | Hiệu năng giải | Với ≤120 lô, thời gian từ gửi kế hoạch đến có kết quả ≤60 giây (trọn luồng, mục tiêu Gate W7). | TARGET — chưa nghiệm thu; có số đo synthetic: benchmark F7 (nhánh `feature/optimizer-f4`), 120 lô × 10 seed validation, thời gian giải F5 trung bình 6,59 giây, tối đa 18,01 giây (giới hạn 60 giây); chưa đo trọn luồng gửi → kết quả và chưa có dữ liệu thật | UAT, DEC D13, `f7_benchmark.json` | TV1 |
| NFR-02 | Thời gian OCR | OCR một phiếu ≤5 giây. | TARGET — chưa đạt với scan/ảnh theo benchmark hiện có (p95 59–122 giây, max 671 giây) | UAT, OCR | TV3 |
| NFR-03 | Độ đúng số container | Số container đúng ≥95% trên ≥100 phiếu; số sai ISO 6346 luôn bị chặn chờ sửa. | TARGET — chưa đo; chỉ đo trên phiếu mô phỏng | UAT, OCRTP | TV3 |
| NFR-04 | Tính đúng | Khớp tính tay trên 3 lô và 1–2 chuyến; 0 vi phạm ràng buộc R1–R7. | TARGET — chưa nghiệm thu; có bằng chứng synthetic: F5 offline 8 ca đối chiếu vét cạn với SCIP (báo cáo 17/11/2026), F4 fixture đối chiếu số hữu tỉ độc lập, BASE OPTIMAL 0 vi phạm (04/12/2026); chưa có UAT 3 lô do TV4 chạy | UAT, `docs/reviews/f5-offline-verification-2026-11-17.md` | TV1, TV4 |
| NFR-05 | Phủ P0 trong demo | 100% chức năng P0 chạy trong demo. | TARGET — chưa đo | UAT | TV4 |
| NFR-06 | Đánh giá kịch bản | So sánh trên 30 tuần kịch bản (3 demand × 2 mùa × 5 seed); không cam kết trước mức tiết kiệm. | TARGET — Hybrid đã có gói 30 kịch bản và bằng chứng TV1 offline; chưa đủ F7 baseline hoặc UAT trọn bộ; xem mục Dữ liệu nghiên cứu | UAT, `f7_benchmark.json` | TV1 |
| NFR-07 | Tái lập | Cùng đầu vào và seed cho cùng kết quả; lưu seed, phiên bản solver, snapshot. | DRAFT | DB, DEC D13 | TV1, TV5 |
| NFR-08 | Minh bạch dữ liệu | Mọi bản ghi và kết quả hiển thị có nhãn dữ liệu và nguồn; không dùng dữ liệu chưa xác minh làm vận hành. | DRAFT | XLS, DB | TV2, TV5 |
| NFR-09 | Toàn vẹn dữ liệu | VND lưu DB là số nguyên; chi phí kỳ vọng optimizer có thể là phân số chuẩn; thời gian ISO 8601; nhập dữ liệu insert-only trong một transaction. | DRAFT | DB, XLS | TV5 |
| NFR-10 | Riêng tư | Không lưu/trả biển số, tên khách hàng, tên tài xế; dịch vụ Python chỉ được NestJS gọi, không publish cổng ra ngoài. | DRAFT | OCR, EIR, ARCH | TV3, TV5 |
| NFR-11 | Xử lý lỗi | Lỗi trả theo định dạng chuẩn; giao diện có trạng thái loading, rỗng, lỗi cho các màn hình chính; không hiển thị kết quả giả khi dịch vụ lỗi. | DRAFT; TBD_CONTRACT (định dạng lỗi chi tiết) | ARCH, OCR | TV5, TV6 |
| NFR-12 | An toàn phụ thuộc | Rà các cảnh báo npm audit mức high của backend trước phát hành. | PENDING_APPROVAL | VER | TV1, TV5 |
| NFR-13 | Truy vết | Mỗi FR có ID, nguồn, trạng thái và liên kết tới UC. | DRAFT | PHIEU | TV4 |

<a id="use-cases"></a>

## 8. Use Case

F6/F7 cùng UC-06; giữ UC-01…UC-11. Bổ sung UC-F14-01 cho session/RBAC, không tái dùng UC-12. F10 còn thiếu UC được chốt; F15 ngoài phạm vi. Mỗi UC phân biệt hành vi đích với quyền và giới hạn hiện tại dưới đây.

| UC | Tên | F | Mức | Actor |
|---|---|---|---|---|
| UC-01 | Quản lý danh mục | F1 | P0 – Bắt buộc | Actor: quản trị hệ thống; ADMIN ghi danh mục (catalog:write); ADMIN/PLANNER/VIEWER đọc theo registry |
| UC-02 | Nhập lô hàng tuần | F2 | P0 – Bắt buộc | Actor: điều phối viên; PLANNER ghi/import lô (shipment:write, shipment:import); ADMIN/PLANNER/VIEWER đọc theo registry; dry-run không ghi |
| UC-03 | Số hóa và xác nhận EIR | F3 | P0 – Bắt buộc | Actor: điều phối viên (PLANNER) tải lên và PLANNER khác người tải lên duyệt; ADMIN chỉ đọc; không tự review |
| UC-04 | Tính hòa vốn xe tải – sà lan | F4 | P0 – Bắt buộc | Actor: điều phối lập kế hoạch; PLANNER tính F4/TLC khi gate bật |
| UC-05 | Lập kế hoạch phân bổ tuần | F5 | P0 – Bắt buộc | Actor: điều phối lập kế hoạch; PLANNER tạo research plan khi gate bật |
| UC-06 | Xem kết quả phân bổ và so sánh phương án | F6, F7 | P0 – Bắt buộc | Actor: người xem kết quả; ADMIN/PLANNER/VIEWER theo registry, GET cũ còn giới hạn bảo vệ nêu tại mục 6.14 |
| UC-07 | Khóa lô và chạy lại kế hoạch | F8 | P1 – Nên có | Actor: điều phối viên (PLANNER theo ma trận 3 role); chưa có API khóa/chạy lại |
| UC-08 | Phân bổ chi phí sà lan theo TEU | F9 | P1 – Nên có | Actor: người phân tích chi phí; ADMIN/PLANNER/VIEWER đọc kết quả có dữ liệu; chính sách chia charter chưa được duyệt |
| UC-09 | Phân tích kịch bản what-if | F12 | P1 – Nên có | Actor: cán bộ quản lý (VIEWER) xem, điều phối viên (PLANNER); chỉ đối chiếu offline, chưa có chức năng chạy/lưu What-if mới |
| UC-10 | Xem dashboard CO₂e | F11 | P1 – Nên có | Actor: người xem chỉ số; ADMIN/PLANNER/VIEWER theo registry; cán bộ quản lý dùng role VIEWER |
| UC-11 | Xuất kế hoạch/báo cáo | F13 | P1 – Nên có | Actor: người xuất kết quả; ADMIN/PLANNER/VIEWER có report:read; xuất client từ dữ liệu đã đọc, không phải API export có guard riêng |

### UC-01 — Quản lý danh mục

| Trường | Nội dung |
|---|---|
| ID | UC-01 |
| Tên | Quản lý danh mục |
| Chức năng (F) / mức | F1 / P0 – Bắt buộc |
| Actor | quản trị hệ thống; ADMIN ghi danh mục (catalog:write); ADMIN/PLANNER/VIEWER đọc theo registry |
| Mục tiêu | Duy trì điểm nút, tuyến, biểu phí, chuyến sà lan có nguồn và hiệu lực. |
| Điều kiện trước | Người dùng đã vào được màn hình Danh mục. |
| Trigger | Chọn Thêm / Sửa / Ngừng hoạt động một bản ghi danh mục. |
| Điều kiện sau | Bản ghi được lưu với nhãn dữ liệu và nguồn; bản ghi ngừng hoạt động không còn xuất hiện làm lựa chọn mới. |
| FR liên quan | FR-F1-01, FR-F1-02, FR-F1-03, FR-F1-04, FR-F1-05, FR-F1-06, FR-F1-07, FR-F1-08 |
| BR liên quan | BR-01, BR-03, BR-10 |

**Giới hạn hiện tại:** Các bước ghi/chạy mới bên dưới là yêu cầu đích; chưa có quyền/API để nghiệm thu như thao tác đã mở.

**Luồng chính**

1. Chọn loại danh mục (địa điểm, tuyến, biểu phí, chuyến sà lan).
2. Nhập hoặc sửa các trường bắt buộc, gồm dataLabel và sourceName.
3. Hệ thống kiểm tra mã duy nhất, enum, tọa độ, tham chiếu và hiệu lực.
4. Hệ thống lưu và hiển thị bản ghi cùng nhãn dữ liệu.

**Luồng thay thế**

- A1. Ngừng hoạt động thay cho xóa: đặt isActive = false (PENDING_APPROVAL: xóa cứng).
- A2. Tuyến chưa có thời gian: để durationHours trống, không suy từ km.

**Luồng ngoại lệ**

- E1. Thiếu trường/enum sai/tọa độ ngoài WGS84/mã trùng: từ chối, báo đúng trường.
- E2. Biểu phí chồng hiệu lực: từ chối (chờ Technical Lead xác nhận quy tắc).
- E3. Tuyến đường bộ chưa VERIFIED: hiển thị trạng thái chưa xác minh.
- E4. Nhà xe/tham số: NOT_PROVIDED.
- E5. Sửa mã làm vỡ tham chiếu hoặc xung đột dữ liệu: từ chối, nêu bản ghi liên quan (FR-F1-02, PENDING_APPROVAL).


### UC-02 — Nhập lô hàng tuần

| Trường | Nội dung |
|---|---|
| ID | UC-02 |
| Tên | Nhập lô hàng tuần |
| Chức năng (F) / mức | F2 / P0 – Bắt buộc |
| Actor | điều phối viên; PLANNER ghi/import lô (shipment:write, shipment:import); ADMIN/PLANNER/VIEWER đọc theo registry; dry-run không ghi |
| Mục tiêu | Nhập lô xuất khẩu của tuần để đưa vào kế hoạch: từng lô bằng form, hoặc hàng loạt địa điểm, tuyến, biểu phí, lô hàng từ mẫu .xlsx. |
| Điều kiện trước | Đã có điểm nút đang hoạt động (UC-01); với Excel: có mẫu Excel hiện hành. |
| Trigger | Chọn Thêm lô ở màn hình Lô hàng; hoặc chọn tệp .xlsx và bấm Kiểm tra / Nhập. |
| Điều kiện sau | Form: lô được lưu với TEU tính ra, nhãn dữ liệu và nguồn. Excel: tất cả bản ghi được tạo hoặc không bản ghi nào; tệp không được lưu lâu dài. |
| FR liên quan | FR-F2-01, FR-F2-02, FR-F2-03, FR-F2-04, FR-F2-05, FR-F2-06, FR-F2-07, FR-F2-08, FR-F2-09 |
| BR liên quan | BR-01, BR-02, BR-03, BR-14 |

**Giới hạn hiện tại:** Các bước ghi/chạy mới bên dưới là yêu cầu đích; chưa có quyền/API để nghiệm thu như thao tác đã mở.

**Luồng chính** (nhập một lô bằng form)

1. Chọn điểm đi và điểm đến.
2. Nhập số container 20ft/40ft, readyAt, cutoffAt, nhãn dữ liệu và nguồn.
3. Hệ thống kiểm tra và tính TEU.
4. Hệ thống lưu lô và hiển thị TEU.

**Luồng thay thế**

- A1. Nhập thêm π cho lô (PENDING_APPROVAL, D14).
- A2. Lô có cả 20ft và 40ft (PENDING_APPROVAL, D5).
- A3. Nhập hàng loạt bằng Excel:
  1. Lấy mẫu từ repository và điền dữ liệu từ hàng 2.
  2. Tải tệp lên với chế độ dry-run.
  3. Hệ thống kiểm tra toàn bộ workbook và trả kết quả hoặc danh sách lỗi.
  4. Người dùng sửa lỗi, tải lại và xác nhận nhập.
  5. Hệ thống ghi trong một transaction và báo số bản ghi theo sheet.
- A4. Chỉ nhập một số sheet: được phép, không bắt buộc đủ 4 sheet.

**Luồng ngoại lệ**

- E1. Thiếu trường hoặc tổng container = 0: từ chối.
- E2. Số âm/không nguyên hoặc thời gian sai định dạng: từ chối.
- E3. Điểm đi/đến không tồn tại hoặc đã ngừng hoạt động: từ chối.
- E4. (Excel) Sai tên/header sheet, thiếu hoặc sai kiểu, enum sai, FK không tìm thấy: báo lỗi theo sheet, dòng, trường.
- E5. (Excel) Trùng mã hoặc conflict đồng thời: rollback toàn bộ, không ghi đè.
- E6. (Excel) Vượt giới hạn hoặc có công thức/macro/hyperlink: từ chối.
- E7. (Excel) Dữ liệu synthetic: bắt buộc mang nhãn synthetic.


### UC-03 — Số hóa và xác nhận EIR

| Trường | Nội dung |
|---|---|
| ID | UC-03 |
| Tên | Số hóa và xác nhận EIR |
| Chức năng (F) / mức | F3 / P0 – Bắt buộc |
| Actor | điều phối viên (PLANNER) tải lên và PLANNER khác người tải lên duyệt; ADMIN chỉ đọc; không tự review |
| Mục tiêu | Số hóa phiếu EIR thành các trường đề xuất, và đảm bảo chỉ dữ liệu EIR đã được người dùng xác nhận mới được dùng tiếp. |
| Điều kiện trước | Có tệp PDF/JPEG/PNG của phiếu EIR. |
| Trigger | Chọn Tải phiếu EIR ở màn hình Số hóa EIR; sau đó rà bản ghi và sửa hoặc bấm Xác nhận / Từ chối. |
| Điều kiện sau | Bản ghi ở trạng thái confirmed hoặc rejected; chỉ bản ghi confirmed được dùng tiếp (ví dụ thống kê thời gian F10, chưa có UC); không dữ liệu nào được coi là xác nhận trước khi người dùng xác nhận. |
| FR liên quan | FR-F3-01, FR-F3-02, FR-F3-03, FR-F3-04, FR-F3-05, FR-F3-06, FR-F3-07, FR-F3-08, FR-F3-09 |
| BR liên quan | BR-04, BR-05, BR-13 |

**Luồng chính**

1. PLANNER (người A) có phiên hợp lệ chọn tệp synthetic và tải lên khi session gate bật.
2. Hệ thống kiểm tra loại, kích thước, số trang.
3. Hệ thống gọi dịch vụ OCR nội bộ và nhận bản ghi pending kèm điểm tin cậy và lỗi kiểm tra.
4. Hệ thống hiển thị trường và preview local nếu còn; reviewer đối chiếu bản gốc riêng khi không có durable preview.
5. PLANNER khác người tải lên (người B) mở hồ sơ pending, xem trường, điểm tin cậy và cảnh báo.
6. Người dùng sửa trường nếu cần.
7. Hệ thống kiểm tra lại ISO 6346 và các trường.
8. Người B bấm Xác nhận với snapshot hiện hành; Backend recheck danh tính, quyền và self-review (B ≠ A theo user id).
9. Hệ thống lưu bản ghi confirmed, giữ cả giá trị trích xuất và giá trị đã xác nhận.

**Luồng thay thế**

- A1. PDF có lớp chữ: dùng đường trích văn bản, điểm tin cậy 1,0 (không có nghĩa nội dung đúng).
- A2. PDF nhiều trang: mỗi trang là OCR page record trong cùng document; confirm/reject document-level.
- A3. Gợi ý sửa ký tự (O/0, I/1, S/5, B/8): chỉ hiện khi duy nhất; người dùng quyết định áp dụng.
- A4. Từ chối bản ghi: lưu trạng thái rejected.

**Luồng ngoại lệ**

- E1. Sai loại (400), quá lớn/nhiều trang (413), hỏng (422): báo lỗi rõ.
- E2. OCR engine không khả dụng (503): báo lỗi, không hiển thị kết quả giả.
- E3. Timeout hoặc phiếu quá chậm: báo lỗi, cho thử lại (ngân sách chờ PENDING_APPROVAL).
- E4. Biển số/tên khách/tài xế: không xuất hiện trong kết quả.
- E5. Số container sai ISO 6346 hoặc có lỗi chặn khác: can_confirm = false, khóa xác nhận cho đến khi sửa.
- E6. Cảnh báo VEHICLE_UNKNOWN: không chặn, người dùng quyết định.
- E7. Upload lại cùng byte có thể tạo document mới trong local MVP; dedup theo nội dung còn PENDING_APPROVAL (FR-F3-09).
- E8. EIR cần xác nhận nhưng người dùng chưa xác nhận: bản ghi giữ pending và không vào thống kê.

**Overlay UC-03 theo F3 MVP baseline TV5:** Mỗi file là một `PhieuEir` document; “mỗi trang một bản ghi” ở A2 được hiểu là OCR page records trong cùng document, không phải tự tạo business documents theo page. Confirm/reject ở cấp document; không partial confirm, mọi page bắt buộc phải đạt điều kiện; ambiguity nhiều container chặn confirm. Các trạng thái cuối MVP là `confirmed` hoặc `rejected`, không reopen. Raw file chỉ preview trong upload session, không có bảo đảm hiển thị lại sau session. Yêu cầu gốc chống trùng còn chờ quyết định; xem [contract baseline](f3-mvp-contract-v1.md).


### UC-04 — Tính hòa vốn xe tải – sà lan

| Trường | Nội dung |
|---|---|
| ID | UC-04 |
| Tên | Tính hòa vốn xe tải – sà lan |
| Chức năng (F) / mức | F4 / P0 – Bắt buộc |
| Actor | điều phối lập kế hoạch; PLANNER tính F4/TLC khi gate bật |
| Mục tiêu | Biết nhanh một lô nên đi xe thẳng hay sà lan và điểm hòa vốn. |
| Điều kiện trước | Có lô và biểu phí/tuyến hiệu lực. |
| Trigger | Chọn lô và bấm Tính hòa vốn. |
| Điều kiện sau | Người dùng có kết quả hoặc thông báo rõ nguyên nhân thiếu. |
| FR liên quan | FR-F4-01, FR-F4-02, FR-F4-03, FR-F4-04, FR-F4-05 |
| BR liên quan | BR-01, BR-09, BR-10 |

**Luồng chính**

1. Người dùng chọn hoặc nhập lô; F4 là phân tích riêng, không bắt buộc để chạy F5.
2. Hệ thống kiểm tra đầu vào và gọi optimizer đồng bộ.
3. Optimizer trả status và số liệu.
4. Hệ thống hiển thị chi phí, khả thi và thông tin hòa vốn có đơn vị; không dùng ngưỡng cố định để thay kết quả tính.

**Luồng thay thế**

- A1. Kết quả NO_BREAKEVEN: hiển thị không có điểm hòa vốn.
- A2. Chế độ demo dùng dữ liệu synthetic: kết quả mang nhãn synthetic.

**Luồng ngoại lệ**

- E1. INSUFFICIENT_DATA: nêu missing_items, không điền mặc định.
- E2. BARGE_RISK_INFEASIBLE hoặc BARGE_CAPACITY_INFEASIBLE: hiển thị theo status.
- E3. Timeout (10 giây theo contract f4.1; chỉ retry khi xác định chưa gửi request, không retry timeout) hoặc optimizer lỗi: thông báo, cho thử lại.
- E4. Tuyến chưa VERIFIED: hiển thị cảnh báo kèm kết quả.
- E5. Core F4 đã có; mapping dữ liệu vận hành, contract chuẩn và UAT vẫn chờ duyệt riêng. Không trả ngưỡng mặc định khi thiếu đầu vào.


### UC-05 — Lập kế hoạch phân bổ tuần

| Trường | Nội dung |
|---|---|
| ID | UC-05 |
| Tên | Lập kế hoạch phân bổ tuần |
| Chức năng (F) / mức | F5 / P0 – Bắt buộc |
| Actor | điều phối lập kế hoạch; PLANNER tạo research plan khi gate bật |
| Mục tiêu | Phân bổ các lô của tuần giữa xe tải và chuyến sà lan theo mục tiêu và mức rủi ro. |
| Điều kiện trước | Có lô tuần và dữ liệu tuyến, phí, chuyến đủ căn cứ; không bắt buộc OCR hoặc F4 trước khi lập kế hoạch. |
| Trigger | Chọn tuần và bấm Lập kế hoạch. |
| Điều kiện sau | Có kế hoạch ở một trong các trạng thái queued/running/succeeded/feasible/infeasible/timed_out/failed. |
| FR liên quan | FR-F5-01, FR-F5-02, FR-F5-03, FR-F5-04, FR-F5-05, FR-F5-06, FR-F5-07, FR-F5-08, FR-F5-09, FR-F5-10, FR-F5-11 |
| BR liên quan | BR-01, BR-06, BR-07, BR-08, BR-09, BR-10, BR-11, BR-15 |

**Luồng chính**

1. PLANNER chọn scenario đã nhập và tập lô của scenario; chọn cheapest/balanced/green, β; balanced cần ε, green cần Δ. Chọn LEGACY hoặc TLC thử nghiệm; seed và hệ số lấy từ gói nguồn, không gửi tùy ý.
2. Hệ thống kiểm đầu vào và gửi optimizer; không dùng n* làm điều kiện ghép lô hoặc mở chuyến.
3. Hệ thống hiển thị trạng thái tác vụ.
4. Optimizer giải MILP trên toàn bộ tuần; validator kiểm R1–R7 theo mode/cap đã yêu cầu; không bỏ lô bằng slack.
5. Hệ thống lưu kế hoạch kèm seed, phiên bản solver, snapshot, và chuyển tới UC-06.

**Luồng thay thế**

- A1. K hoặc ε để trống: không ràng buộc (PENDING_APPROVAL, D6).
- A2. Research workflow dùng seed/snapshot đã ghim trong gói; không tự sinh lại nguồn theo browser.

**Luồng ngoại lệ**

- E1. Thiếu dữ liệu (cước, lịch, π): INSUFFICIENT_DATA kèm mục thiếu.
- E2. Không có phương án khả thi: hiển thị infeasible, gợi ý chỉnh tham số.
- E3. Timeout hoặc failed: báo lỗi, cho phép chạy lại.
- E4. Validator phát hiện vi phạm: không hiển thị như kết quả hợp lệ.
- E5. Tuyến chưa VERIFIED: cảnh báo trong kế hoạch.
- E6. Bấm trùng lúc đang chạy: chỉ tạo một tác vụ (chưa có nguồn).
- E7. POST /research-planning/plans đã lưu thật; POST /plans tổng quát chưa có. Lỗi/lease hết hạn không tự redispatch; chạy mới dùng key mới, khác input cùng key trả 409.
- E8. β ngoài [0,1] hoặc K/ε âm: từ chối, báo đúng trường (FR-F5-01, FR-F5-06).


### UC-06 — Xem kết quả phân bổ và so sánh phương án

| Trường | Nội dung |
|---|---|
| ID | UC-06 |
| Tên | Xem kết quả phân bổ và so sánh phương án |
| Chức năng (F) / mức | F6, F7 / P0 – Bắt buộc |
| Actor | người xem kết quả; ADMIN/PLANNER/VIEWER theo registry, GET cũ còn giới hạn bảo vệ nêu tại mục 6.14 |
| Mục tiêu | Hiểu kế hoạch (lô nào đi đâu, rủi ro, cảnh báo) và so sánh kế hoạch tối ưu với toàn bộ đi xe tải và luật kinh nghiệm. |
| Điều kiện trước | Có kế hoạch đã chạy (UC-05); để so sánh: kế hoạch khả thi. |
| Trigger | Mở màn hình Kết quả và chọn một kế hoạch; hoặc mở màn hình So sánh & xanh. |
| Điều kiện sau | Xem kết quả/so sánh có dữ liệu và xuất qua UC-11; UC-07 khóa lô vẫn là yêu cầu đích chưa có API. Việc xem không thay đổi kế hoạch. |
| FR liên quan | FR-F6-01, FR-F6-02, FR-F6-03, FR-F6-04, FR-F6-05, FR-F6-06, FR-F6-07, FR-F7-01, FR-F7-02, FR-F7-03, FR-F7-04, FR-F7-05 |
| BR liên quan | BR-01, BR-06, BR-08, BR-10, BR-12, BR-15 |

**Luồng chính**

1. Người dùng chọn kế hoạch từ danh sách.
2. Hệ thống hiển thị bảng phân bổ và bản đồ với nhãn OSM/minh họa; chỉ hiện Gantt khi nguồn lịch được hỗ trợ, research-planning.v1 không dùng làm lịch vận hành.
3. Hệ thống hiển thị xác suất lỡ tàu từng lô và cảnh báo.
4. Hệ thống hiển thị seed, phiên bản solver, nhãn dữ liệu.
5. Người dùng chọn so sánh phương án.
6. Luồng TLC đọc cost-comparison của plan đã lưu trên cùng input/ledger; offline đọc evidence đã ghim. Không tự chạy heuristic hoặc dựng baseline mới khi API chưa hỗ trợ.
7. Hệ thống hiển thị chi phí, thời gian (nếu có), CO₂e của các phương án, kèm nguồn và nhãn dữ liệu.

**Luồng thay thế**

- A1. Lọc danh sách kế hoạch theo trạng thái và phân trang.
- A2. Đánh giá trên 30 tuần kịch bản (3 mức demand × 2 mùa × 5 seed).

**Luồng ngoại lệ**

- E1. Kế hoạch không tồn tại: thông báo không tìm thấy.
- E2. Kế hoạch infeasible, timed_out hoặc failed: hiển thị trạng thái thay cho bảng.
- E3. Chưa qua validator: không hiển thị như hợp lệ.
- E4. Tuyến chưa VERIFIED: nhãn cảnh báo.
- E5. Thiếu dữ liệu thời gian: hiển thị chưa có dữ liệu, không suy từ khoảng cách.
- E6. (So sánh) Kế hoạch không khả thi hoặc thiếu dữ liệu: không so sánh, nêu lý do.
- E7. (So sánh) ALL_ROAD TLC có API riêng; ALL_MULTIMODAL/GREEDY trong định nghĩa/evidence không chứng minh có heuristic runtime tổng quát. Tên luật kinh nghiệm và phạm vi nghiệm thu còn PENDING_APPROVAL (OQ-07).
- E8. (So sánh) Không hiển thị số tiết kiệm thiếu căn cứ. ALL_ROAD vi phạm R7 vẫn có thể hiển thị tham chiếu và chênh lệch kèm cảnh báo infeasible; không khuyến nghị như phương án khả thi.
- E9. (So sánh) Tính baseline quá thời gian chờ hoặc dịch vụ lỗi: báo lỗi, cho phép thử lại, không hiển thị số giả. Ngưỡng thời gian chờ chưa có trong nguồn: PENDING_APPROVAL (chưa có nguồn).

### UC-07 — Khóa lô và chạy lại kế hoạch

| Trường | Nội dung |
|---|---|
| ID | UC-07 |
| Tên | Khóa lô và chạy lại kế hoạch |
| Chức năng (F) / mức | F8 / P1 – Nên có |
| Actor | điều phối viên (PLANNER theo ma trận 3 role); chưa có API khóa/chạy lại |
| Mục tiêu | Giữ nguyên các lô đã chốt và tối ưu lại phần còn lại. |
| Điều kiện trước | Có kế hoạch (UC-06). |
| Trigger | Chọn lô và bấm Khóa, sau đó Chạy lại. |
| Điều kiện sau | Có kế hoạch mới trong đó lô khóa không đổi. |
| FR liên quan | FR-F8-01, FR-F8-02, FR-F8-03 |
| BR liên quan | BR-07, BR-15 |

**Giới hạn hiện tại:** Các bước ghi/chạy mới bên dưới là yêu cầu đích; chưa có quyền/API để nghiệm thu như thao tác đã mở.

**Luồng chính**

1. Người dùng chọn các lô cần khóa.
2. Hệ thống lưu locked assignments.
3. Người dùng bấm Chạy lại.
4. Hệ thống tạo kế hoạch mới tham chiếu kế hoạch gốc, giữ lô khóa.

**Luồng thay thế**

- A1. Bỏ khóa trước khi chạy lại.

**Luồng ngoại lệ**

- E1. Khóa mâu thuẫn: báo vô nghiệm.
- E2. Lô không thuộc kế hoạch: từ chối.
- E3. Timeout hoặc failed: báo lỗi như UC-05.


### UC-08 — Phân bổ chi phí sà lan theo TEU

| Trường | Nội dung |
|---|---|
| ID | UC-08 |
| Tên | Phân bổ chi phí sà lan theo TEU |
| Chức năng (F) / mức | F9 / P1 – Nên có |
| Actor | người phân tích chi phí; ADMIN/PLANNER/VIEWER đọc kết quả có dữ liệu; chưa có quyền ghi/chính sách chia charter được duyệt |
| Mục tiêu | Biết phần chi phí chuyến sà lan của từng lô. |
| Điều kiện trước | Có kế hoạch có chuyến sà lan. |
| Trigger | Chọn một chuyến sà lan trong kết quả. |
| Điều kiện sau | Người dùng thấy chi phí phân bổ từng lô. |
| FR liên quan | FR-F9-01, FR-F9-02 |
| BR liên quan | BR-02, BR-09 |

**Luồng chính**

1. Người dùng chọn chuyến.
2. Hệ thống chia chi phí chuyến theo TEU các lô.
3. Hệ thống hiển thị phần chia từng lô.

**Luồng thay thế**

- Không có.

**Luồng ngoại lệ**

- E1. Thiếu biểu phí hiệu lực: không chia, nêu mục thiếu.
- E2. Công thức chưa chốt: TBD_CONTRACT.


### UC-09 — Phân tích kịch bản what-if

| Trường | Nội dung |
|---|---|
| ID | UC-09 |
| Tên | Phân tích kịch bản what-if |
| Chức năng (F) / mức | F12 / P1 – Nên có |
| Actor | cán bộ quản lý (VIEWER) xem, điều phối viên (PLANNER); chỉ đối chiếu offline, chưa có chức năng chạy/lưu What-if mới |
| Mục tiêu | Xem tác động khi giá dầu, cước, phí hoặc tần suất sà lan thay đổi. |
| Điều kiện trước | Có kế hoạch gốc. |
| Trigger | Mở màn hình What-if và chọn tham số. |
| Điều kiện sau | Có kết quả what-if; dữ liệu gốc không đổi. |
| FR liên quan | FR-F12-01, FR-F12-02, FR-F12-03 |
| BR liên quan | BR-01, BR-12, BR-15 |

**Giới hạn hiện tại:** Các bước ghi/chạy mới bên dưới là yêu cầu đích; chưa có quyền/API để nghiệm thu như thao tác đã mở.

**Luồng chính**

1. Người dùng chọn tham số cần đổi.
2. Hệ thống kiểm tra giới hạn tham số.
3. Hệ thống chạy lại và so sánh với kế hoạch gốc.
4. Hệ thống hiển thị kết quả mà không ghi đè dữ liệu gốc.

**Luồng thay thế**

- A1. Lưu kịch bản (TBD_CONTRACT).

**Luồng ngoại lệ**

- E1. Tham số ngoài giới hạn: từ chối.
- E2. Kịch bản không khả thi hoặc timeout: thông báo.


### UC-10 — Xem dashboard CO₂e

| Trường | Nội dung |
|---|---|
| ID | UC-10 |
| Tên | Xem dashboard CO₂e |
| Chức năng (F) / mức | F11 / P1 – Nên có |
| Actor | người xem chỉ số; ADMIN/PLANNER/VIEWER theo registry; quyền cán bộ quản lý cần nhóm gán rõ |
| Mục tiêu | Xem phát thải và sự đánh đổi chi phí – CO₂e. |
| Điều kiện trước | Có kế hoạch và hệ số phát thải có nguồn. |
| Trigger | Mở dashboard CO₂e. |
| Điều kiện sau | Người dùng thấy chỉ số CO₂e có nguồn. |
| FR liên quan | FR-F11-01, FR-F11-02, FR-F11-03 |
| BR liên quan | BR-01, BR-07 |

**Luồng chính**

1. Người dùng chọn kế hoạch hoặc nhóm kế hoạch.
2. Hệ thống hiển thị kgCO₂e, kgCO₂e/TEU và đường chi phí – CO₂e.
3. Hệ thống hiển thị nguồn hệ số.

**Luồng thay thế**

- Không có.

**Luồng ngoại lệ**

- E1. Thiếu hệ số hoặc nguồn: không hiển thị chỉ số thực tế (NOT_PROVIDED).
- E2. Thiếu điểm cho đường đánh đổi: báo không đủ dữ liệu.


### UC-11 — Xuất kế hoạch/báo cáo

| Trường | Nội dung |
|---|---|
| ID | UC-11 |
| Tên | Xuất kế hoạch/báo cáo |
| Chức năng (F) / mức | F13 / P1 – Nên có |
| Actor | người xuất kết quả; ADMIN/PLANNER/VIEWER có report:read; xuất client từ dữ liệu đã đọc, không phải API export có guard riêng |
| Mục tiêu | Nhận file Excel hoặc PDF của kế hoạch để chia sẻ. |
| Điều kiện trước | Có kế hoạch (UC-06). |
| Trigger | Bấm Xuất Excel hoặc Xuất PDF. |
| Điều kiện sau | Người dùng có file khớp màn hình. |
| FR liên quan | FR-F13-01, FR-F13-02, FR-F13-03 |
| BR liên quan | BR-01 |

**Luồng chính**

1. Người dùng chọn định dạng.
2. Hệ thống tạo file.
3. Hệ thống trả file kèm nhãn dữ liệu và thời điểm tạo.

**Luồng thay thế**

- Không có.

**Luồng ngoại lệ**

- E1. Lỗi tạo file: báo lỗi.
- E2. Nội dung/định dạng chưa chốt: TBD_CONTRACT.

### UC-F14-01 — Đăng nhập, kiểm quyền và kết thúc phiên

| Trường | Nội dung |
|---|---|
| Actor | Tất cả role quản lý phiên của mình; chỉ ADMIN thu hồi phiên người dùng theo ID |
| FR liên quan | FR-F14-01 |
| Điều kiện trước | AUTH_ENABLED; operator đã cấp tài khoản synthetic trên môi trường test; Origin/profile hợp lệ |
| Luồng chính | Đăng nhập → server tạo cookie/session → GET session lấy quyền → UI giao capability với permission → action được Backend kiểm quyền → đăng xuất và thu hồi phiên |
| Ngoại lệ | Sai mật khẩu/expired/revoked: 401; thiếu quyền/CSRF/Origin: 403; gate tắt giữ lỗi riêng. ADMIN ghi danh mục nhưng không ghi lô hoặc lập/chốt kế hoạch; người tải EIR lên không được tự duyệt |
| Điều kiện sau | Logout/revoke/expiry khiến request sau bị từ chối; dữ liệu nghiệp vụ không đổi do yêu cầu bị chặn |
| UAT | TC022; TC038–TC052, tất cả NOT_RUN |

<a id="research-data"></a>

## 9. Dữ liệu và giả định

### 9.1 BASE, Hybrid và baseline thuật toán

| Khái niệm | Vai trò và giới hạn |
|---|---|
| BASE synthetic | Bộ kiểm thử/hồi quy được duyệt riêng cho nghiên cứu; API F5 v1/v2 ghim bộ này bằng hash; research-planning dùng Hybrid riêng; không phải dữ liệu vận hành |
| Hybrid Research Dataset | Bộ tuần bán giả lập ghép nguồn nghiên cứu, giá trị suy ra, nhu cầu/lịch sinh có seed và giả định; `logistics_ready=false`, `NOT_VERIFIED_RESEARCH_ONLY` |
| ALL_ROAD/GREEDY và baseline khác | Phương án tham chiếu thuật toán dựng trên cùng input, không phải tên một dataset; ALL_ROAD có trong TLC; GREEDY/evidence offline không đồng nghĩa heuristic runtime tổng quát |

Hybrid tách nhãn SOURCE_BASED (trích từ nguồn, mức phù hợp chưa xác minh), DERIVED (tính từ nguồn/giả định), SYNTHETIC (sinh có seed), ASSUMED (giả định nghiên cứu), MISSING (thiếu). Không có REAL_VERIFIED trong gói. Payload `f5-offline.1` vẫn mang `data_status=synthetic`; không nâng toàn bộ gói thành dữ liệu thật.

Gói Hybrid có 30 kịch bản. Báo cáo offline lưu trong gói ghi nhận 19 kịch bản được admission, 11 bị từ chối bởi conservative gross precheck; 57 lượt giải ba mode trên phần được nhận có kết quả OPTIMAL. Đây là bằng chứng lịch sử của gói, chưa chạy lại trong lượt này, không phải UAT/F7 30 tuần hoàn tất; HTTP research-planning hiện đã nhận Hybrid theo admission riêng. Thuê nguyên chưa được chọn; balanced trùng cheapest ở tập đã giải nên chưa chứng minh đánh đổi rộng.

Nguồn: [Hybrid README](../../data/research/hybrid-scenarios-v1-2026-12-11/README.md), [TV5 handoff](../../data/research/hybrid-scenarios-v1-2026-12-11/HANDOFF_TV5.md), `parameters.csv`, `assumptions.csv`, `provenance.csv`, `solver_results.csv` cùng thư mục. Các số trong đoạn trên là kết quả được trích, không phải số đo mới.

Source Lock/manifest/provenance kiểm tra nguồn gốc và tính toàn vẹn, không chứng minh độ đúng ngoài thực tế hay quyền sử dụng vận hành. Không thay dữ liệu thiếu bằng 0; không sửa hash/flag để ép input được nhận. [Source Lock v2](../../data/research/source-lock-v2-2026-12-10/README.md).

### 9.2 Thực thể nghiệp vụ

| Thực thể | Nội dung |
|---|---|
| diem_nut | KCN, ICD, cảng và địa điểm logistics có tọa độ |
| tuyen | Hành lang đường bộ/đường thủy giữa hai điểm; khoảng cách và thời gian nếu có nguồn |
| bieu_phi | Thành phần phí, đơn vị tính, phạm vi tuyến tùy chọn, hiệu lực, nguồn |
| chuyen_sa_lan | Lịch chuyến sà lan gắn với tuyến, sức chở TEU và mùa |
| lo_hang | Lô xuất khẩu, điểm đi/đến, thời điểm sẵn sàng/cut-off, cơ cấu container |
| ke_hoach | Một lần chạy lập kế hoạch: tham số, trạng thái, snapshot, kết quả tổng |
| phan_bo | Quyết định xe tải hoặc chuyến sà lan cho một lô trong một kế hoạch |
| phieu_eir | Metadata tệp EIR, liên kết lô tùy chọn, trạng thái xác nhận |
| ban_ghi_eir | Một lần OCR/trích xuất và dữ liệu người dùng xác nhận; giữ lịch sử |
| research_scenario | Snapshot nguồn/manifest và UUID bindings để admission/đối chiếu Hybrid |
| eir_review_audit | Quyết định review, revision và reviewer session; legacy không được backfill verified |
| auth_user | Username chuẩn hóa, password hash, role server, active và authVersion |
| auth_session | Token hash, CSRF, thời hạn idle/absolute và revokedAt; không lưu token thô |
| auth_event / auth_login_throttle | Security event tối thiểu và giới hạn thử đăng nhập; không phải audit nghiệp vụ thay EIR |

Tên/thông tin DB đối chiếu Prisma TV5; phần này không tạo model hoặc field mới.

### 9.3 Đơn vị và nhãn

| Nội dung | Quy định | Nguồn |
|---|---|---|
| Nhãn dữ liệu | real, estimated, synthetic; bắt buộc cùng sourceName | XLS, DB |
| Tiền | VND, số nguyên (numeric(18,0)), không dùng số thực | DB |
| Khoảng cách / thời gian | km (≥ 0) / giờ (> 0); null nếu chưa có nguồn | DB |
| Container | 20ft = 1 TEU, 40ft = 2 TEU | EIR, PLAN |
| Thời gian | ISO 8601; EIR không ghi múi giờ = Asia/Ho_Chi_Minh | XLS, OCR |
| Tọa độ | WGS84 (longitude, latitude) | XLS, DB |
| Phát thải | kgCO₂e; phương pháp GLEC v3.0 / ISO 14083 theo phạm vi dự án; DATA-20A tham chiếu v3.3, phiên bản áp dụng chờ nhóm chốt; hệ số nghiên cứu DATA-20A; mức phù hợp vận hành PENDING_APPROVAL | MILP |

<a id="limits"></a>

## 10. Hiện trạng triển khai và giới hạn

<a id="implementation-status"></a>

### 10.1 Mức triển khai F1–F14

Đối chiếu `origin/main@18cb942` ngày 16/12/2026. Vai trò theo ma trận 3 role `f14-mvp-rbac.v3-target` (mục 6.14); code hiện còn role kỹ thuật v2, quy đổi theo bảng ánh xạ. **READ** dưới đây là nhóm permission catalog/shipment/plan/research/report của ADMIN, PLANNER, VIEWER; không hàm ý mọi GET đã có guard (mục 6.14). Vai trò chỉ được hành động khi feature gate và resource policy cùng cho phép. “Có code” khác “đã chạy trên máy hiện tại”, “UAT đạt” và “được nhóm duyệt”.

| F | Mục tiêu | Đầu vào | Xử lý → đầu ra | Role/quyền | Hiện trạng và giới hạn | Bằng chứng mã nguồn |
|---|---|---|---|---|---|---|
| F1 | Duy trì danh mục | Điểm/tuyến/phí và provenance | CRUD/validation → danh mục, bản đồ | READ; ghi: chưa cấp | CRUD có code; UI ghi bị khóa; chuyến/nhà xe chưa có CRUD đầy đủ | locations/routes/tariffs controllers; CatalogPage |
| F2 | Quản lý lô tuần | Lô form/Excel, 20/40ft, ready/cut-off | Kiểm trường/dry-run/transaction → danh sách lô | READ; ghi/import: chưa cấp | Có CRUD/import; không tự đưa lô tùy ý vào scenario đã ghim | shipments/imports controllers; ShipmentsPage |
| F3 | Số hóa và duyệt EIR | File synthetic, candidate, snapshot | OCR → pending → validate/review → audit | PLANNER tải lên; PLANNER khác người tải lên duyệt; ADMIN đọc | Session browser đã có; test DB/gate riêng; không self-review; ảnh/scan thành công chưa đủ chứng cứ | eir-session.controller; lifecycle/repository; SessionEirWorkspace |
| F4 | So chi phí/hòa vốn | Scenario/lô/chuyến/beta, ledger | Backend kiểm điều kiện → f4.1/TLC → tổng, ngưỡng nếu có, độ nhạy | PLANNER tính; READ xem dữ liệu theo gate | Có source-only và TLC; không lưu plan; thiếu phí chặn kết luận | F4ResearchWorkflow; research-total-cost.service |
| F5 | Phân bổ tuần | Lô thuộc Hybrid scenario, mode/beta/ε/Δ | NestJS → MILP/validator → plan và phân bổ PostgreSQL | PLANNER tạo; READ đọc | LEGACY mặc định; TLC opt-in; admission/gross thử nghiệm không là phê duyệt vận hành | research-planning.service; research_planning.py; milp.py |
| F6 | Đọc kế hoạch/hành trình | Plan ID, snapshot/allocations, hình học | GET đối soát → KPI/bảng/bản đồ | READ | OSM và schematic tách nhãn; research plan không có Gantt vận hành | ResultsPage; f6FullRouteMap; PlansController |
| F7 | Đối chiếu phương án | Kế hoạch và cùng input/ledger | MILP ↔ ALL_ROAD → chi phí/CO₂e/chênh lệch/feasibility | READ | TLC API riêng và offline có evidence; general baseline API/heuristic runtime chưa đầy đủ | costComparison; research_cost_alignment.py; ComparisonPage |
| F8 | Giữ quyết định lô | Lock theo lô và phương án | Core R6 kiểm khóa → giữ lựa chọn hoặc vô nghiệm | Chưa cấp action browser/API | Có core và Mock; API khóa/chạy lại chưa có | milp.py/validator.py; apiDataService |
| F9 | Giải thích phần chia phí | Chi phí chuyến/TEU đủ dữ liệu | Helper/view → bảng chia để phân tích | READ xem | Có helper/UI; không tự chia charter TLC xuống lô; chính sách PENDING_APPROVAL | bargeCostAllocation.ts; ResultsPage |
| F10 | Thống kê thời gian EIR | Cặp confirmed, timestamp hợp lệ | Ghép cặp/loại lý do → thống kê | EIR roles đọc hồ sơ; thống kê tùy nguồn/gate | Python/Mock/local-demo có; session EIR không tự thành thống kê Backend hoàn chỉnh | stats.py/f10_adapter.py; EirPage |
| F11 | Đánh giá phát thải | Plan, hệ số và evidence | Tổng/cường độ/đường chi phí–CO₂e → chỉ số có nguồn | READ | Theo plan/evidence; tổng hợp tuần/Pareto vận hành còn thiếu; không tự hiệu chỉnh hệ số | ComparisonPage; greenDashboard.ts; emissions.py |
| F12 | Đối chiếu kịch bản | Hai scenario/mode đã có evidence | Kiểm hash → đối chiếu chỉ tiêu/delta | Đọc offline; cán bộ quản lý dùng VIEWER | Có so sánh offline; chạy/lưu What-if mới chưa có, nút chạy bị khóa | WhatIfPage; WhatIfResearchComparison |
| F13 | Xuất kết quả | Kế hoạch/evidence đang xem | Dựng Excel/bản in A4 → tệp có nhãn nguồn | READ có report:read, xuất client | Có xuất Excel và in/PDF; không có export API phân quyền riêng | planReport.ts/planReportXlsx.ts; ResultsPage |
| F14 | Danh tính và quyền | User/role/session server | Login/cookie/CSRF/guards → quyền và audit | Theo ma trận mục 6.14 | Source v3/code-test đã có qua PR #102; ma trận 3 role OWNER_APPROVED 16/12/2026; account cutover/UAT của từng môi trường cần kiểm riêng | auth.permissions/controller/service; business-authorization.guard |

Đường dẫn nguồn thuộc `apps/backend/src`, `apps/frontend/src`, `services/optimizer/src/bargelink_optimizer` và `services/ocr/src/bargelink_ocr`. Mục 6 giữ yêu cầu đích; bảng này ghi hiện trạng để không xóa yêu cầu chỉ vì chưa triển khai.

### 10.1.1 Kiểm thử đã ghi nhận và khoảng trống

- [M5.1 validation](../api/f14-m51-validation.md) và [browser JSON](../evidence/f14-m51/browser-results.json) ghi nhận upload text-PDF → OCR thật → reviewer khác người upload → audit PostgreSQL; ảnh JPEG thiếu engine trả 503. Đây là kiểm thử kỹ thuật ngày 15/12 trên DB disposable, không phải UAT hoặc OCR ảnh/scan thành công.
- [Consolidation evidence](../evidence/tv6-full-consolidation/README.md) và [JSON](../evidence/tv6-full-consolidation/browser-regression-results.json) có P2-1: PLANNER tạo research plan qua Backend/Python và đọc lại. Không suy ra toàn bộ bộ test xanh: JSON này còn FAIL ở T5b/T7 của phase2, cần TV5/TV6 phân loại hoặc kiểm lại trước nghiệm thu; không tự đổi FAIL thành PASS.
- Các test nguồn `auth*.spec.ts`, `business-authorization*.spec.ts`, `eir-session.integration.spec.ts`, `auth-ui.test.mjs`, `eir-session.test.mjs`, `research-planning.test.mjs`, `f6-full-route-map.test.mjs` cung cấp ca kiểm chứng riêng. Phiên chỉnh tài liệu này không chạy lại app/test/DB; toàn bộ UAT giữ NOT_RUN.

### 10.1.2 Chỉ mục bằng chứng mã nguồn

| Nhóm | Nguồn hiện hành |
|---|---|
| Dữ liệu/F1/F2 | [Prisma schema](../../apps/backend/prisma/schema.prisma), [locations](../../apps/backend/src/locations/locations.controller.ts), [shipments](../../apps/backend/src/shipments/shipments.controller.ts), [Excel](../../apps/backend/src/imports/imports.controller.ts) |
| F3/F10 | [Session EIR](../../apps/backend/src/eir-workflow/eir-session.controller.ts), [workspace](../../apps/frontend/src/components/eir/SessionEirWorkspace.tsx), [OCR pipeline](../../services/ocr/src/bargelink_ocr/pipeline.py), [thống kê](../../services/ocr/src/bargelink_ocr/stats.py) |
| F4/F5 | [F4 UI](../../apps/frontend/src/components/planning/F4ResearchWorkflow.tsx), [TLC service](../../apps/backend/src/research-planning/research-total-cost.service.ts), [planning service](../../apps/backend/src/research-planning/research-planning.service.ts), [Python adapter](../../services/optimizer/src/bargelink_optimizer/research_planning.py) |
| F6/F7 | [Results](../../apps/frontend/src/pages/ResultsPage.tsx), [geometry](../../apps/frontend/src/utils/f6FullRouteMap.ts), [TLC comparison](../../apps/frontend/src/components/comparison/ExperimentalCostComparison.tsx), [cost compiler](../../apps/backend/src/research-planning/research-cost-compiler.ts) |
| F8/F9/F11 | [MILP R6](../../services/optimizer/src/bargelink_optimizer/milp.py), [cost helper](../../apps/frontend/src/utils/bargeCostAllocation.ts), [green dashboard](../../apps/frontend/src/components/comparison/GreenLogisticsDashboard.tsx) |
| F12/F13 | [What-if](../../apps/frontend/src/pages/WhatIfPage.tsx), [Excel](../../apps/frontend/src/utils/planReportXlsx.ts), [report](../../apps/frontend/src/utils/planReport.ts) |
| F14/tests | [Permissions](../../apps/backend/src/auth/auth.permissions.ts), [auth integration](../../apps/backend/src/auth/auth.integration.spec.ts), [business authorization](../../apps/backend/src/auth/business-authorization.integration.spec.ts), [EIR HTTP integration](../../apps/backend/src/eir-workflow/eir-session.integration.spec.ts), [Frontend auth](../../apps/frontend/tests/auth-ui.test.mjs) |

### 10.2 Giới hạn mô hình và tích hợp

- Frontend chỉ gọi NestJS; Python nội bộ không truy cập DB. NestJS chọn dữ liệu, đối soát và lưu khi workflow tương ứng được triển khai.
- Xe tải trực tiếp dùng thời gian kế hoạch cố định theo lô trong precheck, không mô hình hóa xác suất trễ đường bộ riêng. Chặng feeder đến ICD trong Monte Carlo offline có phân phối `road_transit_h`; không được mô tả mọi chặng xe tải đều cố định.
- Monte Carlo offline có pha trước/sau tối ưu; xác suất phụ thuộc time-model đầu vào, chưa là dự báo thực tế đã hiệu chỉnh. Mô hình tính lỡ chuyến sà lan là sự kiện trễ và chưa mô hình hóa phục hồi bằng chuyến sau. HTTP v2 vẫn đóng Monte Carlo vì registry chưa duyệt.
- v2 giải nhiều giai đoạn epsilon-constraint trên cùng core MILP: cheapest min chi phí, balanced min chi phí dưới ε, green min CO₂e dưới C_min+Δ. Không gọi là AUGMECON; không tự suy chính sách ε/Δ từ tên chế độ.
- Phát thải là tổng hệ số cả lô đã được producer phân bổ trước, không phải mô hình nhiên liệu chuyến theo tải thực tế. DATA-20A có nguồn nhưng chưa duyệt mapping khối lượng/phương tiện và ranh giới vận hành.
- Hybrid có giá thuê, tỷ giá, feeder, lịch và ảnh hưởng mùa giả định. Mặc định gross admission bảo thủ cộng các lô ứng viên. Chính sách gross-allocation.v1 chỉ opt-in TLC test, dùng registry riêng và kiểm tải được gán; chưa OWNER_APPROVED. Bị admission từ chối không đồng nghĩa MILP vô nghiệm.

Không đưa các đề xuất mở rộng trong báo cáo Word v0.3 thành chức năng hiện có: phân phối rủi ro ROAD trực tiếp/q95 bắt buộc, phí lưu bãi theo thời gian, xe cứu hộ/Tswitch, biến slack bỏ lô, mục tiêu λE, sức chở tối đa chung hoặc bộ baseline mới. Những nội dung này cần nghiên cứu/duyệt riêng nếu nhóm muốn thay đổi phạm vi; nguyên tắc không áp ngưỡng cứng không yêu cầu chúng.

<a id="acceptance"></a>

## 11. Tiêu chí nghiệm thu

### 11.1 Điều kiện theo chức năng

Tiêu chí dưới đây là **điều kiện cấp chức năng**, rút từ mục «Tiêu chí đạt» của từng FR (không thay thế chúng) và từ NFR. Mọi test case giữ **NOT_RUN**; chỉ ghi PASS/FAIL sau khi chạy thật (mục 11.2). «Điều kiện chặn» là nhãn khiến nghiệm thu chưa thể thực hiện hoặc chưa đầy đủ.

| F | Mức | Điều kiện nghiệm thu cấp chức năng | Căn cứ (FR / NFR) | Điều kiện chặn |
|---|---|---|---|---|
| F1 | P0 | Bản ghi hợp lệ được lưu; bản ghi sai hoặc thiếu nhãn/nguồn bị từ chối đúng trường; không tuyến nào hiển thị VERIFIED khi chưa có quyết định được duyệt; tuyến KNOWN_PROHIBITION luôn có cảnh báo | FR-F1-01…06, FR-F1-08 | CRUD có code; ADMIN ghi danh mục theo ma trận 3 role (code v2: role kỹ thuật cũ, xem bảng ánh xạ mục 6.14); TC046 kiểm ADMIN ghi danh mục và bị chặn ở thao tác khác |
| F2 | P0 | Form và Excel đều tạo được lô hợp lệ; dry-run không ghi dữ liệu; lỗi báo theo từng ô; xung đột → rollback toàn bộ; số âm/không nguyên bị từ chối | FR-F2-01, FR-F2-04…09 | CRUD/import có code; PLANNER ghi/import theo ma trận 3 role (code v2: role kỹ thuật cũ, xem bảng ánh xạ mục 6.14); TC046 kiểm ADMIN không ghi lô; arbitrary lot chưa vào research solver |
| F3 | P0 | Số container sai ISO 6346 hoặc bất kỳ page record nào có lỗi chặn không thể confirm; confirm document-level lưu riêng OCR evidence và confirmed fields; OCR lỗi → báo lỗi, không trả kết quả giả; độ đúng ≥95% vẫn là TARGET | FR-F3-02, FR-F3-04, FR-F3-06, FR-F3-08; NFR-02, NFR-03; [F3 MVP baseline](f3-mvp-contract-v1.md) | Session upload/review đã có; thêm TC042–TC045/TC050/TC051; nhãn synthetic và không self-review |
| F4 | P0 | Kết quả khớp tính tay trên 3 lô trong sai số đã thỏa thuận; optimizer lỗi/timeout → không hiển thị số giả | FR-F4-01; NFR-04 | Source-only/TLC đã có; TC052 kiểm F4 độc lập F5; giả định/contract vận hành còn chờ duyệt |
| F5 | P0 | 0 vi phạm R1–R7 theo validator độc lập; phương án cố tình sai bị validator bắt; β ngoài [0,1] bị từ chối; cùng đầu vào và seed cho cùng kết quả; ≤120 lô ≤60 giây là TARGET | FR-F5-01, FR-F5-08, FR-F5-10; NFR-01, NFR-04, NFR-07 | Hybrid research HTTP→solver→persist đã có; TC041/TC052; general POST /plans chưa có |
| F6 | P0 | Danh sách/chi tiết kế hoạch hiển thị đúng; ID sai định dạng → 400, không tồn tại → 404; kết quả chưa qua validator không hiển thị như hợp lệ; tuyến chưa VERIFIED có cảnh báo | FR-F6-01, FR-F6-03, FR-F6-06 | Đọc plan lưu, OSM/schematic khác nhau; lịch nghiên cứu không là Gantt vận hành |
| F7 | P0 | Hai phương án dùng cùng đầu vào, nêu nguồn và nhãn dữ liệu; không cam kết trước mức tiết kiệm | FR-F7-01, FR-F7-03, FR-F7-04; NFR-06 | ALL_ROAD TLC API riêng; TC052 kiểm reference infeasible; heuristic runtime chưa đầy đủ |
| F8 | P1 | Lô khóa giữ nguyên lựa chọn sau khi chạy lại; tập khóa mâu thuẫn cho thông báo vô nghiệm | FR-F8-01, FR-F8-02, FR-F8-03 | PENDING_APPROVAL |
| F9 | P1 | Tổng chi phí chia cho các lô bằng chi phí chuyến (chưa có nguồn); chuyến thiếu biểu phí hiệu lực không hiển thị phần chia | FR-F9-01, FR-F9-02 | Công thức TBD_CONTRACT |
| F10 | P1 | Bản ghi chưa confirmed không nằm trong cặp ghép; số nhận = số confirmed + chưa confirmed và = 2 × số cặp + số bị loại; nhóm ít mẫu không hiển thị min/mode/max; thống kê từ phiếu mô phỏng mang nhãn synthetic; không suy thời gian từ khoảng cách | FR-F10-01…05 | Có Python/Mock/local-demo; chưa full session statistics; UC vẫn chờ chốt |
| F11 | P1 | Không hiển thị chỉ số CO₂e thực tế khi chưa có nguồn hệ số; mỗi chỉ số có chú thích nguồn; mỗi điểm trên đường chi phí–CO₂e truy vết được tới một kế hoạch | FR-F11-01…03 | Hệ số nghiên cứu đã có; applicability/mapping PENDING_APPROVAL (OQ-14) |
| F12 | P1 | Tham số ngoài giới hạn bị từ chối; dữ liệu gốc không đổi sau what-if | FR-F12-01, FR-F12-02 | Đối chiếu offline có; chạy/lưu What-if mới vẫn khóa |
| F13 | P1 | File Excel/PDF mở được và số liệu khớp màn hình; file từ kế hoạch synthetic hiển thị nhãn synthetic | FR-F13-01…03 | Excel/bản in PDF có code; cần UAT đúng số/nhãn và mở file |
| F14 | MVP kỹ thuật đã có | Kiểm session/RBAC 3 role, ADMIN chỉ ghi danh mục, EIR không self-review | FR-F14-01; TC038–TC052 | NOT_RUN; ma trận 3 role OWNER_APPROVED (OQ-17), code IMPLEMENTATION_PENDING |
| F15 | Ngoài phạm vi | Không nghiệm thu; không là chức năng đang triển khai | FR-F15-01 | Ngoài phạm vi |

### 11.2 Ghi nhận UAT
- Mọi test case giữ **NOT_RUN** cho đến khi có build, môi trường, dữ liệu test và xác nhận kỹ thuật; sau khi chạy mới cập nhật PASS/FAIL/BLOCKED kèm tester, ngày, phiên bản, bằng chứng.
- Chỉ dùng dữ liệu synthetic có nhãn khi chưa có dữ liệu thật được phép dùng.
- Không ghi nhận đạt NFR từ chỉ tiêu mục tiêu; cần kết quả đo, tập test và cấu hình máy (NFR-01 đến NFR-06).
- Đã có báo cáo kiểm thử tích hợp/nghiên cứu; các kết quả lịch sử không thay UAT hoặc đo hiệu năng trọn luồng của bản hiện tại.

### 11.3 Kiểm chứng nguyên tắc hòa vốn và phân bổ

F4 phải phản ánh thay đổi phí và cơ cấu container qua kết quả tính, không trả cùng một ngưỡng mặc định cho mọi input. Kiểm cả F=0, biên tiết kiệm không dương, một/nhiều chuyến và lô trộn. F5 không gọi n* làm điều kiện đầu vào; kiểm việc chọn ROAD/MULTIMODAL theo cùng chi phí, cut-off, β, sức chở, khóa và mode. Đây là nội dung cần đưa vào dữ liệu test của TC008/TC009/TC010/TC011, không phải các ca đã được chạy thêm.

<a id="open-questions"></a>

## 12. Vấn đề chưa được xác nhận

Người dùng đã thống nhất không dùng ngưỡng container cứng và giữ mô hình tính toán hiện có. Việc này không tự phê duyệt contract, nguồn cước, ε/Δ, runtime admission Hybrid hoặc nghiệm thu. Giữ các câu hỏi còn mở theo đúng owner:

| Mã | Vấn đề | Nhãn | Người phản hồi | Cần làm |
|---|---|---|---|---|
| OQ-01 | Nguồn lịch sử: SRS v0.1 cũ **tìm thấy** trong lịch sử Git (`381c8b8:docs/requirements/SRS_v0.1.md`, xóa ở `33a134d`, 29/10/2026). Nội dung Q1–Q7/P1–P6 **tìm thấy** ở [decision-register.md](#decisions) (nhánh `tv4/ba-srs-uat`, commit `9849c16`). **Chưa có nguồn trong repo:** đề xuất đồ án (xác nhận bởi [source-baseline-and-gaps.md](#baseline) GAP-01, nhánh `tv4/ba-srs-uat`); file gốc `bảng trả lời.docx`; file nguồn của sơ đồ UC cũ (chỉ có ảnh do nhóm gửi 01/12/2026); phiếu giao việc TV4-04/TV4-05 và `Bao_cao_ban_giao_TV4_Red_River.docx` (nhóm gửi ngoài Git). | NOT_PROVIDED (đề xuất đồ án, `bảng trả lời.docx`, file nguồn sơ đồ UC cũ) | TV4 / nhóm | Cung cấp đề xuất đồ án và `bảng trả lời.docx` nếu có; TV1 xác nhận có dùng `decision-register.md` thay `bảng trả lời.docx` làm nguồn Q1–Q7/P1–P6 không. TV4 đã đối chiếu phạm vi F1–F15 với SRS cũ. |
| OQ-02 | D5: một lô có thể trộn 20ft và 40ft không? Ảnh hưởng schema, mẫu Excel và FR-F2-02. | PENDING_APPROVAL | TV1 | Chốt D5. |
| OQ-03 | D6: K và ε để trống (null) nghĩa là không ràng buộc, khác 0. TV4 là người cần xác nhận cách kiểm thử UAT. Đề xuất TV4: chấp nhận cách hiểu này và kiểm thử 3 trường hợp (để trống, 0, giá trị dương). | PENDING_APPROVAL | TV4 → TV1 | TV4 xác nhận bằng văn bản sau khi nhóm đồng ý. |
| OQ-04 | D12: ràng buộc 40ft ≤ ⌊Q/2⌋ khi sức chở lẻ. | PENDING_APPROVAL | TV1 | Chốt D12. |
| OQ-05 | D14: cột π (penalty_vnd_per_container) trong lô và mẫu Excel F2. | PENDING_APPROVAL | TV4, TV2 | Xác nhận cột và nhãn dữ liệu mô phỏng. |
| OQ-06 | F4 source-only/TLC và chọn lô/chuyến đã có; chưa phê duyệt cước/giả định/độ nhạy vận hành hoặc nghiệm thu. | PENDING_APPROVAL | TV1, TV2, TV4, TV5 | Chốt applicability và dữ liệu UAT; giữ core f4.1, không áp ngưỡng cứng. |
| OQ-07 | ALL_ROAD TLC đã có API riêng; general F7/heuristic runtime chưa đầy đủ. Evidence offline khác chạy baseline mới. | PENDING_APPROVAL | TV1, TV4, TV5 | Chốt baseline luật kinh nghiệm, contract tổng quát và tiêu chí cảnh báo infeasible reference. |
| OQ-08 | Nhà xe và tham số hệ thống (F1) chưa có thực thể trong thiết kế CSDL. | NOT_PROVIDED | TV5, TV1 | Bổ sung hoặc loại khỏi F1. |
| OQ-09 | Tên route/endpoint chưa thống nhất giữa các tài liệu: architecture.md (/lo-hang/import, /hoa-von, /ke-hoach, /what-if) với excel-import-v1 (/api/v1/imports/excel) và planning-read-api-v1 (/api/v1/plans). | TBD_CONTRACT | TV5, TV1 | Thống nhất danh sách endpoint trước khi viết test API. |
| OQ-10 | Enum mùa không thống nhất: DB design dùng dry/wet/all_year; D4 dùng DRY/FLOOD. | TBD_CONTRACT | TV2, TV5 | Thống nhất enum và ranh giới mùa. |
| OQ-11 | HTTP v1/v2 giữ BASE; research-planning adapter riêng nhận Hybrid, giải ba mode và lưu DB. ε/Δ chưa là chính sách vận hành được duyệt. | PENDING_APPROVAL | TV1, TV5, TV4 | Nghiệm thu đúng đường research, đồng bộ tài liệu cũ; không mở arbitrary input/Monte Carlo runtime. |
| OQ-12 | Lịch sử yêu cầu gốc tham chiếu OCR v0.2-proposed. Baseline NestJS MVP hiện dùng v0.3-proposed theo quyết định TV5 ngày 10/12/2026; chưa phải phê duyệt chính thức TV3/TV4. Timeout `/v1/extract`, giới hạn đồng thời và mục tiêu ≤5 giây/phiếu vẫn cần nghiệm thu riêng. | RESOLVED_FOR_TV5_MVP_BASELINE; PENDING_APPROVAL (formal TV3/TV4 contract and performance) | TV3, TV4, TV5 | Đối chiếu schema Python/Frontend với baseline `docs/ba/f3-mvp-contract-v1.md`; chốt phê duyệt version, timeout/SLO và đo lại. |
| OQ-13 | Chưa có phiếu EIR thật; toàn bộ là mẫu mô phỏng (phương án B). Độ chính xác đo trên phiếu mô phỏng không suy ra phiếu thật. | NOT_PROVIDED | TV2, TV3 | Cung cấp phiếu thật (đã ẩn danh) nếu có. |
| OQ-14 | DATA-20A đã có nguồn hệ số nghiên cứu. Chưa duyệt fleet/mass mapping, ranh giới phát thải, quy tắc làm tròn/zero và khả năng dùng vận hành. | PENDING_APPROVAL | TV1, TV2, TV5 | Xác nhận mức phù hợp và mapping; không đổi hệ số, schema hoặc tự thay MISSING bằng 0. |
| OQ-15 | Q1–Q7/P1–P6 vẫn chờ quyết định. Identity-routing 22/11 là mốc lịch sử; ROAD-FINAL/ROAD-LEGAL và danh mục nguồn mới có trong research. Kết quả định tuyến không xác nhận quyền xe container; dữ liệu vẫn chưa logistics-ready. | PENDING_APPROVAL | TV1, TV2 | Xác nhận chính sách và bằng chứng theo đúng phiên bản; không nâng tuyến thành VERIFIED. |
| OQ-16 | Bộ `TV1_BASE_CONTROL_APPROVED_20261124` (thư mục `data/research/research-dataset-v1-2026-11-24/runs/base-control-approved-v1-2026-11-24/`, nhánh `main`): `decision.json` ghi **APPROVED_RESEARCH_ONLY** (24/11/2026, phạm vi so sánh chi phí–rủi ro–phát thải synthetic, không vận hành); 16 lô = 25 container = 38 TEU, 2 chuyến synthetic SYN_J1/J2 (48 TEU/chuyến). Đã chạy solver: `services/optimizer/evidence/base-control-milp-v1.json` (04/12/2026) **OPTIMAL**, 0 vi phạm, 9 lô xe thẳng + 7 lô đa phương thức (SYN_J1 11 TEU, SYN_J2 4 TEU), tổng 152.556.800 VND, 3.000 kgCO₂e, seed 20261124, SCIP 10.0.0; `base-control-http-v1.json` (05/12/2026) qua HTTP: 200, OPTIMAL, cùng tổng. Vẫn `logistics_ready` = false (`manifest.json`, `validation.json`, `verification.json`): giá xe/ICD là giả định, 32 giá ROAD_PRICE MISSING, MSC là giá có điều kiện (theo `report.md` cùng thư mục), lịch/cut-off/risk/CO₂ là synthetic. Phê duyệt này **không** phải phê duyệt vận hành. | PENDING_APPROVAL (dữ liệu vận hành); APPROVED_RESEARCH_ONLY (BASE, theo `decision.json`) | TV2, TV1 | Báo giá đúng OD, lịch hiện hành, số đo risk/CO₂ trước khi dùng cho vận hành. |
| OQ-17 | Ma trận 3 role ADMIN/PLANNER/VIEWER (`f14-mvp-rbac.v3-target`, mục 6.14) chốt quyền ghi danh mục (ADMIN), ghi/import lô và EIR (PLANNER), cán bộ quản lý = VIEWER, ICD/sà lan không là role. D1–D9 kỹ thuật giữ IMPLEMENTER_DECIDED. Lịch sử: D10 (16/12/2026, thêm 2 role editor cho ghi danh mục/lô) được thay thế bởi quyết định 3 role; giữ nguyên record D10. | OWNER_APPROVED bởi trưởng nhóm (TV1) ngày 16/12/2026; code IMPLEMENTATION_PENDING | TV1 phê duyệt; TV5 hợp nhất code theo [kế hoạch](rbac-migration-plan.md) khi được phân công | Gán user thật vào 3 role khi triển khai; không tạo role mới ngoài ma trận. |
| OQ-18 | POST /research-planning/plans có persist, snapshot và idempotency. POST /plans tổng quát chưa có; workflow vận hành/hủy chưa nghiệm thu. | PENDING_APPROVAL | TV1, TV5 | UAT replay/conflict/lease và recovery; không suy exactly-once ngoài phạm vi đã kiểm. |
| OQ-19 | Có advisory snapshot lịch sử trong tài liệu F14; chưa chạy audit dependency mới trong đợt tài liệu này. | NEEDS_VERIFICATION | TV1, TV5 | Rà lockfile/audit đúng build phát hành; không dùng số cảnh báo cũ làm kết quả hiện tại. |
| OQ-20 | Chỉ tiêu chưa nghiệm thu: ≤120 lô/≤60 giây (có số đo synthetic, xem NFR-01), OCR ≤5 giây/phiếu, đúng số container ≥95% trên ≥100 phiếu, khớp tính tay 3 lô; tất cả vẫn là TARGET. | TARGET | TV1, TV3 | Đo trọn luồng và ghi cấu hình máy, tập test. |
| OQ-21 | Bản BA này thống nhất UC-01…UC-11 và giữ bảng quy đổi lịch sử. Không còn coi hai bộ mã cũ là hai đặc tả hiện hành. F10 vẫn thiếu UC được nhóm chốt. | NEEDS_CONFIRMATION (F10) | TV4, TV1 | Xác nhận UC cho F10; không tự khôi phục UC-12 hoặc đổi ID đang dùng. |

### Câu hỏi workflow kế thừa

Giữ mã OPEN để đối chiếu tài liệu cũ; đây là ánh xạ tới vấn đề đang theo dõi, không phải bộ quyết định song song.

| Mã | Nội dung còn cần đối chiếu | Tham chiếu hiện hành |
|---|---|---|
| OPEN-01 | F2 fields/validation | FR-F2-01…09, OQ-02/OQ-05/OQ-09 |
| OPEN-02 | EIR contract/error mapping | OQ-12/OQ-13/OQ-17 |
| OPEN-03 | Mapping, đơn vị và nghiệm thu hòa vốn; không áp ngưỡng cứng | FR-F4-01…05, OQ-06 |
| OPEN-04 | F5 contract/state/caps | OQ-03/OQ-04/OQ-11/OQ-18 |
| OPEN-05 | Lịch/sức chở | OQ-15/OQ-16 |
| OPEN-06 | Cước/phí và chia phí | FR-F9-01…02, OQ-06/OQ-16 |
| OPEN-07 | Duration có căn cứ | FR-F10-01…05, OQ-13/OQ-16 |
| OPEN-08 | Hệ số/phạm vi CO₂e | OQ-14 |
| OPEN-09 | Quyền tác nhân | OQ-17 |
| OPEN-10 | Khóa/chạy lại | FR-F8-01…03, OQ-18 |

<a id="baseline"></a>

## Phụ lục A. Căn cứ, kiến trúc và API

Frontend React chỉ gọi NestJS `/api/v1`; NestJS chọn dữ liệu, gọi Python nội bộ và lưu theo workflow có thực. Python không truy cập DB. Chủ trì module giữ nguyên theo AGENTS.md; không thêm service hoặc thay contract trong tài liệu này.

| Nguồn | Nội dung dùng đối chiếu |
|---|---|
| README, AGENTS | Phạm vi, chức năng và trách nhiệm |
| ARCH, DB | `docs/architecture.md`, `docs/database/database-design.md`, Prisma schema TV5 |
| XLS | `docs/api/excel-import-v1.md`, import/shipments controllers và services |
| OCR, EIR, OCRTP | `docs/api/ocr-contract.md`, mapping/test plan TV3 và Python OCR |
| OPT, DEC, MILP | Contract/decision/model tổng quát là căn cứ lịch sử; core TV1, typed clients và F5 v1/v2 xác định hành vi tại snapshot |
| PLAN | `docs/api/planning-read-api-v1.md`, PlansController và `apiDataService` |
| UAT, VER | Tiêu chí mục tiêu và báo cáo theo phiên; không suy ra UAT đã chạy |
| ROUTE | Identity-routing 22/11 là lịch sử; ROAD-FINAL/ROAD-LEGAL/inventory là research mới, chưa logistics-ready |
| PHIEU, F4SPEC, F5REV | Nguồn được đặc tả cũ dẫn nhưng chưa có đầy đủ trong snapshot; xem OQ-01/OQ-06 |

Nguồn hiện có: [TV1 integration](../../services/optimizer/TV1_LIVE_INTEGRATION.md), [F5 v2 adapter](../api/tv5-f5-v2-internal-adapter-v1.md), [demo local](../optimizer-research-demo.md), [workflow EIR](../api/tv5-eir-workflow-api-v1.md), [mục lục dữ liệu](../data/README.md). `optimizer-contract.md`, `milp-spec.md` và một số thông báo UI còn mô tả mốc chưa triển khai; không lấy chúng để phủ nhận code hiện có.

Bảng ghi code tại main đã đối chiếu, không xác nhận deployment hay UAT. Các path dưới `/api/v1` trừ Python nội bộ.

| Endpoint | Hiện trạng | Quyền/gate |
|---|---|---|
| `/locations`, `/routes`, `/tariffs`, `/shipments` | CRUD hiện có; GET giữ đường đọc cũ | Theo ma trận 3 role: ADMIN ghi `/locations`, `/routes`, `/tariffs`; PLANNER ghi/import `/shipments`. Code v2 hiện dùng role kỹ thuật cũ (xem bảng ánh xạ mục 6.14) |
| `POST /imports/excel` | dryRun validation hoặc insert-only/transaction | dryRun không ghi; PLANNER có shipment:import theo ma trận 3 role (code v2: role kỹ thuật cũ, xem bảng ánh xạ mục 6.14) |
| `GET /plans`, `/plans/:id`, `/plans/:id/allocations` | Đọc persisted plan | Không có POST /plans tổng quát |
| `GET /research-planning/scenarios`, `/breakeven/options`, `/plans/:id/cost-comparison` | Đọc scenario/điều kiện/F7 TLC | RESEARCH_SCENARIO_READ_ENABLED, direct loopback; GET chưa có session guard chung |
| `POST /research-planning/plans` | Giải Hybrid subset và lưu PostgreSQL | PLANNER research:plan:create + auth/CSRF/Origin + research write gate |
| `POST /research-planning/breakeven`, `/total-cost/options`, `/total-cost` | F4 nguồn hoặc TLC; không tạo plan | PLANNER research:calculate + gate |
| `POST /optimizer-research/f4/breakeven`, `/f5/solve` | Adapter demo BASE/fixture riêng, không lưu | PLANNER research:calculate + demo gate |
| `/auth/login`, `/auth/session`, `/auth/me`, `/auth/csrf`, `/auth/logout` | Phiên opaque/cookie và CSRF đã có | AUTH_ENABLED; logout cần session/CSRF/Origin |
| `POST /auth/users/:userId/revoke-sessions` | Thu hồi phiên user theo ID | ADMIN; không phải CRUD user/role |
| `/eirs/session/documents` và validate/confirm/reject | Browser upload/review/audit PostgreSQL synthetic | eir:read/upload/validate/review, M5.1 test gate, cấm self-review |
| `/eirs/workflow`, `/eirs/local-demo`, `/eirs/extract` | Luồng legacy/dev-token có gate riêng | Không mở verified identity bằng cách bật flag cũ; không gửi dev-token vào browser |
| Python `/v1/breakeven`, `/internal/v1/f5/solve`, `/internal/v2/f5/solve`, `/internal/v1/research-planning/solve` | F4, BASE và Hybrid adapters riêng | Chỉ NestJS gọi; Python không truy cập DB |
| OCR `/v1/extract`, `/v1/validate`, `/v1/travel-times` | Nội bộ; readiness engine độc lập auth | Không suy health 200 là OCR ảnh sẵn sàng |
| F12 chạy/lưu What-if mới | Chưa có API hoàn chỉnh | UI đối chiếu evidence offline riêng |

Nguồn quyền: [permission registry](../../apps/backend/src/auth/auth.permissions.ts), [business guard](../../apps/backend/src/auth/business-authorization.guard.ts), [session EIR](../../apps/backend/src/eir-workflow/eir-session.controller.ts), [research controller](../../apps/backend/src/research-planning/research-planning.controller.ts). Tài liệu milestone M2/M3/M5 ghi giới hạn ở thời điểm lịch sử; M5.1 và controller hiện hành xác định luồng session mới.

<a id="diagram"></a>

## Phụ lục B. Sơ đồ Use Case

[File draw.io lịch sử, gồm 4 trang](diagrams/use-cases.drawio). Ma trận và Mermaid B.1 mới là căn cứ quyền hiện hành.
Mỗi trang có bản SVG vector và PNG; dùng cùng mô hình tọa độ, không dồn 11 UC lên một trang.

### B.1 Actor nghiệp vụ, role và liên kết UC

Actor mô tả trách nhiệm con người; role là tập permission server. Ánh xạ actor → role theo ma trận 3 role mục 6.14 (OWNER_APPROVED 16/12/2026).

| Actor nghiệp vụ | Role v3 | UC và quyền | Ghi chú |
|---|---|---|---|
| Điều phối viên forwarder | PLANNER | UC-02 ghi/import lô; UC-03 tải lên/duyệt EIR; UC-04/05 hòa vốn, tối ưu, tạo/chốt kế hoạch; UC-06/08/10/11 đọc | Người duyệt EIR phải khác người tải lên (user id); UC-07 khóa lô chưa có code |
| Quản trị hệ thống | ADMIN | UC-01 ghi danh mục; UC-F14-01 quản lý user/role, thu hồi phiên; đọc mọi dữ liệu | Không tạo/chốt kế hoạch, không ghi lô, không duyệt EIR |
| Cán bộ quản lý / giảng viên | VIEWER | UC-06/09/10/11 chỉ đọc | Chạy What-if mới chưa có |
| Đại diện ICD/sà lan | — | Không là role hệ thống | Lịch/sức chở do ADMIN nhập vào danh mục |

```mermaid
flowchart LR
  P[PLANNER] --> U2[UC-02 ghi/import lô]
  P --> U4[UC-04 F4/TLC]
  P --> U5[UC-05 tạo/chốt kế hoạch]
  P --> U3A[UC-03.A upload / OCR]
  P --> U3B[UC-03.B duyệt EIR của người khác]
  A0[ADMIN] --> U1[UC-01 ghi danh mục]
  RD[ADMIN / PLANNER / VIEWER: nhóm READ] --> U6[UC-06 kết quả]
  RD --> U11[UC-11 xuất dữ liệu đang đọc]
  ALL[Các role] --> AU[UC-F14-01 phiên của mình]
  A[ADMIN] --> RV[Thu hồi phiên theo user ID]
```

Sơ đồ trên và ma trận 3 role mục 6.14 là liên kết hiện hành; giới hạn GET/feature gate vẫn áp dụng. Các ảnh/draw.io dưới đây được giữ làm tài liệu lịch sử về hành vi đích, chưa cập nhật role; association Admin → quản lý danh mục trên ảnh không phải bằng chứng quyền ghi. Không sửa ảnh lịch sử trong đợt đồng bộ Markdown này. OCR/Optimizer là thành phần nội bộ, không phải actor ngoài hệ thống.

### B.2 Tổng quan P0

![Use Case P0](diagrams/use-cases-p0.png)

[SVG P0](diagrams/use-cases-p0.svg)

### B.3 Tổng quan P1

![Use Case P1](diagrams/use-cases-p1.png)

[SVG P1](diagrams/use-cases-p1.svg)

F10 chưa có UC được chốt; không tạo lại UC-12. F14 dùng UC-F14-01 trong bản Markdown hiện hành; F15 ngoài phạm vi. Hình P1 bên trên là bản lịch sử.

### B.4 Include / extend — phân rã UC-03

![Phân rã EIR](diagrams/use-cases-eir.png)

[SVG EIR](diagrams/use-cases-eir.svg)

| Quan hệ | Chiều mũi tên | Căn cứ hành vi |
|---|---|---|
| include | UC-03 → UC-03.A Trích xuất thông tin EIR | Luồng chính UC-03 bước 1–4; phải trích xuất để số hóa thành công |
| include | UC-03 → UC-03.B Rà soát & quyết định EIR | Luồng chính bước 5–9 và nhánh từ chối; không tự xác nhận kết quả OCR |
| extend | UC-03.C Sửa trường OCR → UC-03.B | Bước 6 “sửa nếu cần”; điều kiện: người dùng cần sửa. Điểm mở rộng của UC-03.B: sau khi xem trường trích xuất, trước xác nhận/từ chối |

UC-03.A/B/C là các hành vi được tách từ luồng UC-03 hiện có để mô hình hóa; không thêm UC cấp cao hoặc FR mới. Luồng bị lỗi hoặc người dùng bỏ dở có thể kết thúc trước hành vi include; include mô tả phần hành vi của luồng thực hiện bình thường, không bảo đảm mọi lần gọi đều thành công.

UC-03.B có thể hoàn thành bằng xác nhận hoặc từ chối, vì vậy không dùng include “Xác nhận” cho mọi trường hợp. Nếu có lỗi chặn thì không được xác nhận; bản pending/rejected không dùng cho thống kê F10.

### B.5 Include — kiểm tra đầu vào UC-05

![Phân rã lập kế hoạch](diagrams/use-cases-planning.png)

[SVG lập kế hoạch](diagrams/use-cases-planning.svg)

UC-05 include UC-05.A Kiểm tra đầu vào kế hoạch, theo bước 2 của luồng chính. Đây là hành vi bắt buộc trước khi gửi tác vụ, kể cả khi kiểm tra kết thúc bằng báo lỗi.

“Có kế hoạch/lô/EIR từ trước” là tiền điều kiện; không vẽ UC-05 include UC-02, UC-03 hoặc UC-06. Không tự vẽ UC-07 extend UC-06 vì quy trình khóa/chạy lại có thể tạo kế hoạch riêng và tài liệu chưa chốt điểm mở rộng. P1 cũng không tự động đồng nghĩa extend.

Ký pháp đối chiếu [OMG UML 2.5.1, chương 18](https://www.omg.org/spec/UML/2.5.1/PDF): include trỏ đến hành vi được bao gồm; extend trỏ đến UC cơ sở và có điều kiện/điểm mở rộng. Bản vẽ diễn giải đặc tả hiện có để review, không phê duyệt quyền hoặc hợp đồng mới.

<a id="dictionary"></a>

## Phụ lục C. Từ điển dữ liệu

Tên field minh họa mô tả nghiệp vụ, không đặt schema/API mới. Nhãn SOURCE_BASED của thuật ngữ chỉ có nghĩa có căn cứ tài liệu, không phải dữ liệu đã xác minh vận hành.

### Danh mục thuật ngữ nghiệp vụ (Business Glossary)

Bảng dưới đây giải thích các thuật ngữ nghiệp vụ được sử dụng trong phạm vi Red River BargeLink. Những nội dung chưa có định nghĩa chính thức trong nguồn dự án được đánh dấu để tiếp tục xác nhận.

| STT | Thuật ngữ | Giải thích nghiệp vụ | Trạng thái |
|---|---|---|---|
| 1 | Red River BargeLink | Dự án hỗ trợ lập kế hoạch phân bổ container hàng xuất giữa phương án vận tải đường bộ và đường thủy trên hành lang Bắc Ninh – Hải Phòng | SOURCE_BASED |
| 2 | Forwarder Coordinator | Điều phối viên forwarder, người nhập và quản lý thông tin lô hàng, theo dõi và lập kế hoạch phân bổ | SOURCE_BASED |
| 3 | ICD (Inland Container Depot) | Cảng cạn/điểm gom và xử lý container nội địa, có thể là điểm giao nhận trong hành trình vận tải | SOURCE_BASED |
| 4 | Barge | Sà lan vận chuyển container bằng đường thủy | SOURCE_BASED |
| 5 | Container | Đơn vị chứa hàng tiêu chuẩn được vận chuyển giữa các điểm trong mạng lưới logistics | SOURCE_BASED |
| 6 | Container 20 ft | Container có chiều dài danh nghĩa 20 feet; được quy đổi thành 1 TEU trong cách tính sức chứa thông dụng của dự án | SOURCE_BASED |
| 7 | Container 40 ft | Container có chiều dài danh nghĩa 40 feet; được quy đổi thành 2 TEU trong cách tính sức chứa thông dụng của dự án | SOURCE_BASED |
| 8 | TEU (Twenty-foot Equivalent Unit) | Đơn vị quy đổi sức chứa container tương đương container 20 feet | SOURCE_BASED |
| 9 | EIR (Equipment Interchange Receipt) | Phiếu giao nhận thiết bị/container, dùng làm chứng từ ghi nhận thông tin giao nhận container | SOURCE_BASED |
| 10 | OCR (Optical Character Recognition) | Công nghệ nhận dạng ký tự từ hình ảnh hoặc tài liệu để hỗ trợ trích xuất thông tin EIR | SOURCE_BASED |
| 11 | KCN | Khu công nghiệp; trong dự án có thể là điểm phát sinh hoặc tập kết container | SOURCE_BASED |
| 12 | Cảng đích | Cảng nhận container ở đầu cuối của hành trình vận tải | SOURCE_BASED |
| 13 | Lô hàng (Shipment/Lot) | Nhóm thông tin hàng hóa/container được điều phối trong một kế hoạch vận tải | PROPOSED |
| 14 | Tuyến đường (Route) | Lộ trình kết nối điểm đi và điểm đến thông qua một tập hợp đoạn đường | SOURCE_BASED |
| 15 | Phương án phân bổ | Kết quả phân chia lô hàng giữa các phương thức hoặc tuyến vận tải được hệ thống hỗ trợ lập kế hoạch | SOURCE_BASED |
| 16 | Baseline thuật toán | Phương án tham chiếu dựng trên cùng input (ví dụ ALL_ROAD/GREEDY); khác bộ BASE synthetic và Hybrid Research Dataset | SOURCE_BASED |
| 17 | What-if | Phân tích tình huống giả định bằng cách thay đổi một hoặc nhiều điều kiện đầu vào để xem ảnh hưởng đến phương án | SOURCE_BASED |
| 18 | Cut-off time | Thời điểm giới hạn tiếp nhận hàng/chứng từ theo quy định của đơn vị khai thác; giá trị áp dụng cụ thể cần xác nhận | NOT_PROVIDED |
| 19 | CO₂e | Lượng phát thải khí nhà kính quy đổi về CO₂ tương đương | SOURCE_BASED |
| 20 | Break-even | Lượng tính từ chi phí của một phương án/lô theo điều kiện đã nêu; không phải tải tối thiểu bắt buộc hoặc điều kiện đầu vào F5 | SOURCE_BASED |

**Lưu ý:** Các thuật ngữ được ghi SOURCE_BASED cần được đối chiếu với tài liệu nguồn và repository khi đưa vào đặc tả chính thức. Những định nghĩa mang tính diễn giải hoặc chưa có quy định chi tiết không được xem là quyết định kỹ thuật đã phê duyệt.
### Từ điển dữ liệu nghiệp vụ (Business Data Dictionary)

Phần này mô tả các nhóm dữ liệu chính ở mức nghiệp vụ. Tên trường dưới đây là tên minh họa để thống nhất trao đổi; chưa mặc nhiên là tên cột database hoặc field API chính thức.

#### Nhóm dữ liệu lô hàng (Shipment)

| Trường dữ liệu minh họa | Ý nghĩa nghiệp vụ | Đơn vị/kiểu khái niệm | Quy tắc hoặc ghi chú | Trạng thái |
|---|---|---|---|---|
| shipment_id | Mã định danh lô hàng | Mã | Cần có định danh để phân biệt lô hàng | PROPOSED |
| origin | Điểm đi hoặc nơi phát sinh container | Mã điểm/tên điểm | Đối chiếu danh mục điểm | SOURCE_BASED |
| destination | Điểm đến của lô hàng | Mã điểm/tên điểm | Đối chiếu danh mục điểm | SOURCE_BASED |
| container_type | Loại container | 20 ft/40 ft | Chỉ sử dụng loại có trong phạm vi dữ liệu được hỗ trợ | SOURCE_BASED |
| quantity | Số lượng container | Container | Giá trị phải là số nguyên dương; quy tắc chi tiết theo contract | PROPOSED |
| teu | Sức chứa quy đổi | TEU | 20 ft = 1 TEU; 40 ft = 2 TEU | SOURCE_BASED |
| shipment_week | Tuần lập kế hoạch | Tuần/kỳ | Quy ước tuần cụ thể cần đối chiếu nguồn | NOT_PROVIDED |

#### Nhóm dữ liệu điểm và mạng lưới logistics (Logistics Nodes)

| Trường dữ liệu minh họa | Ý nghĩa nghiệp vụ | Đơn vị/kiểu khái niệm | Quy tắc hoặc ghi chú | Trạng thái |
|---|---|---|---|---|
| node_id | Mã định danh điểm trong mạng lưới | Mã | Cần duy nhất trong phạm vi danh mục | PROPOSED |
| node_name | Tên điểm logistics | Văn bản | Sử dụng tên thống nhất trong danh mục | SOURCE_BASED |
| node_type | Loại điểm | KCN/ICD/Cảng/cổng | Giá trị cụ thể theo danh mục dự án | SOURCE_BASED |
| latitude | Vĩ độ vị trí điểm | Độ | Phải đối chiếu dữ liệu tọa độ nguồn | SOURCE_BASED |
| longitude | Kinh độ vị trí điểm | Độ | Phải đối chiếu dữ liệu tọa độ nguồn | SOURCE_BASED |
| gate_location | Vị trí cổng ra/vào | Tọa độ/điểm | Cần xác minh nếu vị trí snap cách xa cổng thực tế | PROPOSED |

#### Nhóm dữ liệu tuyến đường (Road Route)

| Trường dữ liệu minh họa | Ý nghĩa nghiệp vụ | Đơn vị/kiểu khái niệm | Quy tắc hoặc ghi chú | Trạng thái |
|---|---|---|---|---|
| route_id | Mã tuyến đường | Mã | Đối chiếu bộ dữ liệu tuyến | PROPOSED |
| origin_node | Điểm đầu tuyến | Mã điểm | Phải tồn tại trong danh mục điểm | SOURCE_BASED |
| destination_node | Điểm cuối tuyến | Mã điểm | Phải tồn tại trong danh mục điểm | SOURCE_BASED |
| length | Chiều dài tuyến | Mét (m) | Thử nghiệm định tuyến hiện sử dụng length (m) | SOURCE_BASED |
| duration_h | Thời gian di chuyển | Giờ (h) | Dữ liệu hiện đang để trống; không tự suy ra từ khoảng cách | SOURCE_BASED |
| access | Thông tin hạn chế tiếp cận đường | Giá trị thẻ đường | Cần đánh giá cùng các thẻ phương tiện liên quan | SOURCE_BASED |
| motor_vehicle | Thông tin quyền lưu thông phương tiện cơ giới | Giá trị thẻ đường | Không tự kết luận xe container được phép đi chỉ từ một thẻ | SOURCE_BASED |
| hgv | Thông tin hạn chế xe tải nặng | Giá trị thẻ đường | Điều kiện cụ thể cần theo chính sách được phê duyệt | SOURCE_BASED |

#### Nhóm dữ liệu chi phí và biểu phí (Cost/Tariff)

| Trường dữ liệu minh họa | Ý nghĩa nghiệp vụ | Đơn vị/kiểu khái niệm | Quy tắc hoặc ghi chú | Trạng thái |
|---|---|---|---|---|
| cost_id | Mã định danh khoản chi phí | Mã | Tên trường minh họa | PROPOSED |
| transport_mode | Phương thức vận tải | Đường bộ/Đường thủy | Đối chiếu danh mục phương thức | SOURCE_BASED |
| cost_amount | Giá trị chi phí | VND | DB lưu VND nguyên; chi phí kỳ vọng trên wire có thể là phân số chuẩn; cước nguồn khác tiền tệ cần quy đổi có căn cứ | SOURCE_BASED; PENDING_APPROVAL (mapping vận hành) |
| cost_unit | Cơ sở tính phí | /container, /TEU, /trip, /lot theo contract | Không hoán đổi container và TEU khi giữ nguyên đơn giá; đối chiếu từng khoản, không tự gán phí mua chỗ hoặc thuê nguyên | SOURCE_BASED; PENDING_APPROVAL (applicability) |
| effective_period | Thời gian hiệu lực biểu phí | Khoảng thời gian | Có validFrom/validTo; kiểm phạm vi/hiệu lực theo contract TV5; không dùng giá nghiên cứu làm giá hiện hành đã duyệt | SOURCE_BASED; PENDING_APPROVAL (giá áp dụng) |

#### Nhóm dữ liệu chuyến sà lan (Barge Trip)

| Trường dữ liệu minh họa | Ý nghĩa nghiệp vụ | Đơn vị/kiểu khái niệm | Quy tắc hoặc ghi chú | Trạng thái |
|---|---|---|---|---|
| trip_id | Mã định danh chuyến sà lan | Mã | Tên trường minh họa | PROPOSED |
| trip_schedule | Lịch chuyến | UTC ISO 8601 | Có dữ liệu lịch synthetic/nghiên cứu, chưa lịch khai thác thực tế đã xác minh; ghép theo ready, hạn ICD và cut-off | SOURCE_BASED; PENDING_APPROVAL (vận hành) |
| capacity | Sức chở chuyến | TEU; ngân sách trọng lượng kiểm riêng | Có giá trị nghiên cứu; không tự đặt trần chung/tải tối thiểu hoặc lấy n* làm capacity | SOURCE_BASED; PENDING_APPROVAL (mức phù hợp) |
| allocated_teu | Sức chứa đã phân bổ | TEU | Không vượt quá sức chứa được xác nhận | PROPOSED |
| barge_cost | Phí sà lan | VND theo đơn vị phí | Phân biệt fixed_vnd của chuyến với biến phí lô; quy tắc chia phí F9 còn chờ duyệt | SOURCE_BASED; PENDING_APPROVAL (F9/mapping) |

#### Nhóm dữ liệu kế hoạch phân bổ (Allocation Plan)

| Trường dữ liệu minh họa | Ý nghĩa nghiệp vụ | Đơn vị/kiểu khái niệm | Quy tắc hoặc ghi chú | Trạng thái |
|---|---|---|---|---|
| plan_id | Mã định danh kế hoạch | Mã | Tên trường minh họa | PROPOSED |
| planning_period | Kỳ lập kế hoạch | Tuần/kỳ | Theo phạm vi kế hoạch tuần của dự án | SOURCE_BASED |
| shipment_reference | Lô hàng được đưa vào kế hoạch | Mã lô hàng | Phải tham chiếu lô hàng hợp lệ | PROPOSED |
| assigned_mode | Phương thức được phân bổ | Đường bộ/Đường thủy | Theo phương án được hệ thống lập ra | SOURCE_BASED |
| assigned_route | Tuyến được phân bổ | Mã tuyến | Không xem tuyến là VERIFIED khi chưa có bằng chứng xác minh | SOURCE_BASED |
| plan_status | Trạng thái kế hoạch | Trạng thái | Danh mục trạng thái chính thức cần đối chiếu | PROPOSED |

#### Nhóm dữ liệu chứng từ EIR (EIR Record)

| Trường dữ liệu minh họa | Ý nghĩa nghiệp vụ | Đơn vị/kiểu khái niệm | Quy tắc hoặc ghi chú | Trạng thái |
|---|---|---|---|---|
| eir_id | Mã định danh bản ghi EIR | Mã | Tên trường minh họa | PROPOSED |
| eir_file | Tệp hình ảnh hoặc tài liệu EIR | Tệp | Nguồn chứng từ đầu vào | SOURCE_BASED |
| extracted_data | Thông tin được OCR trích xuất | Nhóm trường dữ liệu | Cần người dùng kiểm tra và xác nhận theo quy trình | SOURCE_BASED |
| container_reference | Mã container ghi trên EIR | Văn bản | Cần kiểm tra theo quy tắc mã container áp dụng | SOURCE_BASED |
| event_time | Thời điểm ghi nhận sự kiện | UTC ISO 8601 | Giữ event_time_raw; EIR không ghi múi giờ được hiểu Asia/Ho_Chi_Minh; cần tín hiệu người rà giờ trước confirm theo baseline | SOURCE_BASED |
| confirmation_status | Trạng thái xác nhận thông tin EIR | Trạng thái | Danh mục trạng thái chính thức cần xác nhận | PROPOSED |

**Lưu ý:** Các trường ở trên mô tả nhu cầu thông tin nghiệp vụ, không khẳng định tất cả đã tồn tại trong ứng dụng hoặc database. Các giá trị chưa có nguồn cần được xác nhận trước khi sử dụng trong SRS, API hoặc thiết kế kỹ thuật.
### Quy ước dữ liệu và quy tắc kiểm tra

##### 7.1. Quy ước đơn vị đo

| Dữ liệu | Đơn vị/quy ước | Ghi chú | Trạng thái |
|---|---|---|---|
| Chiều dài tuyến đường | Mét (m) | Thử nghiệm định tuyến sử dụng trường length với đơn vị mét | SOURCE_BASED |
| Thời gian di chuyển | Giờ (h) | duration_h hiện đang để trống trong dữ liệu được rà soát | SOURCE_BASED |
| Sức chứa container | TEU | Container 20 ft = 1 TEU; container 40 ft = 2 TEU | SOURCE_BASED |
| Số lượng container | Container | Là số lượng đơn vị container; quy tắc kiểm tra chi tiết cần xác nhận | PROPOSED |
| Tọa độ địa lý | Vĩ độ, kinh độ | Đối chiếu với dữ liệu mạng lưới và vị trí điểm | SOURCE_BASED |
| Chi phí | VND | Phí nguồn ngoại tệ cần tỷ giá có căn cứ và nhãn; không lấy giả định FX làm tỷ giá vận hành đã duyệt | SOURCE_BASED; PENDING_APPROVAL (FX/applicability) |
| Phát thải | kgCO₂e | F5 cộng hệ số cả lô; DATA-20A có nguồn nghiên cứu, phạm vi/phương tiện/khối lượng còn chờ duyệt | SOURCE_BASED; PENDING_APPROVAL |

##### 7.2. Quy tắc kiểm tra dữ liệu nghiệp vụ

| Mã | Quy tắc kiểm tra | Cách xử lý nghiệp vụ | Trạng thái |
|---|---|---|---|
| DV01 | Loại container phải thuộc phạm vi dữ liệu được hỗ trợ | Thông báo khi loại container không hợp lệ | SOURCE_BASED |
| DV02 | Sức chứa quy đổi TEU phải phù hợp với loại container | Đối chiếu quy đổi 20 ft = 1 TEU và 40 ft = 2 TEU | SOURCE_BASED |
| DV03 | Điểm đi và điểm đến phải có thông tin tham chiếu | Yêu cầu kiểm tra danh mục điểm nếu không tìm thấy | PROPOSED |
| DV04 | Không tự suy ra thời gian vận chuyển từ chiều dài tuyến | Giữ duration_h ở trạng thái chưa có dữ liệu | SOURCE_BASED |
| DV05 | Thông tin OCR từ EIR cần được kiểm tra trước khi xác nhận | Không mặc nhiên xem dữ liệu OCR là dữ liệu đã xác nhận | SOURCE_BASED |
| DV06 | Kết quả định tuyến chưa có bằng chứng xác minh không được gắn VERIFIED | Giữ trạng thái chờ xác minh | SOURCE_BASED |
| DV07 | Thông tin chi phí phải có nguồn và đơn vị tính rõ ràng | Chưa sử dụng để tính toán chính thức khi thiếu căn cứ | PROPOSED |
| DV08 | Thông tin tọa độ điểm cần được đối chiếu với vị trí thực tế | Đặc biệt lưu ý các điểm có khoảng cách snap lớn | SOURCE_BASED |

##### 7.3. Quy ước trạng thái

| Trạng thái | Ý nghĩa nghiệp vụ | Lưu ý |
|---|---|---|
| CHANGED | Kết quả tuyến có thay đổi so với dữ liệu tham chiếu | Không đồng nghĩa tuyến đã được xác minh |
| UNCHANGED | Kết quả tuyến không thay đổi theo tiêu chí so sánh | Không đồng nghĩa tuyến đã được xác minh |
| UNROUTABLE | Không tìm được tuyến theo điều kiện thử nghiệm | Cần ghi nhận để xử lý hoặc rà soát |
| ERROR | Có lỗi trong quá trình xử lý hoặc thử nghiệm | Cần kiểm tra nguyên nhân |
| VERIFIED | Đã có bằng chứng xác minh phù hợp | Không sử dụng nếu chưa có bằng chứng |
| PENDING | Đang chờ xác minh hoặc quyết định | Không tự chuyển thành trạng thái đã phê duyệt |
| NOT_RUN | Chưa thực hiện kiểm thử | Dùng cho các trường hợp chưa chạy UAT |

**Lưu ý:** Danh sách trên tổng hợp các trạng thái được sử dụng trong tài liệu phân tích và rà soát. Danh mục trạng thái chính thức của từng chức năng cần được đối chiếu với contract và quyết định của người có thẩm quyền.

### Các nội dung cần xác nhận

| STT | Nội dung cần xác nhận | Lý do | Trạng thái |
|---|---|---|---|
| 1 | Ánh xạ tên khái niệm với schema/API | Đã có Prisma và typed contract; đối chiếu đúng phiên bản thay vì tự đặt field | TBD_CONTRACT (mapping chưa đủ) |
| 2 | Quy ước xác định tuần lập kế hoạch | Chưa có định nghĩa đầy đủ về kỳ kế hoạch | NOT_PROVIDED |
| 3 | Applicability, đơn vị từng khoản và tỷ giá | VND/đơn vị chuẩn đã có; giá/FX áp dụng vận hành còn chờ căn cứ | PENDING_APPROVAL |
| 4 | Mapping trạng thái solver với kế hoạch | Đã có PlanStatus và status v1/v2; workflow tạo/lưu chưa đầy đủ | TBD_CONTRACT (workflow vận hành) |
| 5 | Rà thời gian EIR | UTC/Asia_Ho_Chi_Minh đã có quy ước; xác nhận timestamp thật và ngưỡng thống kê còn thiếu | PENDING_APPROVAL (dữ liệu/ngưỡng) |
| 6 | Applicability và phiên bản phương pháp CO₂e | Có nguồn DATA-20A; GLEC v3.0/v3.3, fleet/mass mapping còn cần chốt | PENDING_APPROVAL |
| 7 | Quy tắc kiểm tra dữ liệu bắt buộc của từng nhóm nghiệp vụ | Cần đối chiếu với yêu cầu chức năng và quyết định được duyệt | PENDING_APPROVAL |

### Nguồn tham chiếu

1. BA.docx – Phân công nhiệm vụ và yêu cầu bàn giao TV4.
2. Bảng trả lời rà soát định tuyến – Cơ sở cho các thuật ngữ và dữ liệu liên quan đến tuyến đường, kết quả thử nghiệm và chính sách P1–P6.
3. Red_River_BargeLink_Bao_cao_ban_giao_TV4.docx – Tài liệu bàn giao và phân tích nghiệp vụ trước đó.
4. Repository Red River BargeLink – Các tài liệu hiện hành trong `docs/`, `data/` và các thư mục liên quan.

**Trạng thái tài liệu:** DRAFT – READY_FOR_REVIEW. Tài liệu cần được đối chiếu với nguồn dự án và các quyết định được phê duyệt trước khi sử dụng làm căn cứ đặc tả chính thức.

<a id="routing"></a>
<a id="decisions"></a>

## Phụ lục D. Định tuyến và quyết định Q1–Q7/P1–P6

Chỉ dùng khoảng cách/tuyến đúng phiên bản; graph OSM và kết quả route không phải giấy phép xe container. Duration thiếu thì giữ unknown; baseline lịch sử không bị ghi đè. Chính sách đang chờ duyệt không được đổi thành quyết định thực thi trong BA.

### Quy tắc định tuyến kế thừa

Các mã BR01–BR09 ở bảng này thuộc định tuyến, khác bộ BR-01–BR-15 nghiệp vụ chính. Đây là quy tắc rà soát dữ liệu nghiên cứu, không nâng Q/P thành APPROVED.

| Mã | Nội dung |
|---|---|
| BR01 | Dùng kết quả strict sàng lọc, kiểm đầu/cuối và điều kiện xe; không coi strict là xác minh ngoài thực tế |
| BR02 | CHANGED/UNCHANGED chỉ so với baseline theo dung sai; không đồng nghĩa VERIFIED |
| BR03 | UNROUTABLE: báo chưa tìm được tuyến; rà điểm/graph/filter, không bịa đường hoặc khoảng cách thay thế |
| BR04 | `access=no`, kể cả đi cùng `motor_vehicle=yes`, không tự chứng minh quyền xe container; kiểm thứ tự thuộc tính theo chính sách được duyệt |
| BR05 | Hạn chế có điều kiện cần giờ và trọng lượng; thiếu thì ghi cần xác minh, không tự tạo input |
| BR06 | destination/customers/permit/delivery có phạm vi riêng, không mặc định quyền tiếp cận chung |
| BR07 | Ghi snap distance và rà điểm lệch lớn; mốc 80 m là đề xuất, cần xác minh vị trí cổng |
| BR08 | Giữ baseline và bằng chứng đúng commit; đề xuất khôi phục 16 JSON từ `af1c6f0` còn theo Q7, `paths.json` không thay đầy đủ evidence |
| BR09 | Dijkstra theo length (m) không cung cấp duration; chỉ dùng thời gian có nguồn/phương pháp được duyệt |

### Quy ước trạng thái

| Trạng thái | Ý nghĩa |
|---|---|
| PROPOSED | Đề xuất đang được ghi nhận |
| PENDING_APPROVAL | Đang chờ người có thẩm quyền phê duyệt |
| APPROVED | Đã được phê duyệt và có bằng chứng xác nhận |
| REJECTED | Đề xuất đã bị từ chối |
| NOT_PROVIDED | Chưa có đủ thông tin để xác định |

Hiện tại, các quyết định Q1-Q7 và P1-P6 đều chưa có bằng chứng phê duyệt chính thức trong bộ tài liệu được rà soát.

### Các quyết định Q1-Q7 – Đề xuất của TV4

#### Q1 – Chính sách lọc tuyến Strict

- **Vấn đề:** Có chấp nhận kịch bản Strict (loại các cạnh có access/motor_vehicle/hgv = no/private) làm chính sách mặc định cho tuyến xe container không?
- **Đề xuất:** Chấp nhận Strict làm chính sách lọc mặc định tạm thời để sàng lọc các cạnh có thẻ hạn chế. Chỉ đánh dấu VERIFIED khi có bằng chứng xác minh bổ sung.
- **Lý do:** Tìm được tuyến bằng thuật toán không đồng nghĩa với việc tuyến đó đã được xác minh phù hợp cho xe container.
- **Dữ liệu bị ảnh hưởng:** Dữ liệu mạng đường, thẻ hạn chế giao thông và kết quả định tuyến.
- **Chức năng bị ảnh hưởng:** F5 – Lập kế hoạch tuần; F6 – Hiển thị phương án phân bổ; F7 – So sánh phương án.
- **Người đề xuất:** TV4.
- **Người phê duyệt:** TV1.
- **Nguồn:** Bảng trả lời rà soát định tuyến, mục 10.1, Q1.

#### Q2 – Xử lý hai tuyến KCN004/KCN005 đến ICD001_GATE

- **Vấn đề:** Có sử dụng khoảng cách Strict của hai tuyến làm kết quả chính thức hay không?
- **Đề xuất:** Giữ hai tuyến ở trạng thái PENDING; lưu khoảng cách Strict làm dữ liệu tham khảo và chờ xác minh đường thay thế.
- **Kết quả thử nghiệm:**
  - KCN004 → ICD001_GATE: 30.899924 km.
  - KCN005 → ICD001_GATE: 35.839689 km.
  - Khoảng cách tăng lần lượt 18.290 m và 25.063 m sau khi lọc.
- **Lý do:** Các đoạn đường thay thế chưa được xác minh đầy đủ về tên đường, loại đường và quyền lưu thông của xe container.
- **Dữ liệu bị ảnh hưởng:** Baseline tuyến đường, routes.csv và khoảng cách định tuyến.
- **Chức năng bị ảnh hưởng:** F4 – Tính toán nhanh điểm hòa vốn; F5 – Lập kế hoạch tuần; F6 – Hiển thị phương án; UAT định tuyến.
- **Người đề xuất:** TV4.
- **Người phê duyệt:** TV1.
- **Nguồn:** Bảng trả lời rà soát định tuyến, mục 10.1, Q2.

#### Q3 – Xử lý điều kiện hgv:conditional

- **Vấn đề:** Xử lý điều kiện hạn chế hgv:conditional theo khung giờ và ngưỡng weight >= 15 như thế nào?
- **Đề xuất:** Đánh giá điều kiện theo giờ khởi hành và tải trọng của xe. Nếu thiếu dữ liệu đầu vào thì giữ trạng thái cần xác minh (PENDING).
- **Lý do:** Điều kiện hạn chế có thể chỉ áp dụng trong một số khung giờ hoặc khi xe vượt ngưỡng tải trọng. Không nên tự động bỏ qua hoặc đóng toàn bộ các cạnh trong mọi trường hợp.
- **Dữ liệu bị ảnh hưởng:** Giờ khởi hành, tải trọng phương tiện và thẻ hgv:conditional.
- **Chức năng bị ảnh hưởng:** F2 – Nhập lô hàng; F5 – Lập kế hoạch tuần; F6 – Cảnh báo rủi ro tuyến.
- **Người đề xuất:** TV4.
- **Người phê duyệt:** TV1.
- **Nguồn:** Bảng trả lời rà soát định tuyến, mục 10.1, Q3.

#### Q4 – Ngoại lệ access=no + motor_vehicle=yes

- **Vấn đề:** Có chấp nhận ngoại lệ access=no + motor_vehicle=yes (10 cạnh) là được phép cho xe container lưu thông không?
- **Đề xuất:** Không tự động xem ngoại lệ này là được phép cho xe container. Cần xác minh điều kiện lưu thông và loại phương tiện phù hợp.
- **Lý do:** Quyền lưu thông của phương tiện nói chung không đủ để kết luận xe container được phép đi qua.
- **Dữ liệu bị ảnh hưởng:** Các thẻ access và motor_vehicle trên mạng đường.
- **Chức năng bị ảnh hưởng:** F5 – Lập kế hoạch tuần; F6 – Cảnh báo rủi ro tuyến; bộ lọc định tuyến.
- **Người đề xuất:** TV4.
- **Người phê duyệt:** TV1.
- **Nguồn:** Bảng trả lời rà soát định tuyến, mục 10.1, Q4.

#### Q5 – Xử lý các thẻ destination/customers/permit/delivery

- **Vấn đề:** Các giá trị destination, customers, permit và delivery có được xem là cho phép xe container đi đến điểm đích hay không?
- **Đề xuất:** Chỉ chấp nhận khi mục đích chuyến đi và điều kiện tiếp cận phù hợp. Nếu chưa đủ thông tin thì giữ trạng thái PENDING.
- **Lý do:** Các thẻ này có thể thể hiện điều kiện tiếp cận theo điểm đến hoặc mục đích cụ thể, không mặc nhiên là quyền lưu thông chung.
- **Dữ liệu bị ảnh hưởng:** Thẻ destination, customers, permit và delivery của mạng đường.
- **Chức năng bị ảnh hưởng:** F5 – Lập kế hoạch tuần; F6 – Hiển thị tuyến và cảnh báo.
- **Người đề xuất:** TV4.
- **Người phê duyệt:** TV1.
- **Nguồn:** Bảng trả lời rà soát định tuyến, mục 10.1, Q5.

#### Q6 – Xác minh các điểm snap lớn hơn 80 m

- **Vấn đề:** Có cần xác minh cổng thực tế hoặc đường kết nối đối với các điểm snap lớn hơn 80 m trước khi sử dụng khoảng cách định tuyến không?
- **Đề xuất:** Ưu tiên xác minh ba điểm KCN002, KCN008 và PORT001_GATE. Ngưỡng 80 m là ngưỡng ưu tiên đề xuất, chưa phải tiêu chuẩn được phê duyệt.
- **Lý do:** Điểm snap cách xa vị trí dự kiến có thể khiến kết quả định tuyến không phản ánh chính xác vị trí cổng hoặc đường kết nối thực tế.
- **Dữ liệu bị ảnh hưởng:** Tọa độ điểm đầu/cuối, khoảng cách snap và dữ liệu tuyến.
- **Chức năng bị ảnh hưởng:** F5 – Lập kế hoạch tuần; F6 – Hiển thị tuyến và cảnh báo rủi ro.
- **Người đề xuất:** TV4.
- **Người phê duyệt:** TV1.
- **Nguồn:** Bảng trả lời rà soát định tuyến, mục 10.1, Q6.

#### Q7 – Khôi phục bằng chứng JSON của 16 tuyến

- **Vấn đề:** Khi thiếu 16 tệp JSON bằng chứng tuyến, nên khôi phục từ commit af1c6f0 hay sử dụng paths.json của thử nghiệm làm bằng chứng thay thế?
- **Đề xuất:** Ưu tiên khôi phục 16 tệp JSON gốc từ commit af1c6f0. Nếu không thể khôi phục, ghi nhận paths.json là bằng chứng thay thế có giới hạn.
- **Lý do:** Cần duy trì khả năng truy xuất và đối chiếu kết quả thử nghiệm với dữ liệu gốc.
- **Dữ liệu bị ảnh hưởng:** JSON bằng chứng tuyến, paths.json và dữ liệu baseline.
- **Chức năng bị ảnh hưởng:** F5 – Lập kế hoạch tuần; F7 – So sánh phương án; hoạt động kiểm thử và truy vết.
- **Người đề xuất:** TV4.
- **Người phê duyệt:** TV1.
- **Nguồn:** Bảng trả lời rà soát định tuyến, mục 10.1, Q7.

### Các chính sách P1-P6 – Chờ TV1 quyết định

#### P1 – Thứ tự ưu tiên các thẻ xác định quyền lưu thông

- **Vấn đề:** Xác định thứ tự ưu tiên khi có nhiều thẻ giao thông cùng tồn tại.
- **Nội dung đề xuất:** hgv → motor_vehicle → vehicle → access.
- **Lý do:** Cần có quy tắc thống nhất để xác định quyền lưu thông khi xử lý nhiều thẻ.
- **Dữ liệu bị ảnh hưởng:** Các thẻ hgv, motor_vehicle, vehicle và access.
- **Chức năng bị ảnh hưởng:** Bộ lọc và thuật toán định tuyến; F5, F6.
- **Người chịu trách nhiệm quyết định:** TV1.
- **Yêu cầu phê duyệt:** Có.
- **Nguồn:** Báo cáo rà soát định tuyến, mục 11, P1.

#### P2 – Xử lý thẻ có giá trị dạng danh sách

- **Vấn đề:** Cách xử lý thẻ giao thông có nhiều giá trị sau khi simplify.
- **Nội dung đề xuất:** Nếu có ít nhất một phần tử bị cấm thì loại toàn bộ cạnh.
- **Lý do:** Đây là cách xử lý thận trọng, tuy nhiên có khả năng loại bỏ nhiều cạnh hơn mức cần thiết.
- **Dữ liệu bị ảnh hưởng:** Các thẻ giao thông dạng danh sách.
- **Chức năng bị ảnh hưởng:** Bộ lọc mạng đường và định tuyến; F5, F6.
- **Người chịu trách nhiệm quyết định:** TV1.
- **Yêu cầu phê duyệt:** Có.
- **Nguồn:** Báo cáo rà soát định tuyến, mục 11, P2.

#### P3 – Dung sai phân loại kết quả định tuyến

- **Vấn đề:** Xác định dung sai khi phân loại CHANGED và UNCHANGED.
- **Nội dung đề xuất:** Sử dụng dung sai 0.000001 km.
- **Lý do:** Hỗ trợ phân loại kết quả và kiểm tra khả năng tái lập baseline.
- **Dữ liệu bị ảnh hưởng:** Khoảng cách tuyến và kết quả so sánh.
- **Chức năng bị ảnh hưởng:** F7 – So sánh phương án; kiểm thử định tuyến.
- **Người chịu trách nhiệm quyết định:** TV1.
- **Yêu cầu phê duyệt:** Có.
- **Nguồn:** Báo cáo rà soát định tuyến, mục 11, P3.

#### P4 – Trọng số Dijkstra và thời gian vận chuyển

- **Vấn đề:** Xác định cách sử dụng trọng số Dijkstra và xử lý thời gian vận chuyển.
- **Nội dung hiện có:** Thử nghiệm Dijkstra chỉ sử dụng length (m) làm trọng số; chưa có dữ liệu thời gian hoặc tốc độ. Trường duration_h trong routes.csv đang để trống.
- **Nội dung cần quyết định:** Chính sách tính toán hoặc ước lượng thời gian vận chuyển.
- **Lý do:** Không thể suy ra thời gian vận chuyển chỉ từ khoảng cách khi chưa có quy tắc hoặc dữ liệu tốc độ được xác nhận.
- **Dữ liệu bị ảnh hưởng:** length, duration_h và routes.csv.
- **Chức năng bị ảnh hưởng:** F5 – Lập kế hoạch tuần; F6 – Hiển thị kế hoạch và thời gian; UAT.
- **Người chịu trách nhiệm quyết định:** TV1.
- **Yêu cầu phê duyệt:** Có.
- **Nguồn:** Báo cáo rà soát định tuyến, mục 11, P4.

#### P5 – Thông số phương tiện giả định

- **Vấn đề:** Xác định thông số phương tiện sử dụng để đánh giá maxweight, maxheight và hgv:conditional weight>=15.
- **Nội dung cần quyết định:** Tổng trọng lượng và chiều cao của xe đầu kéo kết hợp container 20ft/40ft.
- **Lý do:** Cần có hồ sơ phương tiện được xác nhận để đánh giá các giới hạn giao thông.
- **Dữ liệu bị ảnh hưởng:** Tổng trọng lượng, chiều cao phương tiện, loại container và các thẻ hạn chế.
- **Chức năng bị ảnh hưởng:** F2 – Nhập lô hàng; F5 – Lập kế hoạch tuần; F6 – Cảnh báo rủi ro.
- **Người chịu trách nhiệm quyết định:** TV1.
- **Yêu cầu phê duyệt:** Có.
- **Nguồn:** Báo cáo rà soát định tuyến, mục 11, P5.

#### P6 – Quản lý phiên bản dữ liệu routes.csv

- **Vấn đề:** Cách cập nhật kết quả thử nghiệm vào dữ liệu chính thức.
- **Nội dung đề xuất:** Tạo phiên bản routes.csv mới có trường policy_id và giữ lại baseline để so sánh; không ghi đè dữ liệu gốc.
- **Lý do:** Bảo đảm khả năng truy vết, đối chiếu và khôi phục dữ liệu.
- **Dữ liệu bị ảnh hưởng:** routes.csv, baseline và policy_id.
- **Chức năng bị ảnh hưởng:** F5 – Lập kế hoạch tuần; F7 – So sánh phương án; quản lý dữ liệu.
- **Người chịu trách nhiệm quyết định:** TV1.
- **Yêu cầu phê duyệt:** Có.
- **Nguồn:** Báo cáo rà soát định tuyến, mục 11, P6.

### Tổng hợp trạng thái quyết định

| Nhóm | Số lượng | Người chịu trách nhiệm | Trạng thái hiện tại |
|---|---:|---|---|
| Q1-Q7 | 7 | TV4 đề xuất, TV1 phê duyệt | PENDING_APPROVAL |
| P1-P6 | 6 | TV1 quyết định | PENDING_APPROVAL |
| Tổng cộng | 13 | TV4/TV1 | Chưa có quyết định được xác nhận |

Không ghi nhận trạng thái APPROVED khi chưa có bằng chứng phê duyệt.

### Điều kiện thực hiện sau khi có quyết định

| Nhóm quyết định | Điều kiện thực hiện sau phê duyệt | Tài liệu cần cập nhật |
|---|---|---|
| Q1 | Chốt chính sách lọc Strict và điều kiện đánh dấu VERIFIED | Quy tắc nghiệp vụ định tuyến, SRS, UAT |
| Q2 | Xác minh hai tuyến KCN004/KCN005 và cập nhật trạng thái phù hợp | Quy tắc định tuyến, từ điển dữ liệu, UAT |
| Q3 | Xác định dữ liệu giờ khởi hành và tải trọng cần thiết | SRS, từ điển dữ liệu, Use Case, UAT |
| Q4 | Chốt cách xử lý ngoại lệ access=no + motor_vehicle=yes | Quy tắc định tuyến, SRS, UAT |
| Q5 | Chốt điều kiện xử lý destination/customers/permit/delivery | Quy tắc định tuyến, từ điển dữ liệu, UAT |
| Q6 | Xác định quy trình xác minh điểm snap lớn hơn ngưỡng được duyệt | Quy tắc định tuyến, tiêu chí nghiệm thu UI, UAT |
| Q7 | Khôi phục hoặc xác định giới hạn của bộ bằng chứng tuyến | Tài liệu baseline, báo cáo rà soát, RTM |
| P1-P2 | Cập nhật quy tắc đọc và xử lý thẻ giao thông | Quy tắc định tuyến, SRS, UAT |
| P3 | Áp dụng dung sai đã được duyệt trong so sánh kết quả | Đặc tả kỹ thuật, UAT |
| P4 | Chốt cách xử lý thời gian vận chuyển | Từ điển dữ liệu, SRS, UI Acceptance, UAT |
| P5 | Chốt hồ sơ phương tiện và các giới hạn liên quan | Từ điển dữ liệu, SRS, UAT |
| P6 | Quản lý phiên bản dữ liệu và policy_id | Tài liệu dữ liệu, quy trình kiểm thử và bàn giao |

### Liên kết với danh sách câu hỏi và rủi ro

Các nội dung chưa được phê duyệt cần tiếp tục được theo dõi trong tài liệu:

[open-questions-and-risks.md](#risks)

Các vấn đề cần đặc biệt lưu ý:
- Không đánh dấu tuyến đường VERIFIED khi chưa có bằng chứng xác minh.
- Không sử dụng duration_h khi dữ liệu vẫn đang để trống.
- Không tự suy đoán tải trọng hoặc chiều cao phương tiện.
- Không ghi đè baseline khi chưa có chính sách quản lý phiên bản được phê duyệt.
- Không tự chuyển các đề xuất Q1-Q7 hoặc P1-P6 thành quyết định chính thức.

### Nguồn tham chiếu

1. BA.docx – Phân công nhiệm vụ và yêu cầu bàn giao TV4.
2. Bảng trả lời rà soát định tuyến – Các đề xuất Q1-Q7 và chính sách P1-P6.
3. Red_River_BargeLink_Bao_cao_ban_giao_TV4.docx – Bối cảnh và kết quả bàn giao trước đó.
4. TV4_Road_Routing_Review.docx – Báo cáo rà soát kỹ thuật định tuyến.

---

Người phụ trách tài liệu: TV4 - BA/QA

Trạng thái: DRAFT - Chờ rà soát

Nhánh thực hiện: tv4/ba-srs-uat

<a id="ui"></a>

## Phụ lục E. Tiêu chí giao diện

Tám nhóm màn hình dưới đây là ánh xạ nghiệp vụ dự kiến; không tuyên bố đã dựng đủ workflow. F4 hiển thị chi phí/ngưỡng có đơn vị và điều kiện áp dụng; F5 không yêu cầu người dùng đạt ngưỡng số lượng trước khi giải. Cảnh báo rủi ro/thiếu dữ liệu giữ nguyên.

### UI-01. Màn hình quản lý danh mục

**Mục đích:** Hỗ trợ người dùng quản lý dữ liệu danh mục phục vụ lập kế hoạch.

**Thông tin dự kiến:**
- Danh sách danh mục KCN, ICD và điểm phục vụ.
- Thông tin điểm xuất phát và điểm đến.
- Các thuộc tính danh mục theo dữ liệu nguồn được cung cấp.

**Acceptance Criteria:**
- AC-01.1: Người dùng có thể xem danh sách danh mục hiện có.
- AC-01.2: Hệ thống hiển thị thông tin nhận diện của từng bản ghi.
- AC-01.3: Hệ thống kiểm tra các trường bắt buộc trước khi lưu.
- AC-01.4: Hệ thống thông báo khi dữ liệu nhập không hợp lệ.
- AC-01.5: Không cho phép lưu bản ghi thiếu thông tin bắt buộc.


### UI-02. Màn hình nhập và quản lý lô hàng

**Mục đích:** Tiếp nhận thông tin lô hàng phục vụ lập kế hoạch phân bổ container theo tuần.

**Thông tin dự kiến:**
- Thông tin lô hàng.
- Loại container 20 ft và 40 ft.
- Điểm xuất phát và điểm đến.
- Thông tin thời gian và các thuộc tính nghiệp vụ theo mẫu dữ liệu.

**Acceptance Criteria:**
- AC-02.1: Người dùng có thể nhập thông tin lô hàng.
- AC-02.2: Hệ thống kiểm tra các trường bắt buộc.
- AC-02.3: Hệ thống kiểm tra dữ liệu container thuộc loại được hỗ trợ.
- AC-02.4: Hệ thống thông báo lỗi khi dữ liệu không hợp lệ.
- AC-02.5: Người dùng có thể xem lại thông tin trước khi xác nhận.
- AC-02.6: Nếu hỗ trợ nhập Excel, hệ thống phải thông báo kết quả tiếp nhận và các dòng dữ liệu lỗi.


### UI-03. Màn hình tải lên và xác nhận phiếu EIR

**Mục đích:** Hỗ trợ số hóa thông tin phiếu EIR bằng OCR và cho phép người dùng kiểm tra kết quả.

**Thông tin dự kiến:**
- Tệp phiếu EIR được tải lên.
- Kết quả nhận dạng OCR.
- Thông tin người dùng kiểm tra, chỉnh sửa và xác nhận.

**Acceptance Criteria:**
- AC-03.1: Người dùng có thể tải lên tệp EIR theo định dạng hệ thống hỗ trợ.
- AC-03.2: Hệ thống thông báo trạng thái xử lý tệp.
- AC-03.3: Hệ thống hiển thị kết quả OCR để người dùng kiểm tra.
- AC-03.4: Người dùng có thể chỉnh sửa thông tin OCR trước khi xác nhận.
- AC-03.5: Hệ thống không tự động coi kết quả OCR là dữ liệu đã được xác nhận.
- AC-03.6: Hệ thống thông báo khi không thể xử lý tệp hoặc thiếu thông tin cần thiết.


### UI-04. Màn hình tính điểm hòa vốn nhanh

**Mục đích:** Hỗ trợ người điều phối xem xét điểm hòa vốn giữa các phương án vận tải.

**Thông tin dự kiến:**
- Các thông số chi phí đầu vào.
- Kết quả tính toán điểm hòa vốn.
- Trạng thái dữ liệu đầu vào.

**Acceptance Criteria:**
- AC-04.1: Người dùng có thể nhập các thông số cần thiết theo công thức đã được nhóm phê duyệt.
- AC-04.2: Hệ thống kiểm tra dữ liệu đầu vào trước khi tính toán.
- AC-04.3: Hệ thống thông báo nếu thiếu dữ liệu hoặc dữ liệu không hợp lệ.
- AC-04.4: Hệ thống chỉ hiển thị kết quả khi đủ dữ liệu đầu vào.
- AC-04.5: Kết quả nêu đơn vị container/TEU, loại container và điều kiện một/nhiều chuyến; không thay bằng ngưỡng 20 container chung hoặc suy mọi n≥n_min đều có lợi.


### UI-05. Màn hình lập kế hoạch phân bổ container

**Mục đích:** Hỗ trợ lập kế hoạch phân bổ container giữa vận tải đường bộ và đường thủy theo tuần.

**Thông tin dự kiến:**
- Danh sách lô hàng cần phân bổ.
- Thời gian lập kế hoạch.
- Các phương án mục tiêu tối ưu.
- Dữ liệu năng lực và điều kiện vận tải.

**Acceptance Criteria:**
- AC-05.1: Người dùng có thể chọn phạm vi lô hàng cần lập kế hoạch.
- AC-05.2: Kiểm input, lịch và cut-off trước giải; không bắt buộc đạt n* hoặc chạy F4 trước khi chạy F5.
- AC-05.3: Hệ thống thông báo nếu dữ liệu không đầy đủ.
- AC-05.4: Hệ thống thể hiện trạng thái xử lý lập kế hoạch.
- AC-05.5: Nếu không tìm được phương án khả thi, hệ thống phải thông báo rõ tình trạng và không hiển thị phương án đó như kết quả thành công.
- AC-05.6: Kết quả nêu mode và cap thực áp dụng; không diễn giải mọi chuyến được chọn đều tiết kiệm riêng chuyến so với ROAD khi đang chạy balanced/green hoặc có khóa.


### UI-06. Màn hình hiển thị kết quả phân bổ

**Mục đích:** Giúp người điều phối xem kết quả phân bổ container và thông tin tuyến vận tải.

**Thông tin dự kiến:**
- Kết quả phân bổ theo lô hàng.
- Phương thức vận tải.
- Thông tin tuyến đường.
- Thông tin lịch hoặc Gantt sà lan nếu có dữ liệu.
- Cảnh báo rủi ro liên quan.

**Acceptance Criteria:**
- AC-06.1: Hệ thống hiển thị kết quả phân bổ theo từng lô hàng.
- AC-06.2: Người dùng có thể phân biệt phương án đường bộ và phương án kết hợp sà lan.
- AC-06.3: Hệ thống hiển thị thông tin tuyến dựa trên dữ liệu tuyến hiện có.
- AC-06.4: Tuyến chưa được xác minh phải được thể hiện trạng thái phù hợp, không mặc định là VERIFIED.
- AC-06.5: Nếu thiếu dữ liệu thời gian vận chuyển, hệ thống không tự suy diễn thời gian.
- AC-06.6: Cảnh báo rủi ro phải có nội dung đủ rõ để người dùng nhận biết.


### UI-07. Màn hình so sánh phương án vận tải

**Mục đích:** Hỗ trợ so sánh phương án đề xuất với phương án vận tải tham chiếu.

**Thông tin dự kiến:**
- Phương án đề xuất.
- Phương án toàn bộ bằng xe tải.
- Phương án theo kinh nghiệm hoặc baseline.
- Các chỉ tiêu so sánh có dữ liệu.

**Acceptance Criteria:**
- AC-07.1: Hệ thống hiển thị các phương án cần so sánh.
- AC-07.2: Các chỉ tiêu so sánh phải có tên và đơn vị rõ ràng.
- AC-07.3: Chỉ tiêu không có dữ liệu phải hiển thị trạng thái chưa có dữ liệu.
- AC-07.4: Người dùng có thể nhận biết phương án nào là phương án đề xuất và phương án nào là baseline.
- AC-07.5: Không sử dụng dữ liệu giả định để khẳng định hiệu quả thực tế.


### UI-08. Màn hình quản lý kế hoạch và phân tích mở rộng

**Mục đích:** Tổng hợp các chức năng quản lý kế hoạch và các chức năng mở rộng P1.

**Phạm vi dự kiến:**
- Khóa lô hàng và chạy tối ưu lại (F8).
- Phân bổ chi phí sà lan theo TEU (F9).
- Thống kê thời gian vận chuyển từ EIR (F10).
- Dashboard CO₂e (F11).
- What-if analysis (F12).
- Xuất Excel/PDF (F13).

**Acceptance Criteria:**
- AC-08.1: Nếu chức năng khóa lô được triển khai, hệ thống phải thể hiện rõ lô hàng đã khóa và lô hàng có thể thay đổi.
- AC-08.2: Chức năng tối ưu lại không được làm thay đổi các lô đã khóa nếu quy tắc khóa được phê duyệt.
- AC-08.3: Phân bổ chi phí theo TEU chỉ được hiển thị khi có công thức và dữ liệu chi phí được xác nhận.
- AC-08.4: Thống kê thời gian vận chuyển chỉ được hiển thị khi có dữ liệu thời gian hợp lệ.
- AC-08.5: Dashboard CO₂e phải thể hiện rõ cơ sở tính toán và đơn vị.
- AC-08.6: What-if phải phân biệt dữ liệu đầu vào thay đổi và kết quả mô phỏng.
- AC-08.7: Chức năng xuất Excel/PDF phải tạo tệp tương ứng với dữ liệu được phép xuất.
- AC-08.8: Nếu chức năng chưa được triển khai hoặc chưa đủ dữ liệu, giao diện phải thể hiện trạng thái phù hợp thay vì hiển thị kết quả giả định.


---

### Thông báo và xử lý lỗi

| Mã | Trường hợp | Hành vi mong đợi |
|---|---|---|
| ERR-01 | Thiếu trường bắt buộc | Thông báo trường cần bổ sung |
| ERR-02 | Dữ liệu sai định dạng | Thông báo định dạng hợp lệ |
| ERR-03 | Tệp tải lên không hợp lệ | Thông báo lỗi tệp |
| ERR-04 | Thiếu dữ liệu đầu vào | Không thực hiện tính toán hoặc lập kế hoạch |
| ERR-05 | Không có phương án khả thi | Hiển thị trạng thái không khả thi |
| ERR-06 | Dữ liệu tuyến chưa xác minh | Hiển thị cảnh báo trạng thái tuyến |
| ERR-07 | Chức năng chưa sẵn sàng | Hiển thị trạng thái chưa khả dụng |

### Trạng thái nghiệm thu

| Trạng thái | Ý nghĩa |
|---|---|
| NOT_TESTED | Chưa thực hiện kiểm tra |
| PASS | Đáp ứng tiêu chí và có bằng chứng |
| FAIL | Không đáp ứng tiêu chí |
| BLOCKED | Không thể kiểm tra do thiếu điều kiện |
| PENDING_APPROVAL | Chờ phê duyệt nghiệp vụ |
| NOT_PROVIDED | Chưa có thông tin hoặc dữ liệu nguồn |

Lưu ý: Việc mô tả Acceptance Criteria không đồng nghĩa chức năng đã được triển khai hoặc nghiệm thu thành công.

### Các nội dung giao diện cần xác nhận

| Mã | Nội dung | Trạng thái |
|---|---|---|
| UIQ-01 | Wireframe chính thức của 8 màn hình | NOT_PROVIDED |
| UIQ-02 | Danh sách trường dữ liệu chi tiết từng màn hình | PENDING_APPROVAL |
| UIQ-03 | Quy tắc validation và định dạng dữ liệu | PENDING_APPROVAL |
| UIQ-04 | Đơn vị, mapping và cách hiển thị hòa vốn theo core F4, không dùng ngưỡng cố định | PENDING_APPROVAL (UI/contract) |
| UIQ-05 | Các ràng buộc lập kế hoạch R1–R7 | PENDING_APPROVAL |
| UIQ-06 | Đã có lịch/thời gian nghiên cứu; cần dữ liệu vận hành xác minh | PENDING_APPROVAL; NEEDS_CONFIRMATION |
| UIQ-07 | F9 chia phí chưa chốt; F5 cộng CO₂e cả lô đã có, applicability còn chờ duyệt | TBD_CONTRACT; PENDING_APPROVAL |
| UIQ-08 | UI phân quyền theo ma trận 3 role mục 6.14 (OWNER_APPROVED 16/12/2026); code RBAC v2 còn 7 role kỹ thuật | IMPLEMENTED_MVP (v2); IMPLEMENTATION_PENDING (3 role) |

<a id="uat"></a>

## Phụ lục F. UAT

Bảo toàn 23 test case nguồn và trạng thái từ CSV gốc. TC023 là kiểm tra phạm vi F15, không thực hiện tích hợp ePort; NOT_RUN là trạng thái bản ghi nguồn, không phải một UAT bắt buộc cho MVP. TC022 giữ làm ca tổng quát F14; chi tiết kiểm theo code hiện hành tại TC038–TC052, không chờ approval để ghi đặc tả test. Bổ sung TC024–TC037 làm overlay kiểm thử cho [F3 MVP baseline TV5](f3-mvp-contract-v1.md); cả 14 ca đều `NOT_RUN`, chưa có actual result/evidence. Không tuyên bố UAT PASS. Tiền điều kiện và kết quả mong đợi tổng quát còn cần TV4 tách ca dữ liệu trước khi nghiệm thu.

| test_case_id | requirement_id | test_scenario | preconditions | test_steps | expected_result | priority | test_data_type | execution_status | actual_result | evidence | notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| TC001 | F1 | Kiểm tra quản lý danh mục logistics | Người dùng có quyền truy cập chức năng danh mục | Mở danh mục; xem danh sách; thử thêm hoặc chỉnh sửa dữ liệu theo quyền được cấp | Hệ thống hiển thị danh mục và phản hồi đúng thao tác được hỗ trợ | P0 | SYNTHETIC | NOT_RUN | — | — | Cần đối chiếu quyền và chức năng thực tế |
| TC002 | F2 | Kiểm tra nhập thông tin lô hàng hợp lệ | Người dùng mở được chức năng nhập lô hàng | Nhập thông tin lô hàng với dữ liệu mẫu; lưu thông tin | Hệ thống tiếp nhận dữ liệu hợp lệ và hiển thị thông tin đã nhập | P0 | SYNTHETIC | NOT_RUN | — | — | — |
| TC003 | F2 | Kiểm tra dữ liệu lô hàng thiếu trường bắt buộc | Người dùng mở được chức năng nhập lô hàng | Bỏ trống một trường bắt buộc; thực hiện lưu | Hệ thống thông báo trường thiếu và không chấp nhận dữ liệu không hợp lệ | P0 | SYNTHETIC | NOT_RUN | — | — | Danh sách trường bắt buộc cần đối chiếu contract |
| TC004 | F2 | Kiểm tra nhập lô hàng bằng Excel | Có file Excel mẫu đúng định dạng | Tải file Excel mẫu; điền dữ liệu giả lập; tải file lên hệ thống | Hệ thống tiếp nhận hoặc thông báo lỗi rõ ràng nếu file không đúng định dạng | P0 | SYNTHETIC | NOT_RUN | — | — | Chưa xác nhận cấu trúc file và contract import |
| TC005 | F3 | Kiểm tra tải phiếu EIR lên hệ thống | Chức năng tải EIR sẵn sàng | Chọn một ảnh phiếu EIR mẫu; tải lên | Hệ thống tiếp nhận tệp hoặc thông báo lỗi nếu định dạng không được hỗ trợ | P0 | SYNTHETIC | NOT_RUN | — | — | — |
| TC006 | F3 | Kiểm tra kết quả OCR phiếu EIR | OCR và dữ liệu ảnh mẫu sẵn sàng | Tải ảnh EIR mẫu; yêu cầu trích xuất thông tin | Hệ thống hiển thị các trường thông tin được trích xuất để người dùng kiểm tra | P0 | SYNTHETIC | NOT_RUN | — | — | Không mặc định kết quả OCR chính xác |
| TC007 | F3 | Kiểm tra chỉnh sửa và xác nhận thông tin OCR | Có kết quả OCR để kiểm tra | Thay đổi một trường thông tin; xác nhận dữ liệu | Hệ thống ghi nhận thông tin sau khi người dùng xác nhận | P0 | SYNTHETIC | NOT_RUN | — | — | — |
| TC008 | F4 | Kiểm tra tính toán điểm hòa vốn | Dữ liệu chi phí và tham số đầu vào đã được xác nhận | Nhập dữ liệu đầu vào; thực hiện tính toán | Hệ thống trả kết quả theo công thức và quy tắc đã được phê duyệt | P0 | SYNTHETIC | NOT_RUN | — | — | Kiểm hòa vốn theo chi phí, đơn vị và số chuyến; contract/mapping/UAT chờ xác nhận |
| TC009 | F4 | Kiểm tra đầu vào không hợp lệ khi tính điểm hòa vốn | Chức năng tính toán sẵn sàng | Nhập dữ liệu thiếu hoặc không hợp lệ; thực hiện tính toán | Hệ thống thông báo dữ liệu cần bổ sung hoặc chỉnh sửa | P0 | SYNTHETIC | NOT_RUN | — | — | — |
| TC010 | F5 | Kiểm tra lập kế hoạch phân bổ container | Dữ liệu lô hàng và các nguồn lực cần thiết đã sẵn sàng | Chọn kỳ lập kế hoạch; nhập hoặc chọn dữ liệu; yêu cầu lập kế hoạch | Hệ thống trả kết quả lập kế hoạch hoặc thông báo không thể lập kế hoạch | P0 | SYNTHETIC | NOT_RUN | — | — | Không tự giả định thuật toán hoặc công thức tối ưu |
| TC011 | F5 | Kiểm tra trường hợp không thể lập kế hoạch | Dữ liệu thử nghiệm có điều kiện không đáp ứng | Thực hiện lập kế hoạch với dữ liệu không khả thi | Hệ thống thông báo trạng thái không khả thi và không hiển thị kết quả như phương án hợp lệ | P0 | SYNTHETIC | NOT_RUN | — | — | — |
| TC012 | F6 | Kiểm tra hiển thị kết quả phân bổ | Có kết quả lập kế hoạch mẫu | Mở màn hình kết quả phân bổ; kiểm tra bảng và thông tin tuyến | Thông tin phân bổ được hiển thị nhất quán với kết quả đầu vào | P0 | SYNTHETIC | NOT_RUN | — | — | — |
| TC013 | F6 | Kiểm tra cảnh báo rủi ro tuyến đường | Có dữ liệu tuyến đường và quy tắc cảnh báo được xác nhận | Mở kết quả tuyến; kiểm tra các cảnh báo liên quan | Hệ thống hiển thị cảnh báo theo dữ liệu và quy tắc đã được xác nhận | P0 | SYNTHETIC | NOT_RUN | — | — | Không coi tuyến PENDING là tuyến VERIFIED |
| TC014 | F7 | Kiểm tra so sánh phương án vận tải | Có dữ liệu của các phương án so sánh | Chọn phương án đường bộ và phương án kết hợp sà lan; yêu cầu so sánh | Hệ thống hiển thị các chỉ tiêu so sánh có dữ liệu nguồn | P0 | SYNTHETIC | NOT_RUN | — | — | Không tự tạo số liệu chi phí hoặc thời gian |
| TC015 | F7 | Kiểm tra dữ liệu thiếu khi so sánh phương án | Có phương án thiếu một hoặc nhiều chỉ tiêu | Thực hiện so sánh với dữ liệu thiếu | Hệ thống chỉ rõ chỉ tiêu thiếu hoặc trạng thái chưa đủ dữ liệu | P0 | SYNTHETIC | NOT_RUN | — | — | — |
| TC016 | F8 | Kiểm tra khóa lô hàng và chạy tối ưu lại | Chức năng F8 đã được triển khai và có dữ liệu thử nghiệm | Chọn lô hàng; thực hiện khóa; yêu cầu chạy lại kế hoạch | Hệ thống xử lý theo quy tắc khóa lô đã được phê duyệt | P1 | SYNTHETIC | NOT_RUN | — | — | Chức năng P1; chưa mặc định đã triển khai |
| TC017 | F9 | Kiểm tra phân bổ chi phí sà lan theo TEU | Có dữ liệu chi phí và quy tắc phân bổ đã được xác nhận | Nhập dữ liệu thử nghiệm; yêu cầu phân bổ chi phí | Hệ thống phân bổ theo quy tắc được phê duyệt | P1 | SYNTHETIC | NOT_RUN | — | — | Cần xác nhận công thức phân bổ |
| TC018 | F10 | Kiểm tra thống kê thời gian vận chuyển từ EIR | Có dữ liệu EIR và trường thời gian hợp lệ | Chọn tập dữ liệu EIR; mở chức năng thống kê | Hệ thống hiển thị thống kê dựa trên dữ liệu thời gian có sẵn | P1 | SYNTHETIC | NOT_RUN | — | — | Không tự suy ra duration_h khi chưa có nguồn |
| TC019 | F11 | Kiểm tra hiển thị chỉ số phát thải CO2e | Có hệ số phát thải và phương pháp tính được xác nhận | Mở dashboard; kiểm tra chỉ số CO2e | Hệ thống hiển thị kết quả theo nguồn dữ liệu và phương pháp đã được phê duyệt | P1 | SYNTHETIC | NOT_RUN | — | — | Chưa tự đặt hệ số phát thải |
| TC020 | F12 | Kiểm tra chức năng What-if | Chức năng What-if đã sẵn sàng và có dữ liệu mẫu | Thay đổi một tham số kịch bản; yêu cầu tính toán lại | Hệ thống hiển thị kết quả kịch bản và phân biệt với phương án hiện tại | P1 | SYNTHETIC | NOT_RUN | — | — | Chờ xác nhận tham số và quy tắc |
| TC021 | F13 | Kiểm tra xuất báo cáo Excel hoặc PDF | Có dữ liệu kết quả được phép xuất | Chọn chức năng xuất; chọn định dạng được hỗ trợ | Hệ thống tạo tệp xuất và nội dung khớp với dữ liệu được hiển thị | P1 | SYNTHETIC | NOT_RUN | — | — | — |
| TC022 | FR-F14-01 | Kiểm tra tổng quát session/RBAC | Tài khoản synthetic và build/gate xác định | Đối chiếu ma trận và chạy TC038–TC052 | Quyền thực thi khớp registry; không coi implementer decision là owner approval | MVP_F14 | SYNTHETIC | NOT_RUN | — | — | Không có UAT mới được chạy |
| TC023 | F15 | Kiểm tra tích hợp trực tiếp ePort | Không thuộc phạm vi hiện tại | Đối chiếu phạm vi dự án và danh sách chức năng | Ghi nhận F15 ngoài phạm vi; không đánh giá là lỗi UAT của MVP | OUT_OF_SCOPE | SYNTHETIC | NOT_RUN | — | — | Không thực hiện kiểm thử tích hợp |

### F3 MVP baseline cases — TV5 overlay

Các case dưới đây kiểm tra hành vi đích theo contract TV5, không chứng minh tính năng đã triển khai. Workflow local đã có implementation confirm/reject và guard; chỉ chạy các case trong môi trường cô lập đáp ứng contract, không gửi token operator sang browser.

| test_case_id | requirement_id | test_scenario | preconditions | test_steps | expected_result | priority | test_data_type | execution_status | actual_result | evidence | notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| TC024 | FR-F3-01 | Tải EIR hợp lệ trong local demo | Backend/OCR local test được bật bằng cấu hình cô lập; synthetic PDF/JPEG/PNG hợp lệ | Upload một file | File được kiểm tra, OCR trả kết quả; khi persistence path được dùng, đúng một `PhieuEir.id` đại diện file | P0 | SYNTHETIC | NOT_RUN | — | — | Route hiện tại disabled by default và extraction chưa tự persist |
| TC025 | FR-F3-01 | Từ chối file sai loại hoặc vượt giới hạn | Local upload boundary sẵn sàng; synthetic invalid/oversized files | Gửi file sai signature/type và file vượt giới hạn | Backend từ chối với lỗi phù hợp, không gọi OCR hoặc tạo EIR record | P0 | SYNTHETIC | NOT_RUN | — | — | Dùng giới hạn FR-F3-01 hiện có; không dùng tài liệu thật |
| TC026 | FR-F3-02 | Giữ nguyên provenance OCR nhiều trang | Synthetic EIR có nhiều trang | Upload/extract và đọc kết quả | Tất cả page records, page number, fields, confidence, lỗi, suggestions và review metadata được giữ đúng thứ tự | P0 | SYNTHETIC | NOT_RUN | — | — | Một document; không tách file thành documents theo trang |
| TC027 | FR-F3-05, FR-F3-06 | Sửa candidate không ghi đè OCR gốc | Pending document có OCR evidence | Sửa một field trong candidate, không áp suggestion tự động | Candidate đổi theo thao tác tường minh; OCR evidence giữ nguyên | P0 | SYNTHETIC | NOT_RUN | — | — | Review revision khác OCR attempt |
| TC028 | FR-F3-04, FR-F3-06 | Validation hợp lệ trả metadata nhưng chưa confirm | Tất cả page records có candidate hợp lệ và event time được người dùng rà theo contract | Revalidate candidate | Lỗi, suggestions, review flags và `can_confirm` được trả; status vẫn `pending` trước thao tác confirm riêng | P0 | SYNTHETIC | NOT_RUN | — | — | `can_confirm=true` không tự xác nhận |
| TC029 | FR-F3-04, FR-F3-06 | Blocking error ngăn confirm | Candidate có blocking validation error hoặc record trả `can_confirm=false` | Gửi yêu cầu confirm | Backend từ chối; không page nào/document nào chuyển confirmed; không ghi confirmed fields một phần | P0 | SYNTHETIC | NOT_RUN | — | — | Bao gồm sai ISO 6346 và lỗi chặn contract |
| TC030 | FR-F3-06 | Xác nhận document hợp lệ | Pending document; mọi page record hợp lệ; expected attempt/revision hiện hành | Gửi confirm tường minh | Một transaction xác nhận toàn document, giữ riêng original OCR và confirmed fields, tạo audit event | P0 | SYNTHETIC | NOT_RUN | — | — | Chỉ sau khi F3.6B implementation tồn tại |
| TC031 | FR-F3-06 | Multi-page confirmation là all-or-nothing | Pending document nhiều trang, một page có lỗi/ambiguity trong vòng thử đầu | Gửi confirm; sau đó sửa candidate và thử lại với snapshot hiện hành | Lần đầu không xác nhận trang nào; chỉ lần sau khi mọi required page hợp lệ mới confirm toàn document | P0 | SYNTHETIC | NOT_RUN | — | — | Không partial page confirmation; ambiguity nhiều container chặn |
| TC032 | FR-F3-06 | Từ chối cần reason hợp lệ | Pending document; reason rỗng, whitespace-only, vượt giới hạn đã chốt và reason hợp lệ | Gửi các lệnh reject tương ứng | Reason không hợp lệ bị từ chối; reason hợp lệ tạo trạng thái `rejected` và audit event; original OCR không đổi | P0 | SYNTHETIC | NOT_RUN | — | — | Giới hạn cụ thể phải được chốt trong API contract trước khi chạy case |
| TC033 | FR-F3-06 | Stale attempt/revision bị conflict | Review snapshot cũ; có attempt hoặc review revision mới hơn | Gửi confirm/reject bằng expected attempt/revision cũ | Trả conflict; không đổi trạng thái, confirmed fields hoặc audit decision result | P0 | SYNTHETIC | NOT_RUN | — | — | Không tự retry mutation |
| TC034 | FR-F3-09 | Hai upload tường minh cùng SHA-256 | Synthetic file bytes giống nhau; hai thao tác upload riêng | Upload mỗi lần như một thao tác tường minh | Hai document UUID riêng; không deduplicate hoặc sửa document thứ nhất | P0 | SYNTHETIC | NOT_RUN | — | — | Không khẳng định exactly-once semantics cho request retry |
| TC035 | FR-F3-02, FR-F3-06, FR-F3-09 | OCR evidence bất biến sau review | Pending OCR document có nhiều page records | Validate candidate, rồi confirm hoặc reject ở môi trường test | Original OCR JSONB/attempt giữ nguyên; review, validation, confirmed fields và audit nằm riêng | P0 | SYNTHETIC | NOT_RUN | — | — | Local workflow/audit/revision phải được cấu hình cô lập; chưa chạy UAT |
| TC036 | FR-F3-01, FR-F3-06 | Từ chối mutation ngoài boundary local | Backend chạy cấu hình mặc định hoặc local guard không nhận token hợp lệ | Thử upload; thử confirm/reject không có route/token hợp lệ | Upload bị disabled/unauthorized; không public unauthenticated mutation API; không tạo EIR mutation | P0 | SYNTHETIC | NOT_RUN | — | — | Dev token không phải user identity hoặc authorization |
| TC037 | FR-F3-06, BR-05 | Chỉ confirmed data được dùng downstream | Bộ dữ liệu test có confirmed, pending và rejected EIR | Chạy consumer F10/downstream khi chức năng đó được triển khai | Chỉ confirmed EIR được sử dụng; pending/rejected bị loại; không sửa Shipment/Planning tự động | P0 | SYNTHETIC | NOT_RUN | — | — | F10 chưa phải scope của test Backend này |

### F14/session và pipeline hiện hành — TC038–TC052

Tất cả ca dưới đây là đặc tả nghiệm thu, **NOT_RUN**. Actual result/evidence chưa có; test kỹ thuật được dẫn ở mục 10 không được dùng tự điền PASS. Cần TV4/người nghiệm thu ghi build, tester, thời điểm, dữ liệu và gate. Không dùng DB shared/accepted để chạy mutation test.

| TC | FR liên quan | Mục tiêu | Tiền điều kiện | Thao tác | Kết quả mong đợi | UC | Trạng thái | Actual/evidence |
|---|---|---|---|---|---|---|---|---|
| TC038 | FR-F14-01 | Đăng nhập hợp lệ và khôi phục phiên | AUTH bật; user synthetic active | Login đúng; reload; GET session/me | 200, đúng roles/permissions server; cookie HttpOnly; không lưu credential trong browser storage | UC-F14-01 | NOT_RUN | — |
| TC039 | FR-F14-01 | Sai thông tin đăng nhập | User test; chưa có phiên hợp lệ | Login sai mật khẩu/username; thử lặp theo policy | 401 không lộ user tồn tại; không cấp phiên; throttling theo cấu hình | UC-F14-01 | NOT_RUN | — |
| TC040 | FR-F14-01 | Thiếu phiên hoặc thiếu quyền | Research gate bật; VIEWER và anonymous | POST F4/TLC/F5 trực tiếp và kiểm controls | Anonymous 401; VIEWER 403; không gọi solver/ghi plan; không chỉ dựa nút disabled | UC-F14-01; UC-04; UC-05 | NOT_RUN | — |
| TC041 | FR-F14-01; FR-F5-01; FR-F5-08; FR-F5-10 | PLANNER tạo kế hoạch | DB test có scenario ADMITTED; Backend/Python research gate bật; CSRF hợp lệ | Chọn lô/mode; POST plan; GET detail/allocations; replay cùng key | Solver/validator thật; persist đúng tập lô/hash; replay cùng ID không thêm plan; giữ nhãn synthetic | UC-05; UC-F14-01 | NOT_RUN | — |
| TC042 | FR-F14-01; FR-F3-01; FR-F3-06; FR-F3-09 | PLANNER A tải và validate EIR | Session gate bật; text-PDF synthetic; OCR sẵn sàng | Upload; đọc pending; gọi validate với snapshot hiện hành; A thử confirm phiếu của chính mình | Upload/validate được phép; A confirm phiếu mình tải → 403 EIR_SELF_REVIEW_DENIED; giữ OCR gốc, không có review audit giả | UC-03; UC-F14-01 | NOT_RUN | — |
| TC043 | FR-F14-01; FR-F3-01; FR-F3-06; FR-F3-09 | PLANNER B xác nhận hồ sơ người khác | Pending do PLANNER A tạo; PLANNER B; snapshot hợp lệ | B đọc, sửa/validate, xác nhận thời điểm và confirm; kiểm DB | Confirmed; reviewerUserId=actorId của B, source=session/verified; uploader=A; status+audit atomic | UC-03; UC-F14-01 | NOT_RUN | — |
| TC044 | FR-F14-01; FR-F3-01; FR-F3-06; FR-F3-09 | PLANNER B từ chối | Pending do PLANNER A tạo; PLANNER B | Reject reason hợp lệ; thử reason rỗng và snapshot cũ | Reason hợp lệ tạo rejected+audit; invalid/stale không thêm decision; không tự retry | UC-03; UC-F14-01 | NOT_RUN | — |
| TC045 | FR-F14-01; FR-F3-01; FR-F3-06; FR-F3-09 | Không tự duyệt phiếu mình tải lên | PLANNER C tự upload pending | Gửi confirm/reject với payload và snapshot HỢP LỆ | 403 EIR_SELF_REVIEW_DENIED; status/audit không đổi; không dùng payload 400 làm bằng chứng self-review | UC-03; UC-F14-01 | NOT_RUN | — |
| TC046 | FR-F14-01; FR-F1-01; FR-F2-01; FR-F2-05 | ADMIN chỉ ghi danh mục | ADMIN login; gates hợp lệ hoặc negative config riêng | Thử CRUD catalog (được phép); CRUD/import shipments, F4/F5, EIR upload/review; kiểm DB | Catalog ghi thành công có audit; các action còn lại 403 tại permission boundary hoặc config/gate từ chối sớm; không wildcard | UC-01; UC-02; UC-F14-01 | NOT_RUN | — |
| TC047 | FR-F14-01 | Hết hạn idle và absolute | Phiên test; môi trường kiểm soát clock/DB riêng | Kiểm từng biên idle 30 phút và absolute 8 giờ; gửi action | 401 khi hết hạn; không ghi nghiệp vụ; UI xóa identity; hoạt động không kéo dài absolute | UC-F14-01 | NOT_RUN | — |
| TC048 | FR-F14-01 | Đăng xuất và đa tab | Hai tab cùng session | Logout một tab; reload/gửi action ở tab còn lại | Logout 204, cookie clear; phiên revoked; request sau 401; không replay mutation | UC-F14-01 | NOT_RUN | — |
| TC049 | FR-F14-01 | ADMIN thu hồi phiên | ADMIN và target user test | POST revoke-sessions đúng CSRF; target dùng phiên cũ; thử revoke bằng VIEWER | ADMIN 204, target request sau 401; VIEWER 403; không hứa hủy action đã authorize trước revoke | UC-F14-01 | NOT_RUN | — |
| TC050 | FR-F14-01 | CSRF/Origin và tắt gate | Session đúng quyền; mỗi biến thể test độc lập | Thiếu/sai CSRF, Origin null/sai; tắt research/EIR/auth gate | Mutation bị từ chối trước ghi; lỗi đúng boundary; không tự bật gate hoặc gửi dev-token vào browser | UC-F14-01; UC-03; UC-05 | NOT_RUN | — |
| TC051 | FR-F14-01 | Quyền đọc không bị mô tả quá mức | Mỗi role; auth/research-read/EIR gates ghi rõ | GET session EIR bằng PLANNER/VIEWER và role có eir:read; kiểm GET catalog/plan cũ | EIR session thiếu eir:read bị 403; có quyền đọc đúng scope. Ghi nhận GET cũ chưa có session guard chung, không giả rằng mọi GET đều được RBAC chặn | UC-F14-01; UC-06 | NOT_RUN | — |
| TC052 | FR-F14-01; FR-F4-01; FR-F5-01; FR-F7-01; FR-F7-03 | TLC và đối chứng không khả thi | PLANNER; scenario/ledger TLC đủ; ALL_ROAD vi phạm ε | Tính F4 không tạo plan; F5 TLC lưu; đọc F6/F7 và hash/provenance | F4 độc lập F5; F7 hiển thị reference infeasible và chênh lệch có nhãn; không tạo heuristic/giá thiếu, không coi là tiết kiệm vận hành | UC-04; UC-05; UC-06; UC-F14-01 | NOT_RUN | — |

<a id="rtm"></a>

## Phụ lục G. Truy vết yêu cầu và UAT

Bảng cấp F kế thừa liên kết test nguồn và sửa mã UC theo SRS. Các trạng thái requirement_status trong bảng là trạng thái nguồn, không phải phê duyệt mới. Test chỉ được nối theo F; không tuyên bố mọi FR đã có test đầy đủ. F10 có test dự kiến nhưng vẫn thiếu đặc tả UC. F14 có UC-F14-01 và ca riêng TC038–TC052. Cột requirement_status kế thừa trạng thái phê duyệt, không dùng để phủ nhận code hiện có tại mục 10. OQ-21 chỉ được xử lý biên tập trong bản đề nghị này, chưa được owner duyệt.

| requirement_id | requirement_name | priority | use_case_id | test_case_id | srs_reference | requirement_status | test_status | notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| F1 | Quản lý danh mục logistics | P0 | UC-01 | TC001; TC046 | #srs | PROPOSED | NOT_RUN | CRUD có code; ADMIN ghi danh mục theo ma trận 3 role (code v2: role kỹ thuật cũ, xem bảng ánh xạ mục 6.14); TC046 kiểm ADMIN ghi danh mục và bị chặn ở thao tác khác |
| F2 | Nhập và quản lý thông tin lô hàng | P0 | UC-02 | TC002; TC003; TC004; TC046 | #srs | SOURCE_BASED | NOT_RUN | CRUD/import có code; PLANNER ghi/import theo ma trận 3 role (code v2: role kỹ thuật cũ, xem bảng ánh xạ mục 6.14); TC046 kiểm ADMIN không ghi lô; arbitrary lot chưa vào research solver |
| F3 | Số hóa phiếu EIR bằng OCR | P0 | UC-03 | TC005; TC006; TC007; TC024–TC037; TC042; TC043; TC044; TC045; TC050; TC051 | #srs | SOURCE_BASED + TV5_MVP_BASELINE | NOT_RUN | Session upload/review đã có; thêm TC042–TC045/TC050/TC051; nhãn synthetic và không self-review |
| F4 | Tính nhanh điểm hòa vốn | P0 | UC-04 | TC008; TC009; TC052 | #srs | PENDING_APPROVAL | NOT_RUN | Source-only/TLC đã có; TC052 kiểm F4 độc lập F5; giả định/contract vận hành còn chờ duyệt |
| F5 | Lập kế hoạch phân bổ container theo tuần | P0 | UC-05 | TC010; TC011; TC041; TC052 | #srs | PENDING_APPROVAL | NOT_RUN | Hybrid research HTTP→solver→persist đã có; TC041/TC052; general POST /plans chưa có |
| F6 | Hiển thị kết quả phân bổ và tuyến đường | P0 | UC-06 | TC012; TC013 | #srs | PENDING_APPROVAL | NOT_RUN | Đọc plan lưu, OSM/schematic khác nhau; lịch nghiên cứu không là Gantt vận hành |
| F7 | So sánh phương án vận tải | P0 | UC-06 | TC014; TC015; TC052 | #srs | PENDING_APPROVAL | NOT_RUN | ALL_ROAD TLC API riêng; TC052 kiểm reference infeasible; heuristic runtime chưa đầy đủ |
| F8 | Khóa lô và tối ưu lại | P1 | UC-07 | TC016 | #srs | PROPOSED | NOT_RUN | Chức năng P1; cần xác nhận quy tắc khóa lô |
| F9 | Phân bổ chi phí sà lan theo TEU | P1 | UC-08 | TC017 | #srs | NOT_PROVIDED | NOT_RUN | Chưa có đủ căn cứ về công thức phân bổ |
| F10 | Thống kê thời gian vận chuyển từ EIR | P1 | CHƯA CÓ UC — CHỜ DUYỆT | TC018 | #srs | NOT_PROVIDED | NOT_RUN | Có Python/Mock/local-demo; chưa full session statistics; UC vẫn chờ chốt |
| F11 | Dashboard phát thải CO2e | P1 | UC-10 | TC019 | #srs | NOT_PROVIDED | NOT_RUN | Cần xác nhận hệ số phát thải và phương pháp tính |
| F12 | Phân tích kịch bản What-if | P1 | UC-09 | TC020 | #srs | PROPOSED | NOT_RUN | Đối chiếu offline có; chạy/lưu What-if mới vẫn khóa |
| F13 | Xuất báo cáo Excel/PDF | P1 | UC-11 | TC021 | #srs | PROPOSED | NOT_RUN | Excel/bản in PDF có code; cần UAT đúng số/nhãn và mở file |
| F14 | Phiên đăng nhập và phân quyền | Optional gốc; MVP có code | UC-F14-01 | TC022; TC038–TC052 | #rbac | IMPLEMENTED_MVP (v2); ma trận 3 role OWNER_APPROVED 16/12/2026; code IMPLEMENTATION_PENDING | NOT_RUN | D1–D9 kỹ thuật IMPLEMENTER_DECIDED; D10 thay thế bởi quyết định 3 role |
| F15 | Tích hợp trực tiếp ePort | OUT_OF_SCOPE | OUT_OF_SCOPE | TC023 | #srs | OUT_OF_SCOPE | NOT_APPLICABLE | Ngoài phạm vi hiện tại của dự án |

### Truy vết 75 FR

| FR | Yêu cầu | UC | TC ở mức F | Bao phủ FR | Kết quả |
| --- | --- | --- | --- | --- | --- |
| FR-F1-01 | Tạo điểm nút (KCN, ICD, cảng) | UC-01 | TC001; TC046 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F1-02 | Sửa / ngừng hoạt động điểm nút | UC-01 | TC001 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F1-03 | Quản lý tuyến (đường bộ / đường thủy) | UC-01 | TC001 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F1-04 | Hiển thị trạng thái xác minh tuyến đường bộ | UC-01 | TC001 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F1-05 | Quản lý biểu phí có hiệu lực | UC-01 | TC001 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F1-06 | Quản lý chuyến sà lan | UC-01 | TC001 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F1-07 | Quản lý nhà xe và tham số hệ thống | UC-01 | TC001 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F1-08 | Nhãn dữ liệu và giới hạn dùng dữ liệu chưa xác minh | UC-01 | TC001 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F2-01 | Nhập lô hàng bằng form | UC-02 | TC002; TC003; TC004; TC046 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F2-02 | Lô trộn 20ft và 40ft | UC-02 | TC002; TC003; TC004 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F2-03 | Cung cấp mẫu Excel nhập liệu | UC-02 | TC002; TC003; TC004 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F2-04 | Kiểm tra workbook không ghi (dry-run) | UC-02 | TC002; TC003; TC004 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F2-05 | Nhập Excel và ghi (insert-only, all-or-nothing) | UC-02 | TC002; TC003; TC004; TC046 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F2-06 | Báo lỗi nhập theo từng ô | UC-02 | TC002; TC003; TC004 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F2-07 | Giới hạn và an toàn file Excel | UC-02 | TC002; TC003; TC004 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F2-08 | Nguồn gốc dữ liệu từng dòng nhập | UC-02 | TC002; TC003; TC004 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F2-09 | Tiền phạt lỡ tàu theo lô (π) | UC-02 | TC002; TC003; TC004 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F3-01 | Tải lên phiếu EIR | UC-03 | TC005; TC006; TC007; TC042 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F3-02 | Trích xuất trường từ phiếu | UC-03 | TC005; TC006; TC007 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F3-03 | Hiển thị song song bản gốc và kết quả OCR | UC-03 | TC005; TC006; TC007 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F3-04 | Kiểm tra số container theo ISO 6346 | UC-03 | TC005; TC006; TC007 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F3-05 | Gợi ý sửa ký tự nhầm | UC-03 | TC005; TC006; TC007 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F3-06 | Người dùng sửa, xác nhận hoặc từ chối bản ghi | UC-03 | TC005; TC006; TC007; TC043; TC044; TC045 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F3-07 | Bảo vệ thông tin cá nhân trên phiếu | UC-03 | TC005; TC006; TC007 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F3-08 | Lỗi dịch vụ và timeout OCR | UC-03 | TC005; TC006; TC007 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F3-09 | Lưu phiếu và bản ghi EIR | UC-03 | TC005; TC006; TC007; TC042; TC043 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F4-01 | Tính hòa vốn nhanh một lô | UC-04 | TC008; TC009; TC052 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F4-02 | Công thức hòa vốn | UC-04 | TC008; TC009 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F4-03 | Các trạng thái kết quả hòa vốn | UC-04 | TC008; TC009 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F4-04 | Thiếu dữ liệu và dữ liệu giả lập | UC-04 | TC008; TC009 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F4-05 | Khoảng thời gian chờ và thử lại | UC-04 | TC008; TC009 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F5-01 | Tạo kế hoạch tuần | UC-05 | TC010; TC011; TC041; TC052 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F5-02 | Mỗi lô được gán đúng một lựa chọn (R1) | UC-05 | TC010; TC011 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F5-03 | Sức chở chuyến sà lan (R2) | UC-05 | TC010; TC011 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F5-04 | Phù hợp cảng đích và thời gian (R3) | UC-05 | TC010; TC011 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F5-05 | Ngưỡng rủi ro lỡ tàu (R4) | UC-05 | TC010; TC011 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F5-06 | Giới hạn chuyến thuê nguyên (R5) và phát thải (R7) | UC-05 | TC010; TC011 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F5-07 | Chạy giải và trạng thái tác vụ | UC-05 | TC010; TC011 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F5-08 | Validator độc lập trước khi hiển thị | UC-05 | TC010; TC011; TC041 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F5-09 | Không có phương án khả thi, timeout, lỗi | UC-05 | TC010; TC011 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F5-10 | Tái lập kết quả | UC-05 | TC010; TC011; TC041 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F5-11 | Nhãn dữ liệu của kế hoạch | UC-05 | TC010; TC011 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F6-01 | Xem danh sách và chi tiết kế hoạch | UC-06 | TC012; TC013 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F6-02 | Bảng phân bổ | UC-06 | TC012; TC013 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F6-03 | Bản đồ tuyến | UC-06 | TC012; TC013 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F6-04 | Gantt chuyến sà lan | UC-06 | TC012; TC013 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F6-05 | Xác suất lỡ tàu từng lô | UC-06 | TC012; TC013 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F6-06 | Cảnh báo và trạng thái kết quả | UC-06 | TC012; TC013 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F6-07 | Thông tin tái hiện kết quả | UC-06 | TC012; TC013 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F7-01 | So sánh với «toàn bộ đi xe tải» | UC-06 | TC014; TC015; TC052 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F7-02 | So sánh với các phương án cơ sở (baseline) khác | UC-06 | TC014; TC015 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F7-03 | Cùng điều kiện so sánh | UC-06 | TC014; TC015; TC052 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F7-04 | Không cam kết mức tiết kiệm | UC-06 | TC014; TC015 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F7-05 | Không có phương án khả thi để so sánh | UC-06 | TC014; TC015 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F8-01 | Khóa lô trong kế hoạch | UC-07 | TC016 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F8-02 | Chạy lại giữ nguyên lô đã khóa | UC-07 | TC016 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F8-03 | Khóa mâu thuẫn | UC-07 | TC016 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F9-01 | Chia chi phí chuyến sà lan theo TEU | UC-08 | TC017 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F9-02 | Dữ liệu thiếu khi chia chi phí | UC-08 | TC017 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F10-01 | Ghép phiếu EIR để tính thời gian vận chuyển | CHƯA CÓ UC — CHỜ DUYỆT | TC018 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F10-02 | Lý do loại bản ghi | CHƯA CÓ UC — CHỜ DUYỆT | TC018 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F10-03 | Thống kê theo nhóm và nhãn dữ liệu | CHƯA CÓ UC — CHỜ DUYỆT | TC018 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F10-04 | Không suy duration từ khoảng cách | CHƯA CÓ UC — CHỜ DUYỆT | TC018 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F10-05 | Dữ liệu EIR đang là synthetic | CHƯA CÓ UC — CHỜ DUYỆT | TC018 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F11-01 | Chỉ số CO₂e theo kế hoạch | UC-10 | TC019 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F11-02 | Đường chi phí – CO₂e | UC-10 | TC019 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F11-03 | Nhãn nguồn hệ số | UC-10 | TC019 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F12-01 | Chọn tham số what-if | UC-09 | TC020 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F12-02 | Chạy và so sánh với kịch bản gốc | UC-09 | TC020 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F12-03 | Ghi nhận kịch bản | UC-09 | TC020 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F13-01 | Xuất kế hoạch ra Excel | UC-11 | TC021 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F13-02 | Xuất báo cáo PDF | UC-11 | TC021 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F13-03 | Nhãn dữ liệu và thời điểm trên file xuất | UC-11 | TC021 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F14-01 | Phiên đăng nhập và phân quyền | UC-F14-01; UC-03; UC-04; UC-05; UC-06 | TC022; TC038–TC052 | Có ca riêng session/quyền/giới hạn; chưa nghiệm thu | NOT_RUN |
| FR-F15-01 | Kết nối ePort | OUT_OF_SCOPE | TC023 | OUT_OF_SCOPE | CHƯA CHẠY |

<a id="risks"></a>

## Phụ lục H. Rủi ro

| ID | Rủi ro | Ảnh hưởng | Mức độ | Biện pháp xử lý |
|---|---|---|---|---|
| R01 | Dữ liệu bản đồ có thể thiếu hoặc không chính xác. | Kết quả tìm tuyến không phản ánh đúng thực tế. | HIGH | Kiểm tra dữ liệu và xác minh các tuyến quan trọng. |
| R02 | Điều kiện hạn chế xe chưa được xác nhận đầy đủ. | Hệ thống có thể đề xuất tuyến không phù hợp với xe container. | HIGH | Giữ trạng thái PENDING_APPROVAL đối với quy tắc chưa được duyệt. |
| R03 | Thiếu dữ liệu thời gian di chuyển. | Không thể đánh giá chính xác thời gian vận chuyển. | HIGH | Không tự suy diễn duration_h từ khoảng cách. |
| R04 | Các quyết định Q1–Q7 và P1–P6 chưa được phê duyệt. | Quy tắc nghiệp vụ có thể thay đổi trong quá trình phát triển. | HIGH | Theo dõi Decision Register và yêu cầu xác nhận trước khi triển khai. |
| R05 | Chưa có bằng chứng xác nhận các tuyến phù hợp thực tế. | Có thể nhầm kết quả thử nghiệm với tuyến đã được xác minh. | HIGH | Không đánh dấu tuyến VERIFIED khi chưa có bằng chứng. |
| R06 | Dữ liệu kiểm thử không phản ánh dữ liệu vận hành thực tế. | Kết quả UAT có thể không đại diện cho hoạt động thực tế. | MEDIUM | Gắn nhãn SYNTHETIC cho dữ liệu giả lập. |
| R07 | Chức năng chưa hoàn thiện hoặc chưa có bằng chứng triển khai. | Có thể đánh giá sai mức độ hoàn thành của hệ thống. | HIGH | Chỉ xác nhận triển khai khi có bằng chứng từ repository hoặc kết quả kiểm thử. |
