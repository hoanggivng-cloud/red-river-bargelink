# ROAD ROUTING BUSINESS RULES – RED RIVER BARGELINK

- **Mã tài liệu:** TV4-07
- **Phiên bản:** 0.1
- **Người soạn:** TV4 – BA/QA
- **Trạng thái:** DRAFT – READY_FOR_REVIEW
- **Phạm vi:** Quy tắc nghiệp vụ kiểm tra và đánh giá tuyến đường bộ phục vụ vận chuyển container.

---

## 1. Mục đích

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

## 2. Phạm vi áp dụng

Các quy tắc trong tài liệu áp dụng cho:
- Tuyến đường bộ phục vụ vận chuyển container.
- Các điểm xuất phát và điểm đến trong phạm vi dữ liệu mạng lưới logistics hiện có.
- Thử nghiệm định tuyến trên 16 tuyến đường được rà soát.
- Việc kiểm tra các thuộc tính hạn chế giao thông trên các cạnh đường.

Tài liệu không khẳng định toàn bộ tuyến đường đã được xác minh phù hợp với xe container ngoài thực tế.

## 3. Thuật ngữ và trạng thái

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

## 4. Cơ sở kết quả thử nghiệm 16 tuyến

### 4.1. Kết quả tổng hợp

| Trạng thái | Số lượng |
|---|---:|
| CHANGED | 2 |
| UNCHANGED | 14 |
| UNROUTABLE | 0 |
| ERROR | 0 |
| VERIFIED | 0 |
| Tổng số tuyến | 16 |

Kết quả cho thấy trong phạm vi thử nghiệm:
- Có 2 tuyến thay đổi so với dữ liệu tham chiếu.
- Có 14 tuyến không thay đổi theo tiêu chí so sánh.
- Không có tuyến UNROUTABLE hoặc ERROR.
- Không có tuyến nào được xác nhận VERIFIED.

Không được diễn giải kết quả này thành việc cả 16 tuyến đều phù hợp với xe container.

### 4.2. Hai tuyến có thay đổi

| Tuyến | Khoảng cách theo kết quả strict | Mức tăng so với tham chiếu |
|---|---:|---:|
| KCN004 → ICD001_GATE | 30.899924 km | 18.290 m |
| KCN005 → ICD001_GATE | 35.839689 km | 25.063 m |

Các khoảng cách trên là kết quả thử nghiệm định tuyến, không phải kết luận xác minh khả năng lưu thông thực tế.

Trạng thái nghiệp vụ của hai tuyến cần tiếp tục là PENDING cho đến khi có bằng chứng xác minh phù hợp.

### 4.3. Kết quả snap

Các điểm có khoảng cách snap lớn hơn 80 m trong báo cáo:

| Điểm | Khoảng cách snap |
|---|---:|
| KCN002 | 85.688 m |
| KCN008 | 98.649 m |
| PORT001_GATE | 85.184 m |

Ngưỡng 80 m là đề xuất kiểm tra trong phạm vi báo cáo, chưa được xem là tiêu chuẩn chính thức đã phê duyệt.

Các điểm trên cần được kiểm tra lại vị trí cổng hoặc điểm kết nối thực tế.

### 4.4. Kết quả kiểm tra thuộc tính đường

Báo cáo ghi nhận 10 directed edges có tổ hợp thuộc tính:

`access=no` và `motor_vehicle=yes`

Không có cạnh nào thuộc nhóm này xuất hiện trong 16 tuyến thử nghiệm được rà soát.

Kết quả này không đủ căn cứ để kết luận mọi tuyến đường có tổ hợp thuộc tính trên đều được phép lưu thông đối với xe container.

## 5. Quy tắc nghiệp vụ định tuyến

### 5.1. BR01 – Sử dụng bộ lọc tuyến nghiêm ngặt

- Kết quả định tuyến strict được sử dụng làm cơ sở sàng lọc trong thử nghiệm.
- Không tự động xem kết quả strict là bằng chứng tuyến phù hợp ngoài thực tế.
- Cần kết hợp kiểm tra vị trí điểm đầu/cuối, thuộc tính hạn chế và điều kiện xe.

**Trạng thái:** PROPOSED – chờ xác nhận chính sách.

### 5.2. BR02 – Xử lý tuyến CHANGED và UNCHANGED

- CHANGED: ghi nhận tuyến có thay đổi so với dữ liệu tham chiếu.
- UNCHANGED: ghi nhận tuyến không thay đổi theo tiêu chí so sánh.
- Cả hai trạng thái đều không tự động chuyển thành VERIFIED.
- Kết quả cần được kiểm tra thêm trước khi sử dụng như tuyến đã xác minh.

**Trạng thái:** SOURCE_BASED.

### 5.3. BR03 – Xử lý tuyến UNROUTABLE

Khi không tìm được tuyến theo điều kiện thử nghiệm:
- Ghi nhận trạng thái UNROUTABLE.
- Thông báo cho người dùng rằng chưa tìm được tuyến phù hợp theo dữ liệu và điều kiện hiện tại.
- Không tự ý tạo khoảng cách hoặc tuyến thay thế không có bằng chứng.
- Cần rà soát dữ liệu điểm đầu, điểm cuối, mạng lưới và điều kiện lọc.

**Trạng thái:** PROPOSED – cần xác nhận cách xử lý trên giao diện.

### 5.4. BR04 – Xử lý thuộc tính access=no

- Không mặc định một cạnh có `access=no` là được phép sử dụng cho xe container.
- Cần kiểm tra các thuộc tính phương tiện cụ thể và chính sách ưu tiên thuộc tính được phê duyệt.
- Tổ hợp `access=no` và `motor_vehicle=yes` không tự động chứng minh xe container được phép đi qua.

**Trạng thái:** PENDING_APPROVAL – liên quan Q4 và P1.

### 5.5. BR05 – Xử lý thuộc tính hạn chế có điều kiện

Các thuộc tính như `hgv:conditional` có thể phụ thuộc vào:
- Thời gian khởi hành.
- Khối lượng toàn bộ phương tiện.
- Điều kiện hạn chế được khai báo.

Nếu thiếu thời gian khởi hành hoặc khối lượng phương tiện:
- Không tự kết luận tuyến được phép lưu thông.
- Ghi nhận trạng thái cần xác minh.
- Không tự tạo giá trị đầu vào để đánh giá điều kiện.

**Trạng thái:** PENDING_APPROVAL – liên quan Q3.

### 5.6. BR06 – Xử lý các thuộc tính liên quan đến khách hàng hoặc giấy phép

Các thuộc tính như destination, customers, permit và delivery thể hiện những điều kiện tiếp cận có phạm vi hoặc đối tượng cụ thể.

Không được mặc định các thuộc tính này tương đương quyền tiếp cận chung cho mọi xe container.

**Trạng thái:** PENDING_APPROVAL – liên quan Q5.

### 5.7. BR07 – Kiểm tra khoảng cách snap

- Khoảng cách snap cần được ghi nhận khi đánh giá chất lượng kết nối điểm đầu/cuối với mạng lưới đường.
- Các điểm có snap lớn cần được đưa vào danh sách kiểm tra.
- Mốc 80 m trong báo cáo chỉ là ngưỡng đề xuất, chưa phải tiêu chuẩn chính thức.
- Cần xác nhận vị trí cổng thực tế trước khi kết luận điểm kết nối phù hợp.

**Trạng thái:** PROPOSED – liên quan Q6.

### 5.8. BR08 – Bảo toàn dữ liệu tuyến tham chiếu

- Cần giữ dữ liệu tuyến tham chiếu ban đầu để phục vụ so sánh.
- Không ghi đè dữ liệu gốc bằng kết quả thử nghiệm.
- Việc khôi phục dữ liệu gốc cần căn cứ vào commit và bằng chứng trong repository.

Báo cáo đề xuất khôi phục bộ 16 JSON ban đầu từ commit `af1c6f0`; `paths.json` chỉ là phương án thay thế có phạm vi hạn chế.

**Trạng thái:** PROPOSED – liên quan Q7.

### 5.9. BR09 – Xử lý thời gian vận chuyển

- Trường `duration_h` đang để trống trong dữ liệu được rà soát.
- Thử nghiệm Dijkstra được thực hiện theo trọng số chiều dài tính bằng mét.
- Không suy ra thời gian vận chuyển từ khoảng cách.
- Chỉ sử dụng thời gian khi có nguồn dữ liệu hoặc phương pháp tính được xác nhận.

**Trạng thái:** SOURCE_BASED.

## 6. Các chính sách kỹ thuật cần phê duyệt

| Mã | Nội dung chính sách | Trạng thái |
|---|---|---|
| P1 | Thứ tự ưu tiên thuộc tính: hgv → motor_vehicle → vehicle → access | PENDING_APPROVAL |
| P2 | Với thuộc tính dạng danh sách, nếu có phần tử bị cấm thì loại cạnh | PENDING_APPROVAL |
| P3 | Dung sai 0.000001 km khi so sánh CHANGED/UNCHANGED | PENDING_APPROVAL |
| P4 | Chỉ sử dụng length (m); duration_h để trống nếu chưa có nguồn | PENDING_APPROVAL |
| P5 | Hồ sơ phương tiện theo tải trọng và chiều cao phải được phê duyệt | PENDING_APPROVAL |
| P6 | Quản lý routes.csv theo phiên bản, có policy_id và giữ dữ liệu tham chiếu | PENDING_APPROVAL |

Các chính sách P1–P6 là nội dung đề xuất cho nhóm kỹ thuật xem xét, không phải chính sách đã được phê duyệt.

## 7. Các quyết định Q1–Q7

| Mã | Nội dung | Định hướng ghi nhận | Trạng thái |
|---|---|---|---|
| Q1 | Sử dụng bộ lọc strict | Sàng lọc tạm thời, không tự động xác minh tuyến | PENDING_APPROVAL |
| Q2 | KCN004/KCN005 đến ICD001_GATE | Giữ trạng thái chờ xác minh; khoảng cách strict chỉ là tham chiếu | PENDING_APPROVAL |
| Q3 | Điều kiện hgv:conditional | Cần thời gian khởi hành và khối lượng toàn bộ phương tiện | PENDING_APPROVAL |
| Q4 | access=no + motor_vehicle=yes | Không tự động cho phép xe container | PENDING_APPROVAL |
| Q5 | destination/customers/permit/delivery | Không mặc định là quyền tiếp cận chung | PENDING_APPROVAL |
| Q6 | Snap lớn hơn 80 m | Đề xuất kiểm tra cổng và điểm kết nối | PENDING_APPROVAL |
| Q7 | Khôi phục dữ liệu tham chiếu | Đề xuất dùng bộ 16 JSON từ commit af1c6f0 | PENDING_APPROVAL |

## 8. Tiêu chí đánh giá trạng thái tuyến

| Trạng thái | Cách hiểu | Cách xử lý |
|---|---|---|
| CHANGED | Tuyến thay đổi | Ghi nhận và kiểm tra |
| UNCHANGED | Tuyến không thay đổi | Ghi nhận, không mặc định VERIFIED |
| UNROUTABLE | Không tìm được tuyến | Thông báo và rà soát |
| ERROR | Có lỗi xử lý | Kiểm tra nguyên nhân |
| PENDING | Chờ xác minh hoặc phê duyệt | Không sử dụng như kết quả đã duyệt |
| VERIFIED | Có bằng chứng xác minh phù hợp | Chỉ sử dụng khi có bằng chứng |

Không sử dụng VERIFIED nếu chưa có bằng chứng xác minh tuyến phù hợp với điều kiện phương tiện và thực tế lưu thông.

## 9. Rủi ro và giới hạn

| Mã | Rủi ro | Ảnh hưởng |
|---|---|---|
| RSK01 | Thiếu thời gian khởi hành | Không đánh giá đầy đủ điều kiện hạn chế theo thời gian |
| RSK02 | Chưa có hồ sơ tải trọng và chiều cao xe | Không xác minh được toàn bộ điều kiện phương tiện |
| RSK03 | Khoảng cách snap lớn | Có thể kết nối sai vị trí cổng hoặc điểm thực tế |
| RSK04 | duration_h trống | Không đánh giá được thời gian vận chuyển |
| RSK05 | Chưa có bằng chứng xác minh thực tế | Không thể chuyển tuyến thành VERIFIED |
| RSK06 | Chính sách P1–P6 chưa phê duyệt | Quy tắc kỹ thuật có thể thay đổi |
| RSK07 | Dữ liệu tham chiếu cần khôi phục/xác nhận | Ảnh hưởng tính nhất quán khi so sánh tuyến |

## 10. Nội dung cần xác nhận

1. Thứ tự ưu tiên chính thức của các thuộc tính hạn chế giao thông.
2. Cách xử lý thuộc tính dạng danh sách.
3. Ngưỡng dung sai khi so sánh khoảng cách.
4. Hồ sơ phương tiện dùng để kiểm tra tuyến container.
5. Cách xử lý điều kiện hgv:conditional khi thiếu thời gian hoặc tải trọng.
6. Việc sử dụng ngưỡng snap 80 m.
7. Bộ dữ liệu tuyến tham chiếu cần được khôi phục và quản lý phiên bản.
8. Tiêu chí và người có thẩm quyền xác nhận tuyến VERIFIED.

Các nội dung này cần được ghi nhận trong `open-questions-and-risks.md`.

## 11. Tài liệu tham chiếu

- `bảng trả lời.docx` – Báo cáo rà soát định tuyến P0.1F và nội dung Q1–Q7, P1–P6.
- `BA.docx` – Phân công nhiệm vụ và yêu cầu bàn giao TV4.
- `docs/ba/source-baseline-and-gaps.md`.
- `docs/ba/decision-register.md`.
- `docs/ba/business-glossary-and-data-dictionary.md`.
- `docs/ba/srs-v0.1.md`.
- `docs/ba/business-workflows.md`.
- Repository Red River BargeLink.

## 12. Kết luận

Tài liệu xác định các quy tắc nghiệp vụ và các điểm cần kiểm soát khi đánh giá tuyến đường bộ trong Red River BargeLink.

Kết quả thử nghiệm 16 tuyến chỉ phản ánh kết quả xử lý trên dữ liệu và điều kiện thử nghiệm. Chưa có tuyến nào được xác nhận VERIFIED.

Tài liệu đang ở trạng thái DRAFT – READY_FOR_REVIEW. Các đề xuất Q1–Q7 và P1–P6 cần được người có thẩm quyền xem xét trước khi trở thành quy tắc chính thức.
