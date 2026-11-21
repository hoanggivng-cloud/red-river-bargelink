
# ĐẶC TẢ YÊU CẦU PHẦN MỀM (SRS)
## Dự án Red River BargeLink

| Thuộc tính | Nội dung |
|---|---|
| Tên dự án | Red River BargeLink |
| Mã tài liệu | TV4-04 |
| Phiên bản | 0.1 |
| Người soạn | TV4 – BA/QA |
| Trạng thái | DRAFT – READY_FOR_REVIEW |
| Phạm vi | Đặc tả yêu cầu nghiệp vụ và yêu cầu phần mềm |
| Tài liệu liên quan | source-baseline-and-gaps.md; decision-register.md; business-glossary-and-data-dictionary.md |

---

## 1. Mục đích tài liệu

Tài liệu mô tả các yêu cầu phần mềm của Red River BargeLink, làm cơ sở để nhóm thống nhất nghiệp vụ, thiết kế, phát triển, kiểm thử và nghiệm thu hệ thống.

SRS chuyển các chức năng trong phạm vi dự án thành yêu cầu có mã định danh, đầu vào, xử lý, đầu ra, điều kiện kiểm tra và kết quả mong đợi.

Các nội dung chưa có bằng chứng hoặc chưa được người có thẩm quyền phê duyệt được ghi nhận bằng trạng thái phù hợp. Tài liệu này không mặc nhiên xác nhận chức năng đã được triển khai hoặc kiểm thử thành công.

## 2. Cơ sở xây dựng và quy ước

### 2.1. Tài liệu tham chiếu

| Mã nguồn | Tài liệu | Phạm vi sử dụng |
|---|---|---|
| SRC-01 | BA.docx, ngày 12/11/2026 | Yêu cầu và tiêu chí bàn giao TV4 |
| SRC-02 | Bảng trả lời Q1–Q7 / Báo cáo review định tuyến P0.1F, ngày 30/10/2026 | Kết quả thử nghiệm định tuyến, Q1–Q7 và P1–P6 |
| SRC-03 | Báo cáo bàn giao công việc TV4, ngày 01/11/2026 | Bối cảnh nghiệp vụ, backlog F1–F15 và tài liệu BA trước đó |
| SRC-04 | Tài liệu phân công công việc Smart Logistics | Vai trò nhóm, phạm vi, kiến trúc định hướng và chỉ tiêu mục tiêu |
| SRC-05 | Repository Red River BargeLink | Đối chiếu cấu trúc, tài liệu và bằng chứng hiện có |

Lưu ý: Bản đề xuất dự án gốc 15 trang được BA.docx nhắc đến chưa được cung cấp đầy đủ trong bộ tài liệu đang đối chiếu. Vì vậy, các công thức chi phí, chi tiết R1–R7 và một số tiêu chí nghiệp vụ chưa có căn cứ trực tiếp được giữ ở trạng thái TBD/NOT_PROVIDED.

### 2.2. Quy ước trạng thái

| Trạng thái | Ý nghĩa |
|---|---|
| SOURCE_BASED | Có căn cứ trong tài liệu hoặc repository được đối chiếu |
| PROPOSED | Nội dung đề xuất để nhóm xem xét |
| PENDING_APPROVAL | Chờ người có thẩm quyền quyết định |
| NOT_PROVIDED | Chưa có dữ liệu hoặc bằng chứng nguồn |
| TBD_CONTRACT | Chi tiết cần đối chiếu hợp đồng API/kỹ thuật |
| OUT_OF_SCOPE | Ngoài phạm vi hiện tại |
| TARGET | Chỉ tiêu mục tiêu, chưa được xác nhận bằng kiểm thử |

Một nội dung có thể đồng thời mang tính PROPOSED và PENDING_APPROVAL.

### 2.3. Quy tắc đặc tả

- Mỗi yêu cầu có mã định danh duy nhất.
- Không tự đặt tên endpoint, payload, database field hoặc error envelope khi chưa có contract được xác nhận.
- Không biến dữ liệu minh họa thành dữ liệu thực tế.
- Không coi kết quả định tuyến CHANGED hoặc UNCHANGED là VERIFIED.
- Không coi chỉ tiêu TARGET là kết quả đã đạt.
- Các quyết định Q1–Q7 và P1–P6 không được tự chuyển thành APPROVED.

## 3. Tổng quan và phạm vi hệ thống

### 3.1. Tổng quan

Red River BargeLink là hệ thống hỗ trợ lập kế hoạch phân bổ container hàng xuất khẩu giữa vận tải đường bộ và vận tải đường thủy bằng sà lan trên hành lang Bắc Ninh – Hải Phòng.

Hệ thống hướng đến hỗ trợ điều phối viên:
- Quản lý thông tin lô hàng và danh mục logistics.
- Tiếp nhận dữ liệu lô hàng theo tuần.
- Số hóa phiếu EIR bằng OCR và cho phép người dùng kiểm tra.
- So sánh chi phí vận tải và điểm hòa vốn.
- Lập phương án phân bổ container giữa xe tải và sà lan.
- Xem kết quả, rủi ro và các chỉ tiêu so sánh.
- Hỗ trợ người dùng đưa ra quyết định cuối cùng.

Hệ thống có vai trò hỗ trợ ra quyết định; điều phối viên vẫn là người xem xét và quyết định phương án vận chuyển cuối cùng.

### 3.2. Phạm vi trong hệ thống

- Container hàng khô xuất khẩu loại 20 ft và 40 ft.
- Hành lang vận tải Bắc Ninh – Hải Phòng.
- Lập kế hoạch phân bổ theo tuần.
- Quản lý dữ liệu lô hàng và danh mục phục vụ lập kế hoạch.
- Nhập dữ liệu qua biểu mẫu hoặc file Excel theo mẫu.
- OCR phiếu EIR, có bước người dùng kiểm tra, chỉnh sửa và xác nhận.
- So sánh phương án vận tải đường bộ và phương án kết hợp sà lan.
- Hiển thị kết quả phân bổ, tuyến, lịch/Gantt và thông tin rủi ro trong phạm vi dữ liệu có sẵn.
- Các chức năng P1 được xem xét sau khi nhóm hoàn thiện chức năng P0.

### 3.3. Ngoài phạm vi và nội dung có điều kiện

| Nội dung | Phạm vi |
|---|---|
| GPS/IoT và theo dõi thời gian thực | Không thuộc phạm vi hiện tại |
| Huấn luyện mô hình OCR mới | Không thuộc phạm vi hiện tại |
| F14 – Phân quyền | Tùy chọn, chờ quyết định và nguồn lực nhóm |
| F15 – Tích hợp trực tiếp ePort | OUT_OF_SCOPE |
| Xác minh tuyến thực địa | Không được mặc nhiên xác nhận bởi kết quả thử nghiệm định tuyến |
| Dữ liệu giá, lịch sà lan, thời gian vận chuyển chưa có nguồn | Chưa được xem là dữ liệu thực tế đã xác nhận |

### 3.4. Giới hạn

Kết quả hệ thống phụ thuộc vào dữ liệu đầu vào, chất lượng dữ liệu mạng lưới, biểu phí, lịch chuyến, tham số phương tiện và các quy tắc được nhóm xác nhận.

Khi thiếu dữ liệu cần thiết, hệ thống phải thể hiện trạng thái thiếu dữ liệu hoặc cảnh báo phù hợp, không tự tạo ra kết quả có vẻ hợp lệ.

## 4. Đối tượng sử dụng và tác nhân

### 4.1. Tác nhân chính

| Tác nhân | Mô tả | Trạng thái |
|---|---|---|
| Forwarder Coordinator | Người nhập và quản lý thông tin lô hàng, theo dõi và lập kế hoạch phân bổ container giữa vận tải đường bộ và đường thủy | SOURCE_BASED |

### 4.2. Tác nhân khác

Các vai trò ICD/sà lan, Admin, Management Staff và Transport Providers cần được đối chiếu với tài liệu đề xuất và repository trước khi đặc tả quyền chi tiết.

Trạng thái: NOT_PROVIDED – chưa đủ căn cứ để xác định đầy đủ quyền và phạm vi thao tác.

## 5. Giả định và phụ thuộc

### 5.1. Giả định

| Mã | Nội dung | Trạng thái |
|---|---|---|
| ASM-01 | Dữ liệu lô hàng đầu vào được cung cấp bởi người dùng hoặc file Excel theo mẫu | SOURCE_BASED |
| ASM-02 | Hệ thống sử dụng dữ liệu mạng lưới logistics và danh mục điểm phục vụ lập kế hoạch | SOURCE_BASED |
| ASM-03 | Người điều phối kiểm tra, chỉnh sửa và xác nhận thông tin OCR từ phiếu EIR trước khi sử dụng | SOURCE_BASED |
| ASM-04 | Kết quả lập kế hoạch là thông tin hỗ trợ ra quyết định; người điều phối xem xét phương án cuối cùng | SOURCE_BASED |

### 5.2. Phụ thuộc

| Mã | Nội dung phụ thuộc | Trạng thái |
|---|---|---|
| DEP-01 | Danh mục KCN, ICD, cảng và thông tin điểm đi/điểm đến | SOURCE_BASED |
| DEP-02 | Dữ liệu mạng lưới đường bộ và điều kiện hạn chế giao thông | SOURCE_BASED |
| DEP-03 | Dữ liệu tuyến đường thủy, lịch và sức chứa sà lan | NOT_PROVIDED |
| DEP-04 | Dữ liệu chi phí vận tải và tham số tính toán điểm hòa vốn | NOT_PROVIDED |
| DEP-05 | Dữ liệu EIR đầu vào phục vụ OCR và xác nhận thông tin | SOURCE_BASED |
| DEP-06 | Contract F4/F5 giữa backend và dịch vụ tối ưu | TBD_CONTRACT |

## 6. Yêu cầu chức năng (Functional Requirements)

### 6.1. F1 – Quản lý danh mục

**Mức ưu tiên:** P0 – Bắt buộc  
**Actor:** Forwarder Coordinator và vai trò quản trị được nhóm xác nhận.  
**Mục tiêu:** Quản lý dữ liệu nền phục vụ nhập lô hàng, tính toán và lập kế hoạch.

| Mã yêu cầu | Nội dung yêu cầu | Đầu vào | Kết quả mong đợi | Trạng thái |
|---|---|---|---|---|
| FR-F1-01 | Hệ thống phải cho phép xem danh mục logistics thuộc phạm vi sử dụng | Yêu cầu xem danh mục | Danh sách danh mục được hiển thị | SOURCE_BASED |
| FR-F1-02 | Hệ thống phải hỗ trợ quản lý thông tin điểm KCN, ICD và cảng trong phạm vi dữ liệu được cung cấp | Thông tin điểm | Thông tin điểm được lưu hoặc cập nhật theo chức năng được triển khai | SOURCE_BASED |
| FR-F1-03 | Hệ thống phải hỗ trợ quản lý thông tin tuyến phục vụ lập kế hoạch | Dữ liệu tuyến và nguồn tham chiếu | Thông tin tuyến có thể được tra cứu | SOURCE_BASED |
| FR-F1-04 | Hệ thống phải hỗ trợ quản lý thông tin phương tiện/chuyến và biểu phí khi dữ liệu tương ứng được cung cấp | Dữ liệu phương tiện, chuyến và biểu phí | Thông tin được quản lý theo danh mục | PROPOSED |
| FR-F1-05 | Hệ thống phải cảnh báo khi dữ liệu danh mục bị thiếu hoặc không hợp lệ theo quy tắc đã xác nhận | Bản ghi danh mục | Thông báo dữ liệu cần kiểm tra | PROPOSED |
| FR-F1-06 | Hệ thống cần lưu thông tin nguồn và thời điểm hiệu lực của dữ liệu danh mục nếu nguồn dữ liệu có cung cấp | Nguồn, ngày hiệu lực | Có thể truy vết nguồn dữ liệu | PROPOSED |

**Trigger:** Người dùng mở chức năng quản lý danh mục hoặc thực hiện thao tác quản lý dữ liệu.

**Validation và ngoại lệ:**
- Thiếu thông tin bắt buộc: thông báo trường cần bổ sung.
- Dữ liệu trùng: cảnh báo để người dùng kiểm tra.
- Điểm hoặc tuyến không thuộc danh mục được hỗ trợ: không mặc nhiên đưa vào lập kế hoạch.
- Quy tắc trùng, khóa, xóa và phân quyền chi tiết: cần xác nhận.

**Nguồn:** SRC-01, SRC-03, SRC-04.  
**Trạng thái chung:** DRAFT – READY_FOR_REVIEW.

### 6.2. F2 – Nhập lô hàng tuần

**Mức ưu tiên:** P0 – Bắt buộc  
**Actor:** Forwarder Coordinator.  
**Mục tiêu:** Tiếp nhận danh sách lô hàng cần lập kế hoạch theo tuần.

| Mã yêu cầu | Nội dung yêu cầu | Đầu vào | Kết quả mong đợi | Trạng thái |
|---|---|---|---|---|
| FR-F2-01 | Hệ thống phải cho phép người dùng nhập thông tin một lô hàng | Điểm đi, điểm đến, loại container và thông tin liên quan | Bản ghi lô hàng được tiếp nhận | SOURCE_BASED |
| FR-F2-02 | Hệ thống phải hỗ trợ tiếp nhận danh sách lô hàng từ file Excel theo mẫu được cung cấp | File Excel | Danh sách bản ghi được đọc để kiểm tra | SOURCE_BASED |
| FR-F2-03 | Hệ thống phải kiểm tra các thông tin đầu vào bắt buộc trước khi chấp nhận lô hàng | Dữ liệu lô hàng | Thông báo trường thiếu hoặc dữ liệu không hợp lệ | PROPOSED |
| FR-F2-04 | Hệ thống phải kiểm tra loại container thuộc phạm vi hỗ trợ 20 ft hoặc 40 ft | Loại container | Dữ liệu hợp lệ được tiếp tục xử lý; dữ liệu ngoài phạm vi bị cảnh báo | SOURCE_BASED |
| FR-F2-05 | Hệ thống phải kiểm tra thông tin điểm đi và điểm đến theo danh mục điểm được sử dụng | Mã/tên điểm | Cảnh báo khi không tìm thấy điểm tham chiếu | PROPOSED |
| FR-F2-06 | Hệ thống phải thông báo các dòng Excel không đọc được hoặc không đáp ứng điều kiện kiểm tra | File Excel | Danh sách dòng lỗi và lý do lỗi | PROPOSED |
| FR-F2-07 | Hệ thống phải cung cấp kết quả kiểm tra danh sách lô trước khi sử dụng cho bước lập kế hoạch | Danh sách lô đã nhập | Danh sách hợp lệ và danh sách cần sửa | PROPOSED |

**Trigger:** Người dùng tạo lô hàng hoặc tải file Excel.

**Validation và ngoại lệ:**
- Thiếu điểm đi, điểm đến hoặc thông tin container: thông báo lỗi.
- Loại container không thuộc phạm vi 20/40 ft: cảnh báo hoặc từ chối theo quy tắc được duyệt.
- File sai định dạng hoặc không đọc được: thông báo lỗi nhập file.
- Bản ghi trùng: cần quy tắc xác định trùng được xác nhận trước khi tự động loại bỏ.
- Thời điểm cut-off, múi giờ và quy tắc tuần: cần đối chiếu nguồn nghiệp vụ.

**Nguồn:** SRC-01, SRC-03, SRC-04.  
**Trạng thái chung:** DRAFT – READY_FOR_REVIEW.

### 6.3. F3 – Số hóa phiếu EIR bằng OCR

**Mức ưu tiên:** P0 – Bắt buộc  
**Actor:** Forwarder Coordinator.  
**Mục tiêu:** Hỗ trợ trích xuất thông tin từ phiếu EIR và cho phép người dùng kiểm tra trước khi sử dụng.

| Mã yêu cầu | Nội dung yêu cầu | Đầu vào | Kết quả mong đợi | Trạng thái |
|---|---|---|---|---|
| FR-F3-01 | Hệ thống phải cho phép tải ảnh hoặc tài liệu EIR thuộc định dạng được hỗ trợ | File EIR | File được tiếp nhận hoặc thông báo không hỗ trợ | SOURCE_BASED |
| FR-F3-02 | Hệ thống phải chuyển thông tin EIR qua chức năng OCR để trích xuất các trường dữ liệu được hỗ trợ | File EIR | Kết quả trích xuất | SOURCE_BASED |
| FR-F3-03 | Hệ thống phải thể hiện thông tin OCR ở trạng thái chờ người dùng kiểm tra | Kết quả OCR | Người dùng nhìn thấy nội dung trích xuất và trạng thái xác nhận | SOURCE_BASED |
| FR-F3-04 | Hệ thống phải cho phép người dùng chỉnh sửa thông tin OCR trước khi xác nhận | Trường OCR | Nội dung được người dùng rà soát và chỉnh sửa | SOURCE_BASED |
| FR-F3-05 | Hệ thống phải kiểm tra check digit mã container theo ISO 6346 khi trường mã container được trích xuất | Mã container | Kết quả kiểm tra hợp lệ hoặc cảnh báo | SOURCE_BASED |
| FR-F3-06 | Hệ thống không được mặc nhiên xem dữ liệu OCR là dữ liệu đã xác nhận | Kết quả OCR | Dữ liệu vẫn ở trạng thái chờ xác nhận cho đến khi người dùng thực hiện xác nhận | SOURCE_BASED |

**Trigger:** Người dùng tải phiếu EIR lên hệ thống.

**Validation và ngoại lệ:**
- File không đọc được hoặc ảnh kém chất lượng: thông báo lỗi và yêu cầu kiểm tra lại.
- OCR không trích xuất được trường cần thiết: thể hiện trường thiếu.
- Mã container sai check digit: cảnh báo và yêu cầu người dùng kiểm tra.
- Người dùng chưa xác nhận: dữ liệu không được coi là dữ liệu EIR đã xác nhận.
- Độ tin cậy OCR theo từng trường: phụ thuộc contract OCR hiện hành, cần đối chiếu.

**Nguồn:** SRC-01, SRC-03, SRC-04.  
**Trạng thái chung:** DRAFT – READY_FOR_REVIEW.

### 6.4. F4 – Tính hòa vốn nhanh

**Mức ưu tiên:** P0 – Bắt buộc  
**Actor:** Forwarder Coordinator.  
**Mục tiêu:** Hỗ trợ so sánh chi phí giữa phương án vận tải đường bộ và phương án kết hợp sà lan.

| Mã yêu cầu | Nội dung yêu cầu | Đầu vào | Kết quả mong đợi | Trạng thái |
|---|---|---|---|---|
| FR-F4-01 | Hệ thống phải tiếp nhận thông tin lô hàng và các tham số chi phí cần thiết cho chức năng hòa vốn | Thông tin lô và tham số chi phí | Bộ đầu vào được kiểm tra | SOURCE_BASED |
| FR-F4-02 | Hệ thống phải kiểm tra sự đầy đủ của các tham số bắt buộc trước khi tính toán | Dữ liệu chi phí | Thông báo khi thiếu tham số | PROPOSED |
| FR-F4-03 | Hệ thống phải hỗ trợ tính toán và so sánh chi phí của các phương án theo công thức được nhóm phê duyệt | Bộ dữ liệu hợp lệ | Kết quả chi phí theo phương án | SOURCE_BASED |
| FR-F4-04 | Hệ thống phải thể hiện kết quả hòa vốn theo đơn vị và cách tính được xác nhận | Kết quả tính toán | Kết quả có đơn vị và thông tin giả định | PROPOSED |
| FR-F4-05 | Hệ thống phải thông báo khi không đủ dữ liệu để thực hiện tính toán | Dữ liệu thiếu hoặc không hợp lệ | Không trả kết quả có vẻ hợp lệ khi thiếu tham số bắt buộc | PROPOSED |

**Trigger:** Người dùng yêu cầu tính hòa vốn.

**Validation và ngoại lệ:**
- Thiếu dữ liệu giá hoặc tham số: thông báo dữ liệu còn thiếu.
- Không xác định được đơn vị tính: không tự quy đổi.
- Công thức, cấu trúc chi phí cửa-đến-cửa, cách phân bổ phí và API F4: `TBD_CONTRACT`.
- Không tự đặt endpoint, request/response hoặc công thức chưa có nguồn.

**Nguồn:** SRC-01, SRC-03, SRC-04.  
**Trạng thái chung:** DRAFT – READY_FOR_REVIEW; một số chi tiết PENDING_APPROVAL/TBD_CONTRACT.

### 6.5. F5 – Lập kế hoạch phân bổ theo tuần

**Mức ưu tiên:** P0 – Bắt buộc  
**Actor:** Forwarder Coordinator.  
**Mục tiêu:** Hỗ trợ lập kế hoạch phân bổ lô hàng giữa xe tải và các chuyến sà lan.

| Mã yêu cầu | Nội dung yêu cầu | Đầu vào | Kết quả mong đợi | Trạng thái |
|---|---|---|---|---|
| FR-F5-01 | Hệ thống phải tiếp nhận danh sách lô hàng hợp lệ và dữ liệu chuyến sà lan cần thiết cho lập kế hoạch | Danh sách lô và dữ liệu chuyến | Bộ dữ liệu đầu vào cho lập kế hoạch | SOURCE_BASED |
| FR-F5-02 | Hệ thống phải kiểm tra dữ liệu đầu vào và các ràng buộc đã được phê duyệt trước khi chạy tối ưu | Lô hàng, lịch, sức chứa và ràng buộc | Danh sách điều kiện được kiểm tra | SOURCE_BASED |
| FR-F5-03 | Hệ thống phải hỗ trợ tạo phương án phân bổ theo mục tiêu và chế độ được nhóm xác nhận | Dữ liệu hợp lệ và cấu hình lập kế hoạch | Phương án phân bổ | SOURCE_BASED |
| FR-F5-04 | Hệ thống phải phân biệt trường hợp không có phương án khả thi với trường hợp lỗi kỹ thuật hoặc hết thời gian xử lý | Kết quả xử lý | Trạng thái và thông báo tương ứng | PROPOSED |
| FR-F5-05 | Hệ thống không được trả về một kế hoạch được xem là hợp lệ nếu phương án vi phạm ràng buộc bắt buộc đã được phê duyệt | Phương án và kết quả kiểm tra | Cảnh báo vi phạm hoặc không chấp nhận phương án | SOURCE_BASED |
| FR-F5-06 | Hệ thống phải thể hiện khi dữ liệu tuyến hoặc dữ liệu đầu vào chưa được xác minh | Trạng thái dữ liệu | Cảnh báo hoặc trạng thái chờ xác minh | SOURCE_BASED |
| FR-F5-07 | Hệ thống phải cung cấp trạng thái xử lý của yêu cầu lập kế hoạch | Yêu cầu lập kế hoạch | Người dùng biết yêu cầu đang xử lý, hoàn thành hoặc gặp lỗi | PROPOSED |

**Trigger:** Người dùng yêu cầu lập kế hoạch cho kỳ tuần.

**Validation và ngoại lệ:**
- Thiếu lịch chuyến hoặc sức chứa: thông báo thiếu dữ liệu.
- Không có nghiệm khả thi: thông báo infeasible, không trả kế hoạch hợp lệ giả.
- Solver lỗi hoặc timeout: phải phân biệt với infeasible.
- Tuyến chưa được xác minh: không tự chuyển thành VERIFIED.
- Các ràng buộc R1–R7 phải đối chiếu bản đặc tả kỹ thuật được TV1 xác nhận trước khi chuyển thành điều kiện bắt buộc.
- Chi tiết request/response và trạng thái job: `TBD_CONTRACT`.

**Nguồn:** SRC-01, SRC-02, SRC-04.  
**Trạng thái chung:** DRAFT – READY_FOR_REVIEW.

### 6.6. F6 – Hiển thị kết quả kế hoạch

**Mức ưu tiên:** P0 – Bắt buộc  
**Actor:** Forwarder Coordinator.  
**Mục tiêu:** Trình bày phương án phân bổ và các thông tin hỗ trợ người dùng đánh giá kết quả.

| Mã yêu cầu | Nội dung yêu cầu | Đầu vào | Kết quả mong đợi | Trạng thái |
|---|---|---|---|---|
| FR-F6-01 | Hệ thống phải hiển thị kết quả phân bổ từ lần lập kế hoạch | Kết quả lập kế hoạch | Danh sách lô và phương án phân bổ | SOURCE_BASED |
| FR-F6-02 | Hệ thống phải hỗ trợ hiển thị thông tin tuyến liên quan đến phương án | Dữ liệu tuyến | Thông tin tuyến trong phạm vi dữ liệu có sẵn | SOURCE_BASED |
| FR-F6-03 | Hệ thống phải hỗ trợ hiển thị kết quả dưới dạng bảng và bản đồ theo dữ liệu được cung cấp | Kết quả và tọa độ | Bảng/bản đồ minh họa phương án | SOURCE_BASED |
| FR-F6-04 | Hệ thống phải hỗ trợ hiển thị lịch/Gantt sà lan khi có dữ liệu lịch và thời gian phù hợp | Lịch chuyến và thời gian | Thông tin lịch trực quan | SOURCE_BASED |
| FR-F6-05 | Hệ thống phải thể hiện cảnh báo rủi ro hoặc dữ liệu chưa đầy đủ bên cạnh kết quả liên quan | Trạng thái dữ liệu và rủi ro | Người dùng nhận biết giới hạn của kết quả | PROPOSED |
| FR-F6-06 | Hệ thống không được hiển thị tuyến PENDING như tuyến đã VERIFIED | Trạng thái xác minh tuyến | Trạng thái tuyến được thể hiện đúng | SOURCE_BASED |

**Trigger:** Người dùng mở kết quả của một lần lập kế hoạch.

**Validation và ngoại lệ:**
- Không có kết quả: hiển thị trạng thái trống.
- Thiếu tọa độ: không thể hiện vị trí như dữ liệu đã xác minh.
- `duration_h` chưa có: không tự tạo thời gian vận chuyển để vẽ lịch chính xác.
- Tuyến PENDING: phải giữ trạng thái chờ xác minh.
- Không có dữ liệu Gantt: thể hiện thiếu dữ liệu thay vì tự suy ra.

**Nguồn:** SRC-01, SRC-02, SRC-04.  
**Trạng thái chung:** DRAFT – READY_FOR_REVIEW.

### 6.7. F7 – So sánh phương án cơ sở

**Mức ưu tiên:** P0 – Bắt buộc  
**Actor:** Forwarder Coordinator.  
**Mục tiêu:** Hỗ trợ so sánh phương án đề xuất với phương án tham chiếu.

| Mã yêu cầu | Nội dung yêu cầu | Đầu vào | Kết quả mong đợi | Trạng thái |
|---|---|---|---|---|
| FR-F7-01 | Hệ thống phải tiếp nhận kết quả phương án đề xuất và phương án tham chiếu | Hai phương án so sánh | Bộ dữ liệu được chuẩn bị để so sánh | SOURCE_BASED |
| FR-F7-02 | Hệ thống phải hỗ trợ so sánh phương án đề xuất với phương án toàn bộ vận tải đường bộ | Kết quả đề xuất và baseline all-road | Kết quả so sánh | SOURCE_BASED |
| FR-F7-03 | Hệ thống phải hỗ trợ so sánh với phương án theo luật kinh nghiệm khi có dữ liệu tham chiếu | Kết quả đề xuất và baseline kinh nghiệm | Kết quả so sánh | SOURCE_BASED |
| FR-F7-04 | Hệ thống phải thể hiện các chỉ tiêu chi phí, thời gian, CO₂e và rủi ro khi dữ liệu tương ứng có sẵn | Dữ liệu KPI | Bảng so sánh có đơn vị và nguồn/giả định | SOURCE_BASED |
| FR-F7-05 | Hệ thống phải chỉ rõ chỉ tiêu nào chưa thể tính do thiếu dữ liệu đầu vào | Dữ liệu thiếu | Thông báo thiếu dữ liệu | PROPOSED |
| FR-F7-06 | Hệ thống phải sử dụng cùng bộ dữ liệu và giả định so sánh hoặc công bố rõ khác biệt giữa các phương án | Dữ liệu các phương án | Người dùng hiểu điều kiện so sánh | PROPOSED |

**Trigger:** Người dùng yêu cầu so sánh phương án.

**Validation và ngoại lệ:**
- Thiếu dữ liệu baseline: thông báo chưa thể so sánh.
- Thiếu `duration_h`: không tự suy ra thời gian.
- Thiếu hệ số phát thải: không tự tính CO₂e.
- Khác biệt về nguồn dữ liệu hoặc giả định: phải thể hiện rõ.
- Không công bố phần trăm tiết kiệm khi chưa có kết quả đo được.

**Nguồn:** SRC-01, SRC-02, SRC-03, SRC-04.  
**Trạng thái chung:** DRAFT – READY_FOR_REVIEW.

### 6.8. F8–F15 – Yêu cầu mức khái quát

| Feature | Chức năng | Ưu tiên | Yêu cầu mức khái quát | Trạng thái |
|---|---|---|---|---|
| F8 | Khóa lô và chạy tối ưu lại | P1 – Nên có | Hỗ trợ khóa lô trong kế hoạch và chạy lại phương án mà không làm mất trạng thái các lô đã khóa. Quy tắc xử lý khi lô khóa xung đột cần xác nhận. | PROPOSED |
| F9 | Phân bổ chi phí chuyến sà lan | P1 – Nên có | Hỗ trợ phân bổ chi phí chuyến sà lan cho các lô/container theo phương pháp được nhóm xác nhận. Công thức phân bổ chưa có đủ căn cứ. | PROPOSED / NOT_PROVIDED |
| F10 | Thống kê thời gian vận chuyển từ EIR | P1 – Nên có | Hỗ trợ thống kê thời gian từ dữ liệu EIR đã được xác nhận. Không sử dụng dữ liệu OCR chưa xác nhận làm dữ liệu thống kê chính thức. | SOURCE_BASED |
| F11 | Dashboard CO₂e | P1 – Nên có | Hỗ trợ trình bày chỉ tiêu CO₂e theo dữ liệu và hệ số phát thải có nguồn. Hệ số và phương pháp tính cần xác nhận. | PROPOSED / NOT_PROVIDED |
| F12 | What-if | P1 – Nên có | Hỗ trợ thay đổi giả định đầu vào để xem xét tác động đến kết quả. Phạm vi biến đầu vào và phương pháp phân tích cần xác nhận. | PROPOSED |
| F13 | Xuất Excel/PDF | P1 – Nên có | Hỗ trợ xuất dữ liệu hoặc báo cáo kết quả theo định dạng được nhóm lựa chọn. | PROPOSED |
| F14 | Phân quyền | Optional | Chỉ xem xét khi nhóm xác nhận vai trò, quyền hạn và nguồn lực triển khai. | PENDING_APPROVAL |
| F15 | Tích hợp trực tiếp ePort | Ngoài phạm vi | Không cam kết triển khai trong phạm vi hiện tại. | OUT_OF_SCOPE |

## 7. Yêu cầu phi chức năng (Non-functional Requirements)

Các chỉ tiêu hiệu năng dưới đây là mục tiêu theo tài liệu phân công dự án, chưa được coi là kết quả benchmark đã đạt.

| Mã | Nhóm | Yêu cầu | Ngưỡng/tiêu chí | Trạng thái |
|---|---|---|---|---|
| NFR-01 | Hiệu năng lập kế hoạch | Hệ thống hướng đến xử lý bộ dữ liệu tối đa 120 lô trong thời gian mục tiêu | ≤120 lô trong ≤60 giây | TARGET |
| NFR-02 | Hiệu năng OCR | Hệ thống hướng đến xử lý một phiếu EIR trong thời gian mục tiêu | ≤5 giây/phiếu | TARGET |
| NFR-03 | Độ chính xác OCR | Mục tiêu độ chính xác trích xuất số container | ≥95% trên tập ≥100 phiếu có nhãn | TARGET |
| NFR-04 | Tính đúng đắn | Phương án được chấp nhận không vi phạm các ràng buộc bắt buộc đã được phê duyệt | Mục tiêu 0 vi phạm trong bộ kiểm thử | TARGET |
| NFR-05 | Khả năng truy vết | Dữ liệu và kết quả quan trọng cần có thông tin nguồn hoặc dấu vết phù hợp | Có thể xác định nguồn/phiên bản khi dữ liệu hỗ trợ | PROPOSED |
| NFR-06 | Bảo mật | Không để lộ thông tin xác thực hoặc secrets trong repository và tài liệu | Không commit secrets; sử dụng cấu hình phù hợp | SOURCE_BASED |
| NFR-07 | Xử lý lỗi | Lỗi dữ liệu, lỗi xử lý, timeout và infeasible cần được phân biệt | Có thông báo/trạng thái phù hợp | PROPOSED |
| NFR-08 | Khả năng triển khai | Hệ thống hướng đến đóng gói và chạy theo cấu hình Docker của nhóm | Kiểm tra clean install và Docker Compose | TARGET |
| NFR-09 | Khả năng kiểm thử | Các yêu cầu bắt buộc cần có test tương ứng | Mỗi FR bắt buộc có ít nhất một UAT | SOURCE_BASED |
| NFR-10 | Tính minh bạch | Không trình bày dữ liệu giả lập như dữ liệu thực tế | Dữ liệu minh họa phải gắn nhãn SYNTHETIC | SOURCE_BASED |

### 7.1. Nguyên tắc đo hiệu năng

- Ghi nhận cấu hình máy kiểm thử, phiên bản ứng dụng và bộ dữ liệu.
- Ghi nhận thời gian bắt đầu/kết thúc và kết quả xử lý.
- Đối với OCR, ghi rõ tập dữ liệu có nhãn và phương pháp tính độ chính xác.
- Đối với lập kế hoạch, ghi rõ số lượng lô, số chuyến, dữ liệu đầu vào và kết quả validator.
- Không ghi TARGET thành PASS khi chưa có bằng chứng kiểm thử.

## 8. Yêu cầu dữ liệu

### 8.1. Nhóm dữ liệu nghiệp vụ

| Nhóm | Nội dung | Yêu cầu |
|---|---|---|
| Shipment | Thông tin lô hàng | Điểm đi, điểm đến, loại container, số lượng và thời điểm liên quan khi có |
| Logistics Nodes | Điểm KCN, ICD, cảng | Mã/tên điểm và thông tin tham chiếu |
| Road Network | Mạng lưới đường bộ | Dữ liệu tuyến, chiều dài và thuộc tính hạn chế |
| Barge Trip | Chuyến sà lan | Lịch, sức chứa và thông tin chuyến khi có nguồn |
| Cost/Tariff | Chi phí và biểu phí | Giá trị, đơn vị, nguồn và thời điểm hiệu lực |
| Planning Result | Kết quả lập kế hoạch | Phương án phân bổ, kết quả kiểm tra và trạng thái xử lý |
| EIR Record | Chứng từ EIR | File, thông tin trích xuất và trạng thái xác nhận |
| KPI/Emission | Chỉ tiêu và phát thải | Chỉ tính khi có dữ liệu và phương pháp được xác nhận |

### 8.2. Quy ước đơn vị

| Dữ liệu | Đơn vị/quy ước | Ghi chú |
|---|---|---|
| Chiều dài tuyến | Mét (m) hoặc kilômét (km) | Phải ghi rõ đơn vị và cách quy đổi |
| Thời gian | Giờ (h) | Không tự suy ra nếu thiếu dữ liệu |
| Sức chứa container | TEU | Container 20 ft = 1 TEU; 40 ft = 2 TEU theo quy ước dự án |
| Số lượng container | Container | Không đồng nhất với TEU |
| Chi phí | VND hoặc đơn vị tiền tệ được xác nhận | Chưa có quy tắc tiền tệ đầy đủ |
| Phát thải | CO₂e | Cần hệ số và phương pháp tính có nguồn |
| Ngày giờ | Ngày/giờ | Múi giờ và quy ước định dạng cần xác nhận |

### 8.3. Quy tắc dữ liệu quan trọng

- Không mặc định mọi trường minh họa trong Data Dictionary là tên cột database hoặc API.
- Không tự đặt schema PostgreSQL hoặc payload API.
- Dữ liệu EIR OCR phải phân biệt với dữ liệu EIR đã xác nhận.
- `duration_h` đang thiếu trong dữ liệu định tuyến được rà soát; không tự tạo giá trị.
- Dữ liệu tuyến phải giữ trạng thái xác minh tương ứng.
- Dữ liệu giả lập phục vụ demo/kiểm thử phải được đánh dấu `SYNTHETIC`.

## 9. Yêu cầu xử lý ngoại lệ

| Mã | Tình huống | Hành vi mong đợi |
|---|---|---|
| EX-01 | Thiếu trường lô hàng bắt buộc | Thông báo trường thiếu, không tiếp tục xử lý như dữ liệu hợp lệ |
| EX-02 | File Excel không đọc được | Thông báo lỗi file và hướng dẫn kiểm tra |
| EX-03 | Dữ liệu điểm không có trong danh mục | Cảnh báo cần kiểm tra danh mục |
| EX-04 | File EIR không đọc được | Thông báo lỗi OCR hoặc file |
| EX-05 | Mã container sai check digit | Cảnh báo và yêu cầu người dùng kiểm tra |
| EX-06 | Người dùng chưa xác nhận OCR | Giữ dữ liệu ở trạng thái chưa xác nhận |
| EX-07 | Thiếu tham số tính hòa vốn | Thông báo dữ liệu thiếu; không tự đặt giá trị |
| EX-08 | Không có phương án khả thi | Thể hiện infeasible, không tạo kế hoạch hợp lệ giả |
| EX-09 | Solver timeout hoặc lỗi kỹ thuật | Phân biệt với infeasible và thông báo trạng thái xử lý |
| EX-10 | Tuyến chưa được xác minh | Giữ trạng thái PENDING hoặc trạng thái nguồn tương ứng |
| EX-11 | Thiếu duration_h | Không tự suy ra thời gian vận chuyển |
| EX-12 | Thiếu hệ số phát thải | Không tự tính hoặc công bố CO₂e như kết quả chính thức |

## 10. Ràng buộc và giới hạn

1. Phạm vi nghiệp vụ là container hàng khô 20 ft và 40 ft trên hành lang Bắc Ninh – Hải Phòng.
2. Hệ thống lập kế hoạch theo tuần, không phải nền tảng theo dõi GPS/IoT thời gian thực.
3. Không tự huấn luyện mô hình OCR mới trong phạm vi hiện tại.
4. F14 là chức năng tùy chọn, chờ quyết định.
5. F15 nằm ngoài phạm vi.
6. Các chính sách Q1–Q7 và P1–P6 phải được phê duyệt bởi người có thẩm quyền.
7. Các chi tiết kỹ thuật đã có contract trong repository phải được ưu tiên đối chiếu; SRS không thay thế contract.
8. Không được sửa hoặc ghi đè dữ liệu gốc, routes.csv, code hay API của thành viên phụ trách.
9. Kết quả thử nghiệm định tuyến không đồng nghĩa xác minh tuyến thực địa.
10. Các mục chưa đủ bằng chứng phải được giữ trạng thái mở.

## 11. Tác động của quyết định Q1–Q7 và P1–P6

| Quyết định | Nội dung ảnh hưởng | Yêu cầu liên quan | Trạng thái |
|---|---|---|---|
| Q1 | Phương pháp lọc tuyến nghiêm ngặt chỉ dùng sàng lọc tạm thời | FR-F5-02, FR-F6-02 | PENDING_APPROVAL |
| Q2 | Hai tuyến KCN004/KCN005 → ICD001_GATE cần giữ trạng thái chờ xác minh | FR-F5-06, FR-F6-06, FR-F7-05 | PENDING_APPROVAL |
| Q3 | Điều kiện hgv:conditional cần thời điểm khởi hành và thông số phương tiện phù hợp | FR-F5-02 | PENDING_APPROVAL |
| Q4 | access=no + motor_vehicle=yes không mặc nhiên cho phép xe container | FR-F5-02, FR-F6-06 | PENDING_APPROVAL |
| Q5 | Các tag hạn chế theo khách hàng/permit/delivery không mặc nhiên là quyền lưu thông chung | FR-F5-02 | PENDING_APPROVAL |
| Q6 | Snap lớn cần kiểm tra cổng/điểm thực tế; ngưỡng 80 m chưa được duyệt | FR-F6-02, FR-F6-05 | PENDING_APPROVAL |
| Q7 | Cần khôi phục/đối chiếu dữ liệu JSON gốc của 16 tuyến | FR-F5-01, FR-F6-02, FR-F7-01 | PENDING_APPROVAL |
| P1 | Thứ tự ưu tiên tag xác định quyền lưu thông | FR-F5-02 | PENDING_APPROVAL |
| P2 | Cách xử lý tag dạng danh sách | FR-F5-02 | PENDING_APPROVAL |
| P3 | Dung sai phân loại CHANGED/UNCHANGED | FR-F7-01, FR-F7-06 | PENDING_APPROVAL |
| P4 | Dijkstra dùng length; duration_h còn trống | FR-F5-01, FR-F6-04, FR-F7-04 | PENDING_APPROVAL |
| P5 | Thông số phương tiện giả định | FR-F5-02 | PENDING_APPROVAL |
| P6 | Quản lý phiên bản routes.csv và policy_id | FR-F1-03, FR-F5-01, FR-F7-01 | PENDING_APPROVAL |

### 11.1. Giới hạn bằng chứng định tuyến

Kết quả thử nghiệm được ghi nhận trong báo cáo review:
- 16 tuyến được kiểm tra.
- CHANGED = 2.
- UNCHANGED = 14.
- UNROUTABLE = 0.
- ERROR = 0.
- VERIFIED = 0.
- `duration_h` chưa có dữ liệu.

Hai tuyến thay đổi liên quan KCN004/KCN005 → ICD001_GATE. Khoảng cách Strict chỉ là kết quả tham chiếu của thử nghiệm, không phải xác nhận tuyến đủ điều kiện vận hành thực tế.

Không được diễn giải 14 tuyến UNCHANGED thành 14 tuyến VERIFIED.

## 12. Tiêu chí nghiệm thu tổng quát

### 12.1. Nhóm P0 – F1 đến F7

- Các chức năng phải đáp ứng yêu cầu tương ứng trong mục 6.
- Có đầu vào và đầu ra rõ ràng.
- Có kiểm tra dữ liệu thiếu hoặc không hợp lệ.
- Có thông báo lỗi hoặc trạng thái ngoại lệ phù hợp.
- Có test case liên kết đến từng FR bắt buộc.
- Không trả kết quả lập kế hoạch vi phạm ràng buộc bắt buộc đã được phê duyệt.
- Không xem tuyến PENDING là VERIFIED.
- Không tự tạo giá, thời gian hoặc hệ số phát thải khi thiếu nguồn.

### 12.2. Nhóm P1 – F8 đến F13

Các chức năng P1 được đặc tả ở mức khái quát trong phiên bản này. Việc triển khai phụ thuộc vào mức độ ổn định của P0, nguồn dữ liệu và quyết định của nhóm.

### 12.3. F14 và F15

- F14: chưa cam kết triển khai, cần quyết định.
- F15: ngoài phạm vi hiện tại.

### 12.4. Trạng thái kiểm thử

Các test case được thiết kế trước khi ứng dụng sẵn sàng phải có `execution_status = NOT_RUN`.

Không ghi PASS/FAIL khi chưa thực hiện kiểm thử và chưa có bằng chứng.

## 13. Danh sách nội dung còn mở

| Mã | Nội dung cần xác nhận | Ảnh hưởng |
|---|---|---|
| OPEN-01 | Bản đề xuất dự án gốc 15 trang và các tiêu chí chi tiết mục 2.2, 4.1–4.3, 6.2 | Hoàn thiện căn cứ SRS |
| OPEN-02 | Contract F4: công thức, đầu vào, đầu ra, lỗi và đơn vị | FR-F4 |
| OPEN-03 | Contract F5: request/response, trạng thái job và R1–R7 | FR-F5 |
| OPEN-04 | Lịch và sức chứa sà lan | FR-F5, FR-F6 |
| OPEN-05 | Chi phí vận tải và quy tắc phân bổ chi phí | FR-F4, F9 |
| OPEN-06 | Dữ liệu thời gian vận chuyển `duration_h` | FR-F6, F7, F10 |
| OPEN-07 | Hệ số và phương pháp tính CO₂e | F7, F11 |
| OPEN-08 | Thông số phương tiện và quy tắc hạn chế giao thông | FR-F5 |
| OPEN-09 | Chính sách sử dụng tuyến PENDING và quyền chuyển VERIFIED | FR-F5, FR-F6 |
| OPEN-10 | Phạm vi quyền hạn các actor bổ sung | Mục 4, F14 |

Các nội dung trên được tổng hợp tiếp trong `open-questions-and-risks.md` ở TV4-11.

## 14. Lịch sử phiên bản

| Phiên bản | Ngày | Nội dung | Người soạn |
|---|---|---|---|
| 0.1 | 21/11/2026 | Tạo bản SRS dự thảo, chuẩn hóa phạm vi và yêu cầu F1–F15 | TV4 – BA/QA |

## 15. Tài liệu liên quan

- `docs/ba/source-baseline-and-gaps.md`
- `docs/ba/decision-register.md`
- `docs/ba/business-glossary-and-data-dictionary.md`
- `docs/ba/use-case-specifications.md`
- `docs/ba/business-workflows.md`
- `docs/ba/road-routing-business-rules.md`
- `docs/ba/ui-acceptance-spec.md`
- `docs/qa/uat-test-cases.csv`
- `docs/qa/requirements-traceability-matrix.csv`

**Kết luận trạng thái:** Đây là bản SRS DRAFT – READY_FOR_REVIEW. Tài liệu chưa phải bản APPROVED; các quyết định chưa duyệt, contract chưa đối chiếu và dữ liệu chưa được cung cấp vẫn phải giữ trạng thái tương ứng.
