# Đặc tả Use Case — Red River BargeLink

> **Trạng thái: DRAFT.** Các nhánh chưa được chốt ghi PENDING_APPROVAL; TV4 không tự xác nhận hành vi kỹ thuật.

| Mục | Nội dung |
|---|---|
| Tài liệu | TV4-05 — Đặc tả Use Case |
| Người soạn | TV4 |
| Sơ đồ | [use-case-overview.png](use-case-overview.png) · [use-case-overview.drawio](use-case-overview.drawio) |
| SRS | [srs-v0.1.md](srs-v0.1.md) |

## 1. Actor

Actor theo sơ đồ UC cũ và phiếu giao việc.

| Mã | Actor | Ghi chú |
|---|---|---|
| A1 | Điều phối viên forwarder (Forwarder Coordinator) | Người dùng chính; nối với toàn bộ UC trên sơ đồ cũ |
| A2 | Đại diện ICD/sà lan (ICD/Barge Representative) | Chỉ nối với đề xuất «Cập nhật lịch & sức chứa ICD/sà lan» (chưa duyệt); nhiệm vụ PENDING_APPROVAL |
| A3 | Quản trị viên (Admin) | Nối với UC-01 và đề xuất «Quản lý tài khoản & phân quyền» (F14, Optional); quyền chi tiết PENDING_APPROVAL |
| A4 | Cán bộ quản lý (Management Staff) | Sơ đồ cũ nối với UC-06, UC-09, UC-10, UC-11; quyền chi tiết PENDING_APPROVAL |

Dịch vụ OCR và Dịch vụ Optimizer (Python) là **thành phần nội bộ** do NestJS gọi (ARCH); không vẽ như actor, chỉ nêu trong luồng.

## 2. Danh sách Use Case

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
| UC-12 | Xem thống kê thời gian vận chuyển từ EIR | F10 | P1 – Nên có | Điều phối viên forwarder | bổ sung mới |

F14 (Optional) và F15 (ngoài phạm vi) không có UC được đánh mã: F14 chỉ xuất hiện như đề xuất chưa duyệt trên sơ đồ cũ (mục 4, cuối), F15 không được trình bày như chức năng đang triển khai.

## 3. Đối chiếu UC cũ với F1–F15

Nguồn UC cũ: **ảnh sơ đồ Use Case cũ** do người dùng gửi (01/12/2026); danh sách UC-01–UC-11 và quan hệ actor được đọc từ ảnh. SRS cũ, đề xuất đồ án và Q1–Q7/P1–P6 vẫn NOT_PROVIDED. Mã UC cũ được **giữ nguyên** cho 11 UC; thêm UC-12 cho phần còn thiếu (F10).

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
| (không có) | — | F10 | UC-12 | **Bổ sung** theo phiếu giao việc (thống kê thời gian từ EIR); trùng mã với tài liệu use_case của nhóm |
| Đề xuất: Cập nhật lịch & sức chứa ICD/sà lan | (chưa có mã) | F1 (liên quan chuyến sà lan, FR-F1-06) | — | Đề xuất chưa duyệt; không đánh mã; PENDING_APPROVAL |
| Đề xuất: Quản lý tk & phân quyền | (chưa có mã) | F14 | — | Optional; chờ quyết định MVP (OQ-17) |
| — | — | F15 | — | Ngoài phạm vi; không vẽ như chức năng đang triển khai |

Ghi chú: báo cáo bàn giao của TV4 nhắc «UC04–UC05 / Workflow EIR», nhưng trên sơ đồ cũ UC-03 là EIR còn UC-04 là hòa vốn; cần sửa báo cáo cho khớp sơ đồ cũ.

## 4. Đặc tả chi tiết

### UC-01 — Quản lý danh mục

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


### UC-02 — Nhập lô hàng tuần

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


### UC-03 — Số hóa và xác nhận EIR

| Trường | Nội dung |
|---|---|
| ID | UC-03 |
| Tên | Số hóa và xác nhận EIR |
| Chức năng (F) / mức | F3 / P0 – Bắt buộc |
| Actor | Điều phối viên forwarder |
| Mục tiêu | Số hóa phiếu EIR thành các trường đề xuất, và đảm bảo chỉ dữ liệu EIR đã được người dùng xác nhận mới được dùng tiếp. |
| Điều kiện trước | Có tệp PDF/JPEG/PNG của phiếu EIR. |
| Trigger | Chọn Tải phiếu EIR ở màn hình Số hóa EIR; sau đó rà bản ghi và sửa hoặc bấm Xác nhận / Từ chối. |
| Điều kiện sau | Bản ghi ở trạng thái confirmed hoặc rejected; chỉ bản ghi confirmed được dùng ở UC-12; không dữ liệu nào được coi là xác nhận trước khi người dùng xác nhận. |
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


### UC-04 — Tính hòa vốn xe tải – sà lan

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
- E3. Timeout (khoảng 5 giây theo đề xuất D13, PENDING_APPROVAL) hoặc optimizer lỗi: thông báo, cho thử lại.
- E4. Tuyến chưa VERIFIED: hiển thị cảnh báo kèm kết quả.
- E5. Công thức hòa vốn chưa chốt (TBD_CONTRACT): chỉ kiểm thử sau khi contract chốt.


### UC-05 — Lập kế hoạch phân bổ tuần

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

1. Người dùng chọn tập lô, chế độ mục tiêu, β, và (tùy chọn) K, ε, seed.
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
- E6. Bấm trùng lúc đang chạy: chỉ tạo một tác vụ (BA đề xuất).
- E7. Hợp đồng F5 (route, trường, trạng thái) chưa chốt: TBD_CONTRACT.
- E8. β ngoài [0,1] hoặc K/ε âm: từ chối, báo đúng trường (FR-F5-01, FR-F5-06).


### UC-06 — Xem kết quả phân bổ và so sánh phương án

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
- E7. (So sánh) Luật kinh nghiệm chưa định nghĩa: NOT_PROVIDED, không tự đặt.
- E8. (So sánh) Không hiển thị con số tiết kiệm không đến từ kết quả chạy.
- E9. (So sánh) Tính baseline quá thời gian chờ hoặc dịch vụ lỗi: báo lỗi, cho phép thử lại, không hiển thị số giả. Ngưỡng thời gian chờ chưa có trong nguồn: PENDING_APPROVAL (BA đề xuất).

### UC-07 — Khóa lô và chạy lại kế hoạch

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


### UC-08 — Phân bổ chi phí sà lan theo TEU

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


### UC-09 — Phân tích kịch bản what-if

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


### UC-10 — Xem dashboard CO₂e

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


### UC-11 — Xuất kế hoạch/báo cáo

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


### UC-12 — Xem thống kê thời gian vận chuyển từ EIR

| Trường | Nội dung |
|---|---|
| ID | UC-12 |
| Tên | Xem thống kê thời gian vận chuyển từ EIR |
| Chức năng (F) / mức | F10 / P1 – Nên có |
| Actor | Điều phối viên forwarder |
| Mục tiêu | Biết phân bố thời gian vận chuyển ICD → cảng từ các phiếu EIR đã xác nhận, cung cấp dữ liệu cho mô phỏng. |
| Điều kiện trước | Có các bản ghi EIR confirmed (UC-03). |
| Trigger | Mở màn hình thống kê thời gian từ EIR. |
| Điều kiện sau | Thống kê có nhãn dữ liệu; dữ liệu mô phỏng cho TV1 là đầu vào có nhãn. |
| FR liên quan | FR-F10-01, FR-F10-02, FR-F10-03, FR-F10-04, FR-F10-05 |
| BR liên quan | BR-01, BR-05 |

**Luồng chính**

1. Người dùng chọn phạm vi (nơi đến, mùa, nhãn dữ liệu).
2. Hệ thống gửi các bản ghi confirmed cùng quy tắc min_hours, max_hours, min_samples.
3. Hệ thống ghép phiếu GATE_OUT ở ICD với GATE_IN ở cảng theo container.
4. Hệ thống hiển thị thống kê hoặc báo không đủ dữ liệu.

**Luồng thay thế**

- A1. Xem danh sách bản ghi bị loại kèm lý do.

**Luồng ngoại lệ**

- E1. Bản ghi chưa confirmed: bị loại (NOT_CONFIRMED).
- E2. Thiếu đối ứng, trùng, thời gian âm, ngoài khoảng: loại kèm lý do.
- E3. Ít hơn min_samples: insufficient_data, không trả min/mode/max.
- E4. Thiếu timestamp: để trống, không suy từ khoảng cách.
- E5. Dữ liệu hiện là synthetic: bắt buộc nhãn, không suy ra phiếu thật.

### Đề xuất chưa duyệt trên sơ đồ cũ (không đánh mã UC, chưa có đặc tả)

| Đề xuất | Actor | F liên quan | Trạng thái |
|---|---|---|---|
| Cập nhật lịch & sức chứa ICD/sà lan | Đại diện ICD/sà lan (ICD/Barge Representative) | F1 (FR-F1-06, chuyến sà lan) | PENDING_APPROVAL |
| Quản lý tài khoản & phân quyền | Quản trị viên (Admin) | F14 (FR-F14-01) | Optional; PENDING_APPROVAL |

## 5. Bảng liên kết F / FR / UC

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
| F4 | FR-F4-01 | Tính hòa vốn nhanh một lô | UC-04 | DRAFT; TBD_CONTRACT | Tổng quan (TV6 xác nhận) |
| F4 | FR-F4-02 | Công thức hòa vốn | UC-04 | TBD_CONTRACT; NOT_PROVIDED | Tổng quan (TV6 xác nhận) |
| F4 | FR-F4-03 | Các trạng thái kết quả hòa vốn | UC-04 | PENDING_APPROVAL; TBD_CONTRACT | Tổng quan (TV6 xác nhận) |
| F4 | FR-F4-04 | Thiếu dữ liệu và dữ liệu giả lập | UC-04 | DRAFT; PENDING_APPROVAL | Tổng quan (TV6 xác nhận) |
| F4 | FR-F4-05 | Khoảng thời gian chờ và thử lại | UC-04 | DRAFT | Tổng quan (TV6 xác nhận) |
| F5 | FR-F5-01 | Tạo kế hoạch tuần | UC-05 | DRAFT; TBD_CONTRACT | Lập kế hoạch |
| F5 | FR-F5-02 | Mỗi lô được gán đúng một lựa chọn (R1) | UC-05 | DRAFT | Lập kế hoạch |
| F5 | FR-F5-03 | Sức chở chuyến sà lan (R2) | UC-05 | DRAFT; PENDING_APPROVAL | Lập kế hoạch |
| F5 | FR-F5-04 | Phù hợp cảng đích và thời gian (R3) | UC-05 | DRAFT | Lập kế hoạch |
| F5 | FR-F5-05 | Ngưỡng rủi ro lỡ tàu (R4) | UC-05 | DRAFT | Lập kế hoạch |
| F5 | FR-F5-06 | Giới hạn chuyến thuê nguyên (R5) và phát thải (R7) | UC-05 | PENDING_APPROVAL | Lập kế hoạch |
| F5 | FR-F5-07 | Chạy bất đồng bộ và trạng thái tác vụ | UC-05 | TBD_CONTRACT; PENDING_APPROVAL | Lập kế hoạch |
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
| F7 | FR-F7-02 | So sánh với «luật kinh nghiệm» | UC-06 | NOT_PROVIDED; TBD_CONTRACT | So sánh & xanh |
| F7 | FR-F7-03 | Cùng điều kiện so sánh | UC-06 | DRAFT | So sánh & xanh |
| F7 | FR-F7-04 | Không cam kết mức tiết kiệm | UC-06 | DRAFT | So sánh & xanh |
| F7 | FR-F7-05 | Không có phương án khả thi để so sánh | UC-06 | DRAFT | So sánh & xanh |
| F8 | FR-F8-01 | Khóa lô trong kế hoạch | UC-07 | DRAFT; PENDING_APPROVAL | Lập kế hoạch / Kết quả |
| F8 | FR-F8-02 | Chạy lại giữ nguyên lô đã khóa | UC-07 | DRAFT; TBD_CONTRACT | Lập kế hoạch / Kết quả |
| F8 | FR-F8-03 | Khóa mâu thuẫn | UC-07 | DRAFT; PENDING_APPROVAL | Lập kế hoạch / Kết quả |
| F9 | FR-F9-01 | Chia chi phí chuyến sà lan theo TEU | UC-08 | TBD_CONTRACT; DRAFT | Kết quả |
| F9 | FR-F9-02 | Dữ liệu thiếu khi chia chi phí | UC-08 | DRAFT | Kết quả |
| F10 | FR-F10-01 | Ghép phiếu EIR để tính thời gian vận chuyển | UC-12 | DRAFT; PENDING_APPROVAL | Số hóa EIR (TV6 xác nhận) |
| F10 | FR-F10-02 | Lý do loại bản ghi | UC-12 | DRAFT | Số hóa EIR (TV6 xác nhận) |
| F10 | FR-F10-03 | Thống kê theo nhóm và nhãn dữ liệu | UC-12 | DRAFT; PENDING_APPROVAL | Số hóa EIR (TV6 xác nhận) |
| F10 | FR-F10-04 | Không suy duration từ khoảng cách | UC-12 | DRAFT | Số hóa EIR (TV6 xác nhận) |
| F10 | FR-F10-05 | Dữ liệu EIR đang là synthetic | UC-12 | DRAFT | Số hóa EIR (TV6 xác nhận) |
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

## 6. Quy tắc nghiệp vụ tham chiếu

Danh sách BR-01 đến BR-15 xem [srs-v0.1.md](srs-v0.1.md) mục 3.

## 7. Ghi chú về tình huống bắt buộc

| Tình huống | UC xử lý |
|---|---|
| Thiếu trường | UC-01 (E1), UC-02 (E1, E4), UC-05 (E1) |
| Dữ liệu sai (gồm số container sai ISO 6346) | UC-01 (E1), UC-02 (E2, E4), UC-03 (E5) |
| EIR cần xác nhận | UC-03 (E5, E8), UC-12 (E1) |
| Không có phương án khả thi | UC-04 (E2), UC-05 (E2), UC-06 (E2, E6), UC-07 (E1) |
| Timeout | UC-03 (E3), UC-04 (E3), UC-05 (E3), UC-06 (E9) |
| Tuyến chưa VERIFIED | UC-01 (E3), UC-04 (E4), UC-05 (E5), UC-06 (E4) |
