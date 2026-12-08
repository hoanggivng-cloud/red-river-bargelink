# BUSINESS WORKFLOWS – RED RIVER BARGELINK

- **Mã tài liệu:** TV4-06
- **Phiên bản:** 0.1
- **Người soạn:** TV4 – BA/QA
- **Trạng thái:** DRAFT – READY_FOR_REVIEW
- **Phạm vi:** Mô tả quy trình nghiệp vụ dự kiến của Red River BargeLink.

---

## 1. Mục đích

Tài liệu mô tả các quy trình nghiệp vụ chính của Red River BargeLink, từ tiếp nhận thông tin lô hàng, kiểm tra dữ liệu, xử lý thông tin EIR, lập phương án phân bổ container giữa đường bộ và đường thủy, đến xem xét và lựa chọn phương án vận chuyển.

Tài liệu là cơ sở để:
- Thống nhất cách hiểu quy trình giữa BA, Developer và QA.
- Xác định đầu vào, hoạt động xử lý, đầu ra và điểm kiểm soát.
- Làm cơ sở xây dựng Use Case, UI Acceptance và UAT Test Cases.

## 2. Phạm vi và nguyên tắc

### 2.1. Phạm vi nghiệp vụ

Quy trình tập trung vào:
- Container hàng xuất khẩu loại 20 ft và 40 ft.
- Tuyến vận tải Bắc Ninh – Hải Phòng.
- Lập kế hoạch phân bổ theo tuần.
- So sánh phương án vận tải đường bộ và phương án kết hợp sà lan.
- Số hóa thông tin phiếu EIR bằng OCR, có bước người dùng kiểm tra và xác nhận.
- Hiển thị kết quả phân bổ, tuyến đường và thông tin rủi ro theo dữ liệu có sẵn.

### 2.2. Nguyên tắc

1. Người điều phối Forwarder là người xem xét và quyết định phương án cuối cùng.
2. Dữ liệu OCR không tự động được xem là dữ liệu đã xác nhận.
3. Không tự suy ra thời gian vận chuyển từ chiều dài tuyến đường.
4. Kết quả định tuyến CHANGED hoặc UNCHANGED không đồng nghĩa với VERIFIED.
5. Không sử dụng dữ liệu giả lập như dữ liệu thực tế.
6. Nội dung chưa có nguồn hoặc chưa được phê duyệt phải giữ trạng thái NOT_PROVIDED hoặc PENDING_APPROVAL.

## 3. Các tác nhân tham gia

| Tác nhân | Vai trò trong quy trình | Trạng thái |
|---|---|---|
| Forwarder Coordinator | Nhập, kiểm tra dữ liệu lô hàng; theo dõi và xem xét kế hoạch phân bổ | SOURCE_BASED |
| ICD/Barge Representative | Thông tin liên quan đến ICD, sà lan và hoạt động vận tải đường thủy | NOT_PROVIDED |
| Admin | Quản lý danh mục và dữ liệu hệ thống | PENDING_APPROVAL |
| Management Staff | Xem xét phương án và thông tin phục vụ ra quyết định | PENDING_APPROVAL |

Lưu ý: Vai trò và quyền hạn chi tiết của các tác nhân ngoài Forwarder Coordinator cần được đối chiếu và xác nhận với nhóm.

## 4. Quy trình tổng thể

### 4.1. Luồng nghiệp vụ chính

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

## 5. Chi tiết các quy trình nghiệp vụ

### 5.1. WF01 – Tiếp nhận và quản lý dữ liệu lô hàng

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

**Liên kết:** UC02, UC03.

### 5.2. WF02 – Số hóa và xác nhận thông tin EIR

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

**Liên kết:** UC04, UC05.

### 5.3. WF03 – Chuẩn bị và lập kế hoạch phân bổ container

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
- Dữ liệu lịch và sức chứa sà lan hiện được ghi nhận là NOT_PROVIDED.
- Không tự giả định hệ thống luôn tìm được phương án khả thi.

**Liên kết:** UC06, UC07.

### 5.4. WF04 – Hiển thị và đánh giá phương án phân bổ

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

**Liên kết:** UC08.

### 5.5. WF05 – So sánh phương án vận tải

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

**Liên kết:** UC06, UC09.

### 5.6. WF06 – Theo dõi, xem xét và quản lý kế hoạch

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

**Liên kết:** UC10, UC11, UC12.

## 6. Các điểm kiểm soát nghiệp vụ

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

## 7. Các nội dung cần xác nhận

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

## 8. Liên kết với Use Case

| Quy trình | Use Case liên quan |
|---|---|
| WF01 – Tiếp nhận dữ liệu lô hàng | UC02, UC03 |
| WF02 – Xử lý EIR | UC04, UC05 |
| WF03 – Lập kế hoạch | UC06, UC07 |
| WF04 – Hiển thị kết quả | UC08 |
| WF05 – So sánh phương án | UC06, UC09 |
| WF06 – Theo dõi và quản lý kế hoạch | UC10, UC11, UC12 |

## 9. Kết luận và trạng thái tài liệu

Tài liệu mô tả các quy trình nghiệp vụ dự kiến của Red River BargeLink dựa trên SRS và các tài liệu BA hiện có.

Trạng thái DRAFT – READY_FOR_REVIEW. Các quy trình và điểm kiểm soát cần được đối chiếu với contract, dữ liệu thực tế và quyết định của nhóm trước khi chuyển thành đặc tả chính thức.

Tài liệu không khẳng định các chức năng đã được triển khai hoặc kiểm thử thành công.

## 10. Tài liệu tham chiếu

- `docs/ba/source-baseline-and-gaps.md`
- `docs/ba/decision-register.md`
- `docs/ba/business-glossary-and-data-dictionary.md`
- `docs/ba/srs-v0.1.md`
- `docs/ba/use-case-specifications.md`
- Repository Red River BargeLink.
