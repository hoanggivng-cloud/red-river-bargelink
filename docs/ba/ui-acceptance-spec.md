# UI ACCEPTANCE SPECIFICATION – RED RIVER BARGELINK

- **Mã tài liệu:** TV4-08
- **Phiên bản:** 0.1
- **Người soạn:** TV4 – BA/QA
- **Trạng thái:** DRAFT – READY_FOR_REVIEW
- **Phạm vi:** Tiêu chí chấp nhận giao diện người dùng cho 8 màn hình chính của Red River BargeLink.

---

## 1. Mục đích

Tài liệu xác định các tiêu chí chấp nhận giao diện người dùng (UI Acceptance Criteria) cho hệ thống Red River BargeLink.

Mục tiêu:
- Thống nhất yêu cầu giao diện giữa BA, Developer và QA.
- Xác định thông tin đầu vào, kết quả hiển thị và hành vi mong đợi.
- Làm cơ sở xây dựng UAT Test Cases.
- Tránh nghiệm thu chức năng chưa có bằng chứng triển khai hoặc chưa được phê duyệt.

## 2. Nguyên tắc nghiệm thu

1. Giao diện phải thể hiện đúng nghiệp vụ được mô tả trong SRS.
2. Dữ liệu người dùng nhập phải có kiểm tra hợp lệ phù hợp với quy tắc nghiệp vụ.
3. Thông báo lỗi phải giúp người dùng nhận biết vấn đề và cách xử lý.
4. Kết quả tính toán phải phân biệt dữ liệu đầu vào, kết quả và trạng thái xử lý.
5. Không hiển thị kết quả chưa được xác minh như kết quả chính thức.
6. Các chức năng phụ thuộc dữ liệu hoặc quyết định chưa được phê duyệt phải ghi nhận là PENDING_APPROVAL hoặc NOT_PROVIDED.
7. Không sử dụng dữ liệu thử nghiệm để khẳng định kết quả vận hành thực tế.

## 3. Danh sách 8 màn hình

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

## 4. Tiêu chí chấp nhận chi tiết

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

**Trạng thái:** SOURCE_BASED về nhu cầu quản lý danh mục; chi tiết trường dữ liệu và quyền thao tác cần đối chiếu.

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

**Trạng thái:** SOURCE_BASED về nghiệp vụ nhập lô hàng; cấu trúc Excel và quy tắc kiểm tra chi tiết cần xác nhận.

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

**Trạng thái:** SOURCE_BASED về quy trình OCR và xác nhận của người dùng; định dạng tệp và các trường OCR cần đối chiếu.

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
- AC-04.5: Kết quả phải thể hiện rõ đơn vị và cơ sở tính toán.

**Trạng thái:** SOURCE_BASED về nhu cầu tính hòa vốn; công thức, biến số và đơn vị chi tiết cần được xác nhận. Không tự tạo công thức hoặc giá trị chi phí.

### UI-05. Màn hình lập kế hoạch phân bổ container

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

**Trạng thái:** SOURCE_BASED về nhu cầu hiển thị kết quả; dữ liệu thời gian, lịch sà lan và trạng thái xác minh tuyến còn phụ thuộc nguồn dữ liệu và phê duyệt.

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

**Trạng thái:** SOURCE_BASED về nhu cầu so sánh; cách xây dựng baseline và các chỉ tiêu cụ thể cần xác nhận.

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

**Trạng thái:** PROPOSED / PENDING_APPROVAL tùy từng chức năng P1. Không coi các chức năng này là đã triển khai.

---

## 5. Quy tắc thông báo và xử lý lỗi chung

| Mã | Trường hợp | Hành vi mong đợi |
|---|---|---|
| ERR-01 | Thiếu trường bắt buộc | Thông báo trường cần bổ sung |
| ERR-02 | Dữ liệu sai định dạng | Thông báo định dạng hợp lệ |
| ERR-03 | Tệp tải lên không hợp lệ | Thông báo lỗi tệp |
| ERR-04 | Thiếu dữ liệu đầu vào | Không thực hiện tính toán hoặc lập kế hoạch |
| ERR-05 | Không có phương án khả thi | Hiển thị trạng thái không khả thi |
| ERR-06 | Dữ liệu tuyến chưa xác minh | Hiển thị cảnh báo trạng thái tuyến |
| ERR-07 | Chức năng chưa sẵn sàng | Hiển thị trạng thái chưa khả dụng |

## 6. Trạng thái nghiệm thu

| Trạng thái | Ý nghĩa |
|---|---|
| NOT_TESTED | Chưa thực hiện kiểm tra |
| PASS | Đáp ứng tiêu chí và có bằng chứng |
| FAIL | Không đáp ứng tiêu chí |
| BLOCKED | Không thể kiểm tra do thiếu điều kiện |
| PENDING_APPROVAL | Chờ phê duyệt nghiệp vụ |
| NOT_PROVIDED | Chưa có thông tin hoặc dữ liệu nguồn |

Lưu ý: Việc mô tả Acceptance Criteria không đồng nghĩa chức năng đã được triển khai hoặc nghiệm thu thành công.

## 7. Các nội dung cần xác nhận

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

## 8. Tài liệu liên quan

- `docs/ba/srs-v0.1.md`
- `docs/ba/use-case-specifications.md`
- `docs/ba/business-workflows.md`
- `docs/ba/road-routing-business-rules.md`
- `docs/ba/business-glossary-and-data-dictionary.md`
- `docs/ba/decision-register.md`
- `docs/qa/uat-test-cases.csv`

## 9. Kết luận

Tài liệu UI Acceptance Specification phiên bản 0.1 xác định các tiêu chí chấp nhận ở mức nghiệp vụ cho 8 màn hình chính của Red River BargeLink.

Tài liệu ở trạng thái DRAFT – READY_FOR_REVIEW. Các tiêu chí chi tiết phụ thuộc wireframe, dữ liệu nguồn, quy tắc nghiệp vụ và quyết định được nhóm phê duyệt.

TV4 chịu trách nhiệm đặc tả và chuẩn bị tiêu chí kiểm thử; việc xác nhận thiết kế và phê duyệt nghiệp vụ thuộc người có thẩm quyền trong nhóm dự án.
