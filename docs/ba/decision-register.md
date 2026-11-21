
# SỔ ĐĂNG KÝ QUYẾT ĐỊNH (DECISION REGISTER)

## 1. Mục đích tài liệu

Tài liệu này ghi nhận các vấn đề cần quyết định liên quan đến nghiệp vụ và kỹ thuật định tuyến của dự án Red River BargeLink.

Mục tiêu:
- Tổng hợp đầy đủ các câu hỏi Q1-Q7 và chính sách P1-P6.
- Ghi nhận đề xuất, lý do, dữ liệu và chức năng bị ảnh hưởng.
- Xác định người chịu trách nhiệm và người có thẩm quyền phê duyệt.
- Theo dõi trạng thái quyết định và các công việc cần thực hiện sau khi được phê duyệt.

Lưu ý: Việc ghi nhận đề xuất không đồng nghĩa với việc quyết định đã được phê duyệt hoặc triển khai.

## 2. Quy ước trạng thái

| Trạng thái | Ý nghĩa |
|---|---|
| PROPOSED | Đề xuất đang được ghi nhận |
| PENDING_APPROVAL | Đang chờ người có thẩm quyền phê duyệt |
| APPROVED | Đã được phê duyệt và có bằng chứng xác nhận |
| REJECTED | Đề xuất đã bị từ chối |
| NOT_PROVIDED | Chưa có đủ thông tin để xác định |

Hiện tại, các quyết định Q1-Q7 và P1-P6 đều chưa có bằng chứng phê duyệt chính thức trong bộ tài liệu được rà soát.

## 3. Các quyết định Q1-Q7 – Đề xuất của TV4

### Q1 – Chính sách lọc tuyến Strict

- **Vấn đề:** Có chấp nhận kịch bản Strict (loại các cạnh có access/motor_vehicle/hgv = no/private) làm chính sách mặc định cho tuyến xe container không?
- **Đề xuất:** Chấp nhận Strict làm chính sách lọc mặc định tạm thời để sàng lọc các cạnh có thẻ hạn chế. Chỉ đánh dấu VERIFIED khi có bằng chứng xác minh bổ sung.
- **Lý do:** Tìm được tuyến bằng thuật toán không đồng nghĩa với việc tuyến đó đã được xác minh phù hợp cho xe container.
- **Dữ liệu bị ảnh hưởng:** Dữ liệu mạng đường, thẻ hạn chế giao thông và kết quả định tuyến.
- **Chức năng bị ảnh hưởng:** F5 – Lập kế hoạch tuần; F6 – Hiển thị phương án phân bổ; F7 – So sánh phương án.
- **Người đề xuất:** TV4.
- **Người phê duyệt:** TV1.
- **Trạng thái:** PENDING_APPROVAL.
- **Nguồn:** Bảng trả lời rà soát định tuyến, mục 10.1, Q1.

### Q2 – Xử lý hai tuyến KCN004/KCN005 đến ICD001_GATE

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

### Q3 – Xử lý điều kiện hgv:conditional

- **Vấn đề:** Xử lý điều kiện hạn chế hgv:conditional theo khung giờ và ngưỡng weight >= 15 như thế nào?
- **Đề xuất:** Đánh giá điều kiện theo giờ khởi hành và tải trọng của xe. Nếu thiếu dữ liệu đầu vào thì giữ trạng thái cần xác minh (PENDING).
- **Lý do:** Điều kiện hạn chế có thể chỉ áp dụng trong một số khung giờ hoặc khi xe vượt ngưỡng tải trọng. Không nên tự động bỏ qua hoặc đóng toàn bộ các cạnh trong mọi trường hợp.
- **Dữ liệu bị ảnh hưởng:** Giờ khởi hành, tải trọng phương tiện và thẻ hgv:conditional.
- **Chức năng bị ảnh hưởng:** F2 – Nhập lô hàng; F5 – Lập kế hoạch tuần; F6 – Cảnh báo rủi ro tuyến.
- **Người đề xuất:** TV4.
- **Người phê duyệt:** TV1.
- **Trạng thái:** PENDING_APPROVAL.
- **Nguồn:** Bảng trả lời rà soát định tuyến, mục 10.1, Q3.

### Q4 – Ngoại lệ access=no + motor_vehicle=yes

- **Vấn đề:** Có chấp nhận ngoại lệ access=no + motor_vehicle=yes (10 cạnh) là được phép cho xe container lưu thông không?
- **Đề xuất:** Không tự động xem ngoại lệ này là được phép cho xe container. Cần xác minh điều kiện lưu thông và loại phương tiện phù hợp.
- **Lý do:** Quyền lưu thông của phương tiện nói chung không đủ để kết luận xe container được phép đi qua.
- **Dữ liệu bị ảnh hưởng:** Các thẻ access và motor_vehicle trên mạng đường.
- **Chức năng bị ảnh hưởng:** F5 – Lập kế hoạch tuần; F6 – Cảnh báo rủi ro tuyến; bộ lọc định tuyến.
- **Người đề xuất:** TV4.
- **Người phê duyệt:** TV1.
- **Trạng thái:** PENDING_APPROVAL.
- **Nguồn:** Bảng trả lời rà soát định tuyến, mục 10.1, Q4.

### Q5 – Xử lý các thẻ destination/customers/permit/delivery

- **Vấn đề:** Các giá trị destination, customers, permit và delivery có được xem là cho phép xe container đi đến điểm đích hay không?
- **Đề xuất:** Chỉ chấp nhận khi mục đích chuyến đi và điều kiện tiếp cận phù hợp. Nếu chưa đủ thông tin thì giữ trạng thái PENDING.
- **Lý do:** Các thẻ này có thể thể hiện điều kiện tiếp cận theo điểm đến hoặc mục đích cụ thể, không mặc nhiên là quyền lưu thông chung.
- **Dữ liệu bị ảnh hưởng:** Thẻ destination, customers, permit và delivery của mạng đường.
- **Chức năng bị ảnh hưởng:** F5 – Lập kế hoạch tuần; F6 – Hiển thị tuyến và cảnh báo.
- **Người đề xuất:** TV4.
- **Người phê duyệt:** TV1.
- **Trạng thái:** PENDING_APPROVAL.
- **Nguồn:** Bảng trả lời rà soát định tuyến, mục 10.1, Q5.

### Q6 – Xác minh các điểm snap lớn hơn 80 m

- **Vấn đề:** Có cần xác minh cổng thực tế hoặc đường kết nối đối với các điểm snap lớn hơn 80 m trước khi sử dụng khoảng cách định tuyến không?
- **Đề xuất:** Ưu tiên xác minh ba điểm KCN002, KCN008 và PORT001_GATE. Ngưỡng 80 m là ngưỡng ưu tiên đề xuất, chưa phải tiêu chuẩn được phê duyệt.
- **Lý do:** Điểm snap cách xa vị trí dự kiến có thể khiến kết quả định tuyến không phản ánh chính xác vị trí cổng hoặc đường kết nối thực tế.
- **Dữ liệu bị ảnh hưởng:** Tọa độ điểm đầu/cuối, khoảng cách snap và dữ liệu tuyến.
- **Chức năng bị ảnh hưởng:** F5 – Lập kế hoạch tuần; F6 – Hiển thị tuyến và cảnh báo rủi ro.
- **Người đề xuất:** TV4.
- **Người phê duyệt:** TV1.
- **Trạng thái:** PENDING_APPROVAL.
- **Nguồn:** Bảng trả lời rà soát định tuyến, mục 10.1, Q6.

### Q7 – Khôi phục bằng chứng JSON của 16 tuyến

- **Vấn đề:** Khi thiếu 16 tệp JSON bằng chứng tuyến, nên khôi phục từ commit af1c6f0 hay sử dụng paths.json của thử nghiệm làm bằng chứng thay thế?
- **Đề xuất:** Ưu tiên khôi phục 16 tệp JSON gốc từ commit af1c6f0. Nếu không thể khôi phục, ghi nhận paths.json là bằng chứng thay thế có giới hạn.
- **Lý do:** Cần duy trì khả năng truy xuất và đối chiếu kết quả thử nghiệm với dữ liệu gốc.
- **Dữ liệu bị ảnh hưởng:** JSON bằng chứng tuyến, paths.json và dữ liệu baseline.
- **Chức năng bị ảnh hưởng:** F5 – Lập kế hoạch tuần; F7 – So sánh phương án; hoạt động kiểm thử và truy vết.
- **Người đề xuất:** TV4.
- **Người phê duyệt:** TV1.
- **Trạng thái:** PENDING_APPROVAL.
- **Nguồn:** Bảng trả lời rà soát định tuyến, mục 10.1, Q7.

## 4. Các chính sách P1-P6 – Chờ TV1 quyết định

### P1 – Thứ tự ưu tiên các thẻ xác định quyền lưu thông

- **Vấn đề:** Xác định thứ tự ưu tiên khi có nhiều thẻ giao thông cùng tồn tại.
- **Nội dung đề xuất:** hgv → motor_vehicle → vehicle → access.
- **Lý do:** Cần có quy tắc thống nhất để xác định quyền lưu thông khi xử lý nhiều thẻ.
- **Dữ liệu bị ảnh hưởng:** Các thẻ hgv, motor_vehicle, vehicle và access.
- **Chức năng bị ảnh hưởng:** Bộ lọc và thuật toán định tuyến; F5, F6.
- **Người chịu trách nhiệm quyết định:** TV1.
- **Yêu cầu phê duyệt:** Có.
- **Trạng thái:** PENDING_APPROVAL.
- **Nguồn:** Báo cáo rà soát định tuyến, mục 11, P1.

### P2 – Xử lý thẻ có giá trị dạng danh sách

- **Vấn đề:** Cách xử lý thẻ giao thông có nhiều giá trị sau khi simplify.
- **Nội dung đề xuất:** Nếu có ít nhất một phần tử bị cấm thì loại toàn bộ cạnh.
- **Lý do:** Đây là cách xử lý thận trọng, tuy nhiên có khả năng loại bỏ nhiều cạnh hơn mức cần thiết.
- **Dữ liệu bị ảnh hưởng:** Các thẻ giao thông dạng danh sách.
- **Chức năng bị ảnh hưởng:** Bộ lọc mạng đường và định tuyến; F5, F6.
- **Người chịu trách nhiệm quyết định:** TV1.
- **Yêu cầu phê duyệt:** Có.
- **Trạng thái:** PENDING_APPROVAL.
- **Nguồn:** Báo cáo rà soát định tuyến, mục 11, P2.

### P3 – Dung sai phân loại kết quả định tuyến

- **Vấn đề:** Xác định dung sai khi phân loại CHANGED và UNCHANGED.
- **Nội dung đề xuất:** Sử dụng dung sai 0.000001 km.
- **Lý do:** Hỗ trợ phân loại kết quả và kiểm tra khả năng tái lập baseline.
- **Dữ liệu bị ảnh hưởng:** Khoảng cách tuyến và kết quả so sánh.
- **Chức năng bị ảnh hưởng:** F7 – So sánh phương án; kiểm thử định tuyến.
- **Người chịu trách nhiệm quyết định:** TV1.
- **Yêu cầu phê duyệt:** Có.
- **Trạng thái:** PENDING_APPROVAL.
- **Nguồn:** Báo cáo rà soát định tuyến, mục 11, P3.

### P4 – Trọng số Dijkstra và thời gian vận chuyển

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

### P5 – Thông số phương tiện giả định

- **Vấn đề:** Xác định thông số phương tiện sử dụng để đánh giá maxweight, maxheight và hgv:conditional weight>=15.
- **Nội dung cần quyết định:** Tổng trọng lượng và chiều cao của xe đầu kéo kết hợp container 20ft/40ft.
- **Lý do:** Cần có hồ sơ phương tiện được xác nhận để đánh giá các giới hạn giao thông.
- **Dữ liệu bị ảnh hưởng:** Tổng trọng lượng, chiều cao phương tiện, loại container và các thẻ hạn chế.
- **Chức năng bị ảnh hưởng:** F2 – Nhập lô hàng; F5 – Lập kế hoạch tuần; F6 – Cảnh báo rủi ro.
- **Người chịu trách nhiệm quyết định:** TV1.
- **Yêu cầu phê duyệt:** Có.
- **Trạng thái:** PENDING_APPROVAL.
- **Nguồn:** Báo cáo rà soát định tuyến, mục 11, P5.

### P6 – Quản lý phiên bản dữ liệu routes.csv

- **Vấn đề:** Cách cập nhật kết quả thử nghiệm vào dữ liệu chính thức.
- **Nội dung đề xuất:** Tạo phiên bản routes.csv mới có trường policy_id và giữ lại baseline để so sánh; không ghi đè dữ liệu gốc.
- **Lý do:** Bảo đảm khả năng truy vết, đối chiếu và khôi phục dữ liệu.
- **Dữ liệu bị ảnh hưởng:** routes.csv, baseline và policy_id.
- **Chức năng bị ảnh hưởng:** F5 – Lập kế hoạch tuần; F7 – So sánh phương án; quản lý dữ liệu.
- **Người chịu trách nhiệm quyết định:** TV1.
- **Yêu cầu phê duyệt:** Có.
- **Trạng thái:** PENDING_APPROVAL.
- **Nguồn:** Báo cáo rà soát định tuyến, mục 11, P6.

## 5. Tổng hợp trạng thái quyết định

| Nhóm | Số lượng | Người chịu trách nhiệm | Trạng thái hiện tại |
|---|---:|---|---|
| Q1-Q7 | 7 | TV4 đề xuất, TV1 phê duyệt | PENDING_APPROVAL |
| P1-P6 | 6 | TV1 quyết định | PENDING_APPROVAL |
| Tổng cộng | 13 | TV4/TV1 | Chưa có quyết định được xác nhận |

Không ghi nhận trạng thái APPROVED khi chưa có bằng chứng phê duyệt.

## 6. Điều kiện thực hiện sau khi có quyết định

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

## 7. Liên kết với danh sách câu hỏi và rủi ro

Các nội dung chưa được phê duyệt cần tiếp tục được theo dõi trong tài liệu:

`docs/ba/open-questions-and-risks.md`

Các vấn đề cần đặc biệt lưu ý:
- Không đánh dấu tuyến đường VERIFIED khi chưa có bằng chứng xác minh.
- Không sử dụng duration_h khi dữ liệu vẫn đang để trống.
- Không tự suy đoán tải trọng hoặc chiều cao phương tiện.
- Không ghi đè baseline khi chưa có chính sách quản lý phiên bản được phê duyệt.
- Không tự chuyển các đề xuất Q1-Q7 hoặc P1-P6 thành quyết định chính thức.

## 8. Nguồn tham chiếu

1. BA.docx – Phân công nhiệm vụ và yêu cầu bàn giao TV4.
2. Bảng trả lời rà soát định tuyến – Các đề xuất Q1-Q7 và chính sách P1-P6.
3. Red_River_BargeLink_Bao_cao_ban_giao_TV4.docx – Bối cảnh và kết quả bàn giao trước đó.
4. TV4_Road_Routing_Review.docx – Báo cáo rà soát kỹ thuật định tuyến.

---

Người phụ trách tài liệu: TV4 - BA/QA

Trạng thái: DRAFT - Chờ rà soát

Nhánh thực hiện: tv4/ba-srs-uat
