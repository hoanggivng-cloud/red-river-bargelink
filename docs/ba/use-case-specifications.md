
# ĐẶC TẢ USE CASE – RED RIVER BARGELINK

## Thông tin tài liệu

| Thuộc tính | Nội dung |
|---|---|
| Dự án | Red River BargeLink |
| Mã tài liệu | TV4-05 |
| Phiên bản | 0.1 |
| Người soạn | TV4 – BA/QA |
| Trạng thái | DRAFT – READY_FOR_REVIEW |
| Tài liệu liên quan | `docs/ba/srs-v0.1.md` |
| Phạm vi | Đặc tả UC01–UC12 |

---

## 1. Mục đích

Tài liệu mô tả các Use Case của hệ thống Red River BargeLink, làm rõ tác nhân, điều kiện thực hiện, luồng xử lý chính, luồng ngoại lệ và kết quả mong đợi.

Tài liệu phục vụ việc thống nhất yêu cầu giữa BA, Backend, Frontend và QA; đồng thời làm cơ sở xây dựng tiêu chí nghiệm thu và kiểm thử UAT.

Các nội dung chưa có căn cứ hoặc chưa được phê duyệt được ghi nhận bằng trạng thái phù hợp, không mặc định là chức năng đã triển khai.

## 2. Quy ước

| Trạng thái | Ý nghĩa |
|---|---|
| SOURCE_BASED | Có căn cứ từ tài liệu hoặc repository |
| PROPOSED | Nội dung đề xuất để nhóm xem xét |
| PENDING_APPROVAL | Chờ người có thẩm quyền phê duyệt |
| NOT_PROVIDED | Chưa có thông tin nguồn |
| NOT_RUN | Chưa thực hiện kiểm thử |

### 2.1. Tác nhân

- **Forwarder Coordinator:** Tác nhân chính, nhập và quản lý thông tin lô hàng, theo dõi và lập kế hoạch phân bổ container.
- **ICD/Barge Representative:** Tác nhân liên quan đến thông tin ICD, sà lan và hoạt động vận chuyển; phạm vi thao tác cụ thể cần xác nhận.
- **Admin:** Tác nhân quản trị danh mục và hệ thống; quyền hạn chi tiết cần xác nhận.
- **Management Staff:** Tác nhân xem xét thông tin và kết quả hỗ trợ ra quyết định; quyền hạn cụ thể cần xác nhận.
- **Transport Providers:** Đơn vị vận tải liên quan đến thông tin phương án vận chuyển; phạm vi tương tác trực tiếp với hệ thống chưa được xác nhận.

Lưu ý: Forwarder Coordinator là tác nhân chính được xác định trong SRS. Các tác nhân khác chưa được mặc định có tài khoản hoặc quyền thao tác trong ứng dụng.

---

## 3. Danh sách Use Case

| Mã UC | Tên Use Case | Chức năng | Mức ưu tiên |
|---|---|---|---|
| UC01 | Quản lý danh mục | F1 | P0 |
| UC02 | Tạo và kiểm tra thông tin lô hàng | F2 | P0 |
| UC03 | Nhập lô hàng bằng Excel | F2 | P0 |
| UC04 | Tải phiếu EIR và trích xuất OCR | F3 | P0 |
| UC05 | Kiểm tra, chỉnh sửa và xác nhận EIR | F3 | P0 |
| UC06 | Tính toán nhanh điểm hòa vốn | F4 | P0 |
| UC07 | Lập kế hoạch phân bổ container theo tuần | F5 | P0 |
| UC08 | Xem kết quả phân bổ và cảnh báo | F6 | P0 |
| UC09 | So sánh các phương án vận chuyển | F7 | P0 |
| UC10 | Khóa lô hàng và tối ưu lại kế hoạch | F8 | P1 |
| UC11 | Phân bổ chi phí, What-if và Dashboard | F9, F11, F12 | P1 |
| UC12 | Thống kê EIR và xuất báo cáo | F10, F13 | P1 |

F14 là chức năng tùy chọn; F15 nằm ngoài phạm vi hiện tại.

---

# 4. Đặc tả chi tiết Use Case

## UC01 – Quản lý danh mục

**Mã chức năng:** F1  
**Tác nhân chính:** Forwarder Coordinator / Admin  
**Mức ưu tiên:** P0  
**Trạng thái:** SOURCE_BASED về nhu cầu quản lý danh mục; quyền thao tác chi tiết cần xác nhận.

### 4.1. Mục tiêu
Cho phép quản lý thông tin danh mục nghiệp vụ và dữ liệu điểm phục vụ quá trình lập kế hoạch phân bổ container.

### 4.2. Tiền điều kiện
- Người dùng truy cập được hệ thống.
- Dữ liệu danh mục cần quản lý đã được cung cấp hoặc có nguồn tham chiếu.

### 4.3. Kích hoạt
Người dùng mở chức năng quản lý danh mục.

### 4.4. Luồng chính
1. Người dùng truy cập màn hình quản lý danh mục.
2. Hệ thống hiển thị danh sách dữ liệu danh mục hiện có.
3. Người dùng lựa chọn nhóm danh mục cần xem hoặc cập nhật.
4. Người dùng thực hiện thao tác phù hợp với quyền được cấp.
5. Hệ thống kiểm tra dữ liệu đầu vào.
6. Hệ thống thông báo kết quả xử lý.

### 4.5. Luồng ngoại lệ
- Dữ liệu không hợp lệ: hệ thống thông báo nội dung cần kiểm tra.
- Dữ liệu tham chiếu không tồn tại: yêu cầu người dùng kiểm tra lại.
- Người dùng không có quyền: từ chối thao tác.
- Lỗi hệ thống: thông báo lỗi và không xác nhận thao tác thành công.

### 4.6. Hậu điều kiện
Dữ liệu danh mục được cập nhật khi thao tác hợp lệ và được hệ thống chấp nhận.

### 4.7. Nội dung cần xác nhận
- Danh sách nhóm danh mục chính thức.
- Quyền thêm, sửa, xóa của từng vai trò.
- Quy tắc xử lý khi danh mục đang được lô hàng hoặc kế hoạch tham chiếu.

**Trạng thái nội dung chi tiết:** PROPOSED / PENDING_APPROVAL.

---

## UC02 – Tạo và kiểm tra thông tin lô hàng

**Mã chức năng:** F2  
**Tác nhân chính:** Forwarder Coordinator  
**Mức ưu tiên:** P0  
**Trạng thái:** SOURCE_BASED về nhu cầu nhập lô hàng.

### 4.1. Mục tiêu
Cho phép người điều phối nhập thông tin lô hàng phục vụ lập kế hoạch vận chuyển theo tuần.

### 4.2. Tiền điều kiện
- Người dùng truy cập được chức năng nhập lô hàng.
- Danh mục điểm đi, điểm đến và loại container có dữ liệu tham chiếu.

### 4.3. Kích hoạt
Người dùng chọn chức năng tạo lô hàng mới.

### 4.4. Luồng chính
1. Người dùng mở chức năng tạo lô hàng.
2. Hệ thống hiển thị biểu mẫu nhập thông tin.
3. Người dùng nhập các thông tin lô hàng theo biểu mẫu.
4. Người dùng cung cấp điểm đi và điểm đến.
5. Người dùng lựa chọn loại container thuộc phạm vi hỗ trợ.
6. Người dùng nhập số lượng container và kỳ lập kế hoạch nếu biểu mẫu yêu cầu.
7. Hệ thống kiểm tra các trường bắt buộc và dữ liệu tham chiếu.
8. Hệ thống thông báo kết quả kiểm tra.
9. Khi dữ liệu hợp lệ, hệ thống tiếp nhận thông tin lô hàng.

### 4.5. Luồng ngoại lệ
- Thiếu thông tin bắt buộc: yêu cầu bổ sung.
- Loại container ngoài phạm vi hỗ trợ: thông báo không hợp lệ.
- Điểm đi hoặc điểm đến không có trong danh mục: yêu cầu kiểm tra danh mục.
- Số lượng không hợp lệ: yêu cầu kiểm tra lại.
- Lỗi hệ thống: thông báo lỗi, không xác nhận lưu thành công.

### 4.6. Hậu điều kiện
Thông tin lô hàng hợp lệ được tiếp nhận để phục vụ các bước tiếp theo.

### 4.7. Quy tắc liên quan
- Phạm vi container ban đầu gồm 20 ft và 40 ft.
- Quy đổi sức chứa: 20 ft = 1 TEU; 40 ft = 2 TEU.
- Quy tắc chi tiết về số lượng và kỳ lập kế hoạch cần đối chiếu nguồn.

---

## UC03 – Nhập lô hàng bằng Excel

**Mã chức năng:** F2  
**Tác nhân chính:** Forwarder Coordinator  
**Mức ưu tiên:** P0  
**Trạng thái:** SOURCE_BASED về nhu cầu nhập dữ liệu bằng file Excel mẫu.

### 4.1. Mục tiêu
Hỗ trợ người điều phối nhập thông tin nhiều lô hàng thông qua file Excel theo mẫu.

### 4.2. Tiền điều kiện
- Người dùng có file Excel đầu vào.
- Cấu trúc file và mẫu dữ liệu được cung cấp hoặc thống nhất.

### 4.3. Kích hoạt
Người dùng chọn chức năng nhập lô hàng bằng Excel.

### 4.4. Luồng chính
1. Người dùng mở chức năng nhập Excel.
2. Người dùng chọn file cần tải lên.
3. Hệ thống tiếp nhận file.
4. Hệ thống kiểm tra cấu trúc và dữ liệu trong file theo quy tắc được xác nhận.
5. Hệ thống thông báo kết quả kiểm tra.
6. Người dùng xem các dòng dữ liệu hợp lệ và không hợp lệ nếu chức năng hỗ trợ.
7. Người dùng xác nhận tiếp tục xử lý dữ liệu hợp lệ.
8. Hệ thống tiếp nhận dữ liệu theo kết quả xử lý.

### 4.5. Luồng ngoại lệ
- File không đúng định dạng: thông báo lỗi.
- Thiếu cột bắt buộc: thông báo cột cần bổ sung.
- Dữ liệu không hợp lệ: hiển thị thông tin cần kiểm tra nếu được hỗ trợ.
- File rỗng hoặc không đọc được: yêu cầu tải lại file.
- Lỗi xử lý: thông báo lỗi và không xác nhận nhập thành công.

### 4.6. Hậu điều kiện
Dữ liệu hợp lệ được tiếp nhận theo kết quả xử lý.

### 4.7. Nội dung cần xác nhận
- Mẫu Excel chính thức.
- Danh sách cột bắt buộc.
- Cách xử lý khi một file có cả dòng hợp lệ và không hợp lệ.
- Quy tắc phát hiện dữ liệu trùng lặp.

**Trạng thái:** PENDING_APPROVAL đối với các quy tắc chưa có nguồn.

---

## UC04 – Tải phiếu EIR và trích xuất OCR

**Mã chức năng:** F3  
**Tác nhân chính:** Forwarder Coordinator  
**Mức ưu tiên:** P0  
**Trạng thái:** SOURCE_BASED.

### 4.1. Mục tiêu
Cho phép người dùng tải phiếu EIR lên hệ thống và hỗ trợ trích xuất thông tin từ tài liệu bằng OCR.

### 4.2. Tiền điều kiện
- Người dùng truy cập được chức năng EIR.
- Có file hình ảnh hoặc tài liệu EIR đầu vào.

### 4.3. Kích hoạt
Người dùng chọn chức năng tải EIR.

### 4.4. Luồng chính
1. Người dùng mở chức năng tải EIR.
2. Người dùng chọn file EIR.
3. Hệ thống tiếp nhận file.
4. Hệ thống thực hiện trích xuất thông tin bằng OCR theo khả năng hiện có.
5. Hệ thống hiển thị thông tin được trích xuất.
6. Người dùng chuyển sang bước kiểm tra và xác nhận thông tin.

### 4.5. Luồng ngoại lệ
- File không được hỗ trợ: thông báo định dạng không phù hợp.
- File không đọc được: yêu cầu tải lại.
- OCR không trích xuất được thông tin: thông báo để người dùng kiểm tra thủ công.
- Kết quả OCR thiếu hoặc không rõ ràng: không tự xem là dữ liệu đã xác nhận.

### 4.6. Hậu điều kiện
File EIR và kết quả trích xuất được chuyển sang bước kiểm tra, xác nhận.

### 4.7. Quy tắc
- OCR hỗ trợ trích xuất thông tin, không thay thế bước xác nhận của người dùng.
- Không mặc định kết quả OCR là dữ liệu chính xác tuyệt đối.
- Không bao gồm việc huấn luyện mô hình OCR mới trong phạm vi hiện tại.

---

## UC05 – Kiểm tra, chỉnh sửa và xác nhận EIR

**Mã chức năng:** F3  
**Tác nhân chính:** Forwarder Coordinator  
**Mức ưu tiên:** P0  
**Trạng thái:** SOURCE_BASED.

### 4.1. Mục tiêu
Cho phép người điều phối kiểm tra, chỉnh sửa và xác nhận thông tin được trích xuất từ phiếu EIR trước khi sử dụng.

### 4.2. Tiền điều kiện
- File EIR đã được tải lên.
- Kết quả OCR đã có hoặc người dùng có thể nhập thông tin thủ công.

### 4.3. Kích hoạt
Người dùng mở bản ghi EIR cần kiểm tra.

### 4.4. Luồng chính
1. Hệ thống hiển thị thông tin EIR được trích xuất.
2. Người dùng đối chiếu thông tin với tài liệu gốc.
3. Người dùng kiểm tra mã container và các trường thông tin liên quan.
4. Người dùng chỉnh sửa thông tin chưa chính xác nếu cần.
5. Người dùng xác nhận thông tin sau khi kiểm tra.
6. Hệ thống ghi nhận trạng thái xác nhận theo quy trình được hỗ trợ.

### 4.5. Luồng ngoại lệ
- Thông tin không đọc được: yêu cầu kiểm tra thủ công.
- Mã container không hợp lệ theo quy tắc kiểm tra áp dụng: thông báo lỗi.
- Người dùng chưa xác nhận: thông tin tiếp tục ở trạng thái chưa xác nhận.
- Lỗi lưu dữ liệu: thông báo lỗi, không xác nhận thành công.

### 4.6. Hậu điều kiện
Thông tin EIR được ghi nhận theo trạng thái xác nhận thực tế.

### 4.7. Quy tắc
- Không tự chuyển dữ liệu OCR thành dữ liệu đã xác nhận.
- Kiểm tra check digit ISO 6346 không đồng nghĩa với việc xác minh toàn bộ thông tin EIR.
- Quy tắc thời gian và múi giờ của EIR cần xác nhận.

---

## UC06 – Tính toán nhanh điểm hòa vốn

**Mã chức năng:** F4  
**Tác nhân chính:** Forwarder Coordinator  
**Mức ưu tiên:** P0  
**Trạng thái:** SOURCE_BASED về nhu cầu so sánh chi phí; công thức chi tiết cần xác nhận.

### 4.1. Mục tiêu
Hỗ trợ người điều phối so sánh hiệu quả chi phí giữa các phương án vận chuyển thông qua tính toán điểm hòa vốn.

### 4.2. Tiền điều kiện
- Có dữ liệu đầu vào phục vụ tính toán.
- Các tham số chi phí cần thiết đã được cung cấp.

### 4.3. Kích hoạt
Người dùng mở chức năng tính toán nhanh điểm hòa vốn.

### 4.4. Luồng chính
1. Người dùng truy cập chức năng break-even.
2. Hệ thống hiển thị các thông tin đầu vào được hỗ trợ.
3. Người dùng nhập hoặc lựa chọn dữ liệu cần thiết.
4. Hệ thống kiểm tra tính đầy đủ của dữ liệu.
5. Hệ thống thực hiện tính toán theo công thức được nhóm xác nhận.
6. Hệ thống hiển thị kết quả để người dùng tham khảo.

### 4.5. Luồng ngoại lệ
- Thiếu dữ liệu chi phí: yêu cầu bổ sung.
- Đơn vị tiền tệ không thống nhất: thông báo cần kiểm tra.
- Tham số không hợp lệ: yêu cầu nhập lại.
- Công thức chưa được xác nhận: không đưa ra kết quả chính thức.

### 4.6. Hậu điều kiện
Kết quả tính toán được hiển thị dưới dạng thông tin hỗ trợ quyết định.

### 4.7. Nội dung cần xác nhận
- Công thức break-even chính thức.
- Thành phần chi phí đường bộ và đường thủy.
- Đơn vị tiền tệ.
- Các giả định và tham số tính toán.

**Lưu ý:** Không tự đặt công thức hoặc số liệu chi phí khi chưa có nguồn xác nhận.

---

## UC07 – Lập kế hoạch phân bổ container theo tuần

**Mã chức năng:** F5  
**Tác nhân chính:** Forwarder Coordinator  
**Mức ưu tiên:** P0  
**Trạng thái:** SOURCE_BASED về nhu cầu lập kế hoạch tuần.

### 4.1. Mục tiêu
Hỗ trợ người điều phối lập kế hoạch phân bổ container giữa phương án vận tải đường bộ và đường thủy bằng sà lan.

### 4.2. Tiền điều kiện
- Có dữ liệu lô hàng đầu vào.
- Có dữ liệu mạng lưới logistics và danh mục điểm.
- Các dữ liệu cần thiết cho mô hình lập kế hoạch được cung cấp.

### 4.3. Kích hoạt
Người dùng chọn chức năng lập kế hoạch theo tuần.

### 4.4. Luồng chính
1. Người dùng mở chức năng lập kế hoạch.
2. Người dùng chọn kỳ lập kế hoạch.
3. Hệ thống tiếp nhận danh sách lô hàng thuộc phạm vi lập kế hoạch.
4. Người dùng lựa chọn mục tiêu lập kế hoạch nếu hệ thống hỗ trợ.
5. Hệ thống kiểm tra dữ liệu đầu vào.
6. Hệ thống thực hiện lập kế hoạch dựa trên dữ liệu và mô hình hiện có.
7. Hệ thống trả kết quả phân bổ hoặc thông báo không tìm được phương án phù hợp.
8. Người dùng xem xét kết quả để đưa ra quyết định.

### 4.5. Luồng ngoại lệ
- Thiếu dữ liệu đầu vào: yêu cầu bổ sung.
- Dữ liệu không hợp lệ: thông báo nội dung cần kiểm tra.
- Không tìm được phương án phù hợp: thông báo tình trạng không khả thi.
- Thiếu dữ liệu lịch hoặc sức chứa sà lan: không tự giả định dữ liệu.
- Lỗi mô hình hoặc hệ thống: thông báo lỗi và không xác nhận kế hoạch thành công.

### 4.6. Hậu điều kiện
Kết quả lập kế hoạch được hiển thị để người điều phối xem xét.

### 4.7. Quy tắc
- Hệ thống đóng vai trò hỗ trợ ra quyết định.
- Người điều phối xem xét và quyết định phương án cuối cùng.
- Không tự tạo dữ liệu lịch sà lan, thời gian hoặc sức chứa khi chưa có nguồn.
- Các ràng buộc R1–R7 cần đối chiếu contract F5 trước khi đặc tả chi tiết.

---

## UC08 – Xem kết quả phân bổ và cảnh báo

**Mã chức năng:** F6  
**Tác nhân chính:** Forwarder Coordinator  
**Mức ưu tiên:** P0  
**Trạng thái:** SOURCE_BASED về nhu cầu hiển thị kết quả.

### 4.1. Mục tiêu
Cho phép người điều phối xem kết quả phân bổ, thông tin tuyến và cảnh báo rủi ro theo dữ liệu hiện có.

### 4.2. Tiền điều kiện
- Đã có kết quả lập kế hoạch hoặc dữ liệu phân bổ để hiển thị.

### 4.3. Kích hoạt
Người dùng mở màn hình kết quả kế hoạch.

### 4.4. Luồng chính
1. Người dùng truy cập màn hình kết quả phân bổ.
2. Hệ thống hiển thị thông tin lô hàng và phương án phân bổ.
3. Hệ thống hiển thị tuyến vận chuyển theo dữ liệu hiện có.
4. Hệ thống hiển thị thông tin lịch hoặc Gantt sà lan nếu có dữ liệu phù hợp.
5. Hệ thống hiển thị cảnh báo rủi ro theo phạm vi dữ liệu và quy tắc được xác nhận.
6. Người dùng xem xét kết quả.

### 4.5. Luồng ngoại lệ
- Chưa có kết quả lập kế hoạch: hiển thị thông báo chưa có dữ liệu.
- Thiếu dữ liệu tuyến: không hiển thị thông tin tuyến chưa được xác minh.
- Thiếu duration_h: không tự suy ra thời gian vận chuyển từ khoảng cách.
- Tuyến chưa được xác minh: hiển thị trạng thái phù hợp, không gắn VERIFIED.
- Thiếu dữ liệu lịch sà lan: không tự tạo lịch Gantt giả định.

### 4.6. Hậu điều kiện
Người dùng xem được kết quả và trạng thái dữ liệu tương ứng.

### 4.7. Quy tắc
- CHANGED và UNCHANGED không đồng nghĩa với VERIFIED.
- UNROUTABLE và ERROR cần được thể hiện để người dùng xem xét.
- Chỉ sử dụng dữ liệu có căn cứ khi hiển thị kết quả.

---

## UC09 – So sánh các phương án vận chuyển

**Mã chức năng:** F7  
**Tác nhân chính:** Forwarder Coordinator / Management Staff  
**Mức ưu tiên:** P0  
**Trạng thái:** SOURCE_BASED về nhu cầu so sánh phương án.

### 4.1. Mục tiêu
Hỗ trợ người điều phối so sánh phương án đề xuất với phương án an toàn toàn bộ bằng xe tải và phương án theo luật kinh nghiệm.

### 4.2. Tiền điều kiện
- Có dữ liệu đầu vào cần thiết.
- Có kết quả phương án đề xuất và dữ liệu tham chiếu tương ứng.

### 4.3. Kích hoạt
Người dùng chọn chức năng so sánh phương án.

### 4.4. Luồng chính
1. Người dùng mở chức năng so sánh.
2. Người dùng lựa chọn phạm vi hoặc kế hoạch cần so sánh.
3. Hệ thống lấy dữ liệu của các phương án hiện có.
4. Hệ thống trình bày các chỉ tiêu so sánh theo dữ liệu được cung cấp.
5. Người dùng xem xét sự khác biệt giữa các phương án.
6. Người dùng sử dụng kết quả làm cơ sở hỗ trợ quyết định.

### 4.5. Luồng ngoại lệ
- Thiếu phương án tham chiếu: thông báo chưa đủ dữ liệu so sánh.
- Thiếu chi phí hoặc thời gian: hiển thị trạng thái thiếu dữ liệu.
- Các phương án sử dụng đơn vị khác nhau: yêu cầu chuẩn hóa trước khi so sánh.
- Dữ liệu chưa được xác minh: hiển thị trạng thái tương ứng.

### 4.6. Hậu điều kiện
Kết quả so sánh được hiển thị để người dùng xem xét.

### 4.7. Nội dung cần xác nhận
- Chỉ tiêu so sánh chính thức.
- Định nghĩa phương án theo luật kinh nghiệm.
- Nguồn dữ liệu baseline.
- Phương pháp tính chi phí, thời gian và các chỉ tiêu liên quan.

---

## UC10 – Khóa lô hàng và tối ưu lại kế hoạch

**Mã chức năng:** F8  
**Tác nhân chính:** Forwarder Coordinator  
**Mức ưu tiên:** P1  
**Trạng thái:** SOURCE_BASED về nhu cầu chức năng; quy tắc khóa cần xác nhận.

### 4.1. Mục tiêu
Hỗ trợ khóa lô hàng trong kế hoạch và thực hiện lập kế hoạch lại đối với phần dữ liệu còn lại.

### 4.2. Tiền điều kiện
- Đã có kế hoạch phân bổ.
- Có lô hàng thuộc phạm vi thao tác.

### 4.3. Kích hoạt
Người dùng chọn chức năng khóa lô hàng hoặc tối ưu lại kế hoạch.

### 4.4. Luồng chính
1. Người dùng mở kế hoạch cần xử lý.
2. Người dùng lựa chọn lô hàng cần khóa.
3. Hệ thống hiển thị thông tin lô hàng được lựa chọn.
4. Người dùng xác nhận thao tác khóa theo quy trình được hỗ trợ.
5. Hệ thống ghi nhận trạng thái khóa nếu thao tác hợp lệ.
6. Người dùng yêu cầu lập kế hoạch lại cho phần còn lại nếu chức năng được hỗ trợ.
7. Hệ thống thực hiện xử lý theo dữ liệu và ràng buộc hiện có.
8. Hệ thống hiển thị kết quả mới.

### 4.5. Luồng ngoại lệ
- Không có kế hoạch: thông báo chưa có dữ liệu.
- Lô hàng không thuộc kế hoạch: từ chối thao tác.
- Không đủ dữ liệu để tối ưu lại: thông báo nguyên nhân.
- Lỗi xử lý: thông báo lỗi, không xác nhận kết quả thành công.

### 4.6. Hậu điều kiện
Trạng thái lô hàng và kết quả kế hoạch được cập nhật theo thao tác hợp lệ.

### 4.7. Nội dung cần xác nhận
- Khái niệm khóa lô hàng.
- Có cho phép mở khóa hay không.
- Cách xử lý khi lập kế hoạch lại.
- Các lô hàng được giữ nguyên khi tối ưu lại.

**Trạng thái:** PROPOSED / PENDING_APPROVAL đối với quy tắc chi tiết.

---

## UC11 – Phân bổ chi phí, What-if và Dashboard

**Mã chức năng:** F9, F11, F12  
**Tác nhân chính:** Forwarder Coordinator / Management Staff  
**Mức ưu tiên:** P1  
**Trạng thái:** SOURCE_BASED về phạm vi chức năng; công thức và dữ liệu cần xác nhận.

### 4.1. Mục tiêu
Hỗ trợ người dùng xem xét phân bổ chi phí sà lan theo TEU, thông tin phát thải CO2e và phân tích các kịch bản What-if.

### 4.2. Tiền điều kiện
- Có dữ liệu kế hoạch hoặc dữ liệu vận chuyển liên quan.
- Có dữ liệu chi phí, sức chứa hoặc hệ số tính toán cần thiết.

### 4.3. Kích hoạt
Người dùng truy cập chức năng chi phí, What-if hoặc Dashboard.

### 4.4. Luồng chính
1. Người dùng mở chức năng cần xem xét.
2. Hệ thống tiếp nhận dữ liệu đầu vào hiện có.
3. Đối với phân bổ chi phí, hệ thống sử dụng dữ liệu và quy tắc phân bổ theo TEU đã được xác nhận.
4. Đối với What-if, người dùng lựa chọn hoặc thay đổi tham số được hỗ trợ.
5. Hệ thống xử lý kịch bản dựa trên dữ liệu và mô hình hiện có.
6. Hệ thống hiển thị kết quả tương ứng.
7. Đối với Dashboard, hệ thống hiển thị các chỉ tiêu có đủ dữ liệu và phương pháp tính được xác nhận.
8. Người dùng xem xét kết quả để hỗ trợ quyết định.

### 4.5. Luồng ngoại lệ
- Thiếu dữ liệu chi phí: không tính kết quả chi phí chính thức.
- Thiếu hệ số phát thải: không tự tạo kết quả CO2e.
- Tham số What-if không hợp lệ: thông báo để người dùng kiểm tra.
- Kịch bản không đủ dữ liệu: thông báo chưa thể xử lý.
- Lỗi tính toán: thông báo lỗi và không xác nhận kết quả thành công.

### 4.6. Hậu điều kiện
Kết quả chi phí, kịch bản hoặc Dashboard được hiển thị theo dữ liệu thực có.

### 4.7. Nội dung cần xác nhận
- Công thức phân bổ chi phí sà lan theo TEU.
- Đơn vị tiền tệ và thành phần chi phí.
- Hệ số và phương pháp tính CO2e.
- Danh sách tham số What-if được phép thay đổi.
- Chỉ tiêu và nguồn dữ liệu Dashboard.

---

## UC12 – Thống kê EIR và xuất báo cáo

**Mã chức năng:** F10, F13  
**Tác nhân chính:** Forwarder Coordinator / Management Staff  
**Mức ưu tiên:** P1  
**Trạng thái:** SOURCE_BASED về nhu cầu thống kê và xuất dữ liệu.

### 4.1. Mục tiêu
Hỗ trợ xem thống kê thời gian từ dữ liệu EIR và xuất dữ liệu báo cáo theo định dạng được hỗ trợ.

### 4.2. Tiền điều kiện
- Có dữ liệu EIR phù hợp.
- Có dữ liệu thống kê và nội dung cần xuất.

### 4.3. Kích hoạt
Người dùng mở chức năng thống kê EIR hoặc xuất báo cáo.

### 4.4. Luồng chính
1. Người dùng truy cập chức năng thống kê hoặc xuất báo cáo.
2. Người dùng lựa chọn phạm vi dữ liệu cần xem hoặc xuất.
3. Hệ thống kiểm tra dữ liệu hiện có.
4. Hệ thống tổng hợp thống kê từ các bản ghi EIR phù hợp.
5. Hệ thống hiển thị kết quả thống kê.
6. Người dùng lựa chọn định dạng xuất được hỗ trợ.
7. Hệ thống thực hiện xuất dữ liệu.
8. Hệ thống thông báo kết quả xử lý.

### 4.5. Luồng ngoại lệ
- Không có dữ liệu EIR phù hợp: thông báo chưa có dữ liệu thống kê.
- Thiếu thông tin thời gian: không tự suy diễn thời gian.
- Dữ liệu chưa xác nhận: thể hiện trạng thái tương ứng.
- Định dạng xuất không được hỗ trợ: thông báo cho người dùng.
- Lỗi xuất báo cáo: thông báo lỗi và không xác nhận xuất thành công.

### 4.6. Hậu điều kiện
Người dùng xem được thống kê hoặc nhận được file xuất nếu thao tác thành công.

### 4.7. Nội dung cần xác nhận
- Cách tính thời gian thống kê từ EIR.
- Quy tắc xử lý dữ liệu thiếu thời gian.
- Phạm vi lọc dữ liệu.
- Cấu trúc file Excel/PDF.
- Các trường dữ liệu được phép xuất.

---

# 5. Ma trận liên kết Use Case và chức năng

| Use Case | Chức năng liên quan | Ưu tiên |
|---|---|---|
| UC01 | F1 – Quản lý danh mục | P0 |
| UC02 | F2 – Nhập lô hàng | P0 |
| UC03 | F2 – Nhập lô hàng bằng Excel | P0 |
| UC04 | F3 – OCR EIR | P0 |
| UC05 | F3 – Kiểm tra và xác nhận EIR | P0 |
| UC06 | F4 – Quick break-even | P0 |
| UC07 | F5 – Weekly planning | P0 |
| UC08 | F6 – Hiển thị kết quả phân bổ | P0 |
| UC09 | F7 – So sánh phương án | P0 |
| UC10 | F8 – Khóa lô hàng và tối ưu lại | P1 |
| UC11 | F9, F11, F12 | P1 |
| UC12 | F10, F13 | P1 |

## 6. Các chức năng ngoài phạm vi hoặc tùy chọn

- **F14 – Phân quyền:** Chức năng tùy chọn, phụ thuộc quyết định và nguồn lực của nhóm.
- **F15 – Tích hợp trực tiếp ePort:** Ngoài phạm vi hiện tại.

Không xem F14 hoặc F15 là chức năng đã triển khai.

## 7. Các nội dung cần xác nhận

| Mã | Nội dung | Ảnh hưởng |
|---|---|---|
| UC-OPEN-01 | Danh mục và quyền thao tác của từng vai trò | UC01 |
| UC-OPEN-02 | Mẫu Excel và quy tắc nhập dữ liệu | UC02, UC03 |
| UC-OPEN-03 | Trường dữ liệu EIR và quy tắc xác nhận | UC04, UC05 |
| UC-OPEN-04 | Công thức và tham số break-even | UC06 |
| UC-OPEN-05 | Contract F5 và các ràng buộc R1–R7 | UC07 |
| UC-OPEN-06 | Quy tắc hiển thị tuyến, thời gian và cảnh báo | UC08 |
| UC-OPEN-07 | Dữ liệu baseline và chỉ tiêu so sánh | UC09 |
| UC-OPEN-08 | Quy tắc khóa lô hàng và tối ưu lại | UC10 |
| UC-OPEN-09 | Công thức chi phí, CO2e và tham số What-if | UC11 |
| UC-OPEN-10 | Quy tắc thống kê EIR và cấu trúc file xuất | UC12 |

Các nội dung trên cần được tổng hợp và chuyển sang tài liệu `open-questions-and-risks.md` thuộc TV4-11 để nhóm xem xét.

## 8. Nguyên tắc kiểm thử và nghiệm thu

1. Mỗi Use Case cần được đối chiếu với yêu cầu chức năng tương ứng.
2. Kiểm thử cần có dữ liệu đầu vào, kết quả mong đợi và điều kiện kiểm tra rõ ràng.
3. Không ghi nhận PASS nếu chưa thực hiện kiểm thử và có bằng chứng.
4. Trước khi ứng dụng sẵn sàng UAT, trạng thái thực thi mặc định là `NOT_RUN`.
5. Dữ liệu giả lập sử dụng trong kiểm thử phải được ghi nhãn `SYNTHETIC`.
6. Không xác nhận chức năng đã triển khai chỉ dựa trên tài liệu đặc tả.
7. Các quy tắc chưa được phê duyệt phải giữ trạng thái chờ xác nhận.

## 9. Tài liệu tham chiếu

1. `BA.docx` – Phân công nhiệm vụ và yêu cầu bàn giao TV4.
2. `bảng trả lời.docx` – Báo cáo rà soát định tuyến và các nội dung Q1–Q7, P1–P6.
3. `Red_River_BargeLink_Bao_cao_ban_giao_TV4.docx` – Báo cáo bàn giao và phân tích trước đó.
4. `docs/ba/source-baseline-and-gaps.md`.
5. `docs/ba/decision-register.md`.
6. `docs/ba/business-glossary-and-data-dictionary.md`.
7. `docs/ba/srs-v0.1.md`.
8. Repository Red River BargeLink.

## 10. Lịch sử phiên bản

| Phiên bản | Ngày | Nội dung | Người soạn |
|---|---|---|---|
| 0.1 | 22/11/2026 | Tạo bản đặc tả Use Case UC01–UC12 | TV4 – BA/QA |

**Kết luận:** Tài liệu TV4-05 là bản đặc tả dự thảo phục vụ review. Các nội dung cần xác nhận không được mặc định là quyết định chính thức hoặc chức năng đã triển khai.
