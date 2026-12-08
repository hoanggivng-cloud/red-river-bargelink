
# OPEN QUESTIONS & RISKS – RED RIVER BARGELINK

- Mã tài liệu: TV4-11
- Phiên bản: 0.1
- Người soạn: TV4 – BA/QA
- Trạng thái: DRAFT – READY_FOR_REVIEW
- Phạm vi: Các vấn đề còn chờ xác nhận và rủi ro của dự án Red River BargeLink.

---

## 1. Mục đích

Tài liệu tổng hợp các câu hỏi chưa được xác nhận, các quyết định còn chờ phê duyệt và những rủi ro có thể ảnh hưởng đến quá trình phân tích, phát triển và kiểm thử hệ thống.

Tài liệu giúp nhóm:
- Nhận diện các vấn đề chưa rõ ràng.
- Xác định người hoặc vai trò cần xác nhận.
- Theo dõi trạng thái xử lý từng vấn đề.
- Tránh tự ý đưa ra quyết định khi chưa có bằng chứng hoặc phê duyệt.

## 2. Open Questions – Các vấn đề cần xác nhận

| ID | Vấn đề cần xác nhận | Nội dung hiện tại | Người cần xác nhận | Trạng thái |
|---|---|---|---|---|
| OQ01 | Q1 – Chính sách lọc đường | Strict filter mới là phương án sàng lọc tạm thời, chưa phải tiêu chuẩn xác minh tuyến. | TV1 | PENDING_APPROVAL |
| OQ02 | Q2 – Tuyến KCN004/KCN005 đến ICD Quế Võ | Hai tuyến có thay đổi khoảng cách trong thử nghiệm; cần xác nhận khả năng sử dụng thực tế. | TV1 | PENDING_APPROVAL |
| OQ03 | Q3 – Điều kiện hgv:conditional | Cần thời gian khởi hành và trọng lượng xe để đánh giá điều kiện hạn chế. | TV1 | PENDING_APPROVAL |
| OQ04 | Q4 – access=no và motor_vehicle=yes | Chưa thể mặc định tuyến đường được phép cho xe container. | TV1 | PENDING_APPROVAL |
| OQ05 | Q5 – Điều kiện tiếp cận có giới hạn | Cần xác nhận cách xử lý các tag liên quan đến khách hàng, giấy phép và giao hàng. | TV1 | PENDING_APPROVAL |
| OQ06 | Q6 – Ngưỡng snapping 80m | Ngưỡng 80m hiện là đề xuất để yêu cầu kiểm tra cổng ra/vào, chưa phải tiêu chuẩn được duyệt. | TV1 | PENDING_APPROVAL |
| OQ07 | Q7 – Dữ liệu tuyến ban đầu | Cần xác nhận việc khôi phục bộ dữ liệu JSON gốc từ commit af1c6f0. | TV1 | PENDING_APPROVAL |
| OQ08 | Thời gian di chuyển | Trường duration_h hiện chưa có dữ liệu; chưa thể xác nhận thời gian vận chuyển. | TV1 | NOT_PROVIDED |
| OQ09 | Thông số phương tiện | Cần xác nhận hồ sơ xe container về tải trọng và chiều cao trước khi áp dụng kiểm tra hạn chế. | TV1 | PENDING_APPROVAL |
| OQ10 | Quy tắc nghiệp vụ F4/F5 | Cần đối chiếu công thức hòa vốn và các quy tắc lập kế hoạch R1–R7 với tài liệu nguồn được phê duyệt. | TV1/nhóm dự án | PENDING_APPROVAL |

## 3. Risks – Danh sách rủi ro

| ID | Rủi ro | Ảnh hưởng | Mức độ | Biện pháp xử lý |
|---|---|---|---|---|
| R01 | Dữ liệu bản đồ có thể thiếu hoặc không chính xác. | Kết quả tìm tuyến không phản ánh đúng thực tế. | HIGH | Kiểm tra dữ liệu và xác minh các tuyến quan trọng. |
| R02 | Điều kiện hạn chế xe chưa được xác nhận đầy đủ. | Hệ thống có thể đề xuất tuyến không phù hợp với xe container. | HIGH | Giữ trạng thái PENDING_APPROVAL đối với quy tắc chưa được duyệt. |
| R03 | Thiếu dữ liệu thời gian di chuyển. | Không thể đánh giá chính xác thời gian vận chuyển. | HIGH | Không tự suy diễn duration_h từ khoảng cách. |
| R04 | Các quyết định Q1–Q7 và P1–P6 chưa được phê duyệt. | Quy tắc nghiệp vụ có thể thay đổi trong quá trình phát triển. | HIGH | Theo dõi Decision Register và yêu cầu xác nhận trước khi triển khai. |
| R05 | Chưa có bằng chứng xác nhận các tuyến phù hợp thực tế. | Có thể nhầm kết quả thử nghiệm với tuyến đã được xác minh. | HIGH | Không đánh dấu tuyến VERIFIED khi chưa có bằng chứng. |
| R06 | Dữ liệu kiểm thử không phản ánh dữ liệu vận hành thực tế. | Kết quả UAT có thể không đại diện cho hoạt động thực tế. | MEDIUM | Gắn nhãn SYNTHETIC cho dữ liệu giả lập. |
| R07 | Chức năng chưa hoàn thiện hoặc chưa có bằng chứng triển khai. | Có thể đánh giá sai mức độ hoàn thành của hệ thống. | HIGH | Chỉ xác nhận triển khai khi có bằng chứng từ repository hoặc kết quả kiểm thử. |

## 4. Nguyên tắc quản lý vấn đề và rủi ro

1. Không tự ý phê duyệt các quyết định thuộc thẩm quyền của thành viên khác.
2. Các nội dung chưa được xác nhận phải giữ trạng thái PENDING_APPROVAL hoặc NOT_PROVIDED.
3. Không đánh dấu tuyến đường VERIFIED nếu chưa có bằng chứng xác minh.
4. Không sử dụng dữ liệu SYNTHETIC để khẳng định kết quả vận hành thực tế.
5. Mọi thay đổi quan trọng cần được cập nhật trong Decision Register và các tài liệu liên quan.

## 5. Trạng thái tài liệu

Tài liệu này là bản tổng hợp ban đầu của TV4, phục vụ việc rà soát và xác nhận trong nhóm dự án.

Các câu hỏi và rủi ro sẽ được cập nhật khi có phản hồi hoặc bằng chứng mới.

**Trạng thái chung: DRAFT – READY_FOR_REVIEW**
