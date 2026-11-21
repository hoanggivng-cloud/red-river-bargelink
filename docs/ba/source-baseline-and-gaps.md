
# CƠ SỞ NGUỒN VÀ CÁC KHOẢNG TRỐNG THÔNG TIN

## 1. Mục đích tài liệu

Tài liệu này tổng hợp các nguồn thông tin hiện có của dự án, xác định cơ sở dữ liệu và bằng chứng đã được ghi nhận, đồng thời chỉ ra những thông tin còn thiếu cần được làm rõ trước khi hoàn thiện các tài liệu phân tích nghiệp vụ (BA).

Tài liệu này không có chức năng phê duyệt các quyết định nghiệp vụ hoặc kỹ thuật đang chờ xác nhận.

## 2. Danh mục tài liệu nguồn

| Tài liệu nguồn | Mục đích sử dụng | Trạng thái |
|---|---|---|
| Phân công nhiệm vụ BA (BA.docx) | Xác định nhiệm vụ và các sản phẩm bàn giao của TV4 | SOURCE_BASED |
| Bảng trả lời rà soát định tuyến | Ghi nhận các câu hỏi Q1-Q7 và đề xuất kỹ thuật P1-P6 | SOURCE_BASED |
| Báo cáo bàn giao TV4 | Cung cấp thông tin phân tích nghiệp vụ và kết quả rà soát định tuyến trước đó | SOURCE_BASED |
| Tài liệu đề xuất dự án | Cơ sở đối chiếu mục tiêu và phạm vi ban đầu của dự án | NOT_PROVIDED |

Lưu ý: Tài liệu đề xuất dự án chưa có trong bộ tài liệu nguồn được cung cấp để thực hiện đợt công việc này.

## 3. Cơ sở hiện trạng dự án

### 3.1. Tổng quan dự án

- Tên dự án: Red River BargeLink.
- Mục tiêu: Hỗ trợ phân bổ container hàng xuất khẩu khô (20ft và 40ft) giữa vận tải đường bộ và vận tải sà lan theo kế hoạch tuần trên hành lang Bắc Ninh - Hải Phòng.
- Người dùng nghiệp vụ chính: Điều phối viên Forwarder (Forwarder Coordinator).

Các vai trò liên quan khác gồm:
- Đại diện ICD/Sà lan.
- Quản trị viên (Admin).
- Nhân sự quản lý.
- Nhà cung cấp dịch vụ vận tải.

### 3.2. Bằng chứng về nền tảng kỹ thuật hiện có

Theo báo cáo bàn giao trước đó, nền tảng hiện tại đã có các chức năng:

- Kiểm tra tình trạng hoạt động của hệ thống (Health Check).
- Tính toán TEU.
- Kiểm tra chữ số kiểm tra (Check Digit) của mã container theo tiêu chuẩn ISO 6346.

Lưu ý: Các chức năng nền tảng này không đồng nghĩa với việc toàn bộ chức năng nghiệp vụ đề xuất đã được triển khai.

### 3.3. Giới hạn phạm vi dự án

Các nội dung được xác định nằm ngoài phạm vi hiện tại:

- Theo dõi GPS/IoT theo thời gian thực.
- Tích hợp trực tiếp với hệ thống ePort (F15).
- Huấn luyện mô hình OCR mới.

## 4. Cơ sở kết quả rà soát định tuyến

Báo cáo rà soát đã thực hiện thử nghiệm trên 16 tuyến đường.

| Kết quả | Số lượng |
|---|---:|
| CHANGED - Tuyến có thay đổi | 2 |
| UNCHANGED - Tuyến không thay đổi | 14 |
| UNROUTABLE - Không tìm được tuyến | 0 |
| ERROR - Lỗi | 0 |
| VERIFIED - Đã xác minh | 0 |

Hai tuyến có thay đổi là:

- KCN004 → ICD001_GATE.
- KCN005 → ICD001_GATE.

Khoảng cách theo bộ lọc nghiêm ngặt trong thử nghiệm:

- KCN004 → ICD001_GATE: 30,899924 km.
- KCN005 → ICD001_GATE: 35,839689 km.

Đây là kết quả thử nghiệm định tuyến, không phải bằng chứng xác nhận hai tuyến phù hợp với xe container trong thực tế.

Các vấn đề còn tồn tại:

- Trường `duration_h` đang để trống.
- Thử nghiệm Dijkstra sử dụng chiều dài tuyến làm trọng số.
- Chưa có tuyến nào được đánh dấu VERIFIED.
- Chưa có đầy đủ thông tin về tải trọng toàn bộ xe, kích thước phương tiện và thời điểm khởi hành để đánh giá tất cả các điều kiện hạn chế giao thông.

## 5. Quy ước trạng thái thông tin và quyết định

Các tài liệu của TV4 sử dụng những trạng thái sau:

| Trạng thái | Ý nghĩa |
|---|---|
| SOURCE_BASED | Thông tin có căn cứ trực tiếp từ tài liệu nguồn |
| PROPOSED | Nội dung đề xuất, chưa được phê duyệt |
| PENDING_APPROVAL | Đang chờ người có trách nhiệm phê duyệt |
| NOT_PROVIDED | Chưa có thông tin trong bộ tài liệu được cung cấp |
| CONFLICT | Các nguồn thông tin hiện có mâu thuẫn với nhau |

Các câu hỏi Q1-Q7 và đề xuất P1-P6 không được xem là quyết định chính thức khi chưa có bằng chứng phê duyệt.

TV4 không tự ý phê duyệt các nội dung này và không được đánh dấu tuyến đường là VERIFIED khi chưa có bằng chứng xác minh.

## 6. Các khoảng trống thông tin

| Mã | Nội dung còn thiếu | Ảnh hưởng | Hướng xử lý |
|---|---|---|---|
| GAP-01 | Chưa có tài liệu đề xuất dự án trong bộ nguồn hiện tại | Chưa thể đối chiếu đầy đủ phạm vi dự án ban đầu | Bổ sung tài liệu đề xuất đã được thông qua |
| GAP-02 | Chưa xác nhận trạng thái phê duyệt Q1-Q7 | Quy tắc nghiệp vụ định tuyến có thể thay đổi | Chờ TV1 xác nhận |
| GAP-03 | Chưa xác nhận trạng thái phê duyệt P1-P6 | Chính sách kỹ thuật định tuyến chưa chính thức | Chờ TV1 xác nhận |
| GAP-04 | Trường `duration_h` đang để trống | Chưa đủ cơ sở xác nhận thời gian vận chuyển và Gantt | Bổ sung dữ liệu thời gian hợp lệ hoặc quy tắc tính toán được phê duyệt |
| GAP-05 | Chưa xác nhận tải trọng và kích thước phương tiện | Chưa thể đánh giá đầy đủ các điều kiện hạn chế giao thông | Bổ sung hồ sơ phương tiện được phê duyệt |
| GAP-06 | Chưa có bằng chứng xác minh tuyến đường | Không thể kết luận tuyến phù hợp với xe container | Bổ sung kết quả kiểm tra và xác minh thực tế |
| GAP-07 | Cần xác nhận chi tiết hợp đồng API và quy tắc tính toán nghiệp vụ | Đặc tả SRS và tiêu chí nghiệm thu có thể còn giả định chưa được xác nhận | Đối chiếu với tài liệu hợp đồng hiện có trong repository |

## 7. Nguyên tắc thực hiện công việc BA

1. Không tự tạo hoặc suy đoán dữ liệu còn thiếu.
2. Không chuyển nội dung đề xuất thành yêu cầu đã được phê duyệt.
3. Phân biệt rõ kết quả thử nghiệm với kết quả xác minh thực tế.
4. Ghi nhận các vấn đề chưa được giải quyết trong Decision Register.
5. Mỗi yêu cầu cần có nguồn tham chiếu và tiêu chí nghiệm thu.
6. Trạng thái thực thi UAT mặc định là NOT_RUN cho đến khi kiểm thử thực tế.
7. Dữ liệu giả lập sử dụng trong kiểm thử hoặc trình diễn phải được ghi nhãn SYNTHETIC.

## 8. Công việc tiếp theo

- Hoàn thiện sổ đăng ký quyết định (Decision Register).
- Hoàn thiện bảng thuật ngữ nghiệp vụ và từ điển dữ liệu.
- Xây dựng SRS và đặc tả Use Case sau khi đối chiếu các hợp đồng và tài liệu hiện có của dự án.
- Tổng hợp các câu hỏi và rủi ro chưa được giải quyết để gửi các thành viên có trách nhiệm xác nhận.

---

Người phụ trách: TV4 - BA/QA

Trạng thái tài liệu: Bản nháp (Draft)

Nhánh thực hiện: tv4/ba-srs-uat
