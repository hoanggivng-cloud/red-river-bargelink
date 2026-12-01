# SRS v0.1 — Red River BargeLink

> **Trạng thái: DRAFT — chưa được owner module hoặc Technical Lead phê duyệt.** Tài liệu mô tả yêu cầu; không có nghĩa chức năng đã chạy, chính sách đã APPROVED, tuyến đã VERIFIED hoặc UAT đã PASS.

| Mục | Nội dung |
|---|---|
| Dự án | Red River BargeLink — tối ưu phân bổ container xuất khẩu giữa xe tải và sà lan, tuyến Bắc Ninh – Hải Phòng |
| Tài liệu | TV4-04 — Software Requirements Specification |
| Người soạn | TV4 — BA / SRS / QA-UAT |
| Tài liệu liên quan | [use-case-specifications.md](use-case-specifications.md), [use-case-overview.png](use-case-overview.png), [srs-uc-checklist.md](srs-uc-checklist.md) |
| Căn cứ | Repository red-river-bargelink (nhánh main, bản zip đã nhận) và phiếu giao việc TV4-04/TV4-05 |

## Quy ước nhãn

| Nhãn | Ý nghĩa |
|---|---|
| DRAFT | TV4 viết từ nguồn có trong repo; chưa được owner xác nhận. |
| TBD_CONTRACT | Phụ thuộc hợp đồng API, công thức hoặc trường dữ liệu chưa chốt; TV4 không tự đặt tên route/field. |
| PENDING_APPROVAL | Hành vi cần người có thẩm quyền chốt; không được hiểu là đã duyệt. |
| NOT_PROVIDED | Thiếu nguồn, dữ liệu hoặc định nghĩa trong repo. |
| TARGET | Chỉ tiêu mục tiêu, chưa có số đo thực tế. |

Mỗi FR có một dòng «Trạng thái». Một FR có thể mang nhiều nhãn. «BA đề xuất» trong cột nguồn nghĩa là TV4 đề xuất để làm rõ kiểm thử, chưa có căn cứ trong repo.

---

## 1. Giới thiệu

### 1.1 Mục đích
Tài liệu ghi các yêu cầu chức năng (FR), phi chức năng (NFR), quy tắc nghiệp vụ (BR), dữ liệu và vấn đề mở của hệ thống Red River BargeLink, đủ chi tiết để thiết kế test case và nghiệm thu.

### 1.2 Phạm vi
- Container khô 20/40 ft, chiều xuất khẩu KCN → cảng; 5–8 cụm KCN Bắc Ninh, ICD Quế Võ, cảng Hải Phòng và Lạch Huyện; kế hoạch tuần; mùa khô/mùa lũ. *(README)*
- Luồng mục tiêu: nhập lô hàng và số hóa EIR → tính chi phí cửa-đến-cửa, xác suất lỡ tàu, CO₂e → chọn xe tải hoặc ghép lô vào chuyến sà lan → validator độc lập kiểm tra → hiển thị bản đồ, bảng, Gantt, so sánh → xuất báo cáo; EIR đã xác nhận bổ sung dữ liệu thời gian cho mô phỏng. *(README)*
- **Ngoài phạm vi:** GPS/IoT/theo dõi trực tiếp, đường sắt, hàng lạnh/rời, kết nối ePort (F15), tự huấn luyện OCR. *(README)*

### 1.3 Tài liệu nguồn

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
| PHIEU | Phiếu giao việc TV4-04/TV4-05 |

**Giới hạn đầu vào.** Sơ đồ UC cũ (UC-01–UC-11) đã nhận dưới dạng **ảnh** do người dùng gửi ngày 01/12/2026; mã UC cũ được giữ và đối chiếu trong use-case-specifications.md mục 3. Các tài liệu sau được phiếu giao việc nêu làm đầu vào nhưng **không có trong repo đã nhận**: SRS v0.1 cũ (lịch sử git ghi commit xóa docs/requirements/SRS_v0.1.md), đề xuất đồ án (mục 1.3, 2.2, 4.1–4.3, 8.4), báo cáo Q1–Q7/P1–P6 (OQ-01, OQ-15). Vì vậy SRS này **không đối chiếu được** với SRS cũ và đề xuất đồ án; nội dung dựa trên README, AGENTS, các contract DRAFT, tài liệu thiết kế trong repo và sơ đồ UC cũ. Khi có các tài liệu còn thiếu, TV4 cần đối chiếu và cập nhật.

### 1.4 Thuật ngữ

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

## 2. Mô tả tổng quan

### 2.1 Người dùng và hệ thống

| Mã | Actor | Vai trò | Nguồn / trạng thái |
|---|---|---|---|
| A1 | Điều phối viên forwarder (Forwarder Coordinator) | Người dùng chính: nhập lô, số hóa EIR, lập và xem kế hoạch, so sánh, xuất báo cáo | README, AGENTS |
| A2 | Đại diện ICD/sà lan (ICD/Barge Representative) | Tên vai trò có trong README; sơ đồ UC cũ chỉ nối với đề xuất «Cập nhật lịch & sức chứa ICD/sà lan» (chưa duyệt); nhiệm vụ cụ thể là PENDING_APPROVAL | README, sơ đồ UC cũ; PENDING_APPROVAL |
| A3 | Quản trị viên (Admin) | Duy trì danh mục; quyền chi tiết PENDING_APPROVAL (F14 Optional) | README; PENDING_APPROVAL |
| A4 | Cán bộ quản lý what-if (Management Staff) | Sơ đồ UC cũ nối với UC-06 (xem kết quả), UC-09 (what-if), UC-10 (dashboard CO₂e), UC-11 (xuất); phần so sánh phương án (F7) nằm trong UC-06 | README, sơ đồ UC cũ; PENDING_APPROVAL |
| S1 | Dịch vụ Optimizer (Python) | Giải MILP/mô phỏng/validator; chỉ NestJS gọi | ARCH |
| S2 | Dịch vụ OCR (Python) | Trích xuất EIR, kiểm tra ISO 6346, tính thời gian vận chuyển; chỉ NestJS gọi | ARCH, OCR |

### 2.2 Hiện trạng triển khai
Theo repo: nền tảng đã có health, quy đổi TEU và kiểm tra check digit ISO 6346; chỉ `GET /api/v1/health` có code, các endpoint nghiệp vụ và 8 màn hình là việc dự kiến (README, ARCH). Các FR bên dưới là **yêu cầu**, không phải mô tả chức năng đã chạy.

### 2.3 Ràng buộc và giả định
- Không phỏng vấn/xin báo giá doanh nghiệp; EIR mặc định là phiếu mô phỏng (synthetic) do nhóm thiết kế. *(OCRTP, AGENTS)*
- Dữ liệu nghiên cứu về cước, sức chở, lịch sà lan và tọa độ đều ở trạng thái logistics_ready = false (chưa được duyệt dùng cho F5). *(báo cáo research trong repo)*
- Không có tuyến nào được xác nhận VERIFIED; kết quả định tuyến mới nhất là UNVERIFIED hoặc KNOWN_PROHIBITION. *(ROUTE)*
- Các số liệu bối cảnh trong README (98% container đi xe tải, cước sà lan rẻ hơn 25–35%, tiết kiệm cửa-đến-cửa 15–18%, chờ 12–20 giờ) là thông tin thứ cấp, **không phải kết quả đo của dự án**.

---

## 3. Quy tắc nghiệp vụ (BR)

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

## 4. Yêu cầu chức năng

### 4.1 Tổng hợp F1–F15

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
| F10 | Thống kê thời gian vận chuyển từ EIR | P1 – Nên có | 5 | UC-12 |
| F11 | Dashboard CO₂e | P1 – Nên có | 3 | UC-10 |
| F12 | What-if | P1 – Nên có | 3 | UC-09 |
| F13 | Xuất Excel / PDF | P1 – Nên có | 3 | UC-11 |
| F14 | Phân quyền | Có thể có (Optional) | 1 | — |
| F15 | Kết nối ePort | Ngoài phạm vi | 1 | — |

Mỗi FR của F1–F7 nêu đủ: điều kiện kích hoạt, input, kiểm tra/xử lý, output, lỗi, tiêu chí đạt. F8–F13 giữ mức «Nên có». F14 «Có thể có». F15 «Ngoài phạm vi».

---

### 4.2 F1 — Quản lý danh mục (P0 – Bắt buộc)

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
- Nguồn: DB (isActive); BA đề xuất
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
- Kiểm tra/xử lý: Hiển thị trạng thái xác minh của tuyến (hiện có UNVERIFIED, KNOWN_PROHIBITION); không gắn VERIFIED khi chưa có phê duyệt; không suy durationHours từ khoảng cách. Chính sách định tuyến (Q1–Q7/P1–P6) chưa có trong repo.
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

### 4.3 F2 — Nhập lô hàng (form / Excel) (P0 – Bắt buộc)

**FR-F2-01 — Nhập lô hàng bằng form**

- Trạng thái: `DRAFT; TBD_CONTRACT`
- Kích hoạt: Điều phối viên chọn «Thêm lô» ở màn hình Lô hàng.
- Input: originCode, destinationCode, containers20ft, containers40ft, readyAt, cutoffAt, referenceCode?, dataLabel, sourceName, sourceUrl?, sourceRetrievedAt?.
- Kiểm tra/xử lý: Điểm đi/đến tồn tại và đang hoạt động; số container là số nguyên ≥ 0 và tổng > 0; readyAt/cutoffAt theo ISO 8601 có múi giờ; TEU được tính ra (20ft = 1, 40ft = 2), không cho nhập tay; BA đề xuất kiểm tra readyAt ≤ cutoffAt (cần xác nhận).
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
- Lỗi: Không xác định được sheet/dòng/trường của một lỗi → vẫn hiển thị message lỗi, không bỏ qua lỗi; workbook hỏng toàn bộ → báo lỗi chung theo FR-F2-04 (BA đề xuất).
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

### 4.4 F3 — Số hóa phiếu EIR (OCR) (P0 – Bắt buộc)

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
- Kiểm tra/xử lý: OCR trả extracted_fields: container_number, size_type_code, teu, issuer_code, transaction_type, event_time_utc, event_time_raw, vehicle_mode; confidence_by_field; mọi bản ghi trả về ở trạng thái pending (OCR chỉ đề xuất). Contract OCR v0.2 chưa được TV5 duyệt.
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

---

### 4.5 F4 — Tính hòa vốn nhanh một lô (P0 – Bắt buộc)

**FR-F4-01 — Tính hòa vốn nhanh một lô**

- Trạng thái: `DRAFT; TBD_CONTRACT`
- Kích hoạt: Điều phối viên chọn một lô (hoặc nhập nhanh) và bấm «Tính hòa vốn».
- Input: Lô (điểm đi/đến, số 20ft/40ft, thời điểm), biểu phí và tuyến xe tải/sà lan hiệu lực.
- Kiểm tra/xử lý: Gọi optimizer đồng bộ; timeout dự kiến khoảng 5 giây (đề xuất D13); so sánh chi phí cửa-đến-cửa xe thẳng với sà lan.
- Output: Chi phí hai phương án và kết luận hòa vốn.
- Lỗi: Optimizer lỗi hoặc timeout → thông báo, cho phép thử lại, không hiển thị số giả.
- Tiêu chí đạt: Với một lô mẫu, kết quả khớp tính tay trong phạm vi sai số đã thỏa thuận (3 lô theo UAT).
- Nguồn: README (F4), DEC D13, UAT; endpoint /hoa-von chỉ là dự kiến (ARCH)
- UC: UC-04

**FR-F4-02 — Công thức hòa vốn**

- Trạng thái: `TBD_CONTRACT; NOT_PROVIDED`
- Kích hoạt: Khi viết đặc tả và test.
- Input: Tài liệu công thức/contract do TV1, TV5 cung cấp khi chốt (chưa có).
- Kiểm tra/xử lý: Công thức, thành phần chi phí, đơn vị và điều kiện hòa vốn chưa được TV1 chốt; TV4 không tự giả định.
- Output: Công thức được ghi nhận ở contract khi TV1/TV5 chốt.
- Lỗi: Công thức/contract chưa được chốt → không hiển thị kết quả hòa vốn như kết quả đã kiểm chứng; nêu rõ «công thức chưa chốt» (TBD_CONTRACT).
- Tiêu chí đạt: Đạt khi có contract có phiên bản và ví dụ tính tay làm căn cứ test.
- Nguồn: DEC (việc cần làm), OPT (DRAFT)
- UC: UC-04

**FR-F4-03 — Các trạng thái kết quả hòa vốn**

- Trạng thái: `PENDING_APPROVAL; TBD_CONTRACT`
- Kích hoạt: Optimizer trả kết quả.
- Input: Phản hồi optimizer.
- Kiểm tra/xử lý: Hiển thị theo status đề xuất: OK, NO_BREAKEVEN, INSUFFICIENT_DATA (kèm missing_items), BARGE_RISK_INFEASIBLE, BARGE_CAPACITY_INFEASIBLE.
- Output: Thông báo và số liệu tương ứng từng status.
- Lỗi: Status ngoài danh sách → hiển thị lỗi chung, ghi log.
- Tiêu chí đạt: Mỗi status có test case với thông báo tiếng Việt riêng.
- Nguồn: DEC (Xử lý lỗi)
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
- Kiểm tra/xử lý: Hiển thị trạng thái đang tính; chống bấm trùng trong lúc chạy (BA đề xuất).
- Output: Kết quả hoặc lỗi trong thời gian đã định.
- Lỗi: Quá thời gian → báo timeout.
- Tiêu chí đạt: Bấm liên tiếp chỉ tạo một yêu cầu; timeout có thông báo rõ.
- Nguồn: BA đề xuất; DEC D13
- UC: UC-04

---

### 4.6 F5 — Lập kế hoạch tuần (P0 – Bắt buộc)

**FR-F5-01 — Tạo kế hoạch tuần**

- Trạng thái: `DRAFT; TBD_CONTRACT`
- Kích hoạt: Điều phối viên chọn tuần/tập lô và bấm «Lập kế hoạch» ở màn hình Lập kế hoạch.
- Input: Tập lô trong cửa sổ thời gian; chế độ mục tiêu (cheapest | balanced | green); risk_beta ∈ [0,1]; K (số chuyến thuê nguyên) tùy chọn; ε (giới hạn kgCO₂e) tùy chọn; random_seed tùy chọn.
- Kiểm tra/xử lý: Kiểm tra đầu vào trước khi gửi; NestJS sinh và lưu seed nếu client không gửi; gọi optimizer.
- Output: Kế hoạch được tạo ở trạng thái xếp hàng/đang chạy.
- Lỗi: Thiếu lô, β ngoài [0,1], đầu vào thiếu dữ liệu (cước/lịch/π) → từ chối hoặc INSUFFICIENT_DATA, nêu mục thiếu.
- Tiêu chí đạt: Đầu vào hợp lệ tạo kế hoạch có seed; β = 1,2 bị từ chối.
- Nguồn: DB (ke_hoach), MILP, DEC D13, D14; route F5 chưa chốt (OPT)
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
- Kiểm tra/xử lý: Tổng TEU không vượt sức chở; không phân bổ vào chuyến chưa mở; quy tắc cho sức chở lẻ (40ft ≤ ⌊Q/2⌋) đang chờ TV1 (D12).
- Output: Chuyến không bị quá tải.
- Lỗi: Vượt sức chở → vi phạm, kế hoạch không được hiển thị là hợp lệ.
- Tiêu chí đạt: Không có chuyến nào vượt sức chở trong các test case; test D12 chờ quyết định.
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
- Kiểm tra/xử lý: Không gán lô vào chuyến có xác suất lỡ tàu lớn hơn β; xác suất tính bằng mô phỏng Monte Carlo có seed (phân phối cần có nguồn).
- Output: Mỗi lô sà lan có xác suất ≤ β.
- Lỗi: Không còn phương án thỏa β → lô đi xe tải hoặc kế hoạch không khả thi.
- Tiêu chí đạt: Với β thấp, các lô đi sà lan đều có xác suất lỡ tàu ≤ β trong kết quả.
- Nguồn: MILP R4, Monte Carlo
- UC: UC-05

**FR-F5-06 — Giới hạn chuyến thuê nguyên (R5) và phát thải (R7)**

- Trạng thái: `PENDING_APPROVAL`
- Kích hoạt: Người dùng bật hoặc để trống K và ε.
- Input: K (Int?), ε (Decimal?).
- Kiểm tra/xử lý: Theo đề xuất D6: null nghĩa là không ràng buộc và khác với 0; giao diện hiển thị «Không giới hạn». TV4 cần xác nhận cách kiểm thử.
- Output: Ràng buộc chỉ áp dụng khi có giá trị.
- Lỗi: K hoặc ε âm → từ chối.
- Tiêu chí đạt: Để trống K và ε thì không có ràng buộc tương ứng; nhập 0 là ràng buộc thật và khác để trống.
- Nguồn: MILP R5, R7; DEC D6 (CHỜ TV4)
- UC: UC-05

**FR-F5-07 — Chạy bất đồng bộ và trạng thái tác vụ**

- Trạng thái: `TBD_CONTRACT; PENDING_APPROVAL`
- Kích hoạt: Người dùng gửi kế hoạch.
- Input: Yêu cầu F5.
- Kiểm tra/xử lý: F5 chạy bất đồng bộ (đề xuất trả 202 kèm job id); giao diện thăm dò trạng thái: queued, running, succeeded, feasible, infeasible, timed_out, failed; time_budget_s mặc định khoảng 45, tối đa 60 do TV1 quyết. Quy tắc chuyển trạng thái, hủy, thử lại chưa được định nghĩa.
- Output: Người dùng thấy trạng thái tiến trình.
- Lỗi: failed hoặc timed_out → hiển thị lỗi và cho phép tạo lần chạy mới.
- Tiêu chí đạt: Trạng thái hiển thị khớp trạng thái kế hoạch; bấm trùng không tạo hai kế hoạch giống nhau (BA đề xuất).
- Nguồn: DEC D13, PLAN, DB (plan_status)
- UC: UC-05

**FR-F5-08 — Validator độc lập trước khi hiển thị**

- Trạng thái: `DRAFT`
- Kích hoạt: Optimizer trả một phương án.
- Input: Phương án phân bổ.
- Kiểm tra/xử lý: Validator độc lập kiểm tra R1–R7; vi phạm → phương án không được trình bày như kết quả hợp lệ.
- Output: Phương án đã kiểm hoặc cảnh báo vi phạm.
- Lỗi: Có vi phạm → báo vi phạm cụ thể.
- Tiêu chí đạt: 0 vi phạm ràng buộc trên các test case; phương án cố tình sai bị validator bắt.
- Nguồn: README, MILP, UAT
- UC: UC-05

**FR-F5-09 — Không có phương án khả thi, timeout, lỗi**

- Trạng thái: `DRAFT; PENDING_APPROVAL`
- Kích hoạt: Solver trả infeasible, timed_out hoặc failed.
- Input: Kết quả solver.
- Kiểm tra/xử lý: Hiển thị lý do nếu có; không hiển thị phân bổ giả; cho phép chỉnh tham số (β, K, ε, khóa lô) và chạy lại; cách thử lại/hủy chưa được định nghĩa.
- Output: Thông báo rõ và gợi ý điều chỉnh.
- Lỗi: Khóa lô mâu thuẫn → báo vô nghiệm.
- Tiêu chí đạt: Với test β = 0 và toàn bộ lô bị khóa mâu thuẫn, người dùng nhận thông báo vô nghiệm thay vì bảng phân bổ.
- Nguồn: MILP R6, PLAN (giới hạn), DB
- UC: UC-05

**FR-F5-10 — Tái lập kết quả**

- Trạng thái: `DRAFT`
- Kích hoạt: Mỗi lần lập kế hoạch.
- Input: Seed, phiên bản solver, snapshot đầu vào.
- Kiểm tra/xử lý: Lưu random_seed, phiên bản solver, snapshot đầu vào/đầu ra cùng kế hoạch.
- Output: Kế hoạch có thể giải thích lại.
- Lỗi: Không lưu được seed, phiên bản solver hoặc snapshot → kế hoạch không được ghi là tái lập được; chạy lại cùng đầu vào và seed cho kết quả khác ngoài sai số → ghi nhận lỗi tái lập (test FAIL).
- Tiêu chí đạt: Chạy lại cùng đầu vào và seed cho cùng kết quả trong sai số đã thỏa thuận.
- Nguồn: DB (ke_hoach), DEC D13, MILP
- UC: UC-05

**FR-F5-11 — Nhãn dữ liệu của kế hoạch**

- Trạng thái: `DRAFT; PENDING_APPROVAL`
- Kích hoạt: Kế hoạch dùng dữ liệu đầu vào có nhãn.
- Input: dataLabel của đầu vào.
- Kiểm tra/xử lý: Kế hoạch hiển thị nhãn dữ liệu đầu vào; kế hoạch dùng synthetic phải ghi rõ; dữ liệu nghiên cứu chưa được duyệt (research_approved = false, f5_ready = false) không được coi là đầu vào vận hành.
- Output: Nhãn hiển thị trên kế hoạch.
- Lỗi: Đầu vào thiếu nhãn dữ liệu → bị từ chối ở bước nhập (FR-F1-08, FR-F2-08); kế hoạch dùng dữ liệu chưa được duyệt mà hiển thị là «dữ liệu thật» → lỗi hiển thị (test FAIL).
- Tiêu chí đạt: Mọi kế hoạch demo hiển thị nhãn SYNTHETIC; không có kế hoạch nào nêu «dữ liệu thật» khi dữ liệu chưa được duyệt.
- Nguồn: AGENTS, UAT, báo cáo TV1 scenario sign-off
- UC: UC-05

---

### 4.7 F6 — Kết quả phân bổ (P0 – Bắt buộc)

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

### 4.8 F7 — So sánh phương án (P0 – Bắt buộc)

**FR-F7-01 — So sánh với «toàn bộ đi xe tải»**

- Trạng thái: `DRAFT; TBD_CONTRACT`
- Kích hoạt: Người dùng mở màn hình So sánh & xanh của một kế hoạch.
- Input: Kế hoạch tối ưu và bộ đầu vào của nó.
- Kiểm tra/xử lý: Tính phương án toàn bộ lô đi xe tải trên cùng dữ liệu và giả định.
- Output: Chi phí, (thời gian nếu có) và CO₂e của hai phương án.
- Lỗi: Thiếu dữ liệu → INSUFFICIENT_DATA.
- Tiêu chí đạt: Hai phương án dùng cùng đầu vào; bảng so sánh nêu nguồn và nhãn dữ liệu.
- Nguồn: README (F7), UAT; endpoint so-sanh chỉ dự kiến (ARCH)
- UC: UC-06

**FR-F7-02 — So sánh với «luật kinh nghiệm»**

- Trạng thái: `NOT_PROVIDED; TBD_CONTRACT`
- Kích hoạt: Người dùng chọn baseline luật kinh nghiệm.
- Input: Định nghĩa luật kinh nghiệm.
- Kiểm tra/xử lý: Luật kinh nghiệm chưa được định nghĩa trong repo; TV4 không tự đặt luật.
- Output: NOT_PROVIDED — luật kinh nghiệm chưa được định nghĩa nên chưa xác định đầu ra.
- Lỗi: Người dùng chọn baseline luật kinh nghiệm khi luật chưa được định nghĩa → hiển thị NOT_PROVIDED, không tự đặt luật (UC-06 E7).
- Tiêu chí đạt: Chưa kiểm thử được cho đến khi TV1 định nghĩa luật.
- Nguồn: README (F7); thiếu định nghĩa
- UC: UC-06

**FR-F7-03 — Cùng điều kiện so sánh**

- Trạng thái: `DRAFT`
- Kích hoạt: Mọi lần so sánh.
- Input: Hai phương án.
- Kiểm tra/xử lý: Cùng lô, cùng dữ liệu, cùng giả định; nêu rõ đơn vị (VND, giờ, kgCO₂e).
- Output: Bảng so sánh có đơn vị.
- Lỗi: Hai phương án không cùng lô/dữ liệu/giả định hoặc khác đơn vị → không hiển thị bảng so sánh, nêu lý do.
- Tiêu chí đạt: Số liệu hai cột cùng đơn vị và cùng cửa sổ lô.
- Nguồn: UAT, BA đề xuất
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
- Nguồn: BA đề xuất
- UC: UC-06

---

### 4.9 F8 — Khóa lô và chạy lại (P1 – Nên có)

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
- Kiểm tra/xử lý: Báo vô nghiệm; việc chỉ ra lô gây mâu thuẫn là BA đề xuất, chưa có nguồn.
- Output: Thông báo vô nghiệm.
- Lỗi: Tập lô khóa không thể cùng thỏa ràng buộc (ví dụ tổng TEU khóa vượt sức chở chuyến) → thông báo vô nghiệm, nêu các lô khóa liên quan.
- Tiêu chí đạt: Tập khóa tổng TEU vượt sức chở chuyến cho thông báo vô nghiệm.
- Nguồn: MILP R6
- UC: UC-07

---

### 4.10 F9 — Chia chi phí sà lan theo TEU (P1 – Nên có)

**FR-F9-01 — Chia chi phí chuyến sà lan theo TEU**

- Trạng thái: `TBD_CONTRACT; DRAFT`
- Kích hoạt: Người dùng xem chi phí của một chuyến có nhiều lô.
- Input: Chi phí chuyến, TEU từng lô.
- Kiểm tra/xử lý: Chia chi phí theo TEU; công thức, phí chung/riêng và đơn vị chưa chốt (TV1, TV2).
- Output: Chi phí phân bổ từng lô.
- Lỗi: Thiếu dữ liệu chi phí → thông báo, không bịa.
- Tiêu chí đạt: Tổng chi phí chia cho các lô bằng chi phí chuyến (BA đề xuất kiểm tra).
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
- Nguồn: BA đề xuất
- UC: UC-08

---

### 4.11 F10 — Thống kê thời gian vận chuyển từ EIR (P1 – Nên có)

**FR-F10-01 — Ghép phiếu EIR để tính thời gian vận chuyển**

- Trạng thái: `DRAFT; PENDING_APPROVAL`
- Kích hoạt: Người dùng mở màn hình thống kê thời gian từ EIR.
- Input: Các bản ghi EIR đã xác nhận, quy tắc min_hours, max_hours, min_samples do bên gọi truyền.
- Kiểm tra/xử lý: Ghép phiếu GATE_OUT ở ICD với phiếu GATE_IN ở cảng theo container; chỉ dùng bản ghi confirmed; ngưỡng không hardcode trong dịch vụ; giá trị ngưỡng chưa chốt.
- Output: Các cặp thời gian vận chuyển.
- Lỗi: Phiếu thiếu đối ứng, trùng, thời gian âm hoặc ngoài khoảng bị loại và ghi lý do.
- Tiêu chí đạt: Cặp hợp lệ được ghép; bản ghi chưa confirmed không bao giờ nằm trong cặp.
- Nguồn: OCR (Travel times), README (F10)
- UC: UC-12

**FR-F10-02 — Lý do loại bản ghi**

- Trạng thái: `DRAFT`
- Kích hoạt: Bản ghi không đủ điều kiện.
- Input: Bản ghi EIR.
- Kiểm tra/xử lý: Ghi lý do: NOT_CONFIRMED, INVALID_CONTAINER, UNKNOWN_ISSUER, NOT_APPLICABLE, DUPLICATE, MISSING_COUNTERPART, NEGATIVE_TIME, OUT_OF_RANGE.
- Output: Danh sách bản ghi bị loại kèm lý do.
- Lỗi: Bản ghi bị loại mà không có lý do, hoặc số liệu không thỏa đẳng thức đối soát ở tiêu chí đạt → ghi nhận lỗi tính toán (test FAIL).
- Tiêu chí đạt: Số nhận = số confirmed + chưa confirmed và = 2 × số cặp + số bị loại.
- Nguồn: OCR (Travel times)
- UC: UC-12

**FR-F10-03 — Thống kê theo nhóm và nhãn dữ liệu**

- Trạng thái: `DRAFT; PENDING_APPROVAL`
- Kích hoạt: Người dùng xem thống kê.
- Input: Các cặp hợp lệ.
- Kiểm tra/xử lý: Thống kê theo (nơi đến, mùa, nhãn dữ liệu), không bao giờ trộn real với synthetic; ít hơn min_samples thì đánh dấu insufficient_data và không trả min/mode/max/histogram. Định dạng mode_hours là đề xuất chưa chốt với TV1.
- Output: Phân bố thời gian có nhãn.
- Lỗi: Không đủ mẫu → «không đủ dữ liệu».
- Tiêu chí đạt: Nhóm có ít mẫu hơn ngưỡng không hiển thị min/mode/max; cặp có một đầu synthetic được gắn synthetic.
- Nguồn: OCR (Travel times, summary)
- UC: UC-12

**FR-F10-04 — Không suy duration từ khoảng cách**

- Trạng thái: `DRAFT`
- Kích hoạt: Dữ liệu thời gian trống.
- Input: Tuyến không có thời gian.
- Kiểm tra/xử lý: durationHours để trống/unknown; không suy từ khoảng cách; dữ liệu mô phỏng cho TV1 là đầu vào có nhãn.
- Output: Hiển thị «chưa có dữ liệu».
- Lỗi: Tuyến không có timestamp → không hiển thị thời gian; không suy thời gian từ khoảng cách (BR-10).
- Tiêu chí đạt: Tuyến không có timestamp không hiển thị thời gian.
- Nguồn: AGENTS, ROUTE
- UC: UC-12

**FR-F10-05 — Dữ liệu EIR đang là synthetic**

- Trạng thái: `DRAFT`
- Kích hoạt: Mọi thống kê từ EIR hiện nay.
- Input: Phiếu mô phỏng.
- Kiểm tra/xử lý: Phiếu EIR hiện chỉ là mẫu mô phỏng do nhóm thiết kế (phương án B); thời gian trong phiếu là placeholder, không là thời gian vận chuyển thực; không suy ra kết quả trên phiếu thật.
- Output: Thống kê gắn nhãn synthetic.
- Lỗi: Thống kê dựa trên phiếu mô phỏng nhưng thiếu nhãn synthetic → lỗi hiển thị (test FAIL).
- Tiêu chí đạt: Mọi thống kê dựa trên phiếu mô phỏng nêu rõ nhãn synthetic.
- Nguồn: OCRTP, EIR
- UC: UC-12

---

### 4.12 F11 — Dashboard CO₂e (P1 – Nên có)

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
- Nguồn: BA đề xuất
- UC: UC-10

---

### 4.13 F12 — What-if (P1 – Nên có)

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
- Nguồn: Thiếu contract
- UC: UC-09

---

### 4.14 F13 — Xuất Excel / PDF (P1 – Nên có)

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
- Kiểm tra/xử lý: File ghi nhãn dữ liệu (real/estimated/synthetic), thời điểm tạo và phiên bản kế hoạch (BA đề xuất).
- Output: File có phần thông tin nguồn.
- Lỗi: File xuất từ kế hoạch synthetic thiếu nhãn synthetic hoặc thời điểm tạo → coi là lỗi (test FAIL).
- Tiêu chí đạt: File từ kế hoạch synthetic hiển thị nhãn synthetic.
- Nguồn: BA đề xuất
- UC: UC-11

---

### 4.15 F14 — Phân quyền (Có thể có (Optional))

**FR-F14-01 — Phân quyền người dùng**

- Trạng thái: `PENDING_APPROVAL`
- Kích hoạt: Chỉ khi nhóm quyết định đưa vào MVP.
- Input: Chưa có.
- Kiểm tra/xử lý: Ma trận vai trò (điều phối viên, ICD/sà lan, quản trị, cán bộ what-if) chưa được duyệt; mức «Có thể có».
- Output: PENDING_APPROVAL — chưa xác định; F14 chưa vào MVP.
- Lỗi: PENDING_APPROVAL — chưa xác định.
- Tiêu chí đạt: Không kiểm thử trong MVP trừ khi được duyệt.
- Nguồn: README (F14)
- UC: — F14 Optional, chưa được duyệt vào MVP; chỉ là đề xuất «Quản lý tk & phân quyền» trên sơ đồ cũ, chưa đánh mã UC

---

### 4.16 F15 — Kết nối ePort (Ngoài phạm vi)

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

### 4.17 Ngoại lệ và xử lý lỗi tổng hợp

Bảng này gom các tình huống lỗi bắt buộc theo nhóm và chỉ **trỏ tới FR**; nội dung xử lý chi tiết nằm trong mục «Lỗi» của từng FR, không lặp lại ở đây. Mã lỗi/HTTP chỉ trích dẫn từ tài liệu nguồn và vẫn mang nhãn của FR tương ứng.

| # | Nhóm ngoại lệ | FR áp dụng | Hành vi bắt buộc (tóm tắt) | UC |
|---|---|---|---|---|
| EX-01 | Thiếu trường bắt buộc / thiếu nhãn-nguồn dữ liệu | FR-F1-01, FR-F1-08, FR-F2-01, FR-F2-08, FR-F5-01 | Từ chối, báo đúng trường hoặc đúng dòng/ô; không lưu; với đầu vào kế hoạch thiếu dữ liệu: từ chối hoặc INSUFFICIENT_DATA, nêu mục thiếu | UC-01, UC-02, UC-05 |
| EX-02 | Dữ liệu sai định dạng hoặc giá trị | FR-F1-01, FR-F1-03, FR-F1-05, FR-F1-06, FR-F2-01, FR-F2-04, FR-F2-07, FR-F2-09, FR-F5-06, FR-F12-01 | Từ chối kèm lý do và vị trí lỗi; file Excel hỏng/vượt giới hạn không được ghi | UC-01, UC-02, UC-05, UC-09 |
| EX-03 | Số container sai ISO 6346 | FR-F3-04, FR-F3-05, FR-F3-06 | Khóa xác nhận (`can_confirm = false`) cho đến khi sửa; gợi ý sửa chỉ khi có đúng một phương án | UC-03 |
| EX-04 | Bản ghi EIR cần xác nhận (pending) | FR-F3-06, FR-F3-09, FR-F10-01, FR-F10-02 | Bản ghi pending/rejected không được dùng để ghép thời gian vận chuyển; bản ghi bị loại phải có lý do | UC-03, UC-12 |
| EX-05 | Không có phương án khả thi / khóa mâu thuẫn | FR-F5-02, FR-F5-05, FR-F5-08, FR-F5-09, FR-F7-05, FR-F8-03, FR-F12-02 | Báo không khả thi hoặc vô nghiệm; kế hoạch vi phạm không hiển thị như hợp lệ; không so sánh khi không có phương án | UC-05, UC-06, UC-07, UC-09 |
| EX-06 | Timeout / dịch vụ nội bộ lỗi | FR-F3-02, FR-F3-08, FR-F4-01, FR-F4-05, FR-F5-07, FR-F5-09 | Báo lỗi hoặc timeout, cho thử lại/tạo lần chạy mới; không hiển thị kết quả giả (NFR-11). Ngưỡng timeout chưa chốt | UC-03, UC-04, UC-05 |
| EX-07 | Tuyến chưa VERIFIED | FR-F1-04, FR-F6-03, FR-F6-06 | Hiển thị trạng thái xác minh và cảnh báo; không gắn VERIFIED khi chưa có quyết định được duyệt; không suy thời gian từ khoảng cách (BR-10) | UC-01, UC-04, UC-05, UC-06 |
| EX-08 | Xung đột khi nhập / trùng | FR-F2-05, FR-F3-09, FR-F1-02 | Rollback toàn bộ khi nhập Excel xung đột, không tự thử lại; nhận biết phiếu trùng; sửa mã làm vỡ tham chiếu bị từ chối | UC-01, UC-02, UC-03 |
| EX-09 | Thiếu dữ liệu để hiển thị chỉ số | FR-F6-02, FR-F6-04, FR-F6-05, FR-F9-01, FR-F10-03, FR-F11-01, FR-F11-02 | Hiển thị «không đủ dữ liệu / chưa có»; không bịa số (đặc biệt CO₂e khi chưa có nguồn hệ số) | UC-06, UC-08, UC-10, UC-12 |
| EX-10 | Lỗi tạo file xuất | FR-F13-01, FR-F13-02 | Báo lỗi tạo file; file tạo ra phải mở được | UC-11 |

---

## 5. Yêu cầu phi chức năng (NFR)

Các chỉ tiêu trong đề xuất được ghi là **TARGET**; chưa được đo, không được ghi là «đạt».

| Mã | Chủ đề | Yêu cầu | Trạng thái | Nguồn | Owner đo/xác nhận |
|---|---|---|---|---|---|
| NFR-01 | Hiệu năng giải | Với ≤120 lô, thời gian từ gửi kế hoạch đến có kết quả ≤60 giây (trọn luồng, mục tiêu Gate W7). | TARGET — chưa đo | UAT, DEC D13 | TV1 |
| NFR-02 | Thời gian OCR | OCR một phiếu ≤5 giây. | TARGET — chưa đạt với scan/ảnh theo benchmark hiện có (p95 59–122 giây, max 671 giây) | UAT, OCR | TV3 |
| NFR-03 | Độ đúng số container | Số container đúng ≥95% trên ≥100 phiếu; số sai ISO 6346 luôn bị chặn chờ sửa. | TARGET — chưa đo; chỉ đo trên phiếu mô phỏng | UAT, OCRTP | TV3 |
| NFR-04 | Tính đúng | Khớp tính tay trên 3 lô và 1–2 chuyến; 0 vi phạm ràng buộc R1–R7. | TARGET — chưa đo | UAT | TV1, TV4 |
| NFR-05 | Phủ P0 trong demo | 100% chức năng P0 chạy trong demo. | TARGET — chưa đo | UAT | TV4 |
| NFR-06 | Đánh giá kịch bản | So sánh trên 30 tuần kịch bản (3 demand × 2 mùa × 5 seed); không cam kết trước mức tiết kiệm. | TARGET — chưa đo | UAT | TV1 |
| NFR-07 | Tái lập | Cùng đầu vào và seed cho cùng kết quả; lưu seed, phiên bản solver, snapshot. | DRAFT | DB, DEC D13 | TV1, TV5 |
| NFR-08 | Minh bạch dữ liệu | Mọi bản ghi và kết quả hiển thị có nhãn dữ liệu và nguồn; không dùng dữ liệu chưa xác minh làm vận hành. | DRAFT | XLS, DB | TV2, TV5 |
| NFR-09 | Toàn vẹn dữ liệu | VND là số nguyên; thời gian ISO 8601; nhập dữ liệu insert-only trong một transaction. | DRAFT | DB, XLS | TV5 |
| NFR-10 | Riêng tư | Không lưu/trả biển số, tên khách hàng, tên tài xế; dịch vụ Python chỉ được NestJS gọi, không publish cổng ra ngoài. | DRAFT | OCR, EIR, ARCH | TV3, TV5 |
| NFR-11 | Xử lý lỗi | Lỗi trả theo định dạng chuẩn; giao diện có trạng thái loading, rỗng, lỗi cho các màn hình chính; không hiển thị kết quả giả khi dịch vụ lỗi. | DRAFT; TBD_CONTRACT (định dạng lỗi chi tiết) | ARCH, OCR | TV5, TV6 |
| NFR-12 | An toàn phụ thuộc | Rà các cảnh báo npm audit mức high của backend trước phát hành. | PENDING_APPROVAL | VER | TV1, TV5 |
| NFR-13 | Truy vết | Mỗi FR có ID, nguồn, trạng thái và liên kết tới UC. | DRAFT | PHIEU | TV4 |

---

## 6. Yêu cầu dữ liệu

### 6.1 Thực thể (theo thiết kế CSDL của TV5, DRAFT)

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

### 6.2 Nhãn dữ liệu và đơn vị

| Nội dung | Quy định | Nguồn |
|---|---|---|
| Nhãn dữ liệu | real, estimated, synthetic; bắt buộc cùng sourceName | XLS, DB |
| Tiền | VND, số nguyên (numeric(18,0)), không dùng số thực | DB |
| Khoảng cách / thời gian | km (≥ 0) / giờ (> 0); null nếu chưa có nguồn | DB |
| Container | 20ft = 1 TEU, 40ft = 2 TEU | EIR, PLAN |
| Thời gian | ISO 8601; EIR không ghi múi giờ = Asia/Ho_Chi_Minh | XLS, OCR |
| Tọa độ | WGS84 (longitude, latitude) | XLS, DB |
| Phát thải | kgCO₂e; phương pháp GLEC v3.0 / ISO 14083 dự kiến; hệ số NOT_PROVIDED | MILP |

### 6.3 Trạng thái dữ liệu nghiên cứu hiện có
- 12 điểm tọa độ nghiên cứu: RESEARCH_APPROVED nhưng PENDING và logistics_ready = false; không tuyến nào được duyệt cho xe container. *(ROUTE)*
- Cước sà lan, sức chở, lịch/thời gian: đã có bản nghiên cứu (23/11/2026) nhưng logistics_ready = false, f5_ready = false; thời gian thực tế UNDETERMINED. *(báo cáo research)*
- Bộ kịch bản TV1: chưa ký duyệt xuất dữ liệu; research_approved = false. *(báo cáo TV1 scenario sign-off, 24/11/2026)*

---

## 7. Giao diện và tích hợp

### 7.1 Tám màn hình (TV6 là owner; ánh xạ F → màn hình là đề xuất TV4, TV6 xác nhận)

| Màn hình | F liên quan (đề xuất) | UC |
|---|---|---|
| Tổng quan | Chưa xác định (F4 nếu TV6 xác nhận) | UC-04 (nếu TV6 xác nhận) |
| Lô hàng | F2 | UC-02 |
| Số hóa EIR | F3 (F10 nếu TV6 xác nhận) | UC-03 (UC-12 nếu TV6 xác nhận) |
| Lập kế hoạch | F5, F8 | UC-05, UC-07 |
| Kết quả | F6, F9, F13 | UC-06, UC-08, UC-11 |
| So sánh & xanh | F7, F11 | UC-06, UC-10 |
| What-if | F12 | UC-09 |
| Danh mục | F1 | UC-01 |

F14 và F15 không có màn hình. Bảng ánh xạ đầy đủ F ↔ FR ↔ UC ↔ màn hình nằm trong srs-uc-checklist.md (mục 4.2).

### 7.2 Endpoint đang được nêu (tất cả DRAFT / dự kiến)

| Endpoint | Mục đích | Nguồn | Trạng thái |
|---|---|---|---|
| GET /api/v1/health | Kiểm tra sống | ARCH | Có code |
| POST /api/v1/imports/excel | Nhập Excel (dryRun tùy chọn) | XLS | Đề xuất TV5, chưa được Technical Lead duyệt |
| GET /api/v1/plans, /plans/:id, /plans/:id/allocations | Đọc kế hoạch và phân bổ | PLAN | Đề xuất; chỉ đọc |
| POST /lo-hang/import, /hoa-von, /ke-hoach, /what-if, /eir/upload, GET /ke-hoach/:id, /ke-hoach/:id/so-sanh, PUT /eir/:id/xac-nhan | Danh sách TODO của TV5 | ARCH | Dự kiến; tên chưa thống nhất với hai dòng trên (OQ-09) |
| Dịch vụ OCR: GET /health, POST /v1/extract, /v1/validate, /v1/travel-times | OCR, kiểm tra, thời gian vận chuyển | OCR | v0.2-proposed, chờ TV5 duyệt |
| Optimizer: route F4/F5 | Hòa vốn, kế hoạch | OPT, DEC | DRAFT; route chưa chốt (OQ-11) |

---

## 8. Nghiệm thu và UAT

### 8.1 Tiêu chí nghiệm thu theo chức năng

Tiêu chí dưới đây là **điều kiện cấp chức năng**, rút từ mục «Tiêu chí đạt» của từng FR (không thay thế chúng) và từ NFR. Mọi test case giữ **NOT_RUN**; chỉ ghi PASS/FAIL sau khi chạy thật (mục 8.2). «Điều kiện chặn» là nhãn khiến nghiệm thu chưa thể thực hiện hoặc chưa đầy đủ.

| F | Mức | Điều kiện nghiệm thu cấp chức năng | Căn cứ (FR / NFR) | Điều kiện chặn |
|---|---|---|---|---|
| F1 | P0 | Bản ghi hợp lệ được lưu; bản ghi sai hoặc thiếu nhãn/nguồn bị từ chối đúng trường; không tuyến nào hiển thị VERIFIED khi chưa có quyết định được duyệt; tuyến KNOWN_PROHIBITION luôn có cảnh báo | FR-F1-01…06, FR-F1-08 | FR-F1-07 NOT_PROVIDED (chưa nghiệm thu); FR-F1-04 PENDING_APPROVAL |
| F2 | P0 | Form và Excel đều tạo được lô hợp lệ; dry-run không ghi dữ liệu; lỗi báo theo từng ô; xung đột → rollback toàn bộ; số âm/không nguyên bị từ chối | FR-F2-01, FR-F2-04…09 | D5 (FR-F2-02), D14 (FR-F2-09) PENDING_APPROVAL |
| F3 | P0 | Số container sai ISO 6346 không thể ở trạng thái confirmed; bản ghi confirmed lưu cả giá trị trích xuất và đã xác nhận; OCR lỗi → báo lỗi, không trả kết quả giả; độ đúng ≥95% là TARGET | FR-F3-02, FR-F3-04, FR-F3-06, FR-F3-08; NFR-02, NFR-03 | Contract OCR chờ TV5; phiếu EIR chỉ là mẫu mô phỏng (OQ-13) |
| F4 | P0 | Kết quả khớp tính tay trên 3 lô trong sai số đã thỏa thuận; optimizer lỗi/timeout → không hiển thị số giả | FR-F4-01; NFR-04 | Công thức TBD_CONTRACT (OQ-06) |
| F5 | P0 | 0 vi phạm R1–R7 theo validator độc lập; phương án cố tình sai bị validator bắt; β ngoài [0,1] bị từ chối; cùng đầu vào và seed cho cùng kết quả; ≤120 lô ≤60 giây là TARGET | FR-F5-01, FR-F5-08, FR-F5-10; NFR-01, NFR-04, NFR-07 | Contract F5 DRAFT (OQ-11); D6, D12 PENDING_APPROVAL |
| F6 | P0 | Danh sách/chi tiết kế hoạch hiển thị đúng; ID sai định dạng → 400, không tồn tại → 404; kết quả chưa qua validator không hiển thị như hợp lệ; tuyến chưa VERIFIED có cảnh báo | FR-F6-01, FR-F6-03, FR-F6-06 | API đọc chỉ là đề xuất (OQ-09) |
| F7 | P0 | Hai phương án dùng cùng đầu vào, nêu nguồn và nhãn dữ liệu; không cam kết trước mức tiết kiệm | FR-F7-01, FR-F7-03, FR-F7-04; NFR-06 | FR-F7-02 NOT_PROVIDED (OQ-07) |
| F8 | P1 | Lô khóa giữ nguyên lựa chọn sau khi chạy lại; tập khóa mâu thuẫn cho thông báo vô nghiệm | FR-F8-01, FR-F8-02, FR-F8-03 | PENDING_APPROVAL |
| F9 | P1 | Tổng chi phí chia cho các lô bằng chi phí chuyến (BA đề xuất kiểm tra); chuyến thiếu biểu phí hiệu lực không hiển thị phần chia | FR-F9-01, FR-F9-02 | Công thức TBD_CONTRACT |
| F10 | P1 | Bản ghi chưa confirmed không nằm trong cặp ghép; số nhận = số confirmed + chưa confirmed và = 2 × số cặp + số bị loại; nhóm ít mẫu không hiển thị min/mode/max; thống kê từ phiếu mô phỏng mang nhãn synthetic; không suy thời gian từ khoảng cách | FR-F10-01…05 | Ngưỡng số mẫu chưa chốt (PENDING_APPROVAL); dữ liệu EIR synthetic |
| F11 | P1 | Không hiển thị chỉ số CO₂e thực tế khi chưa có nguồn hệ số; mỗi chỉ số có chú thích nguồn; mỗi điểm trên đường chi phí–CO₂e truy vết được tới một kế hoạch | FR-F11-01…03 | Hệ số NOT_PROVIDED (OQ-14) |
| F12 | P1 | Tham số ngoài giới hạn bị từ chối; dữ liệu gốc không đổi sau what-if | FR-F12-01, FR-F12-02 | FR-F12-03 chưa kiểm thử được; giới hạn tham số chưa chốt |
| F13 | P1 | File Excel/PDF mở được và số liệu khớp màn hình; file từ kế hoạch synthetic hiển thị nhãn synthetic | FR-F13-01…03 | Nội dung file TBD_CONTRACT |
| F14 | Optional | Không nghiệm thu trong v0.1 | FR-F14-01 | PENDING_APPROVAL (OQ-17) |
| F15 | Ngoài phạm vi | Không nghiệm thu; không là chức năng đang triển khai | FR-F15-01 | Ngoài phạm vi |

### 8.2 Nguyên tắc UAT
- Mọi test case giữ **NOT_RUN** cho đến khi có build, môi trường, dữ liệu test và xác nhận kỹ thuật; sau khi chạy mới cập nhật PASS/FAIL/BLOCKED kèm tester, ngày, phiên bản, bằng chứng.
- Chỉ dùng dữ liệu synthetic có nhãn khi chưa có dữ liệu thật được phép dùng.
- Không ghi nhận đạt NFR từ chỉ tiêu mục tiêu; cần kết quả đo, tập test và cấu hình máy (NFR-01 đến NFR-06).
- Tài liệu kiểm tra nền tảng hiện chỉ có các kiểm tra Foundation (VER); các chỉ tiêu nghiệp vụ và hiệu năng chưa đo.

---

## 9. Vấn đề mở

| Mã | Vấn đề | Nhãn | Người phản hồi | Cần làm |
|---|---|---|---|---|
| OQ-01 | Đầu vào cũ chưa có đủ: SRS v0.1 cũ (đã bị xóa khỏi repo), đề xuất đồ án (mục 1.3, 2.2, 4.1–4.3, 8.4), báo cáo Q1–Q7/P1–P6 chưa có. Sơ đồ UC cũ đã nhận dưới dạng ảnh (chưa có file nguồn .drawio). | NOT_PROVIDED | TV4 / nhóm | Cung cấp các file còn thiếu để đối chiếu. |
| OQ-02 | D5: một lô có thể trộn 20ft và 40ft không? Ảnh hưởng schema, mẫu Excel và FR-F2-02. | PENDING_APPROVAL | TV1 | Chốt D5. |
| OQ-03 | D6: K và ε để trống (null) nghĩa là không ràng buộc, khác 0. TV4 là người cần xác nhận cách kiểm thử UAT. Đề xuất TV4: chấp nhận cách hiểu này và kiểm thử 3 trường hợp (để trống, 0, giá trị dương). | PENDING_APPROVAL | TV4 → TV1 | TV4 xác nhận bằng văn bản sau khi nhóm đồng ý. |
| OQ-04 | D12: ràng buộc 40ft ≤ ⌊Q/2⌋ khi sức chở lẻ. | PENDING_APPROVAL | TV1 | Chốt D12. |
| OQ-05 | D14: cột π (penalty_vnd_per_container) trong lô và mẫu Excel F2. | PENDING_APPROVAL | TV4, TV2 | Xác nhận cột và nhãn dữ liệu mô phỏng. |
| OQ-06 | Công thức hòa vốn F4 (thành phần chi phí, đơn vị, điều kiện). | TBD_CONTRACT | TV1 | Chốt công thức/contract có phiên bản. |
| OQ-07 | Định nghĩa «luật kinh nghiệm» cho baseline F7. | NOT_PROVIDED | TV1 | Cung cấp định nghĩa. |
| OQ-08 | Nhà xe và tham số hệ thống (F1) chưa có thực thể trong thiết kế CSDL. | NOT_PROVIDED | TV5, TV1 | Bổ sung hoặc loại khỏi F1. |
| OQ-09 | Tên route/endpoint chưa thống nhất giữa các tài liệu: architecture.md (/lo-hang/import, /hoa-von, /ke-hoach, /what-if) với excel-import-v1 (/api/v1/imports/excel) và planning-read-api-v1 (/api/v1/plans). | TBD_CONTRACT | TV5, TV1 | Thống nhất danh sách endpoint trước khi viết test API. |
| OQ-10 | Enum mùa không thống nhất: DB design dùng dry/wet/all_year; D4 dùng DRY/FLOOD. | TBD_CONTRACT | TV2, TV5 | Thống nhất enum và ranh giới mùa. |
| OQ-11 | Hợp đồng optimizer F5 (route, request/response, mã lỗi, state transition, hủy/thử lại) còn DRAFT. | TBD_CONTRACT | TV1, TV5 | Chốt contract v0.2. |
| OQ-12 | Contract OCR v0.2-proposed chờ TV5 duyệt; timeout /v1/extract và giới hạn đồng thời chưa chốt; ≤5 giây/phiếu chưa đạt với scan/ảnh (benchmark p95 59–122 giây, tối đa 671 giây). | PENDING_APPROVAL | TV3, TV5, TV1 | Chốt ngân sách chờ; đo lại. |
| OQ-13 | Chưa có phiếu EIR thật; toàn bộ là mẫu mô phỏng (phương án B). Độ chính xác đo trên phiếu mô phỏng không suy ra phiếu thật. | NOT_PROVIDED | TV2, TV3 | Cung cấp phiếu thật (đã ẩn danh) nếu có. |
| OQ-14 | Hệ số CO₂e, phạm vi phát thải, phương pháp (GLEC v3.0 / ISO 14083 dự kiến). | NOT_PROVIDED | TV1, TV2 | Cung cấp nguồn hệ số. |
| OQ-15 | Chính sách định tuyến (Q1–Q7/P1–P6): không có trong repo; kết quả định tuyến mới nhất đều UNVERIFIED hoặc KNOWN_PROHIBITION; điểm nghiên cứu logistics_ready = false. | PENDING_APPROVAL | TV1, TV2 | Chốt chính sách và quy trình xác minh tuyến. |
| OQ-16 | Dữ liệu cước, sức chở, lịch sà lan đã có bản nghiên cứu nhưng đều logistics_ready = false, f5_ready = false, research_approved = false: chưa là đầu vào vận hành. | PENDING_APPROVAL | TV2, TV1 | Phê duyệt dữ liệu cho F5 hoặc dùng synthetic có nhãn. |
| OQ-17 | Quyền và vai trò: backlog liệt kê vai trò quản trị, ICD/sà lan, cán bộ what-if nhưng F14 phân quyền chỉ «Có thể có»; chưa rõ MVP có đăng nhập hay không và ai được sửa danh mục. | PENDING_APPROVAL | Cả nhóm | Chốt phạm vi MVP về vai trò. |
| OQ-18 | Chạy lại, hủy, thử lại và chống submit trùng cho F5 chưa được định nghĩa. | PENDING_APPROVAL | TV1, TV5 | Định nghĩa vòng đời kế hoạch. |
| OQ-19 | Báo cáo kiểm tra nền tảng ghi backend npm audit còn 25 cảnh báo (4 mức high); khi bỏ gói dev còn 6 cảnh báo, trong đó 4 high; chưa được coi là PASS. | PENDING_APPROVAL | TV1, TV5 | Rà bản vá trước khi phát hành. |
| OQ-20 | Chưa có số đo cho các chỉ tiêu: ≤120 lô/≤60 giây, OCR ≤5 giây/phiếu, đúng số container ≥95% trên ≥100 phiếu, khớp tính tay 3 lô; tất cả là TARGET. | TARGET | TV1, TV3 | Đo và ghi cấu hình máy, tập test. |

---

## 10. Phụ lục

### 10.1 Liên kết F → FR → UC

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
| F10 | FR-F10-01, FR-F10-02, FR-F10-03, FR-F10-04, FR-F10-05 | UC-12 |
| F11 | FR-F11-01, FR-F11-02, FR-F11-03 | UC-10 |
| F12 | FR-F12-01, FR-F12-02, FR-F12-03 | UC-09 |
| F13 | FR-F13-01, FR-F13-02, FR-F13-03 | UC-11 |
| F14 | FR-F14-01 | — |
| F15 | FR-F15-01 | — |

### 10.2 Lịch sử thay đổi

| Phiên bản | Ngày | Người | Nội dung |
|---|---|---|---|
| 0.1 | 01/12/2026 | TV4 | Bản DRAFT đầu tiên; viết mới do không có SRS cũ trong repo (OQ-01). |
| 0.1 (bổ sung) | 01/12/2026 | TV4 | Thêm tên actor tiếng Anh, mục 4.17 (ngoại lệ tổng hợp), mục 8.1 (tiêu chí nghiệm thu), cột UC ở mục 7.1. |
| 0.1 (đánh mã UC) | 01/12/2026 | TV4 | Nhận sơ đồ UC cũ (ảnh): giữ mã UC-01–UC-11 cũ, gộp form/Excel vào UC-02 và OCR/xác nhận vào UC-03, thêm UC-06 (F7) và UC-12 (F10); cập nhật mọi liên kết FR → UC. |
| 0.1 (hợp nhất F7) | 01/12/2026 | TV4 | Theo tài liệu use_case của nhóm: F7 (so sánh phương án) gộp vào UC-06; F10 (thống kê thời gian từ EIR) là UC-12. Cập nhật mọi liên kết FR → UC. |
| 0.1 (rà soát) | 01/12/2026 | TV4 | Bổ sung mục «Lỗi» cụ thể cho các FR trước đây ghi «Không áp dụng»/«Chưa xác định» (F1–F13); FR thiếu nguồn ghi rõ NOT_PROVIDED/PENDING_APPROVAL. |
