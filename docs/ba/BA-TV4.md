# BA TV4 — Red River BargeLink — bản hợp nhất đề nghị duyệt

| Thuộc tính | Giá trị |
|---|---|
| Mã / phiên bản | TV4-BA / 0.2-review |
| Ngày rà soát | 08/12/2026 |
| Trạng thái | DRAFT — CHỜ NGƯỜI DÙNG KIỂM DUYỆT |
| Nguồn Git đã đối chiếu | `main@dcf4ac430a0be88b9b41aeadb955eea82ad4b7ee` ([snapshot](https://github.com/hoanggivng-cloud/red-river-bargelink/tree/dcf4ac430a0be88b9b41aeadb955eea82ad4b7ee/docs/ba)) |
| Tài liệu gốc chọn làm nền | [SRS TV4-04](https://github.com/hoanggivng-cloud/red-river-bargelink/blob/dcf4ac430a0be88b9b41aeadb955eea82ad4b7ee/docs/ba/srs-v0.1.md) |
| File đề nghị giữ sau khi duyệt | `docs/ba/BA-TV4.md` |

Đây là tài liệu BA hợp nhất thay thế 15 file TV4 cũ trong `docs/ba/` và `docs/qa/` trên nhánh cleanup; sơ đồ chỉnh sửa được và ảnh nằm trong thư mục `diagrams/`.
Các file cũ được dọn trên nhánh `docs/tv4-ba-canonical-review` theo yêu cầu tiếp theo của người dùng; main chỉ nhận việc xóa khi PR được review và merge.
Việc hợp nhất không phê duyệt yêu cầu, Q1–Q7/P1–P6, contract hoặc dữ liệu vận hành.
Các FR/NFR và luồng UC được kế thừa từ bản đã merge PR #15; những quyết định chưa chốt giữ nguyên trạng thái.

Mục lục: [Căn cứ](#baseline) · [SRS](#srs) · [Use Case](#use-cases) · [Sơ đồ](#diagram) ·
[Thuật ngữ/dữ liệu](#dictionary) · [Workflow](#workflows) · [Định tuyến](#routing) ·
[Quyết định](#decisions) · [UI](#ui) · [UAT](#uat) · [RTM](#rtm) · [Rủi ro](#risks) · [Giữ/xóa](#review).

Các số mục kế thừa bên trong mỗi phần chỉ áp dụng trong phần đó.
<a id="baseline"></a>

## 1. Căn cứ và nguyên tắc chọn bản

SRS trên main là nền vì chứa FR có ID, nguồn, trạng thái, đầu vào, xử lý, đầu ra, lỗi và tiêu chí chấp nhận; tài liệu bàn giao và checklist không thay thế SRS.

Các sửa đổi biên tập trong bản hợp nhất:

- Xác nhận `docs/ba/` và `docs/qa/` đã có trên main sau PR #15; bỏ khẳng định ngược lại.
- Thống nhất mã UC-01…UC-11 theo SRS/đặc tả hiện hành; F6 và F7 cùng UC-06. Không khôi phục UC-12 đã bị bỏ theo lịch sử SRS ngày 07/12.
- F10 vẫn có 5 FR và TC018, nhưng thiếu UC được chốt; đây là khoảng trống cần duyệt, không coi là đã đủ đặc tả.
- Chuyển workflow/RTM từ mã UC cũ sang mã hiện hành theo chức năng, không đổi hành vi nghiệp vụ.
- Dùng báo cáo identity-routing-v1 ngày 22/11 làm mốc số liệu thay cho số liệu cũ 2 CHANGED/14 UNCHANGED.
- Bảo toàn 75 FR, 13 NFR, 11 đặc tả UC và 23 test case nguồn; RTM chi tiết chỉ rõ test mới liên kết ở mức F.

Hiện trạng chỉ được xác nhận bằng đọc code/tài liệu tại snapshot: backend có các module nghiệp vụ và Planning GET; `PlansController` chưa có public POST. Worker mặc định tắt theo `docs/api/planning-execution-durable-v1.md`. Frontend và OCR đã có thay đổi được merge vào main. Lần rà soát này không chạy ứng dụng, solver, OCR hoặc UAT nên không xác nhận chúng hoạt động đạt yêu cầu.

Nguồn ngoài Git chưa cung cấp đầy đủ: đề xuất đồ án, phiếu giao việc, file gốc bảng trả lời và sơ đồ UC cũ. Các API/schema phải theo contract do owner quản lý; bản BA này không thay thế tài liệu kỹ thuật.


<a id="srs"></a>

## 2. Yêu cầu phần mềm — SRS

### SRS v0.1 — Red River BargeLink

> **Trạng thái: DRAFT — chưa được owner module hoặc Technical Lead phê duyệt.** Tài liệu mô tả yêu cầu; không có nghĩa chức năng đã chạy, chính sách đã APPROVED, tuyến đã VERIFIED hoặc UAT đã PASS.

| Mục | Nội dung |
|---|---|
| Dự án | Red River BargeLink — tối ưu phân bổ container xuất khẩu giữa xe tải và sà lan, tuyến Bắc Ninh – Hải Phòng |
| Tài liệu | TV4-04 — Software Requirements Specification |
| Phiên bản | 0.1 (DRAFT) |
| Ngày | 01/12/2026 |
| Người soạn | TV4 — BA / SRS / QA-UAT |
| Tài liệu liên quan | [use-case-specifications.md](#use-cases), [use-case-overview.png](#diagram), [srs-uc-checklist.md](#review) |
| Căn cứ | Repository red-river-bargelink (nhánh `main`; một số căn cứ chỉ có ở `tv4/ba-srs-uat` hoặc `feature/optimizer-f4`, xem mục 1.3) và phiếu giao việc TV4-04/TV4-05 (không có trong repo) |

#### Quy ước nhãn

| Nhãn | Ý nghĩa |
|---|---|
| DRAFT | TV4 viết từ nguồn có trong repo; chưa được owner xác nhận. |
| TBD_CONTRACT | Phụ thuộc hợp đồng API, công thức hoặc trường dữ liệu chưa chốt; TV4 không tự đặt tên route/field. |
| PENDING_APPROVAL | Hành vi cần người có thẩm quyền chốt; không được hiểu là đã duyệt. |
| NOT_PROVIDED | Thiếu nguồn, dữ liệu hoặc định nghĩa trong repo. |
| TARGET | Chỉ tiêu mục tiêu, chưa có số đo thực tế. |

Mỗi FR có một dòng «Trạng thái». Một FR có thể mang nhiều nhãn. «chưa có nguồn» trong cột nguồn (hoặc trong ngoặc) nghĩa là TV4 đề xuất để làm rõ kiểm thử, chưa có căn cứ trong repo.

---

#### 1. Giới thiệu

##### 1.1 Mục đích
Tài liệu ghi các yêu cầu chức năng (FR), phi chức năng (NFR), quy tắc nghiệp vụ (BR), dữ liệu và vấn đề mở của hệ thống Red River BargeLink, đủ chi tiết để thiết kế test case và nghiệm thu.

##### 1.2 Phạm vi
- Container khô 20/40 ft, chiều xuất khẩu KCN → cảng; 5–8 cụm KCN Bắc Ninh, ICD Quế Võ, cảng Hải Phòng và Lạch Huyện; kế hoạch tuần; mùa khô/mùa lũ. *(README)*
- Luồng mục tiêu: nhập lô hàng và số hóa EIR → tính chi phí cửa-đến-cửa, xác suất lỡ tàu, CO₂e → chọn xe tải hoặc ghép lô vào chuyến sà lan → validator độc lập kiểm tra → hiển thị bản đồ, bảng, Gantt, so sánh → xuất báo cáo; EIR đã xác nhận bổ sung dữ liệu thời gian cho mô phỏng. *(README)*
- **Ngoài phạm vi:** GPS/IoT/theo dõi trực tiếp, đường sắt, hàng lạnh/rời, kết nối ePort (F15), tự huấn luyện OCR. *(README)*

##### 1.3 Tài liệu nguồn

| Ký hiệu | Đường dẫn |
|---|---|
| README | README.md |
| AGENTS | AGENTS.md |
| ARCH | docs/architecture.md |
| DB | docs/database/database-design.md |
| XLS | docs/api/excel-import-v1.md |
| OCR | docs/api/ocr-contract.md |
| EIR | services/ocr/docs/eir-field-mapping.md |
| OCRTP | services/ocr/docs/ocr-test-plan.md |
| OPT | docs/api/optimizer-contract.md |
| DEC | docs/api/optimizer-contract-decisions.md |
| MILP | docs/model/milp-spec.md |
| PLAN | docs/api/planning-read-api-v1.md |
| UAT | docs/uat/README.md |
| VER | docs/verification.md |
| ROUTE | data/research/identity-routing-v1-2026-11-22/report.md |
| PHIEU | Phiếu giao việc TV4-04/TV4-05 — chưa có nguồn trong repo (tài liệu do nhóm cung cấp ngoài Git) |
| F4SPEC | docs/model/f4-breakeven-spec.md — chỉ có ở nhánh `feature/optimizer-f4` |
| F5HTTP | docs/api/f5-http-integration-contract-v1.md, services/optimizer/F5_HTTP_SERVICE_V1.md |
| F5REV | docs/reviews/f5-offline-verification-2026-11-17.md — chỉ có ở nhánh `feature/optimizer-f4` |
| CODE-F4/F7 | services/optimizer/src/bargelink_optimizer/ (`breakeven.py`, `breakeven_api.py`, `f7_baselines.py`, `f7_benchmark.py`) và services/optimizer/benchmarks/f7/ — chỉ có ở nhánh `feature/optimizer-f4` (`breakeven.py` ở `main` là stub) |
| BASE-EVID | services/optimizer/evidence/base-control-milp-v1.json, base-control-http-v1.json; data/research/research-dataset-v1-2026-11-24/runs/base-control-approved-v1-2026-11-24/ |
| BA-DOCS | Bộ BA/QA đã có trên main tại snapshot rà soát; xem các phần của bản hợp nhất này. |
| SRS-CŨ | `381c8b8:docs/requirements/SRS_v0.1.md` (đã xóa ở `33a134d`, 29/10/2026) — chỉ còn trong lịch sử Git |

Đối chiếu đường dẫn theo snapshot main ghi ở đầu bản hợp nhất; ghi chú nguồn trên nhánh optimizer vẫn cần phân biệt với main.

##### 1.4 Thuật ngữ

| Thuật ngữ | Nghĩa |
|---|---|
| EIR | Phiếu giao nhận container (Equipment Interchange Receipt) |
| ICD | Cảng cạn nội địa (ICD Quế Võ) |
| TEU | 20ft = 1, 40ft = 2 |
| β (risk_beta) | Ngưỡng xác suất lỡ tàu cho phép, trong [0,1] |
| R1–R7 | Ràng buộc của mô hình MILP (xem BR-06, BR-07) |
| dataLabel | real, estimated hoặc synthetic |
| ISO 6346 | Chuẩn mã container, gồm chữ số kiểm tra |

---

#### 2. Mô tả tổng quan

##### 2.1 Người dùng và hệ thống

| Mã | Actor | Vai trò | Nguồn / trạng thái |
|---|---|---|---|
| A1 | Điều phối viên forwarder (Forwarder Coordinator) | Người dùng chính: nhập lô, số hóa EIR, lập và xem kế hoạch, so sánh, xuất báo cáo | README, AGENTS |
| A2 | Đại diện ICD/sà lan (ICD/Barge Representative) | Tên vai trò có trong README; sơ đồ UC cũ chỉ nối với đề xuất «Cập nhật lịch & sức chứa ICD/sà lan» (chưa duyệt), nên chưa nối với UC nào trên sơ đồ; nhiệm vụ cụ thể là PENDING_APPROVAL | README, sơ đồ UC cũ; PENDING_APPROVAL |
| A3 | Quản trị viên (Admin) | Duy trì danh mục; quyền chi tiết PENDING_APPROVAL (F14 Optional) | README; PENDING_APPROVAL |
| A4 | Cán bộ quản lý what-if (Management Staff) | Sơ đồ UC cũ nối với UC-06 (xem kết quả), UC-09 (what-if), UC-10 (dashboard CO₂e), UC-11 (xuất); phần so sánh phương án (F7) nằm trong UC-06 | README, sơ đồ UC cũ; PENDING_APPROVAL |
| S1 | Dịch vụ Optimizer (Python) | Giải MILP/mô phỏng/validator; chỉ NestJS gọi | ARCH |
| S2 | Dịch vụ OCR (Python) | Trích xuất EIR, kiểm tra ISO 6346, tính thời gian vận chuyển; chỉ NestJS gọi | ARCH, OCR |

##### 2.2 Hiện trạng triển khai
Đã có code backend nghiệp vụ, Planning GET, frontend và OCR trong main. Public Planning POST chưa có; worker mặc định tắt. Đây là xác nhận sự tồn tại của code, chưa phải nghiệm thu. Xem phần Căn cứ.

##### 2.3 Ràng buộc và giả định
- Không phỏng vấn/xin báo giá doanh nghiệp; EIR mặc định là phiếu mô phỏng (synthetic) do nhóm thiết kế. *(OCRTP, AGENTS)*
- Dữ liệu nghiên cứu về cước, sức chở, lịch sà lan và tọa độ đều ở trạng thái logistics_ready = false (chưa được duyệt dùng cho F5). *(báo cáo research trong repo)*
- Không có tuyến nào được xác nhận VERIFIED; kết quả định tuyến mới nhất (identity-routing-v1, 22/11/2026): 16 tuyến SUCCESS, 14 UNVERIFIED và 2 KNOWN_PROHIBITION (KCN004, KCN005 → ICD001_GATE), 16/16 verification_status = PENDING. *(ROUTE)*
- Các số liệu bối cảnh trong README (98% container đi xe tải, cước sà lan rẻ hơn 25–35%, tiết kiệm cửa-đến-cửa 15–18%, chờ 12–20 giờ) là thông tin thứ cấp, **không phải kết quả đo của dự án**.

---

#### 3. Quy tắc nghiệp vụ (BR)

| Mã | Quy tắc | Nguồn |
|---|---|---|
| BR-01 | Mọi bản ghi dữ liệu có nhãn dataLabel (real, estimated hoặc synthetic) và sourceName; dữ liệu synthetic không được trình bày như dữ liệu doanh nghiệp. | XLS, DB, OCRTP |
| BR-02 | Quy đổi TEU: 20ft = 1, 40ft = 2; TEU được tính ra, không nhập tay. | EIR, DEC D5, PLAN |
| BR-03 | Tiền tệ là VND nguyên, không dùng số thực; thời gian trao đổi theo ISO 8601; phiếu EIR không ghi múi giờ được hiểu là Asia/Ho_Chi_Minh. | DB, XLS, OCR |
| BR-04 | OCR chỉ đề xuất (pending); chỉ sau khi người dùng xác nhận mới thành confirmed; số container sai ISO 6346 chặn xác nhận. | OCR |
| BR-05 | Chỉ bản ghi EIR confirmed được dùng tính thời gian; không trộn real với synthetic; ít hơn min_samples thì không trả thống kê. | OCR |
| BR-06 | Mỗi lô được gán đúng một lựa chọn (xe tải hoặc một chuyến sà lan), phân bổ nguyên lô (R1). | MILP, PLAN |
| BR-07 | Ràng buộc kế hoạch R2–R7: sức chở, cảng đích và thời gian, xác suất lỡ tàu ≤ β, giới hạn chuyến thuê nguyên K, lô khóa, giới hạn phát thải ε. | MILP |
| BR-08 | Kết quả optimizer chỉ hiển thị là hợp lệ sau khi validator độc lập kiểm R1–R7. | README, MILP |
| BR-09 | Thiếu dữ liệu đầu vào (cước, lịch, π…) thì trả INSUFFICIENT_DATA, không điền giá trị mặc định. | DEC |
| BR-10 | Tuyến chưa có phê duyệt thì ở trạng thái chưa xác minh; không gắn VERIFIED; không suy duration từ khoảng cách. | ROUTE, AGENTS |
| BR-11 | K và ε để trống (null) nghĩa là không ràng buộc và khác 0 (đề xuất D6, chờ xác nhận). | DEC D6 |
| BR-12 | So sánh phương án dùng cùng bộ dữ liệu và giả định; không cam kết trước mức tiết kiệm. | UAT, README |
| BR-13 | Không lưu hoặc trả biển số, tên khách hàng, tên tài xế từ phiếu EIR. | OCR, EIR |
| BR-14 | Nhập Excel là insert-only, một transaction, không ghi đè bản ghi có sẵn. | XLS |
| BR-15 | Kế hoạch lưu random_seed, phiên bản solver và snapshot để tái lập. | DEC D13, DB |

---

#### 4. Yêu cầu chức năng

##### 4.1 Tổng hợp F1–F15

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
| F14 | Phân quyền | Có thể có (Optional) | 1 | — |
| F15 | Kết nối ePort | Ngoài phạm vi | 1 | — |

Mỗi FR của F1–F7 nêu đủ: điều kiện kích hoạt, input, kiểm tra/xử lý, output, lỗi, tiêu chí đạt. F8–F13 giữ mức «Nên có». F14 «Có thể có». F15 «Ngoài phạm vi».

---

##### 4.2 F1 — Quản lý danh mục (P0 – Bắt buộc)

**FR-F1-01 — Tạo điểm nút (KCN, ICD, cảng)**

- Trạng thái: `DRAFT; TBD_CONTRACT`
- Kích hoạt: Quản trị viên chọn «Thêm địa điểm» ở màn hình Danh mục.
- Input: code, name, nodeType (industrial_cluster | icd | seaport | inland_port | other), province?, address?, longitude, latitude (WGS84), isActive, dataLabel, sourceName, sourceUrl?, sourceRetrievedAt?.
- Kiểm tra/xử lý: code duy nhất; nodeType thuộc enum; longitude/latitude nằm trong miền WGS84; dataLabel và sourceName bắt buộc.
- Output: Bản ghi mới xuất hiện trong danh mục, hiển thị nhãn dữ liệu.
- Lỗi: Mã trùng, enum sai, tọa độ ngoài WGS84, thiếu nguồn → từ chối, báo lỗi đúng trường, không lưu.
- Tiêu chí đạt: Đầu vào hợp lệ → bản ghi được lưu và hiển thị; mỗi trường hợp lỗi trong cột Lỗi đều bị từ chối với thông báo nêu đúng trường.
- Nguồn: DB (diem_nut), XLS; endpoint CRUD chưa có (ARCH)
- UC: UC-01

**FR-F1-02 — Sửa / ngừng hoạt động điểm nút**

- Trạng thái: `DRAFT; PENDING_APPROVAL`
- Kích hoạt: Quản trị viên chọn một điểm nút → Sửa hoặc Ngừng hoạt động.
- Input: Các trường của FR-F1-01; isActive.
- Kiểm tra/xử lý: Dùng isActive thay cho xóa cứng; bản ghi đang được tuyến/lô tham chiếu không bị xóa. Việc có cho phép xóa cứng hay không chưa có nguồn.
- Output: Bản ghi cập nhật; điểm ngừng hoạt động không còn là lựa chọn khi nhập lô mới.
- Lỗi: Sửa mã làm vỡ tham chiếu; xung đột dữ liệu → từ chối và nêu bản ghi liên quan.
- Tiêu chí đạt: Điểm ngừng hoạt động không xuất hiện trong danh sách chọn ở FR-F2-01; dữ liệu cũ vẫn xem được.
- Nguồn: DB (isActive); chưa có nguồn cho phần còn lại
- UC: UC-01

**FR-F1-03 — Quản lý tuyến (đường bộ / đường thủy)**

- Trạng thái: `DRAFT; TBD_CONTRACT`
- Kích hoạt: Quản trị viên thêm hoặc sửa tuyến ở màn hình Danh mục.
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
- Kích hoạt: Quản trị viên thêm hoặc sửa biểu phí.
- Input: code, name, mode, feeKind (linehaul | fixed_trip | variable | first_mile | last_mile | handling | other), basis (per_container | per_teu | per_trip), amountVnd, routeCode?, validFrom, validTo?, dataLabel, sourceName, sourceUrl?, sourceRetrievedAt?.
- Kiểm tra/xử lý: amountVnd là số nguyên không âm, tối đa 18 chữ số, không dùng số thực; routeCode nếu có phải tồn tại; khoảng hiệu lực [validFrom, validTo) không chồng lấn với cùng code và cùng tuyến (quy tắc đang chờ Technical Lead xác nhận).
- Output: Biểu phí được lưu theo phiên bản hiệu lực.
- Lỗi: Số tiền không phải số nguyên/âm, enum sai, hiệu lực chồng lấn → từ chối đúng trường.
- Tiêu chí đạt: Biểu phí hợp lệ lưu được; hai biểu phí cùng code chồng hiệu lực thì biểu phí sau bị từ chối.
- Nguồn: DB (bieu_phi), XLS (Assumptions)
- UC: UC-01

**FR-F1-06 — Quản lý chuyến sà lan**

- Trạng thái: `DRAFT; PENDING_APPROVAL`
- Kích hoạt: Quản trị viên (hoặc đại diện ICD/sà lan, nếu được phê duyệt) thêm hoặc sửa chuyến sà lan.
- Input: code, tuyến đường thủy, sức chở TEU, mùa, cờ thuê nguyên chuyến.
- Kiểm tra/xử lý: Tuyến phải là đường thủy; sức chở là số nguyên ≥ 1; enum mùa hiện chưa thống nhất (DB: dry/wet/all_year; D4: DRY/FLOOD); ràng buộc 40ft ≤ ⌊Q/2⌋ đang chờ TV1 (D12).
- Output: Chuyến sà lan được lưu và dùng cho kế hoạch.
- Lỗi: Sức chở ≤ 0 hoặc không nguyên, tuyến không phải đường thủy → từ chối.
- Tiêu chí đạt: Chuyến hợp lệ lưu được; sức chở lẻ không bị làm tròn.
- Nguồn: DB (chuyen_sa_lan), DEC D4, D12
- UC: UC-01

**FR-F1-07 — Quản lý nhà xe và tham số hệ thống**

- Trạng thái: `NOT_PROVIDED; TBD_CONTRACT`
- Kích hoạt: Quản trị viên mở mục nhà xe/tham số ở màn hình Danh mục.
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

##### 4.3 F2 — Nhập lô hàng (form / Excel) (P0 – Bắt buộc)

**FR-F2-01 — Nhập lô hàng bằng form**

- Trạng thái: `DRAFT; TBD_CONTRACT`
- Kích hoạt: Điều phối viên chọn «Thêm lô» ở màn hình Lô hàng.
- Input: originCode, destinationCode, containers20ft, containers40ft, readyAt, cutoffAt, referenceCode?, dataLabel, sourceName, sourceUrl?, sourceRetrievedAt?.
- Kiểm tra/xử lý: Điểm đi/đến tồn tại và đang hoạt động; số container là số nguyên ≥ 0 và tổng > 0; readyAt/cutoffAt theo ISO 8601 có múi giờ; TEU được tính ra (20ft = 1, 40ft = 2), không cho nhập tay; chưa có nguồn cho việc kiểm tra readyAt ≤ cutoffAt (cần xác nhận).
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

##### 4.4 F3 — Số hóa phiếu EIR (OCR) (P0 – Bắt buộc)

**FR-F3-01 — Tải lên phiếu EIR**

- Trạng thái: `DRAFT; TBD_CONTRACT`
- Kích hoạt: Điều phối viên chọn «Tải phiếu EIR» ở màn hình EIR.
- Input: Tệp PDF, JPEG hoặc PNG.
- Kiểm tra/xử lý: Xác định loại theo nội dung, không theo phần mở rộng; tối đa 10 MB; PDF tối đa 10 trang; ảnh hoặc trang raster hóa tối đa 25 MP; file_id do backend cấp, không nhận đường dẫn từ client.
- Output: Tệp được nhận và chuyển sang OCR; trạng thái xử lý hiển thị.
- Lỗi: Sai loại (400), quá lớn/quá nhiều trang (413), hỏng/không đọc được (422) → thông báo rõ.
- Tiêu chí đạt: Tệp .pdf hợp lệ được nhận; tệp đổi đuôi hoặc vượt giới hạn bị từ chối đúng mã lỗi.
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
- Kiểm tra/xử lý: Hiển thị tệp gốc cạnh các trường trích xuất, điểm tin cậy và các trường cần rà (needs_review_fields); trường điểm thấp được nêu bật.
- Output: Màn hình đối chiếu cho người dùng.
- Lỗi: Không có bản xem trước → vẫn hiển thị trường và cảnh báo.
- Tiêu chí đạt: Người dùng thấy tệp gốc và từng trường kèm điểm tin cậy cùng lúc.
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
- Kiểm tra/xử lý: Gọi kiểm tra lại trước khi chuyển sang confirmed; chỉ backend chuyển confirmed/rejected sau thao tác của người dùng; không xác nhận bản ghi có can_confirm = false; giữ phân biệt giữa dữ liệu trích xuất và dữ liệu đã xác nhận.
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

- Trạng thái: `DRAFT; TBD_CONTRACT`
- Kích hoạt: Người dùng xác nhận hoặc từ chối bản ghi.
- Input: Metadata tệp, bản ghi OCR, quyết định người dùng.
- Kiểm tra/xử lý: Lưu phiếu (phieu_eir) và từng lần trích xuất (ban_ghi_eir) kèm lịch sử lần thử; idempotency theo content_sha256; chính sách lưu giữ do TV5 quyết định.
- Output: Bản ghi lưu được và truy xuất lại.
- Lỗi: Trùng nội dung → nhận biết trùng, không tạo bản ghi thừa.
- Tiêu chí đạt: Tải lại cùng một tệp không tạo thêm phiếu mới; lịch sử các lần OCR còn truy xuất được.
- Nguồn: DB (phieu_eir, ban_ghi_eir), OCR
- UC: UC-03

#### F3 MVP baseline overlay — TV5, 2026-12-10

Tham chiếu [F3 — OCR/EIR MVP Contract Baseline v1](f3-mvp-contract-v1.md), trạng thái `MVP_BASELINE_DECIDED_BY_TV5`. Đây là baseline triển khai do TV5 quyết định, **không** thay trạng thái DRAFT/TBD_CONTRACT/PENDING_APPROVAL của SRS và không phải phê duyệt TV4/team. Nội dung FR phía trên được giữ làm lịch sử yêu cầu gốc; bảng dưới ghi rõ phần áp dụng cho local MVP và giới hạn chưa triển khai.

| FR | Baseline MVP do TV5 quyết định | Tiêu chí chấp nhận bổ sung / giới hạn |
|---|---|---|
| FR-F3-01 | Một file upload gắn với một `PhieuEir.id`; chỉ dùng trong local demo cô lập/controlled testing. `POST /api/v1/eirs/extract` hiện disabled by default và dev token chỉ là isolation guard. | File hợp lệ được nhận theo giới hạn gốc; mutation không được public unauthenticated. Hiện route trích xuất chưa persist tự động. |
| FR-F3-02 | NestJS dùng OCR baseline `0.3-proposed` đã tích hợp; mọi extraction record vẫn `pending`. Giữ `file_id`, pages, fields, lỗi, suggestions, review metadata và OCR provenance. | Dòng “contract v0.2 chưa được TV5 duyệt” ở FR gốc là lịch sử; `0.3-proposed` là lựa chọn baseline của TV5, không phải phê duyệt TV3. Xem OQ-12. |
| FR-F3-03 | Frontend có thể preview file được chọn trong upload session hiện tại. Raw bytes không lưu lâu dài; không có public download; khi session kết thúc không đảm bảo re-display source document. `storageKey` chỉ có giá trị khi object storage thật được ghi. | Đạt trong MVP nếu preview được file local trong session; sau session không yêu cầu tải lại bản gốc. Không tạo storage path giả. Đây là giới hạn đã biết, không phải lỗi OCR. |
| FR-F3-04 | Confirm ở cấp document. Backend revalidates mọi page record bắt buộc ngay trước confirm; chặn nếu có blocking error, bất kỳ record nào `can_confirm=false`, thiếu `event_time_confirmed` theo contract hoặc có ambiguity nhiều container. | Không có partial page confirmation. Candidate validation thành công không tự đổi trạng thái. Ambiguity multi-container chưa có tín hiệu chuyên biệt trong `0.3-proposed`; phải fail closed cho tới khi TV3 định nghĩa. |
| FR-F3-05 | OCR suggestion luôn advisory. Người dùng chọn tường minh; suggestion mơ hồ cần rà tay. Original extracted value không bị ghi đè khi áp dụng candidate. | UAT xác nhận dữ liệu OCR gốc vẫn nguyên sau khi chọn/không chọn suggestion. Không tự động chọn một suggestion. |
| FR-F3-06 | Lifecycle MVP dùng `pending -> confirmed` hoặc `pending -> rejected`; `confirmed`/`rejected` là terminal. Confirm chỉ sau validation hiện hành và mọi điều kiện ở D04. Reject cần `reason` không rỗng sau trim và có giới hạn độ dài hữu hạn; con số cụ thể chờ chốt trong API contract. | Không reopen hoặc transition ngược; transition stale/không hỗ trợ bị từ chối. Lưu original, candidate, validation, confirmed fields và review/audit riêng. Local MVP không tạo reviewer identity. Chưa có public confirm/reject route. |
| FR-F3-07 | Giữ BR-13: không log/trả biển số, tên khách hàng hoặc tên tài xế. Không lưu raw document bytes trong Backend DB. | Test dùng fixture synthetic; không đưa nội dung nhạy cảm vào response, log hoặc audit context. |
| FR-F3-08 | Dùng error/timeout mapping của OCR adapters hiện hữu, không trả kết quả giả. Không tự retry extraction/validation. | Giới hạn timeout hiện tại là operational config của TV5, không phải nghiệm thu ≤5 giây trên dữ liệu thật; mọi UAT dưới đây vẫn NOT_RUN. |
| FR-F3-09 | Một file identity là một `PhieuEir`; mỗi explicit upload giống byte vẫn có thể tạo document UUID riêng. SHA-256 không unique; không deduplicate âm thầm và không tuyên bố exactly-once. OCR attempts và review revisions tách biệt, audit append-only. | Cố ý override phần idempotency theo `content_sha256` trong **bản nháp** FR-F3-09/UC-03 E7. Giữ nguyên yêu cầu gốc để truy vết; không thêm unique constraint SHA. `shipmentId` tùy chọn, do người dùng chọn, FK được kiểm tra; không auto-match/update shipment. |

Các quyết định này chỉ áp dụng cho MVP local/demo và controlled test. Production auth/authorization, raw storage/retention, review ownership và truy cập chứng từ tiếp tục cần phê duyệt riêng.

---

##### 4.5 F4 — Tính hòa vốn nhanh một lô (P0 – Bắt buộc)

**FR-F4-01 — Tính hòa vốn nhanh một lô**

- Trạng thái: `DRAFT; PENDING_APPROVAL` (contract f4.1 ghi APPROVED bởi TV1 ngày 01/11/2026; TV4 chưa nghiệm thu)
- Kích hoạt: Điều phối viên chọn một lô (hoặc nhập nhanh) và bấm «Tính hòa vốn».
- Input: Lô (điểm đi/đến, số 20ft/40ft, thời điểm), biểu phí và tuyến xe tải/sà lan hiệu lực. Theo contract f4.1 mỗi khoản phí là một cost item có `cost_code`, `scope` (ROAD/MULTIMODAL/COMMON), đơn vị và nhãn dữ liệu.
- Kiểm tra/xử lý: Gọi optimizer đồng bộ; contract f4.1 ghi NestJS → Python timeout **10 giây**, retry 1 lần khi lỗi kết nối, không retry khi timeout (thay cho ước lượng 5 giây trước đây); so sánh chi phí cửa-đến-cửa xe thẳng với sà lan.
- Output: Chi phí hai phương án và kết luận hòa vốn.
- Lỗi: Optimizer lỗi hoặc timeout → thông báo, cho phép thử lại, không hiển thị số giả.
- Tiêu chí đạt: Với một lô mẫu, kết quả khớp tính tay trong phạm vi sai số đã thỏa thuận (3 lô theo UAT).
- Nguồn: README (F4), UAT; contract f4.1 (`docs/api/optimizer-contract.md`, mục F4; route `POST /api/v1/hoa-von` → `POST /v1/breakeven`; nhánh `feature/optimizer-f4`, chưa có trên `main`)
- UC: UC-04

**FR-F4-02 — Công thức hòa vốn**

- Trạng thái: `DRAFT; PENDING_APPROVAL` — công thức **đã có trong code**, không còn ghi «chưa có»; còn chờ TV4/TV5 nghiệm thu và dữ liệu thật
- Kích hoạt: Mỗi lần tính hòa vốn một lô.
- Input: Số container 20ft/40ft của lô, danh sách cost item theo `cost_code` (đường bộ: `truck_kcn_port`, `expressway_fee`, `port_infra_fee`; đa phương thức: `truck_kcn_icd`, `lift_icd`, `barge_freight`, `barge_discharge_port`, `port_infra_fee`; chung: `terminal_handling`), sức chở chuyến (TEU), xác suất lỡ tàu p, tiền phạt π, ngưỡng β.
- Kiểm tra/xử lý: Theo `breakeven.py` (nhánh `feature/optimizer-f4`) và `docs/model/f4-breakeven-spec.md` §3, một loại container, chiều KCN → cảng: tổng chi phí xe thẳng = L_R + n × c_R; tổng chi phí đa phương thức = L_M + n × (c_D + c_H + c_B + π·p) + F × số chuyến (L_R, L_M: khoản tính theo lô; F: phí cố định mỗi chuyến sà lan; khoản COMMON như terminal_handling tính như nhau ở cả hai phương án nên triệt tiêu khi so sánh); số chuyến tối thiểu = max(⌈TEU/Q⌉, ⌈n40/⌊Q/2⌋⌉) (Q = sức chở TEU/chuyến; với lô chỉ 20ft rút gọn thành ⌈n/Q⌉); điểm hòa vốn liên tục n* = (F − (L_R − L_M)) / (c_R − v) với v = c_D + c_H + c_B + π·p, chỉ tính khi c_R − v > 0 và lô chỉ một loại container (lô trộn 20ft/40ft: không tính n*); số container nhỏ nhất n ≥ 1 để đa phương thức không đắt hơn (chi phí đa phương thức ≤ xe thẳng; nếu không có n nào thì NO_BREAKEVEN); xác suất lỡ tàu tối đa còn hòa vốn. Nếu p > β thì loại đa phương thức (R4). So sánh bằng số hữu tỉ chính xác; tiền làm tròn half-up từng dòng (VND nguyên).
- Output: Tổng chi phí hai phương án, khuyến nghị (ROAD / MULTIMODAL / INDIFFERENT theo contract f4.1), điểm hòa vốn, bảng chi tiết từng dòng chi phí.
- Lỗi: Thiếu khoản phí bắt buộc, p, π hoặc β → INSUFFICIENT_DATA, không nội suy; sai kiểu/miền/đơn vị/trùng khoản phí → lỗi 422 (INVALID_INPUT, COST_UNIT_MISMATCH, DUPLICATE_COST_ITEM, UNSUPPORTED_VERSION); dữ liệu synthetic khi chưa bật cờ cho phép → SYNTHETIC_NOT_ALLOWED.
- Tiêu chí đạt: Kết quả khớp ví dụ tính tay trong fixture `f4_breakeven_synthetic.json` (spec ghi 0 sai lệch khi đối chiếu bằng phép tính hữu tỉ độc lập) và khớp tính tay trên 3 lô theo UAT. Lưu ý: spec §1 còn ghi DRAFT v0.2 «chưa triển khai», lệch với contract f4.1 và code; tên khuyến nghị trong spec (TRUCK/BARGE) khác contract (ROAD/MULTIMODAL) — cần TV1 thống nhất (OQ-06).
- Nguồn: `services/optimizer/src/bargelink_optimizer/breakeven.py`, `breakeven_api.py`, `docs/api/optimizer-contract.md` (F4 f4.1), `docs/model/f4-breakeven-spec.md`, `tests/test_breakeven.py` (20 test), `tests/test_breakeven_api.py` (6 test)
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
- Kiểm tra/xử lý: Dữ liệu nghiên cứu hiện có (cước, sức chở, lịch) đều ở trạng thái logistics_ready = false nên với dữ liệu thật F4 trả INSUFFICIENT_DATA; không điền giá trị mặc định; chế độ demo dùng dữ liệu synthetic có nhãn; việc chặn synthetic ở chế độ vận hành thật (SYNTHETIC_NOT_ALLOWED) mới là đề nghị.
- Output: Danh sách thông tin còn thiếu hoặc kết quả có nhãn synthetic.
- Lỗi: Thiếu cước, lịch sà lan hoặc π → INSUFFICIENT_DATA kèm danh sách mục thiếu, không điền giá trị mặc định. Dữ liệu synthetic ở chế độ vận hành thật → bị từ chối (SYNTHETIC_NOT_ALLOWED mới là đề nghị, PENDING_APPROVAL).
- Tiêu chí đạt: Thiếu π hoặc cước → INSUFFICIENT_DATA nêu rõ mục thiếu; kết quả synthetic luôn có nhãn.
- Nguồn: DEC (D14, Xử lý lỗi), AGENTS, các báo cáo research
- UC: UC-04

**FR-F4-05 — Khoảng thời gian chờ và thử lại**

- Trạng thái: `DRAFT`
- Kích hoạt: Người dùng chờ kết quả hòa vốn.
- Input: Yêu cầu hòa vốn đang chạy.
- Kiểm tra/xử lý: Hiển thị trạng thái đang tính; chống bấm trùng trong lúc chạy (chưa có nguồn).
- Output: Kết quả hoặc lỗi trong thời gian đã định.
- Lỗi: Quá thời gian → báo timeout.
- Tiêu chí đạt: Bấm liên tiếp chỉ tạo một yêu cầu; timeout có thông báo rõ.
- Nguồn: chưa có nguồn; DEC D13
- UC: UC-04

---

##### 4.6 F5 — Lập kế hoạch tuần (P0 – Bắt buộc)

**FR-F5-01 — Tạo kế hoạch tuần**

- Trạng thái: `DRAFT; TBD_CONTRACT`
- Kích hoạt: Điều phối viên chọn tuần/tập lô và bấm «Lập kế hoạch» ở màn hình Lập kế hoạch.
- Input: Tập lô trong cửa sổ thời gian; chế độ mục tiêu (bản Optimizer hiện tại chỉ chạy `cheapest`; `balanced` và `green` bị từ chối); risk_beta ∈ [0,1]; K (số chuyến thuê nguyên) tùy chọn; ε (giới hạn kgCO₂e) tùy chọn; random_seed tùy chọn.
- Kiểm tra/xử lý: Kiểm tra đầu vào trước khi gửi; NestJS sinh và lưu seed nếu client không gửi; gọi optimizer nội bộ `POST /internal/v1/f5/solve` (contract `planning-optimizer-http.v1`, input `f5-offline.1`). Trong input F5, β tính bằng bps (`beta_bps`), K là `max_chartered_trips`, ε là `emission_cap_kgco2e`.
- Output: Kế hoạch được tạo ở trạng thái xếp hàng/đang chạy.
- Lỗi: Thiếu lô, β ngoài [0,1], đầu vào thiếu dữ liệu (cước/lịch/π) → từ chối hoặc INSUFFICIENT_DATA, nêu mục thiếu.
- Tiêu chí đạt: Đầu vào hợp lệ tạo kế hoạch có seed; β = 1,2 bị từ chối; `balanced`/`green` bị từ chối ở bản hiện tại.
- Nguồn: DB (ke_hoach), MILP, DEC D13, D14; route nội bộ F5 theo `docs/api/f5-http-integration-contract-v1.md`; route công khai tạo kế hoạch `POST /api/v1/plans` mới ở mức PROPOSED (`docs/api/planning-write-api-v1.md`), chưa triển khai
- UC: UC-05

**FR-F5-02 — Mỗi lô được gán đúng một lựa chọn (R1)**

- Trạng thái: `DRAFT`
- Kích hoạt: Optimizer cho kết quả.
- Input: Tập lô.
- Kiểm tra/xử lý: Mỗi lô đi xe tải hoặc đúng một chuyến sà lan; phân bổ nguyên lô, không chia lô.
- Output: Bảng phân bổ mỗi lô một lựa chọn.
- Lỗi: Lô không có lựa chọn khả thi → kế hoạch không khả thi.
- Tiêu chí đạt: Validator xác nhận mỗi lô có đúng một lựa chọn (R1) với toàn bộ test.
- Nguồn: MILP R1, PLAN
- UC: UC-05

**FR-F5-03 — Sức chở chuyến sà lan (R2)**

- Trạng thái: `DRAFT; PENDING_APPROVAL`
- Kích hoạt: Optimizer ghép lô vào chuyến.
- Input: Tổng TEU các lô trên chuyến và sức chở chuyến.
- Kiểm tra/xử lý: Tổng TEU không vượt sức chở; không phân bổ vào chuyến chưa mở; với sức chở lẻ, code không ép Q chẵn: giới hạn số 40ft ≤ ⌊Q/2⌋ được suy ra từ TEU và validator đối soát; D12 vẫn chờ TV1 chốt.
- Output: Chuyến không bị quá tải.
- Lỗi: Vượt sức chở → vi phạm, kế hoạch không được hiển thị là hợp lệ.
- Tiêu chí đạt: Không có chuyến nào vượt sức chở trong các test case; bộ test optimizer đã có ca sức chở lẻ, quyết định D12 vẫn chờ TV1.
- Nguồn: MILP R2, DEC D12
- UC: UC-05

**FR-F5-04 — Phù hợp cảng đích và thời gian (R3)**

- Trạng thái: `DRAFT`
- Kích hoạt: Optimizer ghép lô.
- Input: Cảng đích, thời điểm sẵn sàng, cut-off, lịch chuyến.
- Kiểm tra/xử lý: Không ghép lô vào chuyến sai cảng đích hoặc không kịp sẵn sàng/cut-off.
- Output: Phân bổ tôn trọng thời gian.
- Lỗi: Vi phạm → kế hoạch không hợp lệ.
- Tiêu chí đạt: Test case lô tới sau chuyến khởi hành không bị ghép vào chuyến đó.
- Nguồn: MILP R3
- UC: UC-05

**FR-F5-05 — Ngưỡng rủi ro lỡ tàu (R4)**

- Trạng thái: `DRAFT`
- Kích hoạt: Người dùng đặt risk_beta.
- Input: risk_beta; xác suất lỡ tàu từng lô–chuyến.
- Kiểm tra/xử lý: Không gán lô vào chuyến có xác suất lỡ tàu lớn hơn β; xác suất lỡ tàu từng cặp lô–chuyến (p_bps) là dữ liệu đầu vào của F5 (hiện là synthetic, tính ngoài solver); solver loại cặp có p_bps > beta_bps, bằng nhau vẫn được; phân phối cần có nguồn.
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
- Kiểm tra/xử lý: Phía Optimizer, `POST /internal/v1/f5/solve` chạy đồng bộ, mỗi lần một lượt giải (`F5_MAX_CONCURRENT_SOLVES` mặc định 1); quá tải trả 503 `OPTIMIZER_UNAVAILABLE` (có thể thử lại, `Retry-After: 1`); lỗi sau khi đã nhận trả 500 `SOLVER_INTERNAL_ERROR` (không tự thử lại); ngắt kết nối HTTP không dừng được lượt giải đang chạy. Phía Backend, `POST /api/v1/plans` trả 202 sau khi ghi bền vững mới ở mức PROPOSED (worker tắt mặc định, chưa có POST công khai); giao diện thăm dò trạng thái: queued, running, succeeded, feasible, infeasible, timed_out, failed (PlanStatus đã có trong DB). time_budget_s mặc định 45, tối đa 60; hạn HTTP = time_budget_s + 15 giây (contract `planning-optimizer-http.v1`). Quy tắc chuyển trạng thái, hủy, thử lại chưa được định nghĩa.
- Output: Người dùng thấy trạng thái tiến trình.
- Lỗi: failed hoặc timed_out → hiển thị lỗi và cho phép tạo lần chạy mới.
- Tiêu chí đạt: Trạng thái hiển thị khớp trạng thái kế hoạch; bấm trùng không tạo hai kế hoạch giống nhau (chưa có nguồn).
- Nguồn: DEC D13, PLAN, DB (plan_status)
- UC: UC-05

**FR-F5-08 — Validator độc lập trước khi hiển thị**

- Trạng thái: `DRAFT`
- Kích hoạt: Optimizer trả một phương án.
- Input: Phương án phân bổ.
- Kiểm tra/xử lý: Validator độc lập kiểm tra R1–R7; vi phạm → phương án không được trình bày như kết quả hợp lệ. Optimizer chỉ trả OPTIMAL/FEASIBLE sau khi nghiệm đã qua kiểm tra; theo contract, Backend còn tự kiểm tra kết quả trước khi lưu.
- Output: Phương án đã kiểm hoặc cảnh báo vi phạm.
- Lỗi: Có vi phạm → báo vi phạm cụ thể.
- Tiêu chí đạt: 0 vi phạm ràng buộc trên các test case; phương án cố tình sai bị validator bắt. Bằng chứng synthetic hiện có: kịch bản BASE 16 lô đạt OPTIMAL, 0 vi phạm; bộ test optimizer (39 test theo báo cáo TV1 04/12/2026, thêm `test_f5_http.py` cho HTTP) có bài tính tay 3 lô một chuyến, đối chiếu vét cạn và kiểm tra kết quả bị sửa; chưa phải UAT do TV4 chạy.
- Nguồn: README, MILP, UAT
- UC: UC-05

**FR-F5-09 — Không có phương án khả thi, timeout, lỗi**

- Trạng thái: `DRAFT; PENDING_APPROVAL`
- Kích hoạt: Solver trả infeasible, timed_out hoặc failed.
- Input: Kết quả solver.
- Kiểm tra/xử lý: Hiển thị lý do nếu có; không hiển thị phân bổ giả; cho phép chỉnh tham số (β, K, ε, khóa lô) và chạy lại; cách thử lại/hủy chưa được định nghĩa. Optimizer trả HTTP 200 với INFEASIBLE (danh sách phân bổ rỗng, chỉ số null) hoặc TIMEOUT (không trả nghiệm một phần); FEASIBLE nghĩa là hết thời gian nhưng có nghiệm đầy đủ đã kiểm, không được gọi là tối ưu. Khóa lô mâu thuẫn hoặc không hợp lệ cho chuyến → INFEASIBLE; mã khóa không tồn tại là lỗi đầu vào.
- Output: Thông báo rõ và gợi ý điều chỉnh.
- Lỗi: Khóa lô mâu thuẫn → báo vô nghiệm.
- Tiêu chí đạt: Với test β = 0 và toàn bộ lô bị khóa mâu thuẫn, người dùng nhận thông báo vô nghiệm thay vì bảng phân bổ.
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
- Kiểm tra/xử lý: Kế hoạch hiển thị nhãn dữ liệu đầu vào; kế hoạch dùng synthetic phải ghi rõ; dữ liệu nghiên cứu chưa được duyệt (research_approved = false, f5_ready = false) không được coi là đầu vào vận hành. Optimizer hiện chỉ giải kịch bản synthetic `TV1_BASE_CONTROL_APPROVED_20261124` (APPROVED_RESEARCH_ONLY); payload hoặc provenance khác bị từ chối (HTTP 422).
- Output: Nhãn hiển thị trên kế hoạch.
- Lỗi: Đầu vào thiếu nhãn dữ liệu → bị từ chối ở bước nhập (FR-F1-08, FR-F2-08); kế hoạch dùng dữ liệu chưa được duyệt mà hiển thị là «dữ liệu thật» → lỗi hiển thị (test FAIL).
- Tiêu chí đạt: Mọi kế hoạch demo hiển thị nhãn SYNTHETIC; không có kế hoạch nào nêu «dữ liệu thật» khi dữ liệu chưa được duyệt.
- Nguồn: AGENTS, UAT, báo cáo TV1 scenario sign-off
- UC: UC-05

---

##### 4.7 F6 — Kết quả phân bổ (P0 – Bắt buộc)

**FR-F6-01 — Xem danh sách và chi tiết kế hoạch**

- Trạng thái: `DRAFT; TBD_CONTRACT`
- Kích hoạt: Người dùng mở màn hình Kết quả.
- Input: Bộ lọc trạng thái, phân trang.
- Kiểm tra/xử lý: Đọc danh sách kế hoạch, chi tiết một kế hoạch và các phân bổ; API đọc đang ở dạng đề xuất (GET /api/v1/plans, /plans/:id, /plans/:id/allocations), chỉ đọc, không tạo hoặc sửa phân bổ.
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
- Kiểm tra/xử lý: Vẽ điểm nút và tuyến xe tải/sà lan của kế hoạch; hiển thị trạng thái xác minh tuyến và cảnh báo.
- Output: Bản đồ có chú giải trạng thái.
- Lỗi: Thiếu tọa độ → ẩn điểm và nêu lý do.
- Tiêu chí đạt: Mọi tuyến chưa VERIFIED có nhãn cảnh báo trên bản đồ.
- Nguồn: README (F6), ROUTE
- UC: UC-06

**FR-F6-04 — Gantt chuyến sà lan**

- Trạng thái: `DRAFT`
- Kích hoạt: Người dùng mở tab Gantt.
- Input: Chuyến, lô được ghép.
- Kiểm tra/xử lý: Hiển thị chuyến theo thời gian và lượng TEU/sức chở.
- Output: Biểu đồ Gantt.
- Lỗi: Thiếu dữ liệu thời gian → báo không đủ dữ liệu.
- Tiêu chí đạt: Số lô và TEU trên mỗi thanh khớp bảng phân bổ.
- Nguồn: README (F6)
- UC: UC-06

**FR-F6-05 — Xác suất lỡ tàu từng lô**

- Trạng thái: `DRAFT`
- Kích hoạt: Người dùng xem bảng hoặc chi tiết lô.
- Input: Kết quả mô phỏng rủi ro.
- Kiểm tra/xử lý: Hiển thị xác suất lỡ tàu từng lô đi sà lan so với β.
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

##### 4.8 F7 — So sánh phương án (P0 – Bắt buộc)

**FR-F7-01 — So sánh với «toàn bộ đi xe tải»**

- Trạng thái: `DRAFT; TBD_CONTRACT` (baseline ALL_ROAD đã có trong code; route/contract hiển thị cho người dùng chưa có)
- Kích hoạt: Người dùng mở màn hình So sánh & xanh của một kế hoạch.
- Input: Kế hoạch tối ưu và bộ đầu vào của nó.
- Kiểm tra/xử lý: Tính phương án toàn bộ lô đi xe tải (baseline **ALL_ROAD** trong `f7_baselines.py`) trên cùng đầu vào F5, cùng cách tính chi phí và cùng validator.
- Output: Chi phí kỳ vọng của hai phương án (theo `f7_baselines.py`); thời gian và CO₂e chưa có trong code F7.
- Lỗi: Baseline không dựng được hoặc không qua validator → NO_FEASIBLE_PLAN kèm lý do (NO_FEASIBLE_OPTION / VALIDATOR_REJECTED), không hiển thị chi phí.
- Tiêu chí đạt: Hai phương án dùng cùng đầu vào; bảng so sánh nêu nguồn và nhãn dữ liệu.
- Nguồn: README (F7), UAT, `f7_baselines.py`; endpoint so-sanh chỉ dự kiến (ARCH)
- UC: UC-06

**FR-F7-02 — So sánh với các phương án cơ sở (baseline) khác**

- Trạng thái: `DRAFT; PENDING_APPROVAL` — đã có 3 baseline trong code; còn thiếu xác nhận của TV1 về việc baseline nào là «luật kinh nghiệm» trong README
- Kích hoạt: Người dùng chọn so sánh với baseline.
- Input: Cùng `F5Input` của kế hoạch tối ưu.
- Kiểm tra/xử lý: `f7_baselines.py` (nhánh `feature/optimizer-f4`) dựng 3 phương án rồi cho validator độc lập của F5 (R1–R7 và chi phí chính xác) kiểm tra; phương án không qua validator không có chi phí và không được so sánh. (1) **ALL_ROAD**: mọi lô đi xe tải. (2) **ALL_MULTIMODAL**: mọi lô đi sà lan, không có đường lui xe tải (ngoại lệ duy nhất: lô bị khóa đi xe tải theo R6 vẫn giữ xe tải); dựng bằng heuristic chi phí biên, lô ít chuyến hợp lệ nhất được xếp trước, tôn trọng R2–R5, R7 và khóa lô (R6); heuristic thất bại không có nghĩa kịch bản vô nghiệm (benchmark phân biệt «chứng minh vô nghiệm», «heuristic thất bại», «không rõ»). (3) **GREEDY**: heuristic chi phí biên có đường lui xe tải; lô xếp theo cut-off sớm nhất, mỗi lô chọn lựa chọn khả thi rẻ nhất (cộng chi phí cố định khi mở chuyến mới) và tôn trọng R2–R5, R7, khóa lô.
- Output: Chi phí kỳ vọng, tỷ lệ TEU đi sà lan, số chuyến mở, hiệu suất chuyến và mức tiết kiệm của kế hoạch tối ưu so với từng baseline (chỉ khi cả hai đều qua validator).
- Lỗi: Baseline không qua validator hoặc không dựng được → trạng thái NO_FEASIBLE_PLAN kèm lý do (NO_FEASIBLE_OPTION / VALIDATOR_REJECTED), không hiển thị chi phí.
- Tiêu chí đạt: Số liệu baseline trên giao diện khớp `f7_baselines.py` / `f7_benchmark.json` cho cùng đầu vào; mọi số đo hiện có là **synthetic**.
- Nguồn: `services/optimizer/src/bargelink_optimizer/f7_baselines.py`, `f7_benchmark.py`, `services/optimizer/benchmarks/f7/` (nhánh `feature/optimizer-f4`, commit `3bc0192`, `f4289c8`); README (F7) nêu «luật kinh nghiệm» nhưng repo **không** nói rõ tên đó ứng với baseline nào — GREEDY là heuristic gần nhất, cần TV1 xác nhận (OQ-07), TV4 không tự gán.
- UC: UC-06

**FR-F7-03 — Cùng điều kiện so sánh**

- Trạng thái: `DRAFT`
- Kích hoạt: Mọi lần so sánh.
- Input: Hai phương án.
- Kiểm tra/xử lý: Cùng lô, cùng dữ liệu, cùng giả định; nêu rõ đơn vị (VND, giờ, kgCO₂e).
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
- Kiểm tra/xử lý: Không hiển thị so sánh; nêu lý do.
- Output: Thông báo thay cho bảng so sánh.
- Lỗi: Kế hoạch infeasible hoặc thiếu dữ liệu → không hiển thị bảng so sánh, nêu lý do (INSUFFICIENT_DATA nếu thiếu dữ liệu).
- Tiêu chí đạt: Kế hoạch infeasible không hiển thị số so sánh.
- Nguồn: chưa có nguồn
- UC: UC-06

---

##### 4.9 F8 — Khóa lô và chạy lại (P1 – Nên có)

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

##### 4.10 F9 — Chia chi phí sà lan theo TEU (P1 – Nên có)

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

##### 4.11 F10 — Thống kê thời gian vận chuyển từ EIR (P1 – Nên có)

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

##### 4.12 F11 — Dashboard CO₂e (P1 – Nên có)

**FR-F11-01 — Chỉ số CO₂e theo kế hoạch**

- Trạng thái: `TBD_CONTRACT; NOT_PROVIDED`
- Kích hoạt: Người dùng mở dashboard CO₂e.
- Input: Kế hoạch và hệ số phát thải.
- Kiểm tra/xử lý: Hiển thị tổng kgCO₂e và kgCO₂e/TEU; phương pháp dự kiến theo GLEC v3.0 / ISO 14083; hệ số và phạm vi phát thải chưa có nguồn.
- Output: Chỉ số CO₂e có đơn vị và nguồn.
- Lỗi: Thiếu hệ số → không báo chỉ số thực tế.
- Tiêu chí đạt: Không hiển thị chỉ số CO₂e thực tế khi chưa có nguồn hệ số.
- Nguồn: README (F11), MILP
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

##### 4.13 F12 — What-if (P1 – Nên có)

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

##### 4.14 F13 — Xuất Excel / PDF (P1 – Nên có)

**FR-F13-01 — Xuất kế hoạch ra Excel**

- Trạng thái: `TBD_CONTRACT`
- Kích hoạt: Người dùng bấm «Xuất Excel».
- Input: Kế hoạch.
- Kiểm tra/xử lý: Nội dung và định dạng file chưa chốt; hiện Excel export chưa có (XLS nêu rõ).
- Output: File .xlsx.
- Lỗi: Lỗi tạo file → báo lỗi.
- Tiêu chí đạt: File mở được và số liệu khớp màn hình.
- Nguồn: README (F13), XLS
- UC: UC-11

**FR-F13-02 — Xuất báo cáo PDF**

- Trạng thái: `TBD_CONTRACT`
- Kích hoạt: Người dùng bấm «Xuất PDF».
- Input: Kế hoạch hoặc báo cáo.
- Kiểm tra/xử lý: Nội dung và định dạng chưa chốt.
- Output: File PDF.
- Lỗi: Lỗi tạo file → báo lỗi.
- Tiêu chí đạt: File mở được và số liệu khớp màn hình.
- Nguồn: README (F13)
- UC: UC-11

**FR-F13-03 — Nhãn dữ liệu và thời điểm trên file xuất**

- Trạng thái: `DRAFT`
- Kích hoạt: Mọi file xuất.
- Input: Kế hoạch.
- Kiểm tra/xử lý: File ghi nhãn dữ liệu (real/estimated/synthetic), thời điểm tạo và phiên bản kế hoạch (chưa có nguồn).
- Output: File có phần thông tin nguồn.
- Lỗi: File xuất từ kế hoạch synthetic thiếu nhãn synthetic hoặc thời điểm tạo → coi là lỗi (test FAIL).
- Tiêu chí đạt: File từ kế hoạch synthetic hiển thị nhãn synthetic.
- Nguồn: chưa có nguồn
- UC: UC-11

---

##### 4.15 F14 — Phân quyền (Có thể có (Optional))

**FR-F14-01 — Phân quyền người dùng**

- Trạng thái: `PENDING_APPROVAL`
- Kích hoạt: Chỉ khi nhóm quyết định đưa vào MVP.
- Input: Chưa có.
- Kiểm tra/xử lý: Ma trận vai trò (điều phối viên, ICD/sà lan, quản trị, cán bộ what-if) chưa được duyệt; mức «Có thể có».
- Output: PENDING_APPROVAL — chưa xác định; F14 chưa vào MVP.
- Lỗi: PENDING_APPROVAL — chưa xác định.
- Tiêu chí đạt: Không kiểm thử trong MVP trừ khi được duyệt.
- Nguồn: README (F14)
- UC: — F14 Optional, chưa được duyệt vào MVP; đề xuất «Quản lý tk & phân quyền» trên sơ đồ cũ không được vẽ trên sơ đồ mới vì chưa xác nhận vào MVP, chưa đánh mã UC

---

##### 4.16 F15 — Kết nối ePort (Ngoài phạm vi)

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

##### 4.17 Ngoại lệ và xử lý lỗi tổng hợp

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
| EX-08 | Xung đột khi nhập / trùng | FR-F2-05, FR-F3-09, FR-F1-02 | Rollback toàn bộ khi nhập Excel xung đột, không tự thử lại; nhận biết phiếu trùng; sửa mã làm vỡ tham chiếu bị từ chối | UC-01, UC-02, UC-03 |
| EX-09 | Thiếu dữ liệu để hiển thị chỉ số | FR-F6-02, FR-F6-04, FR-F6-05, FR-F9-01, FR-F10-03, FR-F11-01, FR-F11-02 | Hiển thị «không đủ dữ liệu / chưa có»; không bịa số (đặc biệt CO₂e khi chưa có nguồn hệ số) | UC-06, UC-08, UC-10 |
| EX-10 | Lỗi tạo file xuất | FR-F13-01, FR-F13-02 | Báo lỗi tạo file; file tạo ra phải mở được | UC-11 |

---

#### 5. Yêu cầu phi chức năng (NFR)

Các chỉ tiêu trong đề xuất được ghi là **TARGET**; chưa được đo, không được ghi là «đạt».

| Mã | Chủ đề | Yêu cầu | Trạng thái | Nguồn | Owner đo/xác nhận |
|---|---|---|---|---|---|
| NFR-01 | Hiệu năng giải | Với ≤120 lô, thời gian từ gửi kế hoạch đến có kết quả ≤60 giây (trọn luồng, mục tiêu Gate W7). | TARGET — chưa nghiệm thu; có số đo synthetic: benchmark F7 (nhánh `feature/optimizer-f4`), 120 lô × 10 seed validation, thời gian giải F5 trung bình 6,59 giây, tối đa 18,01 giây (giới hạn 60 giây); chưa đo trọn luồng gửi → kết quả và chưa có dữ liệu thật | UAT, DEC D13, `f7_benchmark.json` | TV1 |
| NFR-02 | Thời gian OCR | OCR một phiếu ≤5 giây. | TARGET — chưa đạt với scan/ảnh theo benchmark hiện có (p95 59–122 giây, max 671 giây) | UAT, OCR | TV3 |
| NFR-03 | Độ đúng số container | Số container đúng ≥95% trên ≥100 phiếu; số sai ISO 6346 luôn bị chặn chờ sửa. | TARGET — chưa đo; chỉ đo trên phiếu mô phỏng | UAT, OCRTP | TV3 |
| NFR-04 | Tính đúng | Khớp tính tay trên 3 lô và 1–2 chuyến; 0 vi phạm ràng buộc R1–R7. | TARGET — chưa nghiệm thu; có bằng chứng synthetic: F5 offline 8 ca đối chiếu vét cạn với SCIP (báo cáo 17/11/2026), F4 fixture đối chiếu số hữu tỉ độc lập, BASE OPTIMAL 0 vi phạm (04/12/2026); chưa có UAT 3 lô do TV4 chạy | UAT, `docs/reviews/f5-offline-verification-2026-11-17.md` | TV1, TV4 |
| NFR-05 | Phủ P0 trong demo | 100% chức năng P0 chạy trong demo. | TARGET — chưa đo | UAT | TV4 |
| NFR-06 | Đánh giá kịch bản | So sánh trên 30 tuần kịch bản (3 demand × 2 mùa × 5 seed); không cam kết trước mức tiết kiệm. | TARGET — chưa chạy bộ 30 tuần; benchmark F7 hiện có dùng thiết kế khác (4 cỡ lô 10/30/60/120 × 5 seed hiệu chỉnh + 10 seed kiểm định, 68 instance synthetic, audit 0 lỗi) | UAT, `f7_benchmark.json` | TV1 |
| NFR-07 | Tái lập | Cùng đầu vào và seed cho cùng kết quả; lưu seed, phiên bản solver, snapshot. | DRAFT | DB, DEC D13 | TV1, TV5 |
| NFR-08 | Minh bạch dữ liệu | Mọi bản ghi và kết quả hiển thị có nhãn dữ liệu và nguồn; không dùng dữ liệu chưa xác minh làm vận hành. | DRAFT | XLS, DB | TV2, TV5 |
| NFR-09 | Toàn vẹn dữ liệu | VND là số nguyên; thời gian ISO 8601; nhập dữ liệu insert-only trong một transaction. | DRAFT | DB, XLS | TV5 |
| NFR-10 | Riêng tư | Không lưu/trả biển số, tên khách hàng, tên tài xế; dịch vụ Python chỉ được NestJS gọi, không publish cổng ra ngoài. | DRAFT | OCR, EIR, ARCH | TV3, TV5 |
| NFR-11 | Xử lý lỗi | Lỗi trả theo định dạng chuẩn; giao diện có trạng thái loading, rỗng, lỗi cho các màn hình chính; không hiển thị kết quả giả khi dịch vụ lỗi. | DRAFT; TBD_CONTRACT (định dạng lỗi chi tiết) | ARCH, OCR | TV5, TV6 |
| NFR-12 | An toàn phụ thuộc | Rà các cảnh báo npm audit mức high của backend trước phát hành. | PENDING_APPROVAL | VER | TV1, TV5 |
| NFR-13 | Truy vết | Mỗi FR có ID, nguồn, trạng thái và liên kết tới UC. | DRAFT | PHIEU | TV4 |

---

#### 6. Yêu cầu dữ liệu

##### 6.1 Thực thể (theo thiết kế CSDL của TV5, DRAFT)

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

Tên bảng/cột là đề xuất thiết kế của TV5 (DB); TV4 chỉ trích dẫn, không đặt thêm trường. Mâu thuẫn đã phát hiện: enum mùa (OQ-10).

##### 6.2 Nhãn dữ liệu và đơn vị

| Nội dung | Quy định | Nguồn |
|---|---|---|
| Nhãn dữ liệu | real, estimated, synthetic; bắt buộc cùng sourceName | XLS, DB |
| Tiền | VND, số nguyên (numeric(18,0)), không dùng số thực | DB |
| Khoảng cách / thời gian | km (≥ 0) / giờ (> 0); null nếu chưa có nguồn | DB |
| Container | 20ft = 1 TEU, 40ft = 2 TEU | EIR, PLAN |
| Thời gian | ISO 8601; EIR không ghi múi giờ = Asia/Ho_Chi_Minh | XLS, OCR |
| Tọa độ | WGS84 (longitude, latitude) | XLS, DB |
| Phát thải | kgCO₂e; phương pháp GLEC v3.0 / ISO 14083 dự kiến; hệ số NOT_PROVIDED | MILP |

##### 6.3 Trạng thái dữ liệu nghiên cứu hiện có
- 12 điểm tọa độ nghiên cứu: RESEARCH_APPROVED nhưng PENDING và logistics_ready = false; không tuyến nào được duyệt cho xe container. *(ROUTE)*
- Cước sà lan, sức chở, lịch/thời gian: đã có bản nghiên cứu (23/11/2026) nhưng logistics_ready = false, f5_ready = false; thời gian thực tế UNDETERMINED. *(báo cáo research)*
- Mốc sign-off ban đầu chưa duyệt; riêng BASE sau đó đã APPROVED_RESEARCH_ONLY theo decision.json ngày 24/11, không phê duyệt vận hành (xem OQ-16). *(báo cáo TV1 scenario sign-off, 24/11/2026)*

---

#### 7. Giao diện và tích hợp

##### 7.1 Tám màn hình (TV6 là owner; ánh xạ F → màn hình là đề xuất TV4, TV6 xác nhận)

| Màn hình | F liên quan (đề xuất) | UC |
|---|---|---|
| Tổng quan | Chưa xác định (F4 nếu TV6 xác nhận) | UC-04 (nếu TV6 xác nhận) |
| Lô hàng | F2 | UC-02 |
| Số hóa EIR | F3 (F10 nếu TV6 xác nhận) | UC-03 |
| Lập kế hoạch | F5, F8 | UC-05, UC-07 |
| Kết quả | F6, F9, F13 | UC-06, UC-08, UC-11 |
| So sánh & xanh | F7, F11 | UC-06, UC-10 |
| What-if | F12 | UC-09 |
| Danh mục | F1 | UC-01 |

F14 và F15 không có màn hình. Bảng ánh xạ đầy đủ F ↔ FR ↔ UC ↔ màn hình nằm trong srs-uc-checklist.md (mục 4.2).

##### 7.2 Endpoint tham chiếu (phân biệt code hiện có với đề xuất)

Planning GET đã có code; public Planning POST vẫn đề xuất. Tên endpoint còn lại cần đối chiếu controller/contract của owner, không suy ra đã nghiệm thu từ bảng này.

| Endpoint | Mục đích | Nguồn | Trạng thái |
|---|---|---|---|
| GET /api/v1/health | Kiểm tra sống | ARCH | Có code |
| POST /api/v1/imports/excel | Nhập Excel (dryRun tùy chọn) | XLS | Đề xuất TV5, chưa được Technical Lead duyệt |
| GET /api/v1/plans, /plans/:id, /plans/:id/allocations | Đọc kế hoạch và phân bổ | PLAN | Đề xuất; chỉ đọc |
| POST /lo-hang/import, /hoa-von, /ke-hoach, /what-if, /eir/upload, GET /ke-hoach/:id, /ke-hoach/:id/so-sanh, PUT /eir/:id/xac-nhan | Danh sách TODO của TV5 | ARCH | Dự kiến; tên chưa thống nhất với hai dòng trên (OQ-09) |
| Dịch vụ OCR: GET /health, POST /v1/extract, /v1/validate, /v1/travel-times | OCR, kiểm tra, thời gian vận chuyển | OCR | Nguồn BA cũ ghi v0.2-proposed; baseline MVP TV5 dùng v0.3-proposed, còn chờ phê duyệt chính thức TV3/TV4 (xem F3 MVP overlay) |
| Optimizer: route F4/F5 | Hòa vốn, kế hoạch | OPT, DEC | F5: `POST /internal/v1/f5/solve` (ACCEPTED_BY_TV5, chờ xác minh tích hợp, OQ-11); F4: `POST /v1/breakeven` (nhánh `feature/optimizer-f4`) |

---

#### 8. Nghiệm thu và UAT

##### 8.1 Tiêu chí nghiệm thu theo chức năng

Tiêu chí dưới đây là **điều kiện cấp chức năng**, rút từ mục «Tiêu chí đạt» của từng FR (không thay thế chúng) và từ NFR. Mọi test case giữ **NOT_RUN**; chỉ ghi PASS/FAIL sau khi chạy thật (mục 8.2). «Điều kiện chặn» là nhãn khiến nghiệm thu chưa thể thực hiện hoặc chưa đầy đủ.

| F | Mức | Điều kiện nghiệm thu cấp chức năng | Căn cứ (FR / NFR) | Điều kiện chặn |
|---|---|---|---|---|
| F1 | P0 | Bản ghi hợp lệ được lưu; bản ghi sai hoặc thiếu nhãn/nguồn bị từ chối đúng trường; không tuyến nào hiển thị VERIFIED khi chưa có quyết định được duyệt; tuyến KNOWN_PROHIBITION luôn có cảnh báo | FR-F1-01…06, FR-F1-08 | FR-F1-07 NOT_PROVIDED (chưa nghiệm thu); FR-F1-04 PENDING_APPROVAL |
| F2 | P0 | Form và Excel đều tạo được lô hợp lệ; dry-run không ghi dữ liệu; lỗi báo theo từng ô; xung đột → rollback toàn bộ; số âm/không nguyên bị từ chối | FR-F2-01, FR-F2-04…09 | D5 (FR-F2-02), D14 (FR-F2-09) PENDING_APPROVAL |
| F3 | P0 | Số container sai ISO 6346 hoặc bất kỳ page record nào có lỗi chặn không thể confirm; confirm document-level lưu riêng OCR evidence và confirmed fields; OCR lỗi → báo lỗi, không trả kết quả giả; độ đúng ≥95% vẫn là TARGET | FR-F3-02, FR-F3-04, FR-F3-06, FR-F3-08; NFR-02, NFR-03; [F3 MVP baseline](f3-mvp-contract-v1.md) | TV5 chọn OCR `0.3-proposed` làm baseline triển khai nhưng chưa có phê duyệt TV3/TV4; phiếu thật chưa có (OQ-13); TC024–TC037 NOT_RUN |
| F4 | P0 | Kết quả khớp tính tay trên 3 lô trong sai số đã thỏa thuận; optimizer lỗi/timeout → không hiển thị số giả | FR-F4-01; NFR-04 | Công thức đã có trong code, chờ nghiệm thu (OQ-06) |
| F5 | P0 | 0 vi phạm R1–R7 theo validator độc lập; phương án cố tình sai bị validator bắt; β ngoài [0,1] bị từ chối; cùng đầu vào và seed cho cùng kết quả; ≤120 lô ≤60 giây là TARGET | FR-F5-01, FR-F5-08, FR-F5-10; NFR-01, NFR-04, NFR-07 | Contract F5 HTTP v1 ACCEPTED_BY_TV5 nhưng chờ xác minh tích hợp (OQ-11); D6, D12 PENDING_APPROVAL |
| F6 | P0 | Danh sách/chi tiết kế hoạch hiển thị đúng; ID sai định dạng → 400, không tồn tại → 404; kết quả chưa qua validator không hiển thị như hợp lệ; tuyến chưa VERIFIED có cảnh báo | FR-F6-01, FR-F6-03, FR-F6-06 | API đọc chỉ là đề xuất (OQ-09) |
| F7 | P0 | Hai phương án dùng cùng đầu vào, nêu nguồn và nhãn dữ liệu; không cam kết trước mức tiết kiệm | FR-F7-01, FR-F7-03, FR-F7-04; NFR-06 | Baseline đã có trong code; tên «luật kinh nghiệm» chờ TV1 (OQ-07) |
| F8 | P1 | Lô khóa giữ nguyên lựa chọn sau khi chạy lại; tập khóa mâu thuẫn cho thông báo vô nghiệm | FR-F8-01, FR-F8-02, FR-F8-03 | PENDING_APPROVAL |
| F9 | P1 | Tổng chi phí chia cho các lô bằng chi phí chuyến (chưa có nguồn); chuyến thiếu biểu phí hiệu lực không hiển thị phần chia | FR-F9-01, FR-F9-02 | Công thức TBD_CONTRACT |
| F10 | P1 | Bản ghi chưa confirmed không nằm trong cặp ghép; số nhận = số confirmed + chưa confirmed và = 2 × số cặp + số bị loại; nhóm ít mẫu không hiển thị min/mode/max; thống kê từ phiếu mô phỏng mang nhãn synthetic; không suy thời gian từ khoảng cách | FR-F10-01…05 | Ngưỡng số mẫu chưa chốt (PENDING_APPROVAL); dữ liệu EIR synthetic |
| F11 | P1 | Không hiển thị chỉ số CO₂e thực tế khi chưa có nguồn hệ số; mỗi chỉ số có chú thích nguồn; mỗi điểm trên đường chi phí–CO₂e truy vết được tới một kế hoạch | FR-F11-01…03 | Hệ số NOT_PROVIDED (OQ-14) |
| F12 | P1 | Tham số ngoài giới hạn bị từ chối; dữ liệu gốc không đổi sau what-if | FR-F12-01, FR-F12-02 | FR-F12-03 chưa kiểm thử được; giới hạn tham số chưa chốt |
| F13 | P1 | File Excel/PDF mở được và số liệu khớp màn hình; file từ kế hoạch synthetic hiển thị nhãn synthetic | FR-F13-01…03 | Nội dung file TBD_CONTRACT |
| F14 | Optional | Không nghiệm thu trong v0.1 | FR-F14-01 | PENDING_APPROVAL (OQ-17) |
| F15 | Ngoài phạm vi | Không nghiệm thu; không là chức năng đang triển khai | FR-F15-01 | Ngoài phạm vi |

##### 8.2 Nguyên tắc UAT
- Mọi test case giữ **NOT_RUN** cho đến khi có build, môi trường, dữ liệu test và xác nhận kỹ thuật; sau khi chạy mới cập nhật PASS/FAIL/BLOCKED kèm tester, ngày, phiên bản, bằng chứng.
- Chỉ dùng dữ liệu synthetic có nhãn khi chưa có dữ liệu thật được phép dùng.
- Không ghi nhận đạt NFR từ chỉ tiêu mục tiêu; cần kết quả đo, tập test và cấu hình máy (NFR-01 đến NFR-06).
- Tài liệu kiểm tra nền tảng hiện chỉ có các kiểm tra Foundation (VER); các chỉ tiêu nghiệp vụ và hiệu năng chưa đo.

---

#### 9. Vấn đề mở

| Mã | Vấn đề | Nhãn | Người phản hồi | Cần làm |
|---|---|---|---|---|
| OQ-01 | Nguồn cũ: SRS v0.1 cũ **tìm thấy** trong lịch sử Git (`381c8b8:docs/requirements/SRS_v0.1.md`, xóa ở `33a134d`, 29/10/2026). Nội dung Q1–Q7/P1–P6 **tìm thấy** ở [decision-register.md](#decisions) (nhánh `tv4/ba-srs-uat`, commit `9849c16`). **Chưa có nguồn trong repo:** đề xuất đồ án (xác nhận bởi [source-baseline-and-gaps.md](#baseline) GAP-01, nhánh `tv4/ba-srs-uat`); file gốc `bảng trả lời.docx`; file nguồn của sơ đồ UC cũ (chỉ có ảnh do nhóm gửi 01/12/2026); phiếu giao việc TV4-04/TV4-05 và `Bao_cao_ban_giao_TV4_Red_River.docx` (nhóm gửi ngoài Git). | NOT_PROVIDED (đề xuất đồ án, `bảng trả lời.docx`, file nguồn sơ đồ UC cũ) | TV4 / nhóm | Cung cấp đề xuất đồ án và `bảng trả lời.docx` nếu có; TV1 xác nhận có dùng `decision-register.md` thay `bảng trả lời.docx` làm nguồn Q1–Q7/P1–P6 không. TV4 đã đối chiếu phạm vi F1–F15 với SRS cũ. |
| OQ-02 | D5: một lô có thể trộn 20ft và 40ft không? Ảnh hưởng schema, mẫu Excel và FR-F2-02. | PENDING_APPROVAL | TV1 | Chốt D5. |
| OQ-03 | D6: K và ε để trống (null) nghĩa là không ràng buộc, khác 0. TV4 là người cần xác nhận cách kiểm thử UAT. Đề xuất TV4: chấp nhận cách hiểu này và kiểm thử 3 trường hợp (để trống, 0, giá trị dương). | PENDING_APPROVAL | TV4 → TV1 | TV4 xác nhận bằng văn bản sau khi nhóm đồng ý. |
| OQ-04 | D12: ràng buộc 40ft ≤ ⌊Q/2⌋ khi sức chở lẻ. | PENDING_APPROVAL | TV1 | Chốt D12. |
| OQ-05 | D14: cột π (penalty_vnd_per_container) trong lô và mẫu Excel F2. | PENDING_APPROVAL | TV4, TV2 | Xác nhận cột và nhãn dữ liệu mô phỏng. |
| OQ-06 | Công thức hòa vốn F4: **đã có** trong `breakeven.py` và contract f4.1 (APPROVED bởi TV1 01/11/2026, TV5 có 24 giờ phản đối — repo không ghi nhận kết quả); code nằm ở nhánh `feature/optimizer-f4`, chưa merge `main` (ở `main`, `breakeven.py` vẫn là stub 6 dòng). `f4-breakeven-spec.md` còn ghi «DRAFT v0.2, chưa triển khai» và dùng tên TRUCK/BARGE khác contract (ROAD/MULTIMODAL). Giá trị cước/phí thật chưa có: chỉ chạy được với synthetic. | PENDING_APPROVAL | TV1, TV5 | Merge nhánh vào `main`; cập nhật spec cho khớp contract; ghi nhận TV5 chấp nhận f4.1; cung cấp biểu phí thật. |
| OQ-07 | F7 «luật kinh nghiệm»: repo có 3 baseline ALL_ROAD, ALL_MULTIMODAL, GREEDY (`f7_baselines.py`) nhưng README chỉ nêu «luật kinh nghiệm» mà không nói baseline nào tương ứng. | PENDING_APPROVAL | TV1 | Xác nhận tên/phạm vi baseline hiển thị cho người dùng. |
| OQ-08 | Nhà xe và tham số hệ thống (F1) chưa có thực thể trong thiết kế CSDL. | NOT_PROVIDED | TV5, TV1 | Bổ sung hoặc loại khỏi F1. |
| OQ-09 | Tên route/endpoint chưa thống nhất giữa các tài liệu: architecture.md (/lo-hang/import, /hoa-von, /ke-hoach, /what-if) với excel-import-v1 (/api/v1/imports/excel) và planning-read-api-v1 (/api/v1/plans). | TBD_CONTRACT | TV5, TV1 | Thống nhất danh sách endpoint trước khi viết test API. |
| OQ-10 | Enum mùa không thống nhất: DB design dùng dry/wet/all_year; D4 dùng DRY/FLOOD. | TBD_CONTRACT | TV2, TV5 | Thống nhất enum và ranh giới mùa. |
| OQ-11 | Hợp đồng optimizer F5: `docs/api/f5-http-integration-contract-v1.md` ghi «TV5 BASELINE v1 — ACCEPTED_BY_TV5; Optimizer compatibility: PENDING_INTEGRATION_VERIFICATION»; service Python `planning-optimizer-http.v1` (input `f5-offline.1`) chỉ chạy kịch bản synthetic BASE đã duyệt, chưa có mTLS/auth, chưa production-ready (`services/optimizer/F5_HTTP_SERVICE_V1.md`). `optimizer-contract.md` vẫn ghi DRAFT v0.1 cho phần F5 và `milp-spec.md` ghi «Chưa triển khai solver» — lệch với code. | PENDING_APPROVAL | TV1, TV5 | Đồng bộ các tài liệu contract; chốt hủy/thử lại/state transition (OQ-18). |
| OQ-12 | Lịch sử yêu cầu gốc tham chiếu OCR v0.2-proposed. Baseline NestJS MVP hiện dùng v0.3-proposed theo quyết định TV5 ngày 10/12/2026; chưa phải phê duyệt chính thức TV3/TV4. Timeout `/v1/extract`, giới hạn đồng thời và mục tiêu ≤5 giây/phiếu vẫn cần nghiệm thu riêng. | RESOLVED_FOR_TV5_MVP_BASELINE; PENDING_APPROVAL (formal TV3/TV4 contract and performance) | TV3, TV4, TV5 | Đối chiếu schema Python/Frontend với baseline `docs/ba/f3-mvp-contract-v1.md`; chốt phê duyệt version, timeout/SLO và đo lại. |
| OQ-13 | Chưa có phiếu EIR thật; toàn bộ là mẫu mô phỏng (phương án B). Độ chính xác đo trên phiếu mô phỏng không suy ra phiếu thật. | NOT_PROVIDED | TV2, TV3 | Cung cấp phiếu thật (đã ẩn danh) nếu có. |
| OQ-14 | Hệ số CO₂e, phạm vi phát thải, phương pháp (GLEC v3.0 / ISO 14083 dự kiến). | NOT_PROVIDED | TV1, TV2 | Cung cấp nguồn hệ số. |
| OQ-15 | Chính sách định tuyến Q1–Q7/P1–P6: nội dung ở [decision-register.md](#decisions), **tất cả 13 mục PENDING_APPROVAL**. Kết quả tuyến mới nhất (`data/research/identity-routing-v1-2026-11-22`): 16/16 tuyến tính SUCCESS; so với baseline cũ **13/16 tuyến đổi khoảng cách, 3 không đổi** (KCN004/007/008 → PORT001_GATE); theo `truck_access_status`: 14 UNVERIFIED + 2 KNOWN_PROHIBITION (KCN004 và KCN005 → ICD001_GATE, mỗi tuyến 13 cạnh access=no); sau khi loại cạnh no/private: 16 UNVERIFIED; `verification_status` = PENDING 16/16, 0 VERIFIED, `logistics_ready` = false. | PENDING_APPROVAL | TV1, TV2 | Chốt chính sách và quy trình xác minh tuyến; không tự đổi trạng thái tuyến. |
| OQ-16 | Bộ `TV1_BASE_CONTROL_APPROVED_20261124` (thư mục `data/research/research-dataset-v1-2026-11-24/runs/base-control-approved-v1-2026-11-24/`, nhánh `main`): `decision.json` ghi **APPROVED_RESEARCH_ONLY** (24/11/2026, phạm vi so sánh chi phí–rủi ro–phát thải synthetic, không vận hành); 16 lô = 25 container = 38 TEU, 2 chuyến synthetic SYN_J1/J2 (48 TEU/chuyến). Đã chạy solver: `services/optimizer/evidence/base-control-milp-v1.json` (04/12/2026) **OPTIMAL**, 0 vi phạm, 9 lô xe thẳng + 7 lô đa phương thức (SYN_J1 11 TEU, SYN_J2 4 TEU), tổng 152.556.800 VND, 3.000 kgCO₂e, seed 20261124, SCIP 10.0.0; `base-control-http-v1.json` (05/12/2026) qua HTTP: 200, OPTIMAL, cùng tổng. Vẫn `logistics_ready` = false (`manifest.json`, `validation.json`, `verification.json`): giá xe/ICD là giả định, 32 giá ROAD_PRICE MISSING, MSC là giá có điều kiện (theo `report.md` cùng thư mục), lịch/cut-off/risk/CO₂ là synthetic. Phê duyệt này **không** phải phê duyệt vận hành. | PENDING_APPROVAL (dữ liệu vận hành); APPROVED_RESEARCH_ONLY (BASE, theo `decision.json`) | TV2, TV1 | Báo giá đúng OD, lịch hiện hành, số đo risk/CO₂ trước khi dùng cho vận hành. |
| OQ-17 | Câu hỏi gốc về đăng nhập, quyền quản trị/danh mục và role production được giữ để truy vết. Theo baseline TV5 ngày 10/12/2026, F3 MVP chỉ chạy local demo cô lập/controlled testing, không có public unauthenticated EIR mutation APIs, không giả lập reviewer identity hoặc production roles. | RESOLVED_FOR_LOCAL_F3_MVP; PENDING_APPROVAL (production auth/authorization, user roles, ownership and catalog permissions) | Cả nhóm; TV4/TV5 | Dùng `docs/ba/f3-mvp-contract-v1.md` cho ranh giới local. Trước production phải chốt login, role matrix, ownership/access và quyền sửa danh mục. |
| OQ-18 | Chạy lại, hủy, thử lại và chống submit trùng cho F5 chưa được định nghĩa. | PENDING_APPROVAL | TV1, TV5 | Định nghĩa vòng đời kế hoạch. |
| OQ-19 | Báo cáo kiểm tra nền tảng ghi backend npm audit còn 25 cảnh báo (4 mức high); khi bỏ gói dev còn 6 cảnh báo, trong đó 4 high; chưa được coi là PASS. | PENDING_APPROVAL | TV1, TV5 | Rà bản vá trước khi phát hành. |
| OQ-20 | Chỉ tiêu chưa nghiệm thu: ≤120 lô/≤60 giây (có số đo synthetic, xem NFR-01), OCR ≤5 giây/phiếu, đúng số container ≥95% trên ≥100 phiếu, khớp tính tay 3 lô; tất cả vẫn là TARGET. | TARGET | TV1, TV3 | Đo trọn luồng và ghi cấu hình máy, tập test. |
| OQ-21 | Hai cách đánh mã UC cùng tồn tại trong repo: UC-01…UC-11 (có gạch; sơ đồ cũ, SRS này) và UC01…UC12 (không gạch; `business-workflows.md`, [requirements-traceability-matrix.csv](#rtm), 22/11/2026). Cùng mã «UC04/UC05» chỉ EIR ở bản không gạch nhưng là hòa vốn/lập kế hoạch ở bản có gạch. Một số mã còn gom nhiều F khác nhau (xem bảng quy đổi ở use-case-specifications.md mục 3.1). | PENDING_APPROVAL | TV4, TV1 | Chốt một cách đánh mã; cập nhật workflow và RTM theo bảng quy đổi (cần nhóm đồng ý). |

---

#### 10. Phụ lục

##### 10.1 Liên kết F → FR → UC

| F | FR | UC |
|---|---|---|
| F1 | FR-F1-01, FR-F1-02, FR-F1-03, FR-F1-04, FR-F1-05, FR-F1-06, FR-F1-07, FR-F1-08 | UC-01 |
| F2 | FR-F2-01, FR-F2-02, FR-F2-03, FR-F2-04, FR-F2-05, FR-F2-06, FR-F2-07, FR-F2-08, FR-F2-09 | UC-02 |
| F3 | FR-F3-01, FR-F3-02, FR-F3-03, FR-F3-04, FR-F3-05, FR-F3-06, FR-F3-07, FR-F3-08, FR-F3-09 | UC-03 |
| F4 | FR-F4-01, FR-F4-02, FR-F4-03, FR-F4-04, FR-F4-05 | UC-04 |
| F5 | FR-F5-01, FR-F5-02, FR-F5-03, FR-F5-04, FR-F5-05, FR-F5-06, FR-F5-07, FR-F5-08, FR-F5-09, FR-F5-10, FR-F5-11 | UC-05 |
| F6 | FR-F6-01, FR-F6-02, FR-F6-03, FR-F6-04, FR-F6-05, FR-F6-06, FR-F6-07 | UC-06 |
| F7 | FR-F7-01, FR-F7-02, FR-F7-03, FR-F7-04, FR-F7-05 | UC-06 |
| F8 | FR-F8-01, FR-F8-02, FR-F8-03 | UC-07 |
| F9 | FR-F9-01, FR-F9-02 | UC-08 |
| F10 | FR-F10-01, FR-F10-02, FR-F10-03, FR-F10-04, FR-F10-05 | chưa có UC |
| F11 | FR-F11-01, FR-F11-02, FR-F11-03 | UC-10 |
| F12 | FR-F12-01, FR-F12-02, FR-F12-03 | UC-09 |
| F13 | FR-F13-01, FR-F13-02, FR-F13-03 | UC-11 |
| F14 | FR-F14-01 | — |
| F15 | FR-F15-01 | — |


<a id="use-cases"></a>

## 3. Đặc tả Use Case

### Đặc tả Use Case — Red River BargeLink

> **Trạng thái: DRAFT.** Các nhánh chưa được chốt ghi PENDING_APPROVAL; TV4 không tự xác nhận hành vi kỹ thuật.

| Mục | Nội dung |
|---|---|
| Tài liệu | TV4-05 — Đặc tả Use Case |
| Người soạn | TV4 |
| Sơ đồ | [use-case-overview.png](#diagram) · [use-case-overview.drawio](#diagram) |
| SRS | [srs-v0.1.md](#srs) |

#### 1. Actor

Actor theo sơ đồ UC cũ và phiếu giao việc.

| Mã | Actor | Ghi chú |
|---|---|---|
| A1 | Điều phối viên forwarder (Forwarder Coordinator) | Người dùng chính; nối với toàn bộ UC trên sơ đồ cũ |
| A2 | Đại diện ICD/sà lan (ICD/Barge Representative) | Chỉ nối với đề xuất «Cập nhật lịch & sức chứa ICD/sà lan» (chưa duyệt); nhiệm vụ PENDING_APPROVAL |
| A3 | Quản trị viên (Admin) | Nối với UC-01 và đề xuất «Quản lý tài khoản & phân quyền» (F14, Optional); quyền chi tiết PENDING_APPROVAL |
| A4 | Cán bộ quản lý (Management Staff) | Sơ đồ cũ nối với UC-06, UC-09, UC-10, UC-11; quyền chi tiết PENDING_APPROVAL |

Dịch vụ OCR và Dịch vụ Optimizer (Python) là **thành phần nội bộ** do NestJS gọi (ARCH); không vẽ như actor, chỉ nêu trong luồng.

#### 2. Danh sách Use Case

| UC | Tên | F | Mức | Actor | Nguồn mã |
|---|---|---|---|---|---|
| UC-01 | Quản lý danh mục | F1 | P0 – Bắt buộc | Điều phối viên forwarder; Quản trị viên (Admin) | giữ mã cũ |
| UC-02 | Nhập lô hàng tuần | F2 | P0 – Bắt buộc | Điều phối viên forwarder | giữ mã cũ |
| UC-03 | Số hóa và xác nhận EIR | F3 | P0 – Bắt buộc | Điều phối viên forwarder | giữ mã cũ |
| UC-04 | Tính hòa vốn xe tải – sà lan | F4 | P0 – Bắt buộc | Điều phối viên forwarder | giữ mã cũ |
| UC-05 | Lập kế hoạch phân bổ tuần | F5 | P0 – Bắt buộc | Điều phối viên forwarder | giữ mã cũ |
| UC-06 | Xem kết quả phân bổ và so sánh phương án | F6, F7 | P0 – Bắt buộc | Điều phối viên forwarder; Cán bộ quản lý (Management Staff) | giữ mã cũ; gộp F7 |
| UC-07 | Khóa lô và chạy lại kế hoạch | F8 | P1 – Nên có | Điều phối viên forwarder | giữ mã cũ |
| UC-08 | Phân bổ chi phí sà lan theo TEU | F9 | P1 – Nên có | Điều phối viên forwarder | giữ mã cũ |
| UC-09 | Phân tích kịch bản what-if | F12 | P1 – Nên có | Điều phối viên forwarder; Cán bộ quản lý (Management Staff) | giữ mã cũ |
| UC-10 | Xem dashboard CO₂e | F11 | P1 – Nên có | Điều phối viên forwarder; Cán bộ quản lý (Management Staff) | giữ mã cũ |
| UC-11 | Xuất kế hoạch/báo cáo | F13 | P1 – Nên có | Điều phối viên forwarder; Cán bộ quản lý (Management Staff) | giữ mã cũ |

F10 (P1) chưa có UC (F10 không có UC trên sơ đồ UC cũ của nhóm; chờ nhóm xác nhận). F14 (Optional) và F15 (ngoài phạm vi) không có UC được đánh mã: F14 chỉ xuất hiện như đề xuất chưa duyệt trên sơ đồ cũ (mục 4, cuối), F15 không được trình bày như chức năng đang triển khai.

#### 3. Đối chiếu UC cũ với F1–F15

Nguồn UC cũ: **ảnh sơ đồ Use Case cũ** do người dùng gửi (01/12/2026); danh sách UC-01–UC-11 và quan hệ actor được đọc từ ảnh. SRS cũ đã tìm thấy trong lịch sử Git; Q1–Q7/P1–P6 có trong Decision Register; đề xuất đồ án và file nguồn sơ đồ cũ chưa được cung cấp đầy đủ (OQ-01). Mã UC cũ được **giữ nguyên** cho 11 UC; F10 chưa có UC (chờ nhóm xác nhận).

| UC cũ | Tên UC cũ (đọc từ ảnh) | F tương ứng | UC mới | Ghi chú |
|---|---|---|---|---|
| UC-01 | Quản lý danh mục | F1 | UC-01 | Giữ |
| UC-02 | Nhập lô hàng tuần | F2 | UC-02 | Giữ; gộp nhập bằng form và bằng Excel trong cùng UC |
| UC-03 | Số hóa và xác nhận EIR | F3 | UC-03 | Giữ; gồm tải lên/OCR và xác nhận/sửa |
| UC-04 | Tính hòa vốn xe tải – sà lan | F4 | UC-04 | Giữ |
| UC-05 | Lập kế hoạch phân bổ tuần | F5 | UC-05 | Giữ |
| UC-06 | Xem kết quả phân bổ | F6 (và F7) | UC-06 | Giữ; gộp so sánh phương án (F7) vào UC-06 theo tài liệu use_case của nhóm |
| UC-07 | Khóa lô và chạy lại kế hoạch | F8 | UC-07 | Giữ |
| UC-08 | Phân bổ chi phí sà lan theo TEU | F9 | UC-08 | Giữ |
| UC-09 | Phân tích kịch bản what-if* | F12 | UC-09 | Giữ; dấu * trên sơ đồ cũ không có chú giải (NOT_PROVIDED) |
| UC-10 | Xem dashboard CO₂e | F11 | UC-10 | Giữ |
| UC-11 | Xuất kế hoạch/báo cáo | F13 | UC-11 | Giữ |
| (không có) | — | F10 | (chưa có UC) | F10 không có UC trên sơ đồ UC cũ; chờ nhóm xác nhận; không đánh mã |
| Đề xuất: Cập nhật lịch & sức chứa ICD/sà lan | (chưa có mã) | F1 (liên quan chuyến sà lan, FR-F1-06) | — | Đề xuất chưa duyệt; không đánh mã; PENDING_APPROVAL |
| Đề xuất: Quản lý tk & phân quyền | (chưa có mã) | F14 | — | Optional; chờ quyết định MVP (OQ-17) |
| — | — | F15 | — | Ngoài phạm vi; không vẽ như chức năng đang triển khai |

Ghi chú: báo cáo bàn giao của TV4 nhắc «UC04–UC05 / Workflow EIR», nhưng trên sơ đồ cũ UC-03 là EIR còn UC-04 là hòa vốn; cần sửa báo cáo cho khớp sơ đồ cũ.

#### 4. Đặc tả chi tiết

##### UC-01 — Quản lý danh mục

| Trường | Nội dung |
|---|---|
| ID | UC-01 |
| Tên | Quản lý danh mục |
| Chức năng (F) / mức | F1 / P0 – Bắt buộc |
| Actor | Điều phối viên forwarder; Quản trị viên (Admin) |
| Mục tiêu | Duy trì điểm nút, tuyến, biểu phí, chuyến sà lan có nguồn và hiệu lực. |
| Điều kiện trước | Người dùng đã vào được màn hình Danh mục. |
| Trigger | Chọn Thêm / Sửa / Ngừng hoạt động một bản ghi danh mục. |
| Điều kiện sau | Bản ghi được lưu với nhãn dữ liệu và nguồn; bản ghi ngừng hoạt động không còn xuất hiện làm lựa chọn mới. |
| FR liên quan | FR-F1-01, FR-F1-02, FR-F1-03, FR-F1-04, FR-F1-05, FR-F1-06, FR-F1-07, FR-F1-08 |
| BR liên quan | BR-01, BR-03, BR-10 |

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


##### UC-02 — Nhập lô hàng tuần

| Trường | Nội dung |
|---|---|
| ID | UC-02 |
| Tên | Nhập lô hàng tuần |
| Chức năng (F) / mức | F2 / P0 – Bắt buộc |
| Actor | Điều phối viên forwarder |
| Mục tiêu | Nhập lô xuất khẩu của tuần để đưa vào kế hoạch: từng lô bằng form, hoặc hàng loạt địa điểm, tuyến, biểu phí, lô hàng từ mẫu .xlsx. |
| Điều kiện trước | Đã có điểm nút đang hoạt động (UC-01); với Excel: có mẫu Excel hiện hành. |
| Trigger | Chọn Thêm lô ở màn hình Lô hàng; hoặc chọn tệp .xlsx và bấm Kiểm tra / Nhập. |
| Điều kiện sau | Form: lô được lưu với TEU tính ra, nhãn dữ liệu và nguồn. Excel: tất cả bản ghi được tạo hoặc không bản ghi nào; tệp không được lưu lâu dài. |
| FR liên quan | FR-F2-01, FR-F2-02, FR-F2-03, FR-F2-04, FR-F2-05, FR-F2-06, FR-F2-07, FR-F2-08, FR-F2-09 |
| BR liên quan | BR-01, BR-02, BR-03, BR-14 |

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


##### UC-03 — Số hóa và xác nhận EIR

| Trường | Nội dung |
|---|---|
| ID | UC-03 |
| Tên | Số hóa và xác nhận EIR |
| Chức năng (F) / mức | F3 / P0 – Bắt buộc |
| Actor | Điều phối viên forwarder |
| Mục tiêu | Số hóa phiếu EIR thành các trường đề xuất, và đảm bảo chỉ dữ liệu EIR đã được người dùng xác nhận mới được dùng tiếp. |
| Điều kiện trước | Có tệp PDF/JPEG/PNG của phiếu EIR. |
| Trigger | Chọn Tải phiếu EIR ở màn hình Số hóa EIR; sau đó rà bản ghi và sửa hoặc bấm Xác nhận / Từ chối. |
| Điều kiện sau | Bản ghi ở trạng thái confirmed hoặc rejected; chỉ bản ghi confirmed được dùng tiếp (ví dụ thống kê thời gian F10, chưa có UC); không dữ liệu nào được coi là xác nhận trước khi người dùng xác nhận. |
| FR liên quan | FR-F3-01, FR-F3-02, FR-F3-03, FR-F3-04, FR-F3-05, FR-F3-06, FR-F3-07, FR-F3-08, FR-F3-09 |
| BR liên quan | BR-04, BR-05, BR-13 |

**Luồng chính**

1. Người dùng chọn tệp và tải lên.
2. Hệ thống kiểm tra loại, kích thước, số trang.
3. Hệ thống gọi dịch vụ OCR nội bộ và nhận bản ghi pending kèm điểm tin cậy và lỗi kiểm tra.
4. Hệ thống hiển thị tệp gốc song song với trường trích xuất.
5. Người dùng xem các trường, điểm tin cậy, cảnh báo.
6. Người dùng sửa trường nếu cần.
7. Hệ thống kiểm tra lại ISO 6346 và các trường.
8. Người dùng bấm Xác nhận.
9. Hệ thống lưu bản ghi confirmed, giữ cả giá trị trích xuất và giá trị đã xác nhận.

**Luồng thay thế**

- A1. PDF có lớp chữ: dùng đường trích văn bản, điểm tin cậy 1,0 (không có nghĩa nội dung đúng).
- A2. PDF nhiều trang: mỗi trang một bản ghi.
- A3. Gợi ý sửa ký tự (O/0, I/1, S/5, B/8): chỉ hiện khi duy nhất; người dùng quyết định áp dụng.
- A4. Từ chối bản ghi: lưu trạng thái rejected.

**Luồng ngoại lệ**

- E1. Sai loại (400), quá lớn/nhiều trang (413), hỏng (422): báo lỗi rõ.
- E2. OCR engine không khả dụng (503): báo lỗi, không hiển thị kết quả giả.
- E3. Timeout hoặc phiếu quá chậm: báo lỗi, cho thử lại (ngân sách chờ PENDING_APPROVAL).
- E4. Biển số/tên khách/tài xế: không xuất hiện trong kết quả.
- E5. Số container sai ISO 6346 hoặc có lỗi chặn khác: can_confirm = false, khóa xác nhận cho đến khi sửa.
- E6. Cảnh báo VEHICLE_UNKNOWN: không chặn, người dùng quyết định.
- E7. Tải lại tệp đã có: nhận biết trùng theo nội dung.
- E8. EIR cần xác nhận nhưng người dùng chưa xác nhận: bản ghi giữ pending và không vào thống kê.

**Overlay UC-03 theo F3 MVP baseline TV5:** Mỗi file là một `PhieuEir` document; “mỗi trang một bản ghi” ở A2 được hiểu là OCR page records trong cùng document, không phải tự tạo business documents theo page. Confirm/reject ở cấp document; không partial confirm, mọi page bắt buộc phải đạt điều kiện; ambiguity nhiều container chặn confirm. Các trạng thái cuối MVP là `confirmed` hoặc `rejected`, không reopen. Raw file chỉ preview trong upload session, không có bảo đảm hiển thị lại sau session. Nội dung UC gốc phía trên được giữ nguyên làm lịch sử; xem [contract baseline](f3-mvp-contract-v1.md).


##### UC-04 — Tính hòa vốn xe tải – sà lan

| Trường | Nội dung |
|---|---|
| ID | UC-04 |
| Tên | Tính hòa vốn xe tải – sà lan |
| Chức năng (F) / mức | F4 / P0 – Bắt buộc |
| Actor | Điều phối viên forwarder |
| Mục tiêu | Biết nhanh một lô nên đi xe thẳng hay sà lan và điểm hòa vốn. |
| Điều kiện trước | Có lô và biểu phí/tuyến hiệu lực. |
| Trigger | Chọn lô và bấm Tính hòa vốn. |
| Điều kiện sau | Người dùng có kết quả hoặc thông báo rõ nguyên nhân thiếu. |
| FR liên quan | FR-F4-01, FR-F4-02, FR-F4-03, FR-F4-04, FR-F4-05 |
| BR liên quan | BR-01, BR-09, BR-10 |

**Luồng chính**

1. Người dùng chọn hoặc nhập lô.
2. Hệ thống kiểm tra đầu vào và gọi optimizer đồng bộ.
3. Optimizer trả status và số liệu.
4. Hệ thống hiển thị chi phí hai phương án và kết luận.

**Luồng thay thế**

- A1. Kết quả NO_BREAKEVEN: hiển thị không có điểm hòa vốn.
- A2. Chế độ demo dùng dữ liệu synthetic: kết quả mang nhãn synthetic.

**Luồng ngoại lệ**

- E1. INSUFFICIENT_DATA: nêu missing_items, không điền mặc định.
- E2. BARGE_RISK_INFEASIBLE hoặc BARGE_CAPACITY_INFEASIBLE: hiển thị theo status.
- E3. Timeout (10 giây theo contract f4.1; retry 1 lần khi lỗi kết nối, không retry khi timeout) hoặc optimizer lỗi: thông báo, cho thử lại.
- E4. Tuyến chưa VERIFIED: hiển thị cảnh báo kèm kết quả.
- E5. Công thức hòa vốn đã có trong code (`breakeven.py`, contract f4.1) nhưng chưa được TV4/TV5 nghiệm thu và chưa có dữ liệu thật (PENDING_APPROVAL).


##### UC-05 — Lập kế hoạch phân bổ tuần

| Trường | Nội dung |
|---|---|
| ID | UC-05 |
| Tên | Lập kế hoạch phân bổ tuần |
| Chức năng (F) / mức | F5 / P0 – Bắt buộc |
| Actor | Điều phối viên forwarder |
| Mục tiêu | Phân bổ các lô của tuần giữa xe tải và chuyến sà lan theo mục tiêu và mức rủi ro. |
| Điều kiện trước | Có lô trong tuần (UC-02/03) và dữ liệu tuyến, phí, chuyến. |
| Trigger | Chọn tuần và bấm Lập kế hoạch. |
| Điều kiện sau | Có kế hoạch ở một trong các trạng thái queued/running/succeeded/feasible/infeasible/timed_out/failed. |
| FR liên quan | FR-F5-01, FR-F5-02, FR-F5-03, FR-F5-04, FR-F5-05, FR-F5-06, FR-F5-07, FR-F5-08, FR-F5-09, FR-F5-10, FR-F5-11 |
| BR liên quan | BR-01, BR-06, BR-07, BR-08, BR-09, BR-10, BR-11, BR-15 |

**Luồng chính**

1. Người dùng chọn tập lô, chế độ mục tiêu (bản Optimizer hiện tại chỉ chạy `cheapest`; `balanced` và `green` bị từ chối), β, và (tùy chọn) K, ε, seed.
2. Hệ thống kiểm tra đầu vào và gửi tác vụ cho optimizer.
3. Hệ thống hiển thị trạng thái tác vụ.
4. Optimizer giải MILP; validator độc lập kiểm R1–R7.
5. Hệ thống lưu kế hoạch kèm seed, phiên bản solver, snapshot, và chuyển tới UC-06.

**Luồng thay thế**

- A1. K hoặc ε để trống: không ràng buộc (PENDING_APPROVAL, D6).
- A2. Người dùng không gửi seed: hệ thống sinh và lưu seed.

**Luồng ngoại lệ**

- E1. Thiếu dữ liệu (cước, lịch, π): INSUFFICIENT_DATA kèm mục thiếu.
- E2. Không có phương án khả thi: hiển thị infeasible, gợi ý chỉnh tham số.
- E3. Timeout hoặc failed: báo lỗi, cho phép chạy lại.
- E4. Validator phát hiện vi phạm: không hiển thị như kết quả hợp lệ.
- E5. Tuyến chưa VERIFIED: cảnh báo trong kế hoạch.
- E6. Bấm trùng lúc đang chạy: chỉ tạo một tác vụ (chưa có nguồn).
- E7. Hợp đồng HTTP nội bộ F5 v1 đã được TV5 chấp nhận, còn chờ xác minh tích hợp (OQ-11); route công khai tạo kế hoạch mới ở mức PROPOSED; quy tắc chuyển trạng thái, hủy, thử lại chưa định nghĩa (OQ-18): TBD_CONTRACT.
- E8. β ngoài [0,1] hoặc K/ε âm: từ chối, báo đúng trường (FR-F5-01, FR-F5-06).


##### UC-06 — Xem kết quả phân bổ và so sánh phương án

| Trường | Nội dung |
|---|---|
| ID | UC-06 |
| Tên | Xem kết quả phân bổ và so sánh phương án |
| Chức năng (F) / mức | F6, F7 / P0 – Bắt buộc |
| Actor | Điều phối viên forwarder; Cán bộ quản lý (Management Staff) |
| Mục tiêu | Hiểu kế hoạch (lô nào đi đâu, rủi ro, cảnh báo) và so sánh kế hoạch tối ưu với toàn bộ đi xe tải và luật kinh nghiệm. |
| Điều kiện trước | Có kế hoạch đã chạy (UC-05); để so sánh: kế hoạch khả thi. |
| Trigger | Mở màn hình Kết quả và chọn một kế hoạch; hoặc mở màn hình So sánh & xanh. |
| Điều kiện sau | Người dùng nắm kết quả và có bảng so sánh cùng điều kiện; có thể khóa lô (UC-07) hoặc xuất báo cáo (UC-11). Việc xem không thay đổi kế hoạch. |
| FR liên quan | FR-F6-01, FR-F6-02, FR-F6-03, FR-F6-04, FR-F6-05, FR-F6-06, FR-F6-07, FR-F7-01, FR-F7-02, FR-F7-03, FR-F7-04, FR-F7-05 |
| BR liên quan | BR-01, BR-06, BR-08, BR-10, BR-12, BR-15 |

**Luồng chính**

1. Người dùng chọn kế hoạch từ danh sách.
2. Hệ thống hiển thị bảng phân bổ, bản đồ tuyến, Gantt sà lan.
3. Hệ thống hiển thị xác suất lỡ tàu từng lô và cảnh báo.
4. Hệ thống hiển thị seed, phiên bản solver, nhãn dữ liệu.
5. Người dùng chọn so sánh phương án.
6. Hệ thống tính các phương án baseline trên cùng đầu vào.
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
- E7. (So sánh) Repo có 3 baseline (ALL_ROAD, ALL_MULTIMODAL, GREEDY) nhưng README chưa nói baseline nào là «luật kinh nghiệm» (OQ-07, PENDING_APPROVAL): không tự gán.
- E8. (So sánh) Không hiển thị con số tiết kiệm không đến từ kết quả chạy.
- E9. (So sánh) Tính baseline quá thời gian chờ hoặc dịch vụ lỗi: báo lỗi, cho phép thử lại, không hiển thị số giả. Ngưỡng thời gian chờ chưa có trong nguồn: PENDING_APPROVAL (chưa có nguồn).

##### UC-07 — Khóa lô và chạy lại kế hoạch

| Trường | Nội dung |
|---|---|
| ID | UC-07 |
| Tên | Khóa lô và chạy lại kế hoạch |
| Chức năng (F) / mức | F8 / P1 – Nên có |
| Actor | Điều phối viên forwarder |
| Mục tiêu | Giữ nguyên các lô đã chốt và tối ưu lại phần còn lại. |
| Điều kiện trước | Có kế hoạch (UC-06). |
| Trigger | Chọn lô và bấm Khóa, sau đó Chạy lại. |
| Điều kiện sau | Có kế hoạch mới trong đó lô khóa không đổi. |
| FR liên quan | FR-F8-01, FR-F8-02, FR-F8-03 |
| BR liên quan | BR-07, BR-15 |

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


##### UC-08 — Phân bổ chi phí sà lan theo TEU

| Trường | Nội dung |
|---|---|
| ID | UC-08 |
| Tên | Phân bổ chi phí sà lan theo TEU |
| Chức năng (F) / mức | F9 / P1 – Nên có |
| Actor | Điều phối viên forwarder |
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


##### UC-09 — Phân tích kịch bản what-if

| Trường | Nội dung |
|---|---|
| ID | UC-09 |
| Tên | Phân tích kịch bản what-if |
| Chức năng (F) / mức | F12 / P1 – Nên có |
| Actor | Điều phối viên forwarder; Cán bộ quản lý (Management Staff) |
| Mục tiêu | Xem tác động khi giá dầu, cước, phí hoặc tần suất sà lan thay đổi. |
| Điều kiện trước | Có kế hoạch gốc. |
| Trigger | Mở màn hình What-if và chọn tham số. |
| Điều kiện sau | Có kết quả what-if; dữ liệu gốc không đổi. |
| FR liên quan | FR-F12-01, FR-F12-02, FR-F12-03 |
| BR liên quan | BR-01, BR-12, BR-15 |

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


##### UC-10 — Xem dashboard CO₂e

| Trường | Nội dung |
|---|---|
| ID | UC-10 |
| Tên | Xem dashboard CO₂e |
| Chức năng (F) / mức | F11 / P1 – Nên có |
| Actor | Điều phối viên forwarder; Cán bộ quản lý (Management Staff) |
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


##### UC-11 — Xuất kế hoạch/báo cáo

| Trường | Nội dung |
|---|---|
| ID | UC-11 |
| Tên | Xuất kế hoạch/báo cáo |
| Chức năng (F) / mức | F13 / P1 – Nên có |
| Actor | Điều phối viên forwarder; Cán bộ quản lý (Management Staff) |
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

##### Đề xuất chưa duyệt trên sơ đồ cũ (không đánh mã UC, chưa có đặc tả)

| Đề xuất | Actor | F liên quan | Trạng thái |
|---|---|---|---|
| Cập nhật lịch & sức chứa ICD/sà lan | Đại diện ICD/sà lan (ICD/Barge Representative) | F1 (FR-F1-06, chuyến sà lan) | PENDING_APPROVAL |
| Quản lý tài khoản & phân quyền | Quản trị viên (Admin) | F14 (FR-F14-01) | Optional; PENDING_APPROVAL |

#### 5. Bảng liên kết F / FR / UC

| F | FR | Tên FR | UC | Trạng thái FR | Màn hình (đề xuất, TV6 xác nhận) |
|---|---|---|---|---|---|
| F1 | FR-F1-01 | Tạo điểm nút (KCN, ICD, cảng) | UC-01 | DRAFT; TBD_CONTRACT | Danh mục |
| F1 | FR-F1-02 | Sửa / ngừng hoạt động điểm nút | UC-01 | DRAFT; PENDING_APPROVAL | Danh mục |
| F1 | FR-F1-03 | Quản lý tuyến (đường bộ / đường thủy) | UC-01 | DRAFT; TBD_CONTRACT | Danh mục |
| F1 | FR-F1-04 | Hiển thị trạng thái xác minh tuyến đường bộ | UC-01 | DRAFT; PENDING_APPROVAL; NOT_PROVIDED | Danh mục |
| F1 | FR-F1-05 | Quản lý biểu phí có hiệu lực | UC-01 | DRAFT; TBD_CONTRACT | Danh mục |
| F1 | FR-F1-06 | Quản lý chuyến sà lan | UC-01 | DRAFT; PENDING_APPROVAL | Danh mục |
| F1 | FR-F1-07 | Quản lý nhà xe và tham số hệ thống | UC-01 | NOT_PROVIDED; TBD_CONTRACT | Danh mục |
| F1 | FR-F1-08 | Nhãn dữ liệu và giới hạn dùng dữ liệu chưa xác minh | UC-01 | DRAFT | Danh mục |
| F2 | FR-F2-01 | Nhập lô hàng bằng form | UC-02 | DRAFT; TBD_CONTRACT | Lô hàng |
| F2 | FR-F2-02 | Lô trộn 20ft và 40ft | UC-02 | PENDING_APPROVAL | Lô hàng |
| F2 | FR-F2-03 | Cung cấp mẫu Excel nhập liệu | UC-02 | DRAFT | Lô hàng |
| F2 | FR-F2-04 | Kiểm tra workbook không ghi (dry-run) | UC-02 | DRAFT; TBD_CONTRACT | Lô hàng |
| F2 | FR-F2-05 | Nhập Excel và ghi (insert-only, all-or-nothing) | UC-02 | DRAFT; TBD_CONTRACT | Lô hàng |
| F2 | FR-F2-06 | Báo lỗi nhập theo từng ô | UC-02 | DRAFT; TBD_CONTRACT | Lô hàng |
| F2 | FR-F2-07 | Giới hạn và an toàn file Excel | UC-02 | DRAFT | Lô hàng |
| F2 | FR-F2-08 | Nguồn gốc dữ liệu từng dòng nhập | UC-02 | DRAFT | Lô hàng |
| F2 | FR-F2-09 | Tiền phạt lỡ tàu theo lô (π) | UC-02 | PENDING_APPROVAL; TBD_CONTRACT | Lô hàng |
| F3 | FR-F3-01 | Tải lên phiếu EIR | UC-03 | DRAFT; TBD_CONTRACT | Số hóa EIR |
| F3 | FR-F3-02 | Trích xuất trường từ phiếu | UC-03 | DRAFT; PENDING_APPROVAL | Số hóa EIR |
| F3 | FR-F3-03 | Hiển thị song song bản gốc và kết quả OCR | UC-03 | DRAFT | Số hóa EIR |
| F3 | FR-F3-04 | Kiểm tra số container theo ISO 6346 | UC-03 | DRAFT | Số hóa EIR |
| F3 | FR-F3-05 | Gợi ý sửa ký tự nhầm | UC-03 | DRAFT | Số hóa EIR |
| F3 | FR-F3-06 | Người dùng sửa, xác nhận hoặc từ chối bản ghi | UC-03 | DRAFT; TBD_CONTRACT | Số hóa EIR |
| F3 | FR-F3-07 | Bảo vệ thông tin cá nhân trên phiếu | UC-03 | DRAFT; PENDING_APPROVAL | Số hóa EIR |
| F3 | FR-F3-08 | Lỗi dịch vụ và timeout OCR | UC-03 | DRAFT; PENDING_APPROVAL | Số hóa EIR |
| F3 | FR-F3-09 | Lưu phiếu và bản ghi EIR | UC-03 | DRAFT; TBD_CONTRACT | Số hóa EIR |
| F4 | FR-F4-01 | Tính hòa vốn nhanh một lô | UC-04 | DRAFT; PENDING_APPROVAL | Tổng quan (TV6 xác nhận) |
| F4 | FR-F4-02 | Công thức hòa vốn | UC-04 | DRAFT; PENDING_APPROVAL | Tổng quan (TV6 xác nhận) |
| F4 | FR-F4-03 | Các trạng thái kết quả hòa vốn | UC-04 | DRAFT; PENDING_APPROVAL | Tổng quan (TV6 xác nhận) |
| F4 | FR-F4-04 | Thiếu dữ liệu và dữ liệu giả lập | UC-04 | DRAFT; PENDING_APPROVAL | Tổng quan (TV6 xác nhận) |
| F4 | FR-F4-05 | Khoảng thời gian chờ và thử lại | UC-04 | DRAFT | Tổng quan (TV6 xác nhận) |
| F5 | FR-F5-01 | Tạo kế hoạch tuần | UC-05 | DRAFT; TBD_CONTRACT | Lập kế hoạch |
| F5 | FR-F5-02 | Mỗi lô được gán đúng một lựa chọn (R1) | UC-05 | DRAFT | Lập kế hoạch |
| F5 | FR-F5-03 | Sức chở chuyến sà lan (R2) | UC-05 | DRAFT; PENDING_APPROVAL | Lập kế hoạch |
| F5 | FR-F5-04 | Phù hợp cảng đích và thời gian (R3) | UC-05 | DRAFT | Lập kế hoạch |
| F5 | FR-F5-05 | Ngưỡng rủi ro lỡ tàu (R4) | UC-05 | DRAFT | Lập kế hoạch |
| F5 | FR-F5-06 | Giới hạn chuyến thuê nguyên (R5) và phát thải (R7) | UC-05 | PENDING_APPROVAL | Lập kế hoạch |
| F5 | FR-F5-07 | Chạy giải và trạng thái tác vụ | UC-05 | TBD_CONTRACT; PENDING_APPROVAL | Lập kế hoạch |
| F5 | FR-F5-08 | Validator độc lập trước khi hiển thị | UC-05 | DRAFT | Lập kế hoạch |
| F5 | FR-F5-09 | Không có phương án khả thi, timeout, lỗi | UC-05 | DRAFT; PENDING_APPROVAL | Lập kế hoạch |
| F5 | FR-F5-10 | Tái lập kết quả | UC-05 | DRAFT | Lập kế hoạch |
| F5 | FR-F5-11 | Nhãn dữ liệu của kế hoạch | UC-05 | DRAFT; PENDING_APPROVAL | Lập kế hoạch |
| F6 | FR-F6-01 | Xem danh sách và chi tiết kế hoạch | UC-06 | DRAFT; TBD_CONTRACT | Kết quả |
| F6 | FR-F6-02 | Bảng phân bổ | UC-06 | DRAFT; TBD_CONTRACT | Kết quả |
| F6 | FR-F6-03 | Bản đồ tuyến | UC-06 | DRAFT | Kết quả |
| F6 | FR-F6-04 | Gantt chuyến sà lan | UC-06 | DRAFT | Kết quả |
| F6 | FR-F6-05 | Xác suất lỡ tàu từng lô | UC-06 | DRAFT | Kết quả |
| F6 | FR-F6-06 | Cảnh báo và trạng thái kết quả | UC-06 | DRAFT; PENDING_APPROVAL | Kết quả |
| F6 | FR-F6-07 | Thông tin tái hiện kết quả | UC-06 | DRAFT | Kết quả |
| F7 | FR-F7-01 | So sánh với «toàn bộ đi xe tải» | UC-06 | DRAFT; TBD_CONTRACT | So sánh & xanh |
| F7 | FR-F7-02 | So sánh với các phương án cơ sở (baseline) khác | UC-06 | DRAFT; PENDING_APPROVAL | So sánh & xanh |
| F7 | FR-F7-03 | Cùng điều kiện so sánh | UC-06 | DRAFT | So sánh & xanh |
| F7 | FR-F7-04 | Không cam kết mức tiết kiệm | UC-06 | DRAFT | So sánh & xanh |
| F7 | FR-F7-05 | Không có phương án khả thi để so sánh | UC-06 | DRAFT | So sánh & xanh |
| F8 | FR-F8-01 | Khóa lô trong kế hoạch | UC-07 | DRAFT; PENDING_APPROVAL | Lập kế hoạch / Kết quả |
| F8 | FR-F8-02 | Chạy lại giữ nguyên lô đã khóa | UC-07 | DRAFT; TBD_CONTRACT | Lập kế hoạch / Kết quả |
| F8 | FR-F8-03 | Khóa mâu thuẫn | UC-07 | DRAFT; PENDING_APPROVAL | Lập kế hoạch / Kết quả |
| F9 | FR-F9-01 | Chia chi phí chuyến sà lan theo TEU | UC-08 | TBD_CONTRACT; DRAFT | Kết quả |
| F9 | FR-F9-02 | Dữ liệu thiếu khi chia chi phí | UC-08 | DRAFT | Kết quả |
| F10 | FR-F10-01 | Ghép phiếu EIR để tính thời gian vận chuyển | chưa có UC | DRAFT; PENDING_APPROVAL | Số hóa EIR (TV6 xác nhận) |
| F10 | FR-F10-02 | Lý do loại bản ghi | chưa có UC | DRAFT | Số hóa EIR (TV6 xác nhận) |
| F10 | FR-F10-03 | Thống kê theo nhóm và nhãn dữ liệu | chưa có UC | DRAFT; PENDING_APPROVAL | Số hóa EIR (TV6 xác nhận) |
| F10 | FR-F10-04 | Không suy duration từ khoảng cách | chưa có UC | DRAFT | Số hóa EIR (TV6 xác nhận) |
| F10 | FR-F10-05 | Dữ liệu EIR đang là synthetic | chưa có UC | DRAFT | Số hóa EIR (TV6 xác nhận) |
| F11 | FR-F11-01 | Chỉ số CO₂e theo kế hoạch | UC-10 | TBD_CONTRACT; NOT_PROVIDED | So sánh & xanh |
| F11 | FR-F11-02 | Đường chi phí – CO₂e | UC-10 | DRAFT; TBD_CONTRACT | So sánh & xanh |
| F11 | FR-F11-03 | Nhãn nguồn hệ số | UC-10 | DRAFT | So sánh & xanh |
| F12 | FR-F12-01 | Chọn tham số what-if | UC-09 | DRAFT; TBD_CONTRACT | What-if |
| F12 | FR-F12-02 | Chạy và so sánh với kịch bản gốc | UC-09 | DRAFT | What-if |
| F12 | FR-F12-03 | Ghi nhận kịch bản | UC-09 | TBD_CONTRACT; PENDING_APPROVAL | What-if |
| F13 | FR-F13-01 | Xuất kế hoạch ra Excel | UC-11 | TBD_CONTRACT | Kết quả |
| F13 | FR-F13-02 | Xuất báo cáo PDF | UC-11 | TBD_CONTRACT | Kết quả |
| F13 | FR-F13-03 | Nhãn dữ liệu và thời điểm trên file xuất | UC-11 | DRAFT | Kết quả |
| F14 | FR-F14-01 | Phân quyền người dùng | — | PENDING_APPROVAL | — |
| F15 | FR-F15-01 | Kết nối ePort | — | PENDING_APPROVAL | — |

F14 và F15 không có UC được đánh mã và không có màn hình. Sơ đồ **không dùng «include»/«extend»** vì không có quan hệ nào thực sự cần (phiếu: chỉ khi thực sự cần); khóa lô và xuất file được mô tả là UC riêng như sơ đồ cũ.

#### 6. Quy tắc nghiệp vụ tham chiếu

Danh sách BR-01 đến BR-15 xem [srs-v0.1.md](#srs) mục 3.

#### 7. Ghi chú về tình huống bắt buộc

| Tình huống | UC xử lý |
|---|---|
| Thiếu trường | UC-01 (E1), UC-02 (E1, E4), UC-05 (E1) |
| Dữ liệu sai (gồm số container sai ISO 6346) | UC-01 (E1), UC-02 (E2, E4), UC-03 (E5) |
| EIR cần xác nhận | UC-03 (E5, E8) |
| Không có phương án khả thi | UC-04 (E2), UC-05 (E2), UC-06 (E2, E6), UC-07 (E1) |
| Timeout | UC-03 (E3), UC-04 (E3), UC-05 (E3), UC-06 (E9) |
| Tuyến chưa VERIFIED | UC-01 (E3), UC-04 (E4), UC-05 (E5), UC-06 (E4) |


<a id="diagram"></a>

## 4. Sơ đồ UML Use Case — bản vẽ lại

[Tải file draw.io chỉnh sửa được, gồm 4 trang](diagrams/use-cases.drawio).
Mỗi trang có bản SVG vector và PNG; dùng cùng mô hình tọa độ, không dồn 11 UC lên một trang.

### 4.1. Actor và phạm vi

| Actor | Use Case liên kết |
|---|---|
| Điều phối viên forwarder | UC-01…UC-11 |
| Admin | UC-01; quyền chi tiết chờ xác nhận MVP |
| Cán bộ quản lý | UC-06, UC-09, UC-10, UC-11; quyền chi tiết chờ xác nhận MVP |
| Đại diện ICD/sà lan | Chưa có UC được chốt; ghi ở bảng để không tạo actor đứng rời hoặc liên kết suy đoán |

Actor–UC dùng association nét liền không mũi tên. Không có nguồn chứng minh actor kế thừa nhau nên không vẽ generalization. Quyền chờ duyệt được ghi chú bằng chữ, không dùng nét đứt association. OCR/Optimizer là thành phần nội bộ, không làm actor bên ngoài ranh giới toàn hệ thống.

### 4.2. Tổng quan P0

![Use Case P0](diagrams/use-cases-p0.png)

[SVG P0](diagrams/use-cases-p0.svg)

### 4.3. Tổng quan P1

![Use Case P1](diagrams/use-cases-p1.png)

[SVG P1](diagrams/use-cases-p1.svg)

F10 chưa có UC được chốt; không tạo lại UC-12. F14 Optional, F15 ngoài phạm vi.

### 4.4. Include / extend — phân rã UC-03

![Phân rã EIR](diagrams/use-cases-eir.png)

[SVG EIR](diagrams/use-cases-eir.svg)

| Quan hệ | Chiều mũi tên | Căn cứ hành vi |
|---|---|---|
| include | UC-03 → UC-03.A Trích xuất thông tin EIR | Luồng chính UC-03 bước 1–4; phải trích xuất để số hóa thành công |
| include | UC-03 → UC-03.B Rà soát & quyết định EIR | Luồng chính bước 5–9 và nhánh từ chối; không tự xác nhận kết quả OCR |
| extend | UC-03.C Sửa trường OCR → UC-03.B | Bước 6 “sửa nếu cần”; điều kiện: người dùng cần sửa. Điểm mở rộng của UC-03.B: sau khi xem trường trích xuất, trước xác nhận/từ chối |

UC-03.A/B/C là các hành vi được tách từ luồng UC-03 hiện có để mô hình hóa; không thêm UC cấp cao hoặc FR mới. Luồng bị lỗi hoặc người dùng bỏ dở có thể kết thúc trước hành vi include; include mô tả phần hành vi của luồng thực hiện bình thường, không bảo đảm mọi lần gọi đều thành công.

UC-03.B có thể hoàn thành bằng xác nhận hoặc từ chối, vì vậy không dùng include “Xác nhận” cho mọi trường hợp. Nếu có lỗi chặn thì không được xác nhận; bản pending/rejected không dùng cho thống kê F10.

### 4.5. Include — kiểm tra đầu vào UC-05

![Phân rã lập kế hoạch](diagrams/use-cases-planning.png)

[SVG lập kế hoạch](diagrams/use-cases-planning.svg)

UC-05 include UC-05.A Kiểm tra đầu vào kế hoạch, theo bước 2 của luồng chính. Đây là hành vi bắt buộc trước khi gửi tác vụ, kể cả khi kiểm tra kết thúc bằng báo lỗi.

“Có kế hoạch/lô/EIR từ trước” là tiền điều kiện; không vẽ UC-05 include UC-02, UC-03 hoặc UC-06. Không tự vẽ UC-07 extend UC-06 vì quy trình khóa/chạy lại có thể tạo kế hoạch riêng và tài liệu chưa chốt điểm mở rộng. P1 cũng không tự động đồng nghĩa extend.

Ký pháp đối chiếu [OMG UML 2.5.1, chương 18](https://www.omg.org/spec/UML/2.5.1/PDF): include trỏ đến hành vi được bao gồm; extend trỏ đến UC cơ sở và có điều kiện/điểm mở rộng. Bản vẽ diễn giải đặc tả hiện có để review, không phê duyệt quyền hoặc hợp đồng mới.

<a id="dictionary"></a>

## 5. Thuật ngữ và từ điển dữ liệu

### TỪ ĐIỂN NGHIỆP VỤ VÀ TỪ ĐIỂN DỮ LIỆU
**Dự án:** Red River BargeLink
**Mã tài liệu:** TV4-03
**Phiên bản:** 0.1
**Trạng thái:** DRAFT – READY_FOR_REVIEW
**Người soạn:** TV4 – BA/QA
**Phạm vi:** Từ điển nghiệp vụ và dữ liệu ở mức khái niệm

#### 1. Mục đích tài liệu

Tài liệu này thống nhất cách hiểu các thuật ngữ nghiệp vụ, khái niệm dữ liệu, trường thông tin và trạng thái được sử dụng trong dự án Red River BargeLink.

Mục tiêu:
- Giúp các thành viên BA, Backend, Frontend, tối ưu và QA sử dụng thống nhất thuật ngữ.
- Mô tả ý nghĩa nghiệp vụ của các nhóm dữ liệu chính.
- Ghi nhận đơn vị đo, quy ước dữ liệu và các quy tắc kiểm tra ở mức nghiệp vụ.
- Phân biệt thông tin có nguồn với nội dung đề xuất hoặc đang chờ xác nhận.

#### 2. Phạm vi và giới hạn sử dụng

Tài liệu mô tả dữ liệu ở mức khái niệm phục vụ phân tích nghiệp vụ và đặc tả SRS.

Tài liệu này **không phải**:
- Thiết kế cơ sở dữ liệu PostgreSQL.
- Đặc tả API request/response.
- Quy định tên trường chính thức trong mã nguồn.
- Quyết định phê duyệt các chính sách định tuyến Q1–Q7 hoặc P1–P6.

Tên trường minh họa trong tài liệu chỉ dùng để trao đổi nghiệp vụ. Việc sử dụng làm tên cột database hoặc field API phải được đối chiếu với contract hiện hành và người phụ trách kỹ thuật.

#### 3. Quy ước nguồn và trạng thái thông tin

| Nhãn | Ý nghĩa |
|---|---|
| SOURCE_BASED | Có căn cứ trong tài liệu nguồn hoặc repository hiện hành |
| PROPOSED | Đề xuất ở mức phân tích nghiệp vụ, chưa phải quy định chính thức |
| PENDING_APPROVAL | Nội dung cần người có thẩm quyền xác nhận |
| NOT_PROVIDED | Chưa có dữ liệu hoặc bằng chứng trong bộ nguồn được cung cấp |
| CONFLICT | Có thông tin chưa thống nhất giữa các nguồn, cần đối chiếu |

Một nội dung có thể đồng thời mang nhãn PROPOSED và PENDING_APPROVAL.

Không sử dụng nhãn APPROVED nếu chưa có bằng chứng phê duyệt.

#### 4. Nguyên tắc mô tả dữ liệu

Mỗi khái niệm hoặc trường dữ liệu cần thể hiện:
- Tên nghiệp vụ hoặc tên trường minh họa.
- Ý nghĩa và mục đích sử dụng.
- Nhóm dữ liệu.
- Đơn vị hoặc kiểu dữ liệu ở mức khái niệm nếu xác định được.
- Ràng buộc hoặc quy tắc kiểm tra.
- Ví dụ minh họa nếu có căn cứ.
- Nguồn và trạng thái thông tin.

Nếu chưa có đủ căn cứ để xác định kiểu dữ liệu, giá trị hợp lệ hoặc quy tắc kiểm tra, tài liệu ghi rõ NOT_PROVIDED hoặc PROPOSED thay vì tự đặt quy định.
#### 5. Danh mục thuật ngữ nghiệp vụ (Business Glossary)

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
| 16 | Baseline | Phương án hoặc bộ dữ liệu cơ sở dùng làm mốc tham chiếu khi so sánh kết quả | SOURCE_BASED |
| 17 | What-if | Phân tích tình huống giả định bằng cách thay đổi một hoặc nhiều điều kiện đầu vào để xem ảnh hưởng đến phương án | SOURCE_BASED |
| 18 | Cut-off time | Thời điểm giới hạn tiếp nhận hàng/chứng từ theo quy định của đơn vị khai thác; giá trị áp dụng cụ thể cần xác nhận | NOT_PROVIDED |
| 19 | CO₂e | Lượng phát thải khí nhà kính quy đổi về CO₂ tương đương | SOURCE_BASED |
| 20 | Break-even | Điểm hòa vốn dùng để so sánh hiệu quả chi phí giữa các phương án vận tải | SOURCE_BASED |

**Lưu ý:** Các thuật ngữ được ghi SOURCE_BASED cần được đối chiếu với tài liệu nguồn và repository khi đưa vào đặc tả chính thức. Những định nghĩa mang tính diễn giải hoặc chưa có quy định chi tiết không được xem là quyết định kỹ thuật đã phê duyệt.
#### 6. Từ điển dữ liệu nghiệp vụ (Business Data Dictionary)

Phần này mô tả các nhóm dữ liệu chính ở mức nghiệp vụ. Tên trường dưới đây là tên minh họa để thống nhất trao đổi; chưa mặc nhiên là tên cột database hoặc field API chính thức.

##### 6.1. Nhóm dữ liệu lô hàng (Shipment)

| Trường dữ liệu minh họa | Ý nghĩa nghiệp vụ | Đơn vị/kiểu khái niệm | Quy tắc hoặc ghi chú | Trạng thái |
|---|---|---|---|---|
| shipment_id | Mã định danh lô hàng | Mã | Cần có định danh để phân biệt lô hàng | PROPOSED |
| origin | Điểm đi hoặc nơi phát sinh container | Mã điểm/tên điểm | Đối chiếu danh mục điểm | SOURCE_BASED |
| destination | Điểm đến của lô hàng | Mã điểm/tên điểm | Đối chiếu danh mục điểm | SOURCE_BASED |
| container_type | Loại container | 20 ft/40 ft | Chỉ sử dụng loại có trong phạm vi dữ liệu được hỗ trợ | SOURCE_BASED |
| quantity | Số lượng container | Container | Giá trị phải là số nguyên dương; quy tắc chính thức cần đối chiếu | PROPOSED |
| teu | Sức chứa quy đổi | TEU | 20 ft = 1 TEU; 40 ft = 2 TEU | SOURCE_BASED |
| shipment_week | Tuần lập kế hoạch | Tuần/kỳ | Quy ước tuần cụ thể cần đối chiếu nguồn | NOT_PROVIDED |

##### 6.2. Nhóm dữ liệu điểm và mạng lưới logistics (Logistics Nodes)

| Trường dữ liệu minh họa | Ý nghĩa nghiệp vụ | Đơn vị/kiểu khái niệm | Quy tắc hoặc ghi chú | Trạng thái |
|---|---|---|---|---|
| node_id | Mã định danh điểm trong mạng lưới | Mã | Cần duy nhất trong phạm vi danh mục | PROPOSED |
| node_name | Tên điểm logistics | Văn bản | Sử dụng tên thống nhất trong danh mục | SOURCE_BASED |
| node_type | Loại điểm | KCN/ICD/Cảng/cổng | Giá trị cụ thể theo danh mục dự án | SOURCE_BASED |
| latitude | Vĩ độ vị trí điểm | Độ | Phải đối chiếu dữ liệu tọa độ nguồn | SOURCE_BASED |
| longitude | Kinh độ vị trí điểm | Độ | Phải đối chiếu dữ liệu tọa độ nguồn | SOURCE_BASED |
| gate_location | Vị trí cổng ra/vào | Tọa độ/điểm | Cần xác minh nếu vị trí snap cách xa cổng thực tế | PROPOSED |

##### 6.3. Nhóm dữ liệu tuyến đường (Road Route)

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

##### 6.4. Nhóm dữ liệu chi phí và biểu phí (Cost/Tariff)

| Trường dữ liệu minh họa | Ý nghĩa nghiệp vụ | Đơn vị/kiểu khái niệm | Quy tắc hoặc ghi chú | Trạng thái |
|---|---|---|---|---|
| cost_id | Mã định danh khoản chi phí | Mã | Tên trường minh họa | PROPOSED |
| transport_mode | Phương thức vận tải | Đường bộ/Đường thủy | Đối chiếu danh mục phương thức | SOURCE_BASED |
| cost_amount | Giá trị chi phí | Tiền tệ | Loại tiền tệ và cách tính cần đối chiếu nguồn | NOT_PROVIDED |
| cost_unit | Đơn vị tính chi phí | Theo chuyến/TEU/container | Chưa xác nhận đơn vị áp dụng cho từng khoản | NOT_PROVIDED |
| effective_period | Thời gian hiệu lực biểu phí | Khoảng thời gian | Quy tắc hiệu lực cần xác nhận | NOT_PROVIDED |

##### 6.5. Nhóm dữ liệu chuyến sà lan (Barge Trip)

| Trường dữ liệu minh họa | Ý nghĩa nghiệp vụ | Đơn vị/kiểu khái niệm | Quy tắc hoặc ghi chú | Trạng thái |
|---|---|---|---|---|
| trip_id | Mã định danh chuyến sà lan | Mã | Tên trường minh họa | PROPOSED |
| trip_schedule | Lịch chuyến | Ngày/giờ | Cần dữ liệu lịch khai thác thực tế | NOT_PROVIDED |
| capacity | Sức chứa chuyến | TEU/container | Cần xác nhận sức chứa theo từng loại phương tiện | NOT_PROVIDED |
| allocated_teu | Sức chứa đã phân bổ | TEU | Không vượt quá sức chứa được xác nhận | PROPOSED |
| barge_cost | Chi phí chuyến sà lan | Tiền tệ | Cách phân bổ chi phí cần theo quyết định nghiệp vụ | NOT_PROVIDED |

##### 6.6. Nhóm dữ liệu kế hoạch phân bổ (Allocation Plan)

| Trường dữ liệu minh họa | Ý nghĩa nghiệp vụ | Đơn vị/kiểu khái niệm | Quy tắc hoặc ghi chú | Trạng thái |
|---|---|---|---|---|
| plan_id | Mã định danh kế hoạch | Mã | Tên trường minh họa | PROPOSED |
| planning_period | Kỳ lập kế hoạch | Tuần/kỳ | Theo phạm vi kế hoạch tuần của dự án | SOURCE_BASED |
| shipment_reference | Lô hàng được đưa vào kế hoạch | Mã lô hàng | Phải tham chiếu lô hàng hợp lệ | PROPOSED |
| assigned_mode | Phương thức được phân bổ | Đường bộ/Đường thủy | Theo phương án được hệ thống lập ra | SOURCE_BASED |
| assigned_route | Tuyến được phân bổ | Mã tuyến | Không xem tuyến là VERIFIED khi chưa có bằng chứng xác minh | SOURCE_BASED |
| plan_status | Trạng thái kế hoạch | Trạng thái | Danh mục trạng thái chính thức cần đối chiếu | PROPOSED |

##### 6.7. Nhóm dữ liệu chứng từ EIR (EIR Record)

| Trường dữ liệu minh họa | Ý nghĩa nghiệp vụ | Đơn vị/kiểu khái niệm | Quy tắc hoặc ghi chú | Trạng thái |
|---|---|---|---|---|
| eir_id | Mã định danh bản ghi EIR | Mã | Tên trường minh họa | PROPOSED |
| eir_file | Tệp hình ảnh hoặc tài liệu EIR | Tệp | Nguồn chứng từ đầu vào | SOURCE_BASED |
| extracted_data | Thông tin được OCR trích xuất | Nhóm trường dữ liệu | Cần người dùng kiểm tra và xác nhận theo quy trình | SOURCE_BASED |
| container_reference | Mã container ghi trên EIR | Văn bản | Cần kiểm tra theo quy tắc mã container áp dụng | SOURCE_BASED |
| event_time | Thời điểm ghi nhận sự kiện | Ngày/giờ | Cần đối chiếu định dạng và múi giờ | NOT_PROVIDED |
| confirmation_status | Trạng thái xác nhận thông tin EIR | Trạng thái | Danh mục trạng thái chính thức cần xác nhận | PROPOSED |

**Lưu ý:** Các trường ở trên mô tả nhu cầu thông tin nghiệp vụ, không khẳng định tất cả đã tồn tại trong ứng dụng hoặc database. Các giá trị chưa có nguồn cần được xác nhận trước khi sử dụng trong SRS, API hoặc thiết kế kỹ thuật.
#### 7. Quy ước dữ liệu và quy tắc kiểm tra

##### 7.1. Quy ước đơn vị đo

| Dữ liệu | Đơn vị/quy ước | Ghi chú | Trạng thái |
|---|---|---|---|
| Chiều dài tuyến đường | Mét (m) | Thử nghiệm định tuyến sử dụng trường length với đơn vị mét | SOURCE_BASED |
| Thời gian di chuyển | Giờ (h) | duration_h hiện đang để trống trong dữ liệu được rà soát | SOURCE_BASED |
| Sức chứa container | TEU | Container 20 ft = 1 TEU; container 40 ft = 2 TEU | SOURCE_BASED |
| Số lượng container | Container | Là số lượng đơn vị container; quy tắc kiểm tra chi tiết cần xác nhận | PROPOSED |
| Tọa độ địa lý | Vĩ độ, kinh độ | Đối chiếu với dữ liệu mạng lưới và vị trí điểm | SOURCE_BASED |
| Chi phí | Đơn vị tiền tệ | Loại tiền và quy tắc quy đổi chưa được xác nhận | NOT_PROVIDED |
| Phát thải | CO₂e | Cách tính và hệ số phát thải cần có nguồn xác nhận | NOT_PROVIDED |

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

#### 8. Các nội dung cần xác nhận

| STT | Nội dung cần xác nhận | Lý do | Trạng thái |
|---|---|---|---|
| 1 | Tên trường dữ liệu chính thức trong database và API | Tên trong tài liệu hiện là tên minh họa | NOT_PROVIDED |
| 2 | Quy ước xác định tuần lập kế hoạch | Chưa có định nghĩa đầy đủ về kỳ kế hoạch | NOT_PROVIDED |
| 3 | Loại tiền tệ và đơn vị tính chi phí | Cần thống nhất trước khi đặc tả tính toán | NOT_PROVIDED |
| 4 | Cấu trúc và danh mục trạng thái kế hoạch | Cần đối chiếu với thiết kế và contract hiện hành | NOT_PROVIDED |
| 5 | Định dạng thời gian và múi giờ của EIR | Chưa có quy định nguồn đầy đủ | NOT_PROVIDED |
| 6 | Hệ số và phương pháp tính CO₂e | Cần nguồn dữ liệu và phương pháp tính được xác nhận | NOT_PROVIDED |
| 7 | Quy tắc kiểm tra dữ liệu bắt buộc của từng nhóm nghiệp vụ | Cần đối chiếu với yêu cầu chức năng và quyết định được duyệt | PENDING_APPROVAL |

#### 9. Nguồn tham chiếu

1. BA.docx – Phân công nhiệm vụ và yêu cầu bàn giao TV4.
2. Bảng trả lời rà soát định tuyến – Cơ sở cho các thuật ngữ và dữ liệu liên quan đến tuyến đường, kết quả thử nghiệm và chính sách P1–P6.
3. Red_River_BargeLink_Bao_cao_ban_giao_TV4.docx – Tài liệu bàn giao và phân tích nghiệp vụ trước đó.
4. Repository Red River BargeLink – Các tài liệu hiện hành trong `docs/`, `data/` và các thư mục liên quan.

**Trạng thái tài liệu:** DRAFT – READY_FOR_REVIEW. Tài liệu cần được đối chiếu với nguồn dự án và các quyết định được phê duyệt trước khi sử dụng làm căn cứ đặc tả chính thức.


<a id="workflows"></a>

## 6. Quy trình nghiệp vụ

### BUSINESS WORKFLOWS – RED RIVER BARGELINK

- **Mã tài liệu:** TV4-06
- **Phiên bản:** 0.1
- **Người soạn:** TV4 – BA/QA
- **Trạng thái:** DRAFT – READY_FOR_REVIEW
- **Phạm vi:** Mô tả quy trình nghiệp vụ dự kiến của Red River BargeLink.

---

#### 1. Mục đích

Tài liệu mô tả các quy trình nghiệp vụ chính của Red River BargeLink, từ tiếp nhận thông tin lô hàng, kiểm tra dữ liệu, xử lý thông tin EIR, lập phương án phân bổ container giữa đường bộ và đường thủy, đến xem xét và lựa chọn phương án vận chuyển.

Tài liệu là cơ sở để:
- Thống nhất cách hiểu quy trình giữa BA, Developer và QA.
- Xác định đầu vào, hoạt động xử lý, đầu ra và điểm kiểm soát.
- Làm cơ sở xây dựng Use Case, UI Acceptance và UAT Test Cases.

#### 2. Phạm vi và nguyên tắc

##### 2.1. Phạm vi nghiệp vụ

Quy trình tập trung vào:
- Container hàng xuất khẩu loại 20 ft và 40 ft.
- Tuyến vận tải Bắc Ninh – Hải Phòng.
- Lập kế hoạch phân bổ theo tuần.
- So sánh phương án vận tải đường bộ và phương án kết hợp sà lan.
- Số hóa thông tin phiếu EIR bằng OCR, có bước người dùng kiểm tra và xác nhận.
- Hiển thị kết quả phân bổ, tuyến đường và thông tin rủi ro theo dữ liệu có sẵn.

##### 2.2. Nguyên tắc

1. Người điều phối Forwarder là người xem xét và quyết định phương án cuối cùng.
2. Dữ liệu OCR không tự động được xem là dữ liệu đã xác nhận.
3. Không tự suy ra thời gian vận chuyển từ chiều dài tuyến đường.
4. Kết quả định tuyến CHANGED hoặc UNCHANGED không đồng nghĩa với VERIFIED.
5. Không sử dụng dữ liệu giả lập như dữ liệu thực tế.
6. Nội dung chưa có nguồn hoặc chưa được phê duyệt phải giữ trạng thái NOT_PROVIDED hoặc PENDING_APPROVAL.

#### 3. Các tác nhân tham gia

| Tác nhân | Vai trò trong quy trình | Trạng thái |
|---|---|---|
| Forwarder Coordinator | Nhập, kiểm tra dữ liệu lô hàng; theo dõi và xem xét kế hoạch phân bổ | SOURCE_BASED |
| ICD/Barge Representative | Thông tin liên quan đến ICD, sà lan và hoạt động vận tải đường thủy | NOT_PROVIDED |
| Admin | Quản lý danh mục và dữ liệu hệ thống | PENDING_APPROVAL |
| Management Staff | Xem xét phương án và thông tin phục vụ ra quyết định | PENDING_APPROVAL |

Lưu ý: Vai trò và quyền hạn chi tiết của các tác nhân ngoài Forwarder Coordinator cần được đối chiếu và xác nhận với nhóm.

#### 4. Quy trình tổng thể

##### 4.1. Luồng nghiệp vụ chính

```text
BẮT ĐẦU
   |
   v
Tiếp nhận thông tin lô hàng
   |
   v
Nhập dữ liệu thủ công hoặc Excel
   |
   v
Kiểm tra dữ liệu đầu vào
   |
   +---- Dữ liệu không hợp lệ
   |          |
   |          v
   |    Thông báo lỗi và yêu cầu chỉnh sửa
   |          |
   |          +---- Quay lại kiểm tra
   |
   v
Dữ liệu hợp lệ
   |
   v
Tiếp nhận phiếu EIR (nếu có)
   |
   v
OCR trích xuất thông tin
   |
   v
Người dùng kiểm tra và xác nhận EIR
   |
   v
Chuẩn bị dữ liệu lập kế hoạch
   |
   v
Lập phương án phân bổ container
   |
   v
Hiển thị kết quả phân bổ và thông tin so sánh
   |
   v
Người điều phối xem xét phương án
   |
   v
Lựa chọn phương án phù hợp
   |
   v
KẾT THÚC
```

**Lưu ý:** Đây là luồng nghiệp vụ tổng quát. Điều kiện bắt buộc của từng bước, cách xử lý ngoại lệ và cơ chế lưu kế hoạch cần được xác nhận qua đặc tả chức năng và quyết định của nhóm.

#### 5. Chi tiết các quy trình nghiệp vụ

##### 5.1. WF01 – Tiếp nhận và quản lý dữ liệu lô hàng

**Mục tiêu:** Tiếp nhận thông tin lô hàng phục vụ lập kế hoạch vận tải.

**Tác nhân chính:** Forwarder Coordinator.

**Đầu vào:**
- Thông tin lô hàng do người dùng cung cấp.
- Dữ liệu nhập từ file Excel theo mẫu.
- Thông tin container 20 ft và 40 ft.

**Các bước:**
1. Người điều phối truy cập chức năng quản lý lô hàng.
2. Nhập thông tin lô hàng hoặc tải file Excel theo mẫu.
3. Hệ thống tiếp nhận dữ liệu.
4. Hệ thống kiểm tra các thông tin đầu vào theo quy tắc dữ liệu được xác nhận.
5. Nếu dữ liệu không hợp lệ, hệ thống thông báo để người dùng kiểm tra và chỉnh sửa.
6. Nếu dữ liệu hợp lệ, dữ liệu được sử dụng cho bước chuẩn bị kế hoạch.

**Đầu ra:** Dữ liệu lô hàng đã qua kiểm tra theo các quy tắc được xác nhận.

**Ngoại lệ và lưu ý:**
- Danh sách trường bắt buộc và định dạng Excel cần đối chiếu contract.
- Không tự đặt tên trường dữ liệu chính thức khi chưa có nguồn xác nhận.

**Liên kết:** UC-02.

##### 5.2. WF02 – Số hóa và xác nhận thông tin EIR

**Mục tiêu:** Hỗ trợ chuyển đổi thông tin trên phiếu EIR thành dữ liệu phục vụ nghiệp vụ.

**Tác nhân chính:** Forwarder Coordinator.

**Đầu vào:** Phiếu EIR được cung cấp dưới dạng dữ liệu đầu vào phù hợp.

**Các bước:**
1. Người dùng tải phiếu EIR lên hệ thống.
2. Hệ thống thực hiện OCR để trích xuất thông tin.
3. Hệ thống hiển thị kết quả trích xuất.
4. Người dùng kiểm tra nội dung OCR.
5. Người dùng chỉnh sửa thông tin chưa chính xác nếu cần.
6. Người dùng xác nhận thông tin sau khi kiểm tra.
7. Thông tin được xác nhận mới được sử dụng cho nghiệp vụ tiếp theo.

**Đầu ra:** Thông tin EIR đã được người dùng kiểm tra và xác nhận.

**Ngoại lệ và lưu ý:**
- Không mặc nhiên xem kết quả OCR là dữ liệu chính xác.
- Cơ chế xử lý ảnh không đọc được, OCR lỗi hoặc thiếu trường cần được xác nhận.
- Không tự đặt ngưỡng độ chính xác OCR.

**Liên kết:** UC-03.

##### 5.3. WF03 – Chuẩn bị và lập kế hoạch phân bổ container

**Mục tiêu:** Hỗ trợ lập kế hoạch phân bổ container giữa vận tải đường bộ và vận tải đường thủy bằng sà lan.

**Tác nhân chính:** Forwarder Coordinator.

**Đầu vào:**
- Dữ liệu lô hàng đã được kiểm tra.
- Danh mục điểm đi, điểm đến và thông tin mạng lưới logistics.
- Dữ liệu tuyến đường bộ.
- Dữ liệu lịch và sức chứa sà lan nếu được cung cấp.
- Các tham số nghiệp vụ đã được xác nhận.

**Các bước:**
1. Người điều phối chuẩn bị dữ liệu đầu vào.
2. Hệ thống tiếp nhận dữ liệu phục vụ lập kế hoạch.
3. Hệ thống thực hiện lập phương án phân bổ theo mục tiêu và ràng buộc đã được nhóm xác nhận.
4. Hệ thống trả kết quả phân bổ.
5. Nếu không tìm được phương án phù hợp, hệ thống cần thể hiện trạng thái không khả thi hoặc thông báo tương ứng theo quy tắc được phê duyệt.
6. Người điều phối xem xét kết quả.

**Đầu ra:** Phương án phân bổ container hoặc thông tin cho biết chưa tìm được phương án phù hợp.

**Ngoại lệ và lưu ý:**
- Các quy tắc R1–R7 và contract F5 cần được xác nhận trước khi đặc tả chi tiết.
- Đã có bộ nghiên cứu lịch/sức chở; chưa đồng nghĩa dữ liệu vận hành được duyệt. Riêng BASE là APPROVED_RESEARCH_ONLY; xem OQ-16.
- Không tự giả định hệ thống luôn tìm được phương án khả thi.

**Liên kết:** UC-04, UC-05.

##### 5.4. WF04 – Hiển thị và đánh giá phương án phân bổ

**Mục tiêu:** Giúp người điều phối xem xét kết quả lập kế hoạch và thông tin liên quan.

**Tác nhân chính:** Forwarder Coordinator.

**Đầu vào:** Kết quả phân bổ, dữ liệu tuyến đường và các thông tin so sánh có sẵn.

**Các bước:**
1. Người điều phối mở kết quả kế hoạch.
2. Hệ thống hiển thị thông tin phân bổ theo phạm vi dữ liệu và chức năng hiện có.
3. Người dùng xem thông tin tuyến đường và cảnh báo rủi ro nếu có.
4. Người dùng xem xét phương án đề xuất.
5. Người dùng đánh giá và lựa chọn phương án phù hợp.

**Đầu ra:** Thông tin phục vụ người điều phối xem xét và lựa chọn phương án.

**Ngoại lệ và lưu ý:**
- Không tự tạo thời gian vận chuyển khi dữ liệu duration_h đang để trống.
- Không hiển thị tuyến đường là VERIFIED nếu chưa có bằng chứng xác minh.
- Thông tin Gantt và lịch sà lan phụ thuộc dữ liệu thời gian và lịch được xác nhận.

**Liên kết:** UC-06.

##### 5.5. WF05 – So sánh phương án vận tải

**Mục tiêu:** Hỗ trợ so sánh phương án vận tải đường bộ và phương án kết hợp đường bộ – đường thủy.

**Tác nhân chính:** Forwarder Coordinator.

**Đầu vào:**
- Phương án phân bổ đề xuất.
- Phương án vận tải đường bộ.
- Dữ liệu chi phí và thông tin so sánh có nguồn xác nhận.

**Các bước:**
1. Người điều phối truy cập chức năng so sánh phương án.
2. Hệ thống tiếp nhận các phương án và dữ liệu liên quan.
3. Hệ thống hiển thị thông tin so sánh theo tiêu chí đã được xác nhận.
4. Người điều phối xem xét kết quả.
5. Người điều phối lựa chọn phương án phù hợp.

**Đầu ra:** Kết quả so sánh phục vụ ra quyết định.

**Ngoại lệ và lưu ý:**
- Công thức chi phí và điểm hòa vốn cần được xác nhận.
- Không tự tạo giá cước, phụ phí hoặc đơn vị tiền tệ.
- Phương án theo luật kinh nghiệm cần có nguồn và quy tắc xác nhận.

**Liên kết:** UC-04, UC-06.

##### 5.6. WF06 – Theo dõi, xem xét và quản lý kế hoạch

**Mục tiêu:** Hỗ trợ người điều phối theo dõi và xem xét kế hoạch đã lập.

**Tác nhân chính:** Forwarder Coordinator.

**Đầu vào:** Kế hoạch phân bổ và thông tin trạng thái kế hoạch nếu có.

**Các bước:**
1. Người điều phối truy cập danh sách kế hoạch.
2. Hệ thống hiển thị thông tin kế hoạch theo dữ liệu hiện có.
3. Người điều phối xem xét phương án và các thông tin liên quan.
4. Nếu có nhu cầu điều chỉnh, người dùng thực hiện theo chức năng và quy tắc được phê duyệt.
5. Việc khóa lô và tối ưu lại chỉ được thực hiện khi quy tắc nghiệp vụ và quyền hạn đã được xác nhận.

**Đầu ra:** Thông tin kế hoạch được xem xét hoặc điều chỉnh theo chức năng được phê duyệt.

**Ngoại lệ và lưu ý:**
- Trạng thái và cơ chế khóa kế hoạch cần đối chiếu contract.
- Không mặc định chức năng khóa lô đã được triển khai.
- Các chức năng P1 phụ thuộc mức độ ổn định của chức năng P0.

**Liên kết:** UC-07, UC-08, UC-09, UC-10, UC-11; F10 chưa có UC.

#### 6. Các điểm kiểm soát nghiệp vụ

| Mã | Điểm kiểm soát | Quy tắc xử lý | Trạng thái |
|---|---|---|---|
| BC01 | Dữ liệu container | Loại container phải thuộc phạm vi dữ liệu được hỗ trợ | SOURCE_BASED |
| BC02 | Quy đổi TEU | Container 20 ft = 1 TEU; container 40 ft = 2 TEU | SOURCE_BASED |
| BC03 | Điểm đi và điểm đến | Cần có thông tin tham chiếu hợp lệ | PROPOSED |
| BC04 | Thời gian vận chuyển | Không suy ra thời gian từ chiều dài tuyến đường | SOURCE_BASED |
| BC05 | Thông tin OCR | Phải được người dùng kiểm tra và xác nhận | SOURCE_BASED |
| BC06 | Trạng thái tuyến đường | Không chuyển CHANGED hoặc UNCHANGED thành VERIFIED nếu thiếu bằng chứng | SOURCE_BASED |
| BC07 | Chi phí | Phải có nguồn dữ liệu và đơn vị tính rõ ràng | NOT_PROVIDED |
| BC08 | Phát thải CO₂e | Phải có hệ số và phương pháp tính được xác nhận | NOT_PROVIDED |

#### 7. Các nội dung cần xác nhận

| Mã | Nội dung | Ảnh hưởng |
|---|---|---|
| OPEN-01 | Contract F2: trường dữ liệu, định dạng và quy tắc kiểm tra lô hàng | WF01 |
| OPEN-02 | Contract F3: trường dữ liệu EIR và cách xử lý OCR lỗi | WF02 |
| OPEN-03 | Contract F4: công thức chi phí và điểm hòa vốn | WF05 |
| OPEN-04 | Contract F5: request/response, trạng thái và quy tắc R1–R7 | WF03 |
| OPEN-05 | Lịch và sức chứa sà lan | WF03, WF04 |
| OPEN-06 | Chi phí vận tải và quy tắc phân bổ chi phí | WF05 |
| OPEN-07 | Dữ liệu thời gian vận chuyển duration_h | WF04 |
| OPEN-08 | Hệ số và phương pháp tính CO₂e | WF05 |
| OPEN-09 | Quyền hạn của các tác nhân bổ sung | WF01–WF06 |
| OPEN-10 | Trạng thái và quy tắc khóa kế hoạch | WF06 |

Các nội dung trên cần được ghi nhận trong tài liệu `open-questions-and-risks.md` và chờ người có thẩm quyền xác nhận.

#### 8. Liên kết với Use Case

| Quy trình | Use Case liên quan |
|---|---|
| WF01 – Tiếp nhận dữ liệu lô hàng | UC-02 |
| WF02 – Xử lý EIR | UC-03 |
| WF03 – Lập kế hoạch | UC-04, UC-05 |
| WF04 – Hiển thị kết quả | UC-06 |
| WF05 – So sánh phương án | UC-04, UC-06 |
| WF06 – Theo dõi và quản lý kế hoạch | UC-07, UC-08, UC-09, UC-10, UC-11; F10 chưa có UC |

#### 9. Kết luận và trạng thái tài liệu

Tài liệu mô tả các quy trình nghiệp vụ dự kiến của Red River BargeLink dựa trên SRS và các tài liệu BA hiện có.

Trạng thái DRAFT – READY_FOR_REVIEW. Các quy trình và điểm kiểm soát cần được đối chiếu với contract, dữ liệu thực tế và quyết định của nhóm trước khi chuyển thành đặc tả chính thức.

Tài liệu không khẳng định các chức năng đã được triển khai hoặc kiểm thử thành công.

#### 10. Tài liệu tham chiếu

- [source-baseline-and-gaps.md](#baseline)
- [decision-register.md](#decisions)
- [business-glossary-and-data-dictionary.md](#dictionary)
- [srs-v0.1.md](#srs)
- [use-case-specifications.md](#use-cases)
- Repository Red River BargeLink.


<a id="routing"></a>

## 7. Quy tắc định tuyến

### ROAD ROUTING BUSINESS RULES – RED RIVER BARGELINK

- **Mã tài liệu:** TV4-07
- **Phiên bản:** 0.1
- **Người soạn:** TV4 – BA/QA
- **Trạng thái:** DRAFT – READY_FOR_REVIEW
- **Phạm vi:** Quy tắc nghiệp vụ kiểm tra và đánh giá tuyến đường bộ phục vụ vận chuyển container.

---

#### 1. Mục đích

Tài liệu xác định các quy tắc nghiệp vụ liên quan đến việc kiểm tra tính phù hợp của tuyến đường bộ đối với xe container trong dự án Red River BargeLink.

Tài liệu được xây dựng dựa trên:
- Báo cáo rà soát định tuyến đường bộ P0.1F ngày 30/10/2026.
- Bảng trả lời các câu hỏi Q1–Q7 và đề xuất chính sách P1–P6.
- Tài liệu phân công nhiệm vụ BA và các tài liệu BA hiện có trong repository.

Mục tiêu:
- Làm rõ cách đọc và đánh giá kết quả định tuyến.
- Phân biệt kết quả thay đổi tuyến với trạng thái xác minh tuyến.
- Xác định cách xử lý các điều kiện hạn chế giao thông.
- Ghi nhận các chính sách cần được nhóm kỹ thuật và người có thẩm quyền phê duyệt.

#### 2. Phạm vi áp dụng

Các quy tắc trong tài liệu áp dụng cho:
- Tuyến đường bộ phục vụ vận chuyển container.
- Các điểm xuất phát và điểm đến trong phạm vi dữ liệu mạng lưới logistics hiện có.
- Thử nghiệm định tuyến trên 16 tuyến đường được rà soát.
- Việc kiểm tra các thuộc tính hạn chế giao thông trên các cạnh đường.

Tài liệu không khẳng định toàn bộ tuyến đường đã được xác minh phù hợp với xe container ngoài thực tế.

#### 3. Thuật ngữ và trạng thái

| Thuật ngữ | Ý nghĩa nghiệp vụ |
|---|---|
| CHANGED | Kết quả tuyến thay đổi so với dữ liệu tham chiếu |
| UNCHANGED | Kết quả tuyến không thay đổi theo tiêu chí so sánh |
| UNROUTABLE | Không tìm được tuyến theo điều kiện thử nghiệm |
| ERROR | Có lỗi trong quá trình xử lý hoặc thử nghiệm |
| VERIFIED | Có bằng chứng xác minh tuyến phù hợp |
| PENDING | Đang chờ xác minh hoặc quyết định |
| Snap | Thao tác gắn điểm đầu/cuối vào vị trí phù hợp trên mạng lưới đường |
| Edge | Cạnh đường trong mạng lưới định tuyến |
| Node | Nút giao hoặc điểm kết nối trong mạng lưới |

**Nguyên tắc quan trọng:** CHANGED và UNCHANGED chỉ mô tả kết quả so sánh tuyến, không đồng nghĩa tuyến đã được xác minh phù hợp với xe container.

#### 4. Mốc kết quả định tuyến đối chiếu

Nguồn: `data/research/identity-routing-v1-2026-11-22/report.md`. So với baseline cũ, 13/16 tuyến thay đổi khoảng cách và 3 không đổi. Đây là tiêu chí so sánh khoảng cách, không phải tiêu chí cho phép xe.

Theo truck_access_status: 14 UNVERIFIED và 2 KNOWN_PROHIBITION (KCN004/KCN005 → ICD001_GATE). Sau lọc cạnh no/private, 16 tuyến vẫn UNVERIFIED. verification_status = PENDING cho 16/16; 0 VERIFIED. Không diễn giải tuyến tính được hoặc khoảng cách thay đổi là tuyến đã được xác minh.

#### 5. Quy tắc nghiệp vụ định tuyến

##### 5.1. BR01 – Sử dụng bộ lọc tuyến nghiêm ngặt

- Kết quả định tuyến strict được sử dụng làm cơ sở sàng lọc trong thử nghiệm.
- Không tự động xem kết quả strict là bằng chứng tuyến phù hợp ngoài thực tế.
- Cần kết hợp kiểm tra vị trí điểm đầu/cuối, thuộc tính hạn chế và điều kiện xe.

**Trạng thái:** PROPOSED – chờ xác nhận chính sách.

##### 5.2. BR02 – Xử lý tuyến CHANGED và UNCHANGED

- CHANGED: ghi nhận tuyến có thay đổi so với dữ liệu tham chiếu.
- UNCHANGED: ghi nhận tuyến không thay đổi theo tiêu chí so sánh.
- Cả hai trạng thái đều không tự động chuyển thành VERIFIED.
- Kết quả cần được kiểm tra thêm trước khi sử dụng như tuyến đã xác minh.

**Trạng thái:** SOURCE_BASED.

##### 5.3. BR03 – Xử lý tuyến UNROUTABLE

Khi không tìm được tuyến theo điều kiện thử nghiệm:
- Ghi nhận trạng thái UNROUTABLE.
- Thông báo cho người dùng rằng chưa tìm được tuyến phù hợp theo dữ liệu và điều kiện hiện tại.
- Không tự ý tạo khoảng cách hoặc tuyến thay thế không có bằng chứng.
- Cần rà soát dữ liệu điểm đầu, điểm cuối, mạng lưới và điều kiện lọc.

**Trạng thái:** PROPOSED – cần xác nhận cách xử lý trên giao diện.

##### 5.4. BR04 – Xử lý thuộc tính access=no

- Không mặc định một cạnh có `access=no` là được phép sử dụng cho xe container.
- Cần kiểm tra các thuộc tính phương tiện cụ thể và chính sách ưu tiên thuộc tính được phê duyệt.
- Tổ hợp `access=no` và `motor_vehicle=yes` không tự động chứng minh xe container được phép đi qua.

**Trạng thái:** PENDING_APPROVAL – liên quan Q4 và P1.

##### 5.5. BR05 – Xử lý thuộc tính hạn chế có điều kiện

Các thuộc tính như `hgv:conditional` có thể phụ thuộc vào:
- Thời gian khởi hành.
- Khối lượng toàn bộ phương tiện.
- Điều kiện hạn chế được khai báo.

Nếu thiếu thời gian khởi hành hoặc khối lượng phương tiện:
- Không tự kết luận tuyến được phép lưu thông.
- Ghi nhận trạng thái cần xác minh.
- Không tự tạo giá trị đầu vào để đánh giá điều kiện.

**Trạng thái:** PENDING_APPROVAL – liên quan Q3.

##### 5.6. BR06 – Xử lý các thuộc tính liên quan đến khách hàng hoặc giấy phép

Các thuộc tính như destination, customers, permit và delivery thể hiện những điều kiện tiếp cận có phạm vi hoặc đối tượng cụ thể.

Không được mặc định các thuộc tính này tương đương quyền tiếp cận chung cho mọi xe container.

**Trạng thái:** PENDING_APPROVAL – liên quan Q5.

##### 5.7. BR07 – Kiểm tra khoảng cách snap

- Khoảng cách snap cần được ghi nhận khi đánh giá chất lượng kết nối điểm đầu/cuối với mạng lưới đường.
- Các điểm có snap lớn cần được đưa vào danh sách kiểm tra.
- Mốc 80 m trong báo cáo chỉ là ngưỡng đề xuất, chưa phải tiêu chuẩn chính thức.
- Cần xác nhận vị trí cổng thực tế trước khi kết luận điểm kết nối phù hợp.

**Trạng thái:** PROPOSED – liên quan Q6.

##### 5.8. BR08 – Bảo toàn dữ liệu tuyến tham chiếu

- Cần giữ dữ liệu tuyến tham chiếu ban đầu để phục vụ so sánh.
- Không ghi đè dữ liệu gốc bằng kết quả thử nghiệm.
- Việc khôi phục dữ liệu gốc cần căn cứ vào commit và bằng chứng trong repository.

Báo cáo đề xuất khôi phục bộ 16 JSON ban đầu từ commit `af1c6f0`; `paths.json` chỉ là phương án thay thế có phạm vi hạn chế.

**Trạng thái:** PROPOSED – liên quan Q7.

##### 5.9. BR09 – Xử lý thời gian vận chuyển

- Trường `duration_h` đang để trống trong dữ liệu được rà soát.
- Thử nghiệm Dijkstra được thực hiện theo trọng số chiều dài tính bằng mét.
- Không suy ra thời gian vận chuyển từ khoảng cách.
- Chỉ sử dụng thời gian khi có nguồn dữ liệu hoặc phương pháp tính được xác nhận.

**Trạng thái:** SOURCE_BASED.

#### 6. Các chính sách kỹ thuật cần phê duyệt

| Mã | Nội dung chính sách | Trạng thái |
|---|---|---|
| P1 | Thứ tự ưu tiên thuộc tính: hgv → motor_vehicle → vehicle → access | PENDING_APPROVAL |
| P2 | Với thuộc tính dạng danh sách, nếu có phần tử bị cấm thì loại cạnh | PENDING_APPROVAL |
| P3 | Dung sai 0.000001 km khi so sánh CHANGED/UNCHANGED | PENDING_APPROVAL |
| P4 | Chỉ sử dụng length (m); duration_h để trống nếu chưa có nguồn | PENDING_APPROVAL |
| P5 | Hồ sơ phương tiện theo tải trọng và chiều cao phải được phê duyệt | PENDING_APPROVAL |
| P6 | Quản lý routes.csv theo phiên bản, có policy_id và giữ dữ liệu tham chiếu | PENDING_APPROVAL |

Các chính sách P1–P6 là nội dung đề xuất cho nhóm kỹ thuật xem xét, không phải chính sách đã được phê duyệt.

#### 7. Các quyết định Q1–Q7

| Mã | Nội dung | Định hướng ghi nhận | Trạng thái |
|---|---|---|---|
| Q1 | Sử dụng bộ lọc strict | Sàng lọc tạm thời, không tự động xác minh tuyến | PENDING_APPROVAL |
| Q2 | KCN004/KCN005 đến ICD001_GATE | Giữ trạng thái chờ xác minh; khoảng cách strict chỉ là tham chiếu | PENDING_APPROVAL |
| Q3 | Điều kiện hgv:conditional | Cần thời gian khởi hành và khối lượng toàn bộ phương tiện | PENDING_APPROVAL |
| Q4 | access=no + motor_vehicle=yes | Không tự động cho phép xe container | PENDING_APPROVAL |
| Q5 | destination/customers/permit/delivery | Không mặc định là quyền tiếp cận chung | PENDING_APPROVAL |
| Q6 | Snap lớn hơn 80 m | Đề xuất kiểm tra cổng và điểm kết nối | PENDING_APPROVAL |
| Q7 | Khôi phục dữ liệu tham chiếu | Đề xuất dùng bộ 16 JSON từ commit af1c6f0 | PENDING_APPROVAL |

#### 8. Tiêu chí đánh giá trạng thái tuyến

| Trạng thái | Cách hiểu | Cách xử lý |
|---|---|---|
| CHANGED | Tuyến thay đổi | Ghi nhận và kiểm tra |
| UNCHANGED | Tuyến không thay đổi | Ghi nhận, không mặc định VERIFIED |
| UNROUTABLE | Không tìm được tuyến | Thông báo và rà soát |
| ERROR | Có lỗi xử lý | Kiểm tra nguyên nhân |
| PENDING | Chờ xác minh hoặc phê duyệt | Không sử dụng như kết quả đã duyệt |
| VERIFIED | Có bằng chứng xác minh phù hợp | Chỉ sử dụng khi có bằng chứng |

Không sử dụng VERIFIED nếu chưa có bằng chứng xác minh tuyến phù hợp với điều kiện phương tiện và thực tế lưu thông.

#### 9. Rủi ro và giới hạn

| Mã | Rủi ro | Ảnh hưởng |
|---|---|---|
| RSK01 | Thiếu thời gian khởi hành | Không đánh giá đầy đủ điều kiện hạn chế theo thời gian |
| RSK02 | Chưa có hồ sơ tải trọng và chiều cao xe | Không xác minh được toàn bộ điều kiện phương tiện |
| RSK03 | Khoảng cách snap lớn | Có thể kết nối sai vị trí cổng hoặc điểm thực tế |
| RSK04 | duration_h trống | Không đánh giá được thời gian vận chuyển |
| RSK05 | Chưa có bằng chứng xác minh thực tế | Không thể chuyển tuyến thành VERIFIED |
| RSK06 | Chính sách P1–P6 chưa phê duyệt | Quy tắc kỹ thuật có thể thay đổi |
| RSK07 | Dữ liệu tham chiếu cần khôi phục/xác nhận | Ảnh hưởng tính nhất quán khi so sánh tuyến |

#### 10. Nội dung cần xác nhận

1. Thứ tự ưu tiên chính thức của các thuộc tính hạn chế giao thông.
2. Cách xử lý thuộc tính dạng danh sách.
3. Ngưỡng dung sai khi so sánh khoảng cách.
4. Hồ sơ phương tiện dùng để kiểm tra tuyến container.
5. Cách xử lý điều kiện hgv:conditional khi thiếu thời gian hoặc tải trọng.
6. Việc sử dụng ngưỡng snap 80 m.
7. Bộ dữ liệu tuyến tham chiếu cần được khôi phục và quản lý phiên bản.
8. Tiêu chí và người có thẩm quyền xác nhận tuyến VERIFIED.

Các nội dung này cần được ghi nhận trong `open-questions-and-risks.md`.

#### 11. Tài liệu tham chiếu

- `bảng trả lời.docx` – Báo cáo rà soát định tuyến P0.1F và nội dung Q1–Q7, P1–P6.
- `BA.docx` – Phân công nhiệm vụ và yêu cầu bàn giao TV4.
- [source-baseline-and-gaps.md](#baseline).
- [decision-register.md](#decisions).
- [business-glossary-and-data-dictionary.md](#dictionary).
- [srs-v0.1.md](#srs).
- [business-workflows.md](#workflows).
- Repository Red River BargeLink.

#### 12. Kết luận

Tài liệu xác định các quy tắc nghiệp vụ và các điểm cần kiểm soát khi đánh giá tuyến đường bộ trong Red River BargeLink.

Kết quả thử nghiệm 16 tuyến chỉ phản ánh kết quả xử lý trên dữ liệu và điều kiện thử nghiệm. Chưa có tuyến nào được xác nhận VERIFIED.

Tài liệu đang ở trạng thái DRAFT – READY_FOR_REVIEW. Các đề xuất Q1–Q7 và P1–P6 cần được người có thẩm quyền xem xét trước khi trở thành quy tắc chính thức.


<a id="decisions"></a>

## 8. Sổ quyết định Q1–Q7/P1–P6

### SỔ ĐĂNG KÝ QUYẾT ĐỊNH (DECISION REGISTER)

#### 1. Mục đích tài liệu

Tài liệu này ghi nhận các vấn đề cần quyết định liên quan đến nghiệp vụ và kỹ thuật định tuyến của dự án Red River BargeLink.

Mục tiêu:
- Tổng hợp đầy đủ các câu hỏi Q1-Q7 và chính sách P1-P6.
- Ghi nhận đề xuất, lý do, dữ liệu và chức năng bị ảnh hưởng.
- Xác định người chịu trách nhiệm và người có thẩm quyền phê duyệt.
- Theo dõi trạng thái quyết định và các công việc cần thực hiện sau khi được phê duyệt.

Lưu ý: Việc ghi nhận đề xuất không đồng nghĩa với việc quyết định đã được phê duyệt hoặc triển khai.

#### 2. Quy ước trạng thái

| Trạng thái | Ý nghĩa |
|---|---|
| PROPOSED | Đề xuất đang được ghi nhận |
| PENDING_APPROVAL | Đang chờ người có thẩm quyền phê duyệt |
| APPROVED | Đã được phê duyệt và có bằng chứng xác nhận |
| REJECTED | Đề xuất đã bị từ chối |
| NOT_PROVIDED | Chưa có đủ thông tin để xác định |

Hiện tại, các quyết định Q1-Q7 và P1-P6 đều chưa có bằng chứng phê duyệt chính thức trong bộ tài liệu được rà soát.

#### 3. Các quyết định Q1-Q7 – Đề xuất của TV4

##### Q1 – Chính sách lọc tuyến Strict

- **Vấn đề:** Có chấp nhận kịch bản Strict (loại các cạnh có access/motor_vehicle/hgv = no/private) làm chính sách mặc định cho tuyến xe container không?
- **Đề xuất:** Chấp nhận Strict làm chính sách lọc mặc định tạm thời để sàng lọc các cạnh có thẻ hạn chế. Chỉ đánh dấu VERIFIED khi có bằng chứng xác minh bổ sung.
- **Lý do:** Tìm được tuyến bằng thuật toán không đồng nghĩa với việc tuyến đó đã được xác minh phù hợp cho xe container.
- **Dữ liệu bị ảnh hưởng:** Dữ liệu mạng đường, thẻ hạn chế giao thông và kết quả định tuyến.
- **Chức năng bị ảnh hưởng:** F5 – Lập kế hoạch tuần; F6 – Hiển thị phương án phân bổ; F7 – So sánh phương án.
- **Người đề xuất:** TV4.
- **Người phê duyệt:** TV1.
- **Trạng thái:** PENDING_APPROVAL.
- **Nguồn:** Bảng trả lời rà soát định tuyến, mục 10.1, Q1.

##### Q2 – Xử lý hai tuyến KCN004/KCN005 đến ICD001_GATE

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
- **Trạng thái:** PENDING_APPROVAL.
- **Nguồn:** Bảng trả lời rà soát định tuyến, mục 10.1, Q2.

##### Q3 – Xử lý điều kiện hgv:conditional

- **Vấn đề:** Xử lý điều kiện hạn chế hgv:conditional theo khung giờ và ngưỡng weight >= 15 như thế nào?
- **Đề xuất:** Đánh giá điều kiện theo giờ khởi hành và tải trọng của xe. Nếu thiếu dữ liệu đầu vào thì giữ trạng thái cần xác minh (PENDING).
- **Lý do:** Điều kiện hạn chế có thể chỉ áp dụng trong một số khung giờ hoặc khi xe vượt ngưỡng tải trọng. Không nên tự động bỏ qua hoặc đóng toàn bộ các cạnh trong mọi trường hợp.
- **Dữ liệu bị ảnh hưởng:** Giờ khởi hành, tải trọng phương tiện và thẻ hgv:conditional.
- **Chức năng bị ảnh hưởng:** F2 – Nhập lô hàng; F5 – Lập kế hoạch tuần; F6 – Cảnh báo rủi ro tuyến.
- **Người đề xuất:** TV4.
- **Người phê duyệt:** TV1.
- **Trạng thái:** PENDING_APPROVAL.
- **Nguồn:** Bảng trả lời rà soát định tuyến, mục 10.1, Q3.

##### Q4 – Ngoại lệ access=no + motor_vehicle=yes

- **Vấn đề:** Có chấp nhận ngoại lệ access=no + motor_vehicle=yes (10 cạnh) là được phép cho xe container lưu thông không?
- **Đề xuất:** Không tự động xem ngoại lệ này là được phép cho xe container. Cần xác minh điều kiện lưu thông và loại phương tiện phù hợp.
- **Lý do:** Quyền lưu thông của phương tiện nói chung không đủ để kết luận xe container được phép đi qua.
- **Dữ liệu bị ảnh hưởng:** Các thẻ access và motor_vehicle trên mạng đường.
- **Chức năng bị ảnh hưởng:** F5 – Lập kế hoạch tuần; F6 – Cảnh báo rủi ro tuyến; bộ lọc định tuyến.
- **Người đề xuất:** TV4.
- **Người phê duyệt:** TV1.
- **Trạng thái:** PENDING_APPROVAL.
- **Nguồn:** Bảng trả lời rà soát định tuyến, mục 10.1, Q4.

##### Q5 – Xử lý các thẻ destination/customers/permit/delivery

- **Vấn đề:** Các giá trị destination, customers, permit và delivery có được xem là cho phép xe container đi đến điểm đích hay không?
- **Đề xuất:** Chỉ chấp nhận khi mục đích chuyến đi và điều kiện tiếp cận phù hợp. Nếu chưa đủ thông tin thì giữ trạng thái PENDING.
- **Lý do:** Các thẻ này có thể thể hiện điều kiện tiếp cận theo điểm đến hoặc mục đích cụ thể, không mặc nhiên là quyền lưu thông chung.
- **Dữ liệu bị ảnh hưởng:** Thẻ destination, customers, permit và delivery của mạng đường.
- **Chức năng bị ảnh hưởng:** F5 – Lập kế hoạch tuần; F6 – Hiển thị tuyến và cảnh báo.
- **Người đề xuất:** TV4.
- **Người phê duyệt:** TV1.
- **Trạng thái:** PENDING_APPROVAL.
- **Nguồn:** Bảng trả lời rà soát định tuyến, mục 10.1, Q5.

##### Q6 – Xác minh các điểm snap lớn hơn 80 m

- **Vấn đề:** Có cần xác minh cổng thực tế hoặc đường kết nối đối với các điểm snap lớn hơn 80 m trước khi sử dụng khoảng cách định tuyến không?
- **Đề xuất:** Ưu tiên xác minh ba điểm KCN002, KCN008 và PORT001_GATE. Ngưỡng 80 m là ngưỡng ưu tiên đề xuất, chưa phải tiêu chuẩn được phê duyệt.
- **Lý do:** Điểm snap cách xa vị trí dự kiến có thể khiến kết quả định tuyến không phản ánh chính xác vị trí cổng hoặc đường kết nối thực tế.
- **Dữ liệu bị ảnh hưởng:** Tọa độ điểm đầu/cuối, khoảng cách snap và dữ liệu tuyến.
- **Chức năng bị ảnh hưởng:** F5 – Lập kế hoạch tuần; F6 – Hiển thị tuyến và cảnh báo rủi ro.
- **Người đề xuất:** TV4.
- **Người phê duyệt:** TV1.
- **Trạng thái:** PENDING_APPROVAL.
- **Nguồn:** Bảng trả lời rà soát định tuyến, mục 10.1, Q6.

##### Q7 – Khôi phục bằng chứng JSON của 16 tuyến

- **Vấn đề:** Khi thiếu 16 tệp JSON bằng chứng tuyến, nên khôi phục từ commit af1c6f0 hay sử dụng paths.json của thử nghiệm làm bằng chứng thay thế?
- **Đề xuất:** Ưu tiên khôi phục 16 tệp JSON gốc từ commit af1c6f0. Nếu không thể khôi phục, ghi nhận paths.json là bằng chứng thay thế có giới hạn.
- **Lý do:** Cần duy trì khả năng truy xuất và đối chiếu kết quả thử nghiệm với dữ liệu gốc.
- **Dữ liệu bị ảnh hưởng:** JSON bằng chứng tuyến, paths.json và dữ liệu baseline.
- **Chức năng bị ảnh hưởng:** F5 – Lập kế hoạch tuần; F7 – So sánh phương án; hoạt động kiểm thử và truy vết.
- **Người đề xuất:** TV4.
- **Người phê duyệt:** TV1.
- **Trạng thái:** PENDING_APPROVAL.
- **Nguồn:** Bảng trả lời rà soát định tuyến, mục 10.1, Q7.

#### 4. Các chính sách P1-P6 – Chờ TV1 quyết định

##### P1 – Thứ tự ưu tiên các thẻ xác định quyền lưu thông

- **Vấn đề:** Xác định thứ tự ưu tiên khi có nhiều thẻ giao thông cùng tồn tại.
- **Nội dung đề xuất:** hgv → motor_vehicle → vehicle → access.
- **Lý do:** Cần có quy tắc thống nhất để xác định quyền lưu thông khi xử lý nhiều thẻ.
- **Dữ liệu bị ảnh hưởng:** Các thẻ hgv, motor_vehicle, vehicle và access.
- **Chức năng bị ảnh hưởng:** Bộ lọc và thuật toán định tuyến; F5, F6.
- **Người chịu trách nhiệm quyết định:** TV1.
- **Yêu cầu phê duyệt:** Có.
- **Trạng thái:** PENDING_APPROVAL.
- **Nguồn:** Báo cáo rà soát định tuyến, mục 11, P1.

##### P2 – Xử lý thẻ có giá trị dạng danh sách

- **Vấn đề:** Cách xử lý thẻ giao thông có nhiều giá trị sau khi simplify.
- **Nội dung đề xuất:** Nếu có ít nhất một phần tử bị cấm thì loại toàn bộ cạnh.
- **Lý do:** Đây là cách xử lý thận trọng, tuy nhiên có khả năng loại bỏ nhiều cạnh hơn mức cần thiết.
- **Dữ liệu bị ảnh hưởng:** Các thẻ giao thông dạng danh sách.
- **Chức năng bị ảnh hưởng:** Bộ lọc mạng đường và định tuyến; F5, F6.
- **Người chịu trách nhiệm quyết định:** TV1.
- **Yêu cầu phê duyệt:** Có.
- **Trạng thái:** PENDING_APPROVAL.
- **Nguồn:** Báo cáo rà soát định tuyến, mục 11, P2.

##### P3 – Dung sai phân loại kết quả định tuyến

- **Vấn đề:** Xác định dung sai khi phân loại CHANGED và UNCHANGED.
- **Nội dung đề xuất:** Sử dụng dung sai 0.000001 km.
- **Lý do:** Hỗ trợ phân loại kết quả và kiểm tra khả năng tái lập baseline.
- **Dữ liệu bị ảnh hưởng:** Khoảng cách tuyến và kết quả so sánh.
- **Chức năng bị ảnh hưởng:** F7 – So sánh phương án; kiểm thử định tuyến.
- **Người chịu trách nhiệm quyết định:** TV1.
- **Yêu cầu phê duyệt:** Có.
- **Trạng thái:** PENDING_APPROVAL.
- **Nguồn:** Báo cáo rà soát định tuyến, mục 11, P3.

##### P4 – Trọng số Dijkstra và thời gian vận chuyển

- **Vấn đề:** Xác định cách sử dụng trọng số Dijkstra và xử lý thời gian vận chuyển.
- **Nội dung hiện có:** Thử nghiệm Dijkstra chỉ sử dụng length (m) làm trọng số; chưa có dữ liệu thời gian hoặc tốc độ. Trường duration_h trong routes.csv đang để trống.
- **Nội dung cần quyết định:** Chính sách tính toán hoặc ước lượng thời gian vận chuyển.
- **Lý do:** Không thể suy ra thời gian vận chuyển chỉ từ khoảng cách khi chưa có quy tắc hoặc dữ liệu tốc độ được xác nhận.
- **Dữ liệu bị ảnh hưởng:** length, duration_h và routes.csv.
- **Chức năng bị ảnh hưởng:** F5 – Lập kế hoạch tuần; F6 – Hiển thị kế hoạch và thời gian; UAT.
- **Người chịu trách nhiệm quyết định:** TV1.
- **Yêu cầu phê duyệt:** Có.
- **Trạng thái:** PENDING_APPROVAL.
- **Nguồn:** Báo cáo rà soát định tuyến, mục 11, P4.

##### P5 – Thông số phương tiện giả định

- **Vấn đề:** Xác định thông số phương tiện sử dụng để đánh giá maxweight, maxheight và hgv:conditional weight>=15.
- **Nội dung cần quyết định:** Tổng trọng lượng và chiều cao của xe đầu kéo kết hợp container 20ft/40ft.
- **Lý do:** Cần có hồ sơ phương tiện được xác nhận để đánh giá các giới hạn giao thông.
- **Dữ liệu bị ảnh hưởng:** Tổng trọng lượng, chiều cao phương tiện, loại container và các thẻ hạn chế.
- **Chức năng bị ảnh hưởng:** F2 – Nhập lô hàng; F5 – Lập kế hoạch tuần; F6 – Cảnh báo rủi ro.
- **Người chịu trách nhiệm quyết định:** TV1.
- **Yêu cầu phê duyệt:** Có.
- **Trạng thái:** PENDING_APPROVAL.
- **Nguồn:** Báo cáo rà soát định tuyến, mục 11, P5.

##### P6 – Quản lý phiên bản dữ liệu routes.csv

- **Vấn đề:** Cách cập nhật kết quả thử nghiệm vào dữ liệu chính thức.
- **Nội dung đề xuất:** Tạo phiên bản routes.csv mới có trường policy_id và giữ lại baseline để so sánh; không ghi đè dữ liệu gốc.
- **Lý do:** Bảo đảm khả năng truy vết, đối chiếu và khôi phục dữ liệu.
- **Dữ liệu bị ảnh hưởng:** routes.csv, baseline và policy_id.
- **Chức năng bị ảnh hưởng:** F5 – Lập kế hoạch tuần; F7 – So sánh phương án; quản lý dữ liệu.
- **Người chịu trách nhiệm quyết định:** TV1.
- **Yêu cầu phê duyệt:** Có.
- **Trạng thái:** PENDING_APPROVAL.
- **Nguồn:** Báo cáo rà soát định tuyến, mục 11, P6.

#### 5. Tổng hợp trạng thái quyết định

| Nhóm | Số lượng | Người chịu trách nhiệm | Trạng thái hiện tại |
|---|---:|---|---|
| Q1-Q7 | 7 | TV4 đề xuất, TV1 phê duyệt | PENDING_APPROVAL |
| P1-P6 | 6 | TV1 quyết định | PENDING_APPROVAL |
| Tổng cộng | 13 | TV4/TV1 | Chưa có quyết định được xác nhận |

Không ghi nhận trạng thái APPROVED khi chưa có bằng chứng phê duyệt.

#### 6. Điều kiện thực hiện sau khi có quyết định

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

#### 7. Liên kết với danh sách câu hỏi và rủi ro

Các nội dung chưa được phê duyệt cần tiếp tục được theo dõi trong tài liệu:

[open-questions-and-risks.md](#risks)

Các vấn đề cần đặc biệt lưu ý:
- Không đánh dấu tuyến đường VERIFIED khi chưa có bằng chứng xác minh.
- Không sử dụng duration_h khi dữ liệu vẫn đang để trống.
- Không tự suy đoán tải trọng hoặc chiều cao phương tiện.
- Không ghi đè baseline khi chưa có chính sách quản lý phiên bản được phê duyệt.
- Không tự chuyển các đề xuất Q1-Q7 hoặc P1-P6 thành quyết định chính thức.

#### 8. Nguồn tham chiếu

1. BA.docx – Phân công nhiệm vụ và yêu cầu bàn giao TV4.
2. Bảng trả lời rà soát định tuyến – Các đề xuất Q1-Q7 và chính sách P1-P6.
3. Red_River_BargeLink_Bao_cao_ban_giao_TV4.docx – Bối cảnh và kết quả bàn giao trước đó.
4. TV4_Road_Routing_Review.docx – Báo cáo rà soát kỹ thuật định tuyến.

---

Người phụ trách tài liệu: TV4 - BA/QA

Trạng thái: DRAFT - Chờ rà soát

Nhánh thực hiện: tv4/ba-srs-uat


<a id="ui"></a>

## 9. Tiêu chí chấp nhận giao diện

### UI ACCEPTANCE SPECIFICATION – RED RIVER BARGELINK

- **Mã tài liệu:** TV4-08
- **Phiên bản:** 0.1
- **Người soạn:** TV4 – BA/QA
- **Trạng thái:** DRAFT – READY_FOR_REVIEW
- **Phạm vi:** Tiêu chí chấp nhận giao diện người dùng cho 8 màn hình chính của Red River BargeLink.

---

#### 1. Mục đích

Tài liệu xác định các tiêu chí chấp nhận giao diện người dùng (UI Acceptance Criteria) cho hệ thống Red River BargeLink.

Mục tiêu:
- Thống nhất yêu cầu giao diện giữa BA, Developer và QA.
- Xác định thông tin đầu vào, kết quả hiển thị và hành vi mong đợi.
- Làm cơ sở xây dựng UAT Test Cases.
- Tránh nghiệm thu chức năng chưa có bằng chứng triển khai hoặc chưa được phê duyệt.

#### 2. Nguyên tắc nghiệm thu

1. Giao diện phải thể hiện đúng nghiệp vụ được mô tả trong SRS.
2. Dữ liệu người dùng nhập phải có kiểm tra hợp lệ phù hợp với quy tắc nghiệp vụ.
3. Thông báo lỗi phải giúp người dùng nhận biết vấn đề và cách xử lý.
4. Kết quả tính toán phải phân biệt dữ liệu đầu vào, kết quả và trạng thái xử lý.
5. Không hiển thị kết quả chưa được xác minh như kết quả chính thức.
6. Các chức năng phụ thuộc dữ liệu hoặc quyết định chưa được phê duyệt phải ghi nhận là PENDING_APPROVAL hoặc NOT_PROVIDED.
7. Không sử dụng dữ liệu thử nghiệm để khẳng định kết quả vận hành thực tế.

#### 3. Danh sách 8 màn hình

| Mã | Màn hình | Chức năng liên quan |
|---|---|---|
| UI-01 | Quản lý danh mục | F1 |
| UI-02 | Nhập và quản lý lô hàng | F2 |
| UI-03 | Tải lên và xác nhận phiếu EIR | F3 |
| UI-04 | Tính điểm hòa vốn nhanh | F4 |
| UI-05 | Lập kế hoạch phân bổ container | F5 |
| UI-06 | Hiển thị kết quả phân bổ | F6 |
| UI-07 | So sánh phương án vận tải | F7 |
| UI-08 | Quản lý kế hoạch và phân tích mở rộng | F8–F13 |

---

#### 4. Tiêu chí chấp nhận chi tiết

##### UI-01. Màn hình quản lý danh mục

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

**Trạng thái:** SOURCE_BASED về nhu cầu quản lý danh mục; chi tiết trường dữ liệu và quyền thao tác cần đối chiếu.

##### UI-02. Màn hình nhập và quản lý lô hàng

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

**Trạng thái:** SOURCE_BASED về nghiệp vụ nhập lô hàng; cấu trúc Excel và quy tắc kiểm tra chi tiết cần xác nhận.

##### UI-03. Màn hình tải lên và xác nhận phiếu EIR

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

**Trạng thái:** SOURCE_BASED về quy trình OCR và xác nhận của người dùng; định dạng tệp và các trường OCR cần đối chiếu.

##### UI-04. Màn hình tính điểm hòa vốn nhanh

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
- AC-04.5: Kết quả phải thể hiện rõ đơn vị và cơ sở tính toán.

**Trạng thái:** SOURCE_BASED về nhu cầu tính hòa vốn; công thức, biến số và đơn vị chi tiết cần được xác nhận. Không tự tạo công thức hoặc giá trị chi phí.

##### UI-05. Màn hình lập kế hoạch phân bổ container

**Mục đích:** Hỗ trợ lập kế hoạch phân bổ container giữa vận tải đường bộ và đường thủy theo tuần.

**Thông tin dự kiến:**
- Danh sách lô hàng cần phân bổ.
- Thời gian lập kế hoạch.
- Các phương án mục tiêu tối ưu.
- Dữ liệu năng lực và điều kiện vận tải.

**Acceptance Criteria:**
- AC-05.1: Người dùng có thể chọn phạm vi lô hàng cần lập kế hoạch.
- AC-05.2: Hệ thống kiểm tra dữ liệu đầu vào trước khi chạy lập kế hoạch.
- AC-05.3: Hệ thống thông báo nếu dữ liệu không đầy đủ.
- AC-05.4: Hệ thống thể hiện trạng thái xử lý lập kế hoạch.
- AC-05.5: Nếu không tìm được phương án khả thi, hệ thống phải thông báo rõ tình trạng và không hiển thị phương án đó như kết quả thành công.
- AC-05.6: Kết quả phải thể hiện mục tiêu tối ưu tương ứng với lựa chọn đã được xác nhận.

**Trạng thái:** SOURCE_BASED về nghiệp vụ lập kế hoạch; các ràng buộc R1–R7 và quy tắc tối ưu cần đối chiếu quyết định chính thức.

##### UI-06. Màn hình hiển thị kết quả phân bổ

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

**Trạng thái:** SOURCE_BASED về nhu cầu hiển thị kết quả; dữ liệu thời gian, lịch sà lan và trạng thái xác minh tuyến còn phụ thuộc nguồn dữ liệu và phê duyệt.

##### UI-07. Màn hình so sánh phương án vận tải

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

**Trạng thái:** SOURCE_BASED về nhu cầu so sánh; cách xây dựng baseline và các chỉ tiêu cụ thể cần xác nhận.

##### UI-08. Màn hình quản lý kế hoạch và phân tích mở rộng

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

**Trạng thái:** PROPOSED / PENDING_APPROVAL tùy từng chức năng P1. Không coi các chức năng này là đã triển khai.

---

#### 5. Quy tắc thông báo và xử lý lỗi chung

| Mã | Trường hợp | Hành vi mong đợi |
|---|---|---|
| ERR-01 | Thiếu trường bắt buộc | Thông báo trường cần bổ sung |
| ERR-02 | Dữ liệu sai định dạng | Thông báo định dạng hợp lệ |
| ERR-03 | Tệp tải lên không hợp lệ | Thông báo lỗi tệp |
| ERR-04 | Thiếu dữ liệu đầu vào | Không thực hiện tính toán hoặc lập kế hoạch |
| ERR-05 | Không có phương án khả thi | Hiển thị trạng thái không khả thi |
| ERR-06 | Dữ liệu tuyến chưa xác minh | Hiển thị cảnh báo trạng thái tuyến |
| ERR-07 | Chức năng chưa sẵn sàng | Hiển thị trạng thái chưa khả dụng |

#### 6. Trạng thái nghiệm thu

| Trạng thái | Ý nghĩa |
|---|---|
| NOT_TESTED | Chưa thực hiện kiểm tra |
| PASS | Đáp ứng tiêu chí và có bằng chứng |
| FAIL | Không đáp ứng tiêu chí |
| BLOCKED | Không thể kiểm tra do thiếu điều kiện |
| PENDING_APPROVAL | Chờ phê duyệt nghiệp vụ |
| NOT_PROVIDED | Chưa có thông tin hoặc dữ liệu nguồn |

Lưu ý: Việc mô tả Acceptance Criteria không đồng nghĩa chức năng đã được triển khai hoặc nghiệm thu thành công.

#### 7. Các nội dung cần xác nhận

| Mã | Nội dung | Trạng thái |
|---|---|---|
| UIQ-01 | Wireframe chính thức của 8 màn hình | NOT_PROVIDED |
| UIQ-02 | Danh sách trường dữ liệu chi tiết từng màn hình | PENDING_APPROVAL |
| UIQ-03 | Quy tắc validation và định dạng dữ liệu | PENDING_APPROVAL |
| UIQ-04 | Công thức tính điểm hòa vốn | PENDING_APPROVAL |
| UIQ-05 | Các ràng buộc lập kế hoạch R1–R7 | PENDING_APPROVAL |
| UIQ-06 | Dữ liệu thời gian vận chuyển và lịch sà lan | NOT_PROVIDED |
| UIQ-07 | Công thức phân bổ chi phí và CO₂e | NOT_PROVIDED |
| UIQ-08 | Quyền truy cập và phân quyền người dùng | PENDING_APPROVAL |

#### 8. Tài liệu liên quan

- [srs-v0.1.md](#srs)
- [use-case-specifications.md](#use-cases)
- [business-workflows.md](#workflows)
- [road-routing-business-rules.md](#routing)
- [business-glossary-and-data-dictionary.md](#dictionary)
- [decision-register.md](#decisions)
- [uat-test-cases.csv](#uat)

#### 9. Kết luận

Tài liệu UI Acceptance Specification phiên bản 0.1 xác định các tiêu chí chấp nhận ở mức nghiệp vụ cho 8 màn hình chính của Red River BargeLink.

Tài liệu ở trạng thái DRAFT – READY_FOR_REVIEW. Các tiêu chí chi tiết phụ thuộc wireframe, dữ liệu nguồn, quy tắc nghiệp vụ và quyết định được nhóm phê duyệt.

TV4 chịu trách nhiệm đặc tả và chuẩn bị tiêu chí kiểm thử; việc xác nhận thiết kế và phê duyệt nghiệp vụ thuộc người có thẩm quyền trong nhóm dự án.


<a id="uat"></a>

## 10. UAT — 23 test case nguồn và F3 MVP overlay

Bảo toàn 23 test case nguồn và trạng thái từ CSV gốc. TC023 là kiểm tra phạm vi F15, không thực hiện tích hợp ePort; NOT_RUN là trạng thái bản ghi nguồn, không phải một UAT bắt buộc cho MVP. TC022 chỉ áp dụng khi F14 được duyệt. Bổ sung TC024–TC037 làm overlay kiểm thử cho [F3 MVP baseline TV5](f3-mvp-contract-v1.md); cả 14 ca đều `NOT_RUN`, chưa có actual result/evidence. Không tuyên bố UAT PASS. Tiền điều kiện và kết quả mong đợi tổng quát còn cần TV4 tách ca dữ liệu trước khi nghiệm thu.

| test_case_id | requirement_id | test_scenario | preconditions | test_steps | expected_result | priority | test_data_type | execution_status | actual_result | evidence | notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| TC001 | F1 | Kiểm tra quản lý danh mục logistics | Người dùng có quyền truy cập chức năng danh mục | Mở danh mục; xem danh sách; thử thêm hoặc chỉnh sửa dữ liệu theo quyền được cấp | Hệ thống hiển thị danh mục và phản hồi đúng thao tác được hỗ trợ | P0 | SYNTHETIC | NOT_RUN | — | — | Cần đối chiếu quyền và chức năng thực tế |
| TC002 | F2 | Kiểm tra nhập thông tin lô hàng hợp lệ | Người dùng mở được chức năng nhập lô hàng | Nhập thông tin lô hàng với dữ liệu mẫu; lưu thông tin | Hệ thống tiếp nhận dữ liệu hợp lệ và hiển thị thông tin đã nhập | P0 | SYNTHETIC | NOT_RUN | — | — | — |
| TC003 | F2 | Kiểm tra dữ liệu lô hàng thiếu trường bắt buộc | Người dùng mở được chức năng nhập lô hàng | Bỏ trống một trường bắt buộc; thực hiện lưu | Hệ thống thông báo trường thiếu và không chấp nhận dữ liệu không hợp lệ | P0 | SYNTHETIC | NOT_RUN | — | — | Danh sách trường bắt buộc cần đối chiếu contract |
| TC004 | F2 | Kiểm tra nhập lô hàng bằng Excel | Có file Excel mẫu đúng định dạng | Tải file Excel mẫu; điền dữ liệu giả lập; tải file lên hệ thống | Hệ thống tiếp nhận hoặc thông báo lỗi rõ ràng nếu file không đúng định dạng | P0 | SYNTHETIC | NOT_RUN | — | — | Chưa xác nhận cấu trúc file và contract import |
| TC005 | F3 | Kiểm tra tải phiếu EIR lên hệ thống | Chức năng tải EIR sẵn sàng | Chọn một ảnh phiếu EIR mẫu; tải lên | Hệ thống tiếp nhận tệp hoặc thông báo lỗi nếu định dạng không được hỗ trợ | P0 | SYNTHETIC | NOT_RUN | — | — | — |
| TC006 | F3 | Kiểm tra kết quả OCR phiếu EIR | OCR và dữ liệu ảnh mẫu sẵn sàng | Tải ảnh EIR mẫu; yêu cầu trích xuất thông tin | Hệ thống hiển thị các trường thông tin được trích xuất để người dùng kiểm tra | P0 | SYNTHETIC | NOT_RUN | — | — | Không mặc định kết quả OCR chính xác |
| TC007 | F3 | Kiểm tra chỉnh sửa và xác nhận thông tin OCR | Có kết quả OCR để kiểm tra | Thay đổi một trường thông tin; xác nhận dữ liệu | Hệ thống ghi nhận thông tin sau khi người dùng xác nhận | P0 | SYNTHETIC | NOT_RUN | — | — | — |
| TC008 | F4 | Kiểm tra tính toán điểm hòa vốn | Dữ liệu chi phí và tham số đầu vào đã được xác nhận | Nhập dữ liệu đầu vào; thực hiện tính toán | Hệ thống trả kết quả theo công thức và quy tắc đã được phê duyệt | P0 | SYNTHETIC | NOT_RUN | — | — | Công thức và contract F4 cần được xác nhận |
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
| TC022 | F14 | Kiểm tra phân quyền người dùng | Chức năng phân quyền được triển khai và có tài khoản thử nghiệm | Đăng nhập bằng các vai trò khác nhau; thử truy cập chức năng | Hệ thống giới hạn quyền theo cấu hình đã được phê duyệt | OPTIONAL | SYNTHETIC | NOT_RUN | — | — | F14 là chức năng tùy chọn |
| TC023 | F15 | Kiểm tra tích hợp trực tiếp ePort | Không thuộc phạm vi hiện tại | Đối chiếu phạm vi dự án và danh sách chức năng | Ghi nhận F15 ngoài phạm vi; không đánh giá là lỗi UAT của MVP | OUT_OF_SCOPE | SYNTHETIC | NOT_RUN | — | — | Không thực hiện kiểm thử tích hợp |

### F3 MVP baseline cases — TV5 overlay

Các case dưới đây kiểm tra hành vi đích theo contract TV5, không chứng minh tính năng đã triển khai. Case confirm/reject chỉ có thể chạy sau khi F3.6B có implementation và boundary local-only được cưỡng chế.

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
| TC035 | FR-F3-02, FR-F3-06, FR-F3-09 | OCR evidence bất biến sau review | Pending OCR document có nhiều page records | Validate candidate, rồi confirm hoặc reject ở môi trường test | Original OCR JSONB/attempt giữ nguyên; review, validation, confirmed fields và audit nằm riêng | P0 | SYNTHETIC | NOT_RUN | — | — | Cần schema audit/revision khi F3.6B được duyệt |
| TC036 | FR-F3-01, FR-F3-06 | Từ chối mutation ngoài boundary local | Backend chạy cấu hình mặc định hoặc local guard không nhận token hợp lệ | Thử upload; thử confirm/reject không có route/token hợp lệ | Upload bị disabled/unauthorized; không public unauthenticated mutation API; không tạo EIR mutation | P0 | SYNTHETIC | NOT_RUN | — | — | Dev token không phải user identity hoặc authorization |
| TC037 | FR-F3-06, BR-05 | Chỉ confirmed data được dùng downstream | Bộ dữ liệu test có confirmed, pending và rejected EIR | Chạy consumer F10/downstream khi chức năng đó được triển khai | Chỉ confirmed EIR được sử dụng; pending/rejected bị loại; không sửa Shipment/Planning tự động | P0 | SYNTHETIC | NOT_RUN | — | — | F10 chưa phải scope của test Backend này |


<a id="rtm"></a>

## 11. Ma trận truy vết F/FR → UC → UAT

Bảng cấp F kế thừa liên kết test nguồn và sửa mã UC theo SRS. Các trạng thái requirement_status trong bảng là trạng thái nguồn, không phải phê duyệt mới. Test chỉ được nối theo F; không tuyên bố mọi FR đã có test đầy đủ. F10 có test dự kiến nhưng vẫn thiếu đặc tả UC. OQ-21 chỉ được xử lý biên tập trong bản đề nghị này, chưa được owner duyệt.

| requirement_id | requirement_name | priority | use_case_id | test_case_id | srs_reference | requirement_status | test_status | notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| F1 | Quản lý danh mục logistics | P0 | UC-01 | TC001 | #srs | PROPOSED | NOT_RUN | Cần đối chiếu danh mục và quyền thao tác với contract |
| F2 | Nhập và quản lý thông tin lô hàng | P0 | UC-02 | TC002; TC003; TC004 | #srs | SOURCE_BASED | NOT_RUN | Cần xác nhận trường bắt buộc và cấu trúc Excel |
| F3 | Số hóa phiếu EIR bằng OCR | P0 | UC-03 | TC005; TC006; TC007; TC024–TC037 | #srs | SOURCE_BASED + TV5_MVP_BASELINE | NOT_RUN | 23 test case gốc được giữ; TV5 overlay provisional, UAT chưa chạy; xem `docs/ba/f3-mvp-contract-v1.md` |
| F4 | Tính nhanh điểm hòa vốn | P0 | UC-04 | TC008; TC009 | #srs | PENDING_APPROVAL | NOT_RUN | Chờ xác nhận công thức và tham số tính toán |
| F5 | Lập kế hoạch phân bổ container theo tuần | P0 | UC-05 | TC010; TC011 | #srs | PENDING_APPROVAL | NOT_RUN | Chờ xác nhận contract và quy tắc lập kế hoạch R1-R7 |
| F6 | Hiển thị kết quả phân bổ và tuyến đường | P0 | UC-06 | TC012; TC013 | #srs | PENDING_APPROVAL | NOT_RUN | Không xem tuyến PENDING là VERIFIED; duration_h hiện chưa có dữ liệu xác nhận |
| F7 | So sánh phương án vận tải | P0 | UC-06 | TC014; TC015 | #srs | PENDING_APPROVAL | NOT_RUN | Cần nguồn dữ liệu chi phí và chỉ tiêu so sánh |
| F8 | Khóa lô và tối ưu lại | P1 | UC-07 | TC016 | #srs | PROPOSED | NOT_RUN | Chức năng P1; cần xác nhận quy tắc khóa lô |
| F9 | Phân bổ chi phí sà lan theo TEU | P1 | UC-08 | TC017 | #srs | NOT_PROVIDED | NOT_RUN | Chưa có đủ căn cứ về công thức phân bổ |
| F10 | Thống kê thời gian vận chuyển từ EIR | P1 | CHƯA CÓ UC — CHỜ DUYỆT | TC018 | #srs | NOT_PROVIDED | NOT_RUN | duration_h chưa có dữ liệu; không tự suy diễn thời gian |
| F11 | Dashboard phát thải CO2e | P1 | UC-10 | TC019 | #srs | NOT_PROVIDED | NOT_RUN | Cần xác nhận hệ số phát thải và phương pháp tính |
| F12 | Phân tích kịch bản What-if | P1 | UC-09 | TC020 | #srs | PROPOSED | NOT_RUN | Cần xác nhận tham số và quy tắc kịch bản |
| F13 | Xuất báo cáo Excel/PDF | P1 | UC-11 | TC021 | #srs | PROPOSED | NOT_RUN | Cần đối chiếu định dạng và nội dung xuất |
| F14 | Phân quyền người dùng | OPTIONAL | OPTIONAL — KHÔNG CÓ UC RIÊNG | TC022 | #srs | PENDING_APPROVAL | NOT_RUN | Chức năng tùy chọn, phụ thuộc quyết định và nguồn lực nhóm |
| F15 | Tích hợp trực tiếp ePort | OUT_OF_SCOPE | OUT_OF_SCOPE | TC023 | #srs | OUT_OF_SCOPE | NOT_APPLICABLE | Ngoài phạm vi hiện tại của dự án |

### Truy vết 75 FR

| FR | Yêu cầu | UC | TC ở mức F | Bao phủ FR | Kết quả |
| --- | --- | --- | --- | --- | --- |
| FR-F1-01 | Tạo điểm nút (KCN, ICD, cảng) | UC-01 | TC001 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F1-02 | Sửa / ngừng hoạt động điểm nút | UC-01 | TC001 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F1-03 | Quản lý tuyến (đường bộ / đường thủy) | UC-01 | TC001 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F1-04 | Hiển thị trạng thái xác minh tuyến đường bộ | UC-01 | TC001 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F1-05 | Quản lý biểu phí có hiệu lực | UC-01 | TC001 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F1-06 | Quản lý chuyến sà lan | UC-01 | TC001 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F1-07 | Quản lý nhà xe và tham số hệ thống | UC-01 | TC001 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F1-08 | Nhãn dữ liệu và giới hạn dùng dữ liệu chưa xác minh | UC-01 | TC001 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F2-01 | Nhập lô hàng bằng form | UC-02 | TC002; TC003; TC004 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F2-02 | Lô trộn 20ft và 40ft | UC-02 | TC002; TC003; TC004 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F2-03 | Cung cấp mẫu Excel nhập liệu | UC-02 | TC002; TC003; TC004 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F2-04 | Kiểm tra workbook không ghi (dry-run) | UC-02 | TC002; TC003; TC004 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F2-05 | Nhập Excel và ghi (insert-only, all-or-nothing) | UC-02 | TC002; TC003; TC004 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F2-06 | Báo lỗi nhập theo từng ô | UC-02 | TC002; TC003; TC004 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F2-07 | Giới hạn và an toàn file Excel | UC-02 | TC002; TC003; TC004 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F2-08 | Nguồn gốc dữ liệu từng dòng nhập | UC-02 | TC002; TC003; TC004 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F2-09 | Tiền phạt lỡ tàu theo lô (π) | UC-02 | TC002; TC003; TC004 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F3-01 | Tải lên phiếu EIR | UC-03 | TC005; TC006; TC007 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F3-02 | Trích xuất trường từ phiếu | UC-03 | TC005; TC006; TC007 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F3-03 | Hiển thị song song bản gốc và kết quả OCR | UC-03 | TC005; TC006; TC007 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F3-04 | Kiểm tra số container theo ISO 6346 | UC-03 | TC005; TC006; TC007 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F3-05 | Gợi ý sửa ký tự nhầm | UC-03 | TC005; TC006; TC007 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F3-06 | Người dùng sửa, xác nhận hoặc từ chối bản ghi | UC-03 | TC005; TC006; TC007 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F3-07 | Bảo vệ thông tin cá nhân trên phiếu | UC-03 | TC005; TC006; TC007 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F3-08 | Lỗi dịch vụ và timeout OCR | UC-03 | TC005; TC006; TC007 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F3-09 | Lưu phiếu và bản ghi EIR | UC-03 | TC005; TC006; TC007 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F4-01 | Tính hòa vốn nhanh một lô | UC-04 | TC008; TC009 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F4-02 | Công thức hòa vốn | UC-04 | TC008; TC009 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F4-03 | Các trạng thái kết quả hòa vốn | UC-04 | TC008; TC009 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F4-04 | Thiếu dữ liệu và dữ liệu giả lập | UC-04 | TC008; TC009 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F4-05 | Khoảng thời gian chờ và thử lại | UC-04 | TC008; TC009 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F5-01 | Tạo kế hoạch tuần | UC-05 | TC010; TC011 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F5-02 | Mỗi lô được gán đúng một lựa chọn (R1) | UC-05 | TC010; TC011 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F5-03 | Sức chở chuyến sà lan (R2) | UC-05 | TC010; TC011 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F5-04 | Phù hợp cảng đích và thời gian (R3) | UC-05 | TC010; TC011 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F5-05 | Ngưỡng rủi ro lỡ tàu (R4) | UC-05 | TC010; TC011 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F5-06 | Giới hạn chuyến thuê nguyên (R5) và phát thải (R7) | UC-05 | TC010; TC011 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F5-07 | Chạy giải và trạng thái tác vụ | UC-05 | TC010; TC011 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F5-08 | Validator độc lập trước khi hiển thị | UC-05 | TC010; TC011 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F5-09 | Không có phương án khả thi, timeout, lỗi | UC-05 | TC010; TC011 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F5-10 | Tái lập kết quả | UC-05 | TC010; TC011 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F5-11 | Nhãn dữ liệu của kế hoạch | UC-05 | TC010; TC011 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F6-01 | Xem danh sách và chi tiết kế hoạch | UC-06 | TC012; TC013 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F6-02 | Bảng phân bổ | UC-06 | TC012; TC013 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F6-03 | Bản đồ tuyến | UC-06 | TC012; TC013 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F6-04 | Gantt chuyến sà lan | UC-06 | TC012; TC013 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F6-05 | Xác suất lỡ tàu từng lô | UC-06 | TC012; TC013 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F6-06 | Cảnh báo và trạng thái kết quả | UC-06 | TC012; TC013 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F6-07 | Thông tin tái hiện kết quả | UC-06 | TC012; TC013 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F7-01 | So sánh với «toàn bộ đi xe tải» | UC-06 | TC014; TC015 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F7-02 | So sánh với các phương án cơ sở (baseline) khác | UC-06 | TC014; TC015 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F7-03 | Cùng điều kiện so sánh | UC-06 | TC014; TC015 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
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
| FR-F14-01 | Phân quyền người dùng | OPTIONAL — KHÔNG CÓ UC RIÊNG | TC022 | CẦN RÀ SOÁT TỪNG FR | CHƯA CHẠY |
| FR-F15-01 | Kết nối ePort | OUT_OF_SCOPE | TC023 | OUT_OF_SCOPE | CHƯA CHẠY |


<a id="risks"></a>

## 12. Vấn đề mở và rủi ro

Danh sách vấn đề mở có hiệu lực tham chiếu trong bản này là OQ-01…OQ-21 tại phần SRS. Không nhập thêm OQ01…OQ10 của bản rủi ro cũ vì cách đánh số trùng nghĩa khác. Các Q/P chưa được phê duyệt vẫn theo phần Sổ quyết định.

Các số đo OCR, hiệu năng và audit bảo mật kế thừa trong SRS là báo cáo lịch sử có nguồn, chưa đo lại trong lượt rà soát 08/12/2026. Mọi TARGET giữ nguyên; không ghi PASS. Các vấn đề kỹ thuật mới phải đối chiếu code/contract của owner, đặc biệt lifecycle/idempotency Planning đã có foundation nhưng chưa public POST.

#### 3. Risks – Danh sách rủi ro

| ID | Rủi ro | Ảnh hưởng | Mức độ | Biện pháp xử lý |
|---|---|---|---|---|
| R01 | Dữ liệu bản đồ có thể thiếu hoặc không chính xác. | Kết quả tìm tuyến không phản ánh đúng thực tế. | HIGH | Kiểm tra dữ liệu và xác minh các tuyến quan trọng. |
| R02 | Điều kiện hạn chế xe chưa được xác nhận đầy đủ. | Hệ thống có thể đề xuất tuyến không phù hợp với xe container. | HIGH | Giữ trạng thái PENDING_APPROVAL đối với quy tắc chưa được duyệt. |
| R03 | Thiếu dữ liệu thời gian di chuyển. | Không thể đánh giá chính xác thời gian vận chuyển. | HIGH | Không tự suy diễn duration_h từ khoảng cách. |
| R04 | Các quyết định Q1–Q7 và P1–P6 chưa được phê duyệt. | Quy tắc nghiệp vụ có thể thay đổi trong quá trình phát triển. | HIGH | Theo dõi Decision Register và yêu cầu xác nhận trước khi triển khai. |
| R05 | Chưa có bằng chứng xác nhận các tuyến phù hợp thực tế. | Có thể nhầm kết quả thử nghiệm với tuyến đã được xác minh. | HIGH | Không đánh dấu tuyến VERIFIED khi chưa có bằng chứng. |
| R06 | Dữ liệu kiểm thử không phản ánh dữ liệu vận hành thực tế. | Kết quả UAT có thể không đại diện cho hoạt động thực tế. | MEDIUM | Gắn nhãn SYNTHETIC cho dữ liệu giả lập. |
| R07 | Chức năng chưa hoàn thiện hoặc chưa có bằng chứng triển khai. | Có thể đánh giá sai mức độ hoàn thành của hệ thống. | HIGH | Chỉ xác nhận triển khai khi có bằng chứng từ repository hoặc kết quả kiểm thử. |


<a id="review"></a>

## 13. Danh sách giữ/xóa để kiểm duyệt

**GIỮ:** `docs/ba/BA-TV4.md` cùng asset trong `docs/ba/diagrams/`. **ĐÃ DỌN TRÊN NHÁNH REVIEW:** 15 file dưới đây theo yêu cầu người dùng. Main vẫn cần PR được review và merge. Link trong bảng là snapshot gốc để tra cứu lịch sử.

Các file cũ có vai trò bổ sung cho nhau, không phải 15 bản SRS trùng nhau; nội dung được hợp nhất trước khi dọn. Người dùng đã yêu cầu dọn các bản sai sau khi được cung cấp bản hợp nhất và danh sách thay thế. Thay đổi được đưa lên nhánh/PR theo quy trình repo. Không xóa `docs/api/`, `docs/model/`, `docs/uat/README.md`, code hoặc dữ liệu. `scratch/tv4_review/` là bản cục bộ chưa tracked, không nằm trên main.

Sơ đồ cũ được thay bằng bốn trang UML mới và `diagrams/use-cases.drawio` chỉnh sửa được. PNG/drawio gốc vẫn truy cập qua snapshot bên dưới và lịch sử Git.

| File hiện tại trên main | Đề nghị sau khi duyệt | SHA256 nguồn |
| --- | --- | --- |
| [docs/ba/business-glossary-and-data-dictionary.md](https://github.com/hoanggivng-cloud/red-river-bargelink/blob/dcf4ac430a0be88b9b41aeadb955eea82ad4b7ee/docs/ba/business-glossary-and-data-dictionary.md) | Thay bằng phần dictionary | 84e0c6c2093a3d8760d9e3a158c5759e4bcfb806692b88149ddad1aa13829461 |
| [docs/ba/business-workflows.md](https://github.com/hoanggivng-cloud/red-river-bargelink/blob/dcf4ac430a0be88b9b41aeadb955eea82ad4b7ee/docs/ba/business-workflows.md) | Thay bằng phần workflows | f7633a6d53c04d10f2b99afa8376547e0fc5e896b827240fd76a59522d67ccc8 |
| [docs/ba/decision-register.md](https://github.com/hoanggivng-cloud/red-river-bargelink/blob/dcf4ac430a0be88b9b41aeadb955eea82ad4b7ee/docs/ba/decision-register.md) | Thay bằng phần decisions | 601477d29d1e0972c01c67216f7b744021e22fe20714faa6512084d97cd83c8b |
| [docs/ba/open-questions-and-risks.md](https://github.com/hoanggivng-cloud/red-river-bargelink/blob/dcf4ac430a0be88b9b41aeadb955eea82ad4b7ee/docs/ba/open-questions-and-risks.md) | Thay bằng phần risks | 02a0b538963f5bdcb73bcd7a6b86e4f57333503ae837c4cf867a09301a9872e6 |
| [docs/ba/road-routing-business-rules.md](https://github.com/hoanggivng-cloud/red-river-bargelink/blob/dcf4ac430a0be88b9b41aeadb955eea82ad4b7ee/docs/ba/road-routing-business-rules.md) | Thay bằng phần routing | 80bb30eda30d06e5a9701555015280cd5583c8b3aad30ca97404a6b2ecc7e655 |
| [docs/ba/source-baseline-and-gaps.md](https://github.com/hoanggivng-cloud/red-river-bargelink/blob/dcf4ac430a0be88b9b41aeadb955eea82ad4b7ee/docs/ba/source-baseline-and-gaps.md) | Thay bằng phần baseline | 08b0aad3bf7eedde1705e58422a1dc1ff3d0770bc8bbb50ef9ab6b0e707e689c |
| [docs/ba/srs-uc-checklist.md](https://github.com/hoanggivng-cloud/red-river-bargelink/blob/dcf4ac430a0be88b9b41aeadb955eea82ad4b7ee/docs/ba/srs-uc-checklist.md) | Thay bằng phần review | 2ed2d341024bdf093946700279abfedbb5195cf85b69ba28e8a8cbb1c2120dc1 |
| [docs/ba/srs-v0.1.md](https://github.com/hoanggivng-cloud/red-river-bargelink/blob/dcf4ac430a0be88b9b41aeadb955eea82ad4b7ee/docs/ba/srs-v0.1.md) | Thay bằng phần srs | e7dfada1d8cfd779f8161b3c90abacf4dca14514191493ee8f6ebd43796741b9 |
| [docs/ba/tv4-handover-review.md](https://github.com/hoanggivng-cloud/red-river-bargelink/blob/dcf4ac430a0be88b9b41aeadb955eea82ad4b7ee/docs/ba/tv4-handover-review.md) | Thay bằng phần review | ec6b589ca474d43628d5399e9ce3840640f3994dfb70eb0d331c939ae3c8ae4c |
| [docs/ba/ui-acceptance-spec.md](https://github.com/hoanggivng-cloud/red-river-bargelink/blob/dcf4ac430a0be88b9b41aeadb955eea82ad4b7ee/docs/ba/ui-acceptance-spec.md) | Thay bằng phần ui | 9b56fd899a7e6674aae320efdb0d0726566380e2ddacd3d16643d6ee61c1da1f |
| [docs/ba/use-case-overview.drawio](https://github.com/hoanggivng-cloud/red-river-bargelink/blob/dcf4ac430a0be88b9b41aeadb955eea82ad4b7ee/docs/ba/use-case-overview.drawio) | Thay bằng phần diagram | 9cb893a8c713e697ed8e0448de421916895a14f2c1745ec50dc5ac102cddc2f4 |
| [docs/ba/use-case-overview.png](https://github.com/hoanggivng-cloud/red-river-bargelink/blob/dcf4ac430a0be88b9b41aeadb955eea82ad4b7ee/docs/ba/use-case-overview.png) | Thay bằng phần diagram | 89f8e88eba8df3f56f0a3be77ea09409b77f7f90b19e06fe6bed42b5ac82859e |
| [docs/ba/use-case-specifications.md](https://github.com/hoanggivng-cloud/red-river-bargelink/blob/dcf4ac430a0be88b9b41aeadb955eea82ad4b7ee/docs/ba/use-case-specifications.md) | Thay bằng phần use-cases | be7df8425467f313cc20e2fb4ab294fc620ca5b51512a405931b158adcc31fbb |
| [docs/qa/requirements-traceability-matrix.csv](https://github.com/hoanggivng-cloud/red-river-bargelink/blob/dcf4ac430a0be88b9b41aeadb955eea82ad4b7ee/docs/qa/requirements-traceability-matrix.csv) | Thay bằng phần rtm | 206e98c32459f7e97501ba45ea69e0c97518ec2ef3acb645b47c620c6cae3320 |
| [docs/qa/uat-test-cases.csv](https://github.com/hoanggivng-cloud/red-river-bargelink/blob/dcf4ac430a0be88b9b41aeadb955eea82ad4b7ee/docs/qa/uat-test-cases.csv) | Thay bằng phần uat | 6211580491a5e13bf4607c12b95bc3132ef62b84019903516824b1ff038e18db |

### Kiểm tra bản hợp nhất

- Đối chiếu main thực tế tại commit ghi đầu tài liệu; đọc nội dung bằng Git, không dựa vào thời gian sửa file cục bộ.
- Kiểm tra số ID FR/NFR/UC/TC và không mất ID khi hợp nhất.
- Kiểm tra không còn mã UC cũ không gạch trong workflow/RTM, các link nội bộ đều có anchor.
- Không chạy UAT, không xác nhận độ đúng nghiệp vụ của các quyết định chưa chốt, không sửa contract/code.
- Đã chuẩn bị dọn đúng 15 file nguồn trên nhánh cleanup; main chưa được merge. Không chạy UAT trong lượt biên tập này.


<a id="git-cleanup"></a>

## 14. Cách xóa trên Git mà vẫn tra cứu được

Việc xóa file trên một branch chỉ tác động branch đó. Muốn main không còn các bản cũ, merge PR của `docs/tv4-ba-canonical-review` vào `main`. Không xóa riêng từng file bằng nút Delete trên main vì dễ bỏ sót các tài liệu phụ thuộc.

1. Mở PR cleanup, kiểm tra tab Files changed: chỉ dọn 15 file trong danh sách, thêm BA hợp nhất và sơ đồ mới; không xóa code/dữ liệu/contract.
2. Theo AGENTS.md mục 6: cần reviewer khác tác giả và CI xanh, rồi Squash and merge. Đây là bước đưa việc xóa vào main.
3. Khi PR đã merge, cập nhật bản local (chỉ switch khi không có sửa đổi chưa lưu cần giữ):

```powershell
git status --short
git fetch origin
git switch main
git pull --ff-only origin main
git ls-tree -r --name-only HEAD docs/ba docs/qa
```

Kết quả mong đợi: một tài liệu `docs/ba/BA-TV4.md` và các asset trong `docs/ba/diagrams/`; các file BA/QA cũ trong bảng đã biến mất khỏi HEAD.

Nếu cần xóa file tracked trong một lần dọn khác, dùng tên file cụ thể trên branch làm việc:

```powershell
git rm -- docs/ba/ten-file-cu.md
git diff --cached --name-status
git commit -m "docs(ba): remove superseded document"
git push -u origin HEAD
```

`git rm` xóa file khỏi working tree và stage việc xóa; phải commit/push rồi merge PR thì main mới đổi. `git rm --cached` chỉ ngừng track và vẫn giữ bản local, nên không dùng để dọn nhầm lẫn này. Không xóa `.git`, không rewrite history, không force-push main.

Sau khi PR đã merge và branch không còn công việc cần giữ, có thể xóa branch qua nút Delete branch trên GitHub. Xóa branch không tự xóa file khỏi main. Việc xóa file ở commit mới không xóa bản cũ trong lịch sử; dùng link snapshot trong phần 13 để xem lại.
