# TỪ ĐIỂN NGHIỆP VỤ VÀ TỪ ĐIỂN DỮ LIỆU
**Dự án:** Red River BargeLink  
**Mã tài liệu:** TV4-03  
**Phiên bản:** 0.1  
**Trạng thái:** DRAFT – READY_FOR_REVIEW  
**Người soạn:** TV4 – BA/QA  
**Phạm vi:** Từ điển nghiệp vụ và dữ liệu ở mức khái niệm

## 1. Mục đích tài liệu

Tài liệu này thống nhất cách hiểu các thuật ngữ nghiệp vụ, khái niệm dữ liệu, trường thông tin và trạng thái được sử dụng trong dự án Red River BargeLink.

Mục tiêu:
- Giúp các thành viên BA, Backend, Frontend, tối ưu và QA sử dụng thống nhất thuật ngữ.
- Mô tả ý nghĩa nghiệp vụ của các nhóm dữ liệu chính.
- Ghi nhận đơn vị đo, quy ước dữ liệu và các quy tắc kiểm tra ở mức nghiệp vụ.
- Phân biệt thông tin có nguồn với nội dung đề xuất hoặc đang chờ xác nhận.

## 2. Phạm vi và giới hạn sử dụng

Tài liệu mô tả dữ liệu ở mức khái niệm phục vụ phân tích nghiệp vụ và đặc tả SRS.

Tài liệu này **không phải**:
- Thiết kế cơ sở dữ liệu PostgreSQL.
- Đặc tả API request/response.
- Quy định tên trường chính thức trong mã nguồn.
- Quyết định phê duyệt các chính sách định tuyến Q1–Q7 hoặc P1–P6.

Tên trường minh họa trong tài liệu chỉ dùng để trao đổi nghiệp vụ. Việc sử dụng làm tên cột database hoặc field API phải được đối chiếu với contract hiện hành và người phụ trách kỹ thuật.

## 3. Quy ước nguồn và trạng thái thông tin

| Nhãn | Ý nghĩa |
|---|---|
| SOURCE_BASED | Có căn cứ trong tài liệu nguồn hoặc repository hiện hành |
| PROPOSED | Đề xuất ở mức phân tích nghiệp vụ, chưa phải quy định chính thức |
| PENDING_APPROVAL | Nội dung cần người có thẩm quyền xác nhận |
| NOT_PROVIDED | Chưa có dữ liệu hoặc bằng chứng trong bộ nguồn được cung cấp |
| CONFLICT | Có thông tin chưa thống nhất giữa các nguồn, cần đối chiếu |

Một nội dung có thể đồng thời mang nhãn PROPOSED và PENDING_APPROVAL.

Không sử dụng nhãn APPROVED nếu chưa có bằng chứng phê duyệt.

## 4. Nguyên tắc mô tả dữ liệu

Mỗi khái niệm hoặc trường dữ liệu cần thể hiện:
- Tên nghiệp vụ hoặc tên trường minh họa.
- Ý nghĩa và mục đích sử dụng.
- Nhóm dữ liệu.
- Đơn vị hoặc kiểu dữ liệu ở mức khái niệm nếu xác định được.
- Ràng buộc hoặc quy tắc kiểm tra.
- Ví dụ minh họa nếu có căn cứ.
- Nguồn và trạng thái thông tin.

Nếu chưa có đủ căn cứ để xác định kiểu dữ liệu, giá trị hợp lệ hoặc quy tắc kiểm tra, tài liệu ghi rõ NOT_PROVIDED hoặc PROPOSED thay vì tự đặt quy định.
## 5. Danh mục thuật ngữ nghiệp vụ (Business Glossary)

Bảng dưới đây giải thích các thuật ngữ nghiệp vụ được sử dụng trong phạm vi Red River BargeLink. Những nội dung chưa có định nghĩa chính thức trong nguồn dự án được đánh dấu để tiếp tục xác nhận.

| STT | Thuật ngữ | Giải thích nghiệp vụ | Trạng thái |
|---|---|---|---|
| 1 | Red River BargeLink | Dự án hỗ trợ lập kế hoạch phân bổ container hàng xuất giữa phương án vận tải đường bộ và đường thủy trên hành lang Bắc Ninh – Hải Phòng | SOURCE_BASED |
| 2 | Forwarder Coordinator | Điều phối viên forwarder, người nhập và quản lý thông tin lô hàng, theo dõi và lập kế hoạch phân bổ | SOURCE_BASED |
| 3 | ICD (Inland Container Depot) | Cảng cạn/điểm gom và xử lý container nội địa, có thể là điểm giao nhận trong hành trình vận tải | SOURCE_BASED |
| 4 | Barge | Sà lan vận chuyển container bằng đường thủy | SOURCE_BASED |
| 5 | Container | Đơn vị chứa hàng tiêu chuẩn được vận chuyển giữa các điểm trong mạng lưới logistics | SOURCE_BASED |
| 6 | Container 20 ft | Container có chiều dài danh nghĩa 20 feet; được quy đổi thành 1 TEU trong cách tính sức chứa thông dụng của dự án | SOURCE_BASED |
| 7 | Container 40 ft | Container có chiều dài danh nghĩa 40 feet; được quy đổi thành 2 TEU trong cách tính sức chứa thông dụng của dự án | SOURCE_BASED |
| 8 | TEU (Twenty-foot Equivalent Unit) | Đơn vị quy đổi sức chứa container tương đương container 20 feet | SOURCE_BASED |
| 9 | EIR (Equipment Interchange Receipt) | Phiếu giao nhận thiết bị/container, dùng làm chứng từ ghi nhận thông tin giao nhận container | SOURCE_BASED |
| 10 | OCR (Optical Character Recognition) | Công nghệ nhận dạng ký tự từ hình ảnh hoặc tài liệu để hỗ trợ trích xuất thông tin EIR | SOURCE_BASED |
| 11 | KCN | Khu công nghiệp; trong dự án có thể là điểm phát sinh hoặc tập kết container | SOURCE_BASED |
| 12 | Cảng đích | Cảng nhận container ở đầu cuối của hành trình vận tải | SOURCE_BASED |
| 13 | Lô hàng (Shipment/Lot) | Nhóm thông tin hàng hóa/container được điều phối trong một kế hoạch vận tải | PROPOSED |
| 14 | Tuyến đường (Route) | Lộ trình kết nối điểm đi và điểm đến thông qua một tập hợp đoạn đường | SOURCE_BASED |
| 15 | Phương án phân bổ | Kết quả phân chia lô hàng giữa các phương thức hoặc tuyến vận tải được hệ thống hỗ trợ lập kế hoạch | SOURCE_BASED |
| 16 | Baseline | Phương án hoặc bộ dữ liệu cơ sở dùng làm mốc tham chiếu khi so sánh kết quả | SOURCE_BASED |
| 17 | What-if | Phân tích tình huống giả định bằng cách thay đổi một hoặc nhiều điều kiện đầu vào để xem ảnh hưởng đến phương án | SOURCE_BASED |
| 18 | Cut-off time | Thời điểm giới hạn tiếp nhận hàng/chứng từ theo quy định của đơn vị khai thác; giá trị áp dụng cụ thể cần xác nhận | NOT_PROVIDED |
| 19 | CO₂e | Lượng phát thải khí nhà kính quy đổi về CO₂ tương đương | SOURCE_BASED |
| 20 | Break-even | Điểm hòa vốn dùng để so sánh hiệu quả chi phí giữa các phương án vận tải | SOURCE_BASED |

**Lưu ý:** Các thuật ngữ được ghi SOURCE_BASED cần được đối chiếu với tài liệu nguồn và repository khi đưa vào đặc tả chính thức. Những định nghĩa mang tính diễn giải hoặc chưa có quy định chi tiết không được xem là quyết định kỹ thuật đã phê duyệt.
## 6. Từ điển dữ liệu nghiệp vụ (Business Data Dictionary)

Phần này mô tả các nhóm dữ liệu chính ở mức nghiệp vụ. Tên trường dưới đây là tên minh họa để thống nhất trao đổi; chưa mặc nhiên là tên cột database hoặc field API chính thức.

### 6.1. Nhóm dữ liệu lô hàng (Shipment)

| Trường dữ liệu minh họa | Ý nghĩa nghiệp vụ | Đơn vị/kiểu khái niệm | Quy tắc hoặc ghi chú | Trạng thái |
|---|---|---|---|---|
| shipment_id | Mã định danh lô hàng | Mã | Cần có định danh để phân biệt lô hàng | PROPOSED |
| origin | Điểm đi hoặc nơi phát sinh container | Mã điểm/tên điểm | Đối chiếu danh mục điểm | SOURCE_BASED |
| destination | Điểm đến của lô hàng | Mã điểm/tên điểm | Đối chiếu danh mục điểm | SOURCE_BASED |
| container_type | Loại container | 20 ft/40 ft | Chỉ sử dụng loại có trong phạm vi dữ liệu được hỗ trợ | SOURCE_BASED |
| quantity | Số lượng container | Container | Giá trị phải là số nguyên dương; quy tắc chính thức cần đối chiếu | PROPOSED |
| teu | Sức chứa quy đổi | TEU | 20 ft = 1 TEU; 40 ft = 2 TEU | SOURCE_BASED |
| shipment_week | Tuần lập kế hoạch | Tuần/kỳ | Quy ước tuần cụ thể cần đối chiếu nguồn | NOT_PROVIDED |

### 6.2. Nhóm dữ liệu điểm và mạng lưới logistics (Logistics Nodes)

| Trường dữ liệu minh họa | Ý nghĩa nghiệp vụ | Đơn vị/kiểu khái niệm | Quy tắc hoặc ghi chú | Trạng thái |
|---|---|---|---|---|
| node_id | Mã định danh điểm trong mạng lưới | Mã | Cần duy nhất trong phạm vi danh mục | PROPOSED |
| node_name | Tên điểm logistics | Văn bản | Sử dụng tên thống nhất trong danh mục | SOURCE_BASED |
| node_type | Loại điểm | KCN/ICD/Cảng/cổng | Giá trị cụ thể theo danh mục dự án | SOURCE_BASED |
| latitude | Vĩ độ vị trí điểm | Độ | Phải đối chiếu dữ liệu tọa độ nguồn | SOURCE_BASED |
| longitude | Kinh độ vị trí điểm | Độ | Phải đối chiếu dữ liệu tọa độ nguồn | SOURCE_BASED |
| gate_location | Vị trí cổng ra/vào | Tọa độ/điểm | Cần xác minh nếu vị trí snap cách xa cổng thực tế | PROPOSED |

### 6.3. Nhóm dữ liệu tuyến đường (Road Route)

| Trường dữ liệu minh họa | Ý nghĩa nghiệp vụ | Đơn vị/kiểu khái niệm | Quy tắc hoặc ghi chú | Trạng thái |
|---|---|---|---|---|
| route_id | Mã tuyến đường | Mã | Đối chiếu bộ dữ liệu tuyến | PROPOSED |
| origin_node | Điểm đầu tuyến | Mã điểm | Phải tồn tại trong danh mục điểm | SOURCE_BASED |
| destination_node | Điểm cuối tuyến | Mã điểm | Phải tồn tại trong danh mục điểm | SOURCE_BASED |
| length | Chiều dài tuyến | Mét (m) | Thử nghiệm định tuyến hiện sử dụng length (m) | SOURCE_BASED |
| duration_h | Thời gian di chuyển | Giờ (h) | Dữ liệu hiện đang để trống; không tự suy ra từ khoảng cách | SOURCE_BASED |
| access | Thông tin hạn chế tiếp cận đường | Giá trị thẻ đường | Cần đánh giá cùng các thẻ phương tiện liên quan | SOURCE_BASED |
| motor_vehicle | Thông tin quyền lưu thông phương tiện cơ giới | Giá trị thẻ đường | Không tự kết luận xe container được phép đi chỉ từ một thẻ | SOURCE_BASED |
| hgv | Thông tin hạn chế xe tải nặng | Giá trị thẻ đường | Điều kiện cụ thể cần theo chính sách được phê duyệt | SOURCE_BASED |

### 6.4. Nhóm dữ liệu chi phí và biểu phí (Cost/Tariff)

| Trường dữ liệu minh họa | Ý nghĩa nghiệp vụ | Đơn vị/kiểu khái niệm | Quy tắc hoặc ghi chú | Trạng thái |
|---|---|---|---|---|
| cost_id | Mã định danh khoản chi phí | Mã | Tên trường minh họa | PROPOSED |
| transport_mode | Phương thức vận tải | Đường bộ/Đường thủy | Đối chiếu danh mục phương thức | SOURCE_BASED |
| cost_amount | Giá trị chi phí | Tiền tệ | Loại tiền tệ và cách tính cần đối chiếu nguồn | NOT_PROVIDED |
| cost_unit | Đơn vị tính chi phí | Theo chuyến/TEU/container | Chưa xác nhận đơn vị áp dụng cho từng khoản | NOT_PROVIDED |
| effective_period | Thời gian hiệu lực biểu phí | Khoảng thời gian | Quy tắc hiệu lực cần xác nhận | NOT_PROVIDED |

### 6.5. Nhóm dữ liệu chuyến sà lan (Barge Trip)

| Trường dữ liệu minh họa | Ý nghĩa nghiệp vụ | Đơn vị/kiểu khái niệm | Quy tắc hoặc ghi chú | Trạng thái |
|---|---|---|---|---|
| trip_id | Mã định danh chuyến sà lan | Mã | Tên trường minh họa | PROPOSED |
| trip_schedule | Lịch chuyến | Ngày/giờ | Cần dữ liệu lịch khai thác thực tế | NOT_PROVIDED |
| capacity | Sức chứa chuyến | TEU/container | Cần xác nhận sức chứa theo từng loại phương tiện | NOT_PROVIDED |
| allocated_teu | Sức chứa đã phân bổ | TEU | Không vượt quá sức chứa được xác nhận | PROPOSED |
| barge_cost | Chi phí chuyến sà lan | Tiền tệ | Cách phân bổ chi phí cần theo quyết định nghiệp vụ | NOT_PROVIDED |

### 6.6. Nhóm dữ liệu kế hoạch phân bổ (Allocation Plan)

| Trường dữ liệu minh họa | Ý nghĩa nghiệp vụ | Đơn vị/kiểu khái niệm | Quy tắc hoặc ghi chú | Trạng thái |
|---|---|---|---|---|
| plan_id | Mã định danh kế hoạch | Mã | Tên trường minh họa | PROPOSED |
| planning_period | Kỳ lập kế hoạch | Tuần/kỳ | Theo phạm vi kế hoạch tuần của dự án | SOURCE_BASED |
| shipment_reference | Lô hàng được đưa vào kế hoạch | Mã lô hàng | Phải tham chiếu lô hàng hợp lệ | PROPOSED |
| assigned_mode | Phương thức được phân bổ | Đường bộ/Đường thủy | Theo phương án được hệ thống lập ra | SOURCE_BASED |
| assigned_route | Tuyến được phân bổ | Mã tuyến | Không xem tuyến là VERIFIED khi chưa có bằng chứng xác minh | SOURCE_BASED |
| plan_status | Trạng thái kế hoạch | Trạng thái | Danh mục trạng thái chính thức cần đối chiếu | PROPOSED |

### 6.7. Nhóm dữ liệu chứng từ EIR (EIR Record)

| Trường dữ liệu minh họa | Ý nghĩa nghiệp vụ | Đơn vị/kiểu khái niệm | Quy tắc hoặc ghi chú | Trạng thái |
|---|---|---|---|---|
| eir_id | Mã định danh bản ghi EIR | Mã | Tên trường minh họa | PROPOSED |
| eir_file | Tệp hình ảnh hoặc tài liệu EIR | Tệp | Nguồn chứng từ đầu vào | SOURCE_BASED |
| extracted_data | Thông tin được OCR trích xuất | Nhóm trường dữ liệu | Cần người dùng kiểm tra và xác nhận theo quy trình | SOURCE_BASED |
| container_reference | Mã container ghi trên EIR | Văn bản | Cần kiểm tra theo quy tắc mã container áp dụng | SOURCE_BASED |
| event_time | Thời điểm ghi nhận sự kiện | Ngày/giờ | Cần đối chiếu định dạng và múi giờ | NOT_PROVIDED |
| confirmation_status | Trạng thái xác nhận thông tin EIR | Trạng thái | Danh mục trạng thái chính thức cần xác nhận | PROPOSED |

**Lưu ý:** Các trường ở trên mô tả nhu cầu thông tin nghiệp vụ, không khẳng định tất cả đã tồn tại trong ứng dụng hoặc database. Các giá trị chưa có nguồn cần được xác nhận trước khi sử dụng trong SRS, API hoặc thiết kế kỹ thuật.
## 7. Quy ước dữ liệu và quy tắc kiểm tra

### 7.1. Quy ước đơn vị đo

| Dữ liệu | Đơn vị/quy ước | Ghi chú | Trạng thái |
|---|---|---|---|
| Chiều dài tuyến đường | Mét (m) | Thử nghiệm định tuyến sử dụng trường length với đơn vị mét | SOURCE_BASED |
| Thời gian di chuyển | Giờ (h) | duration_h hiện đang để trống trong dữ liệu được rà soát | SOURCE_BASED |
| Sức chứa container | TEU | Container 20 ft = 1 TEU; container 40 ft = 2 TEU | SOURCE_BASED |
| Số lượng container | Container | Là số lượng đơn vị container; quy tắc kiểm tra chi tiết cần xác nhận | PROPOSED |
| Tọa độ địa lý | Vĩ độ, kinh độ | Đối chiếu với dữ liệu mạng lưới và vị trí điểm | SOURCE_BASED |
| Chi phí | Đơn vị tiền tệ | Loại tiền và quy tắc quy đổi chưa được xác nhận | NOT_PROVIDED |
| Phát thải | CO₂e | Cách tính và hệ số phát thải cần có nguồn xác nhận | NOT_PROVIDED |

### 7.2. Quy tắc kiểm tra dữ liệu nghiệp vụ

| Mã | Quy tắc kiểm tra | Cách xử lý nghiệp vụ | Trạng thái |
|---|---|---|---|
| DV01 | Loại container phải thuộc phạm vi dữ liệu được hỗ trợ | Thông báo khi loại container không hợp lệ | SOURCE_BASED |
| DV02 | Sức chứa quy đổi TEU phải phù hợp với loại container | Đối chiếu quy đổi 20 ft = 1 TEU và 40 ft = 2 TEU | SOURCE_BASED |
| DV03 | Điểm đi và điểm đến phải có thông tin tham chiếu | Yêu cầu kiểm tra danh mục điểm nếu không tìm thấy | PROPOSED |
| DV04 | Không tự suy ra thời gian vận chuyển từ chiều dài tuyến | Giữ duration_h ở trạng thái chưa có dữ liệu | SOURCE_BASED |
| DV05 | Thông tin OCR từ EIR cần được kiểm tra trước khi xác nhận | Không mặc nhiên xem dữ liệu OCR là dữ liệu đã xác nhận | SOURCE_BASED |
| DV06 | Kết quả định tuyến chưa có bằng chứng xác minh không được gắn VERIFIED | Giữ trạng thái chờ xác minh | SOURCE_BASED |
| DV07 | Thông tin chi phí phải có nguồn và đơn vị tính rõ ràng | Chưa sử dụng để tính toán chính thức khi thiếu căn cứ | PROPOSED |
| DV08 | Thông tin tọa độ điểm cần được đối chiếu với vị trí thực tế | Đặc biệt lưu ý các điểm có khoảng cách snap lớn | SOURCE_BASED |

### 7.3. Quy ước trạng thái

| Trạng thái | Ý nghĩa nghiệp vụ | Lưu ý |
|---|---|---|
| CHANGED | Kết quả tuyến có thay đổi so với dữ liệu tham chiếu | Không đồng nghĩa tuyến đã được xác minh |
| UNCHANGED | Kết quả tuyến không thay đổi theo tiêu chí so sánh | Không đồng nghĩa tuyến đã được xác minh |
| UNROUTABLE | Không tìm được tuyến theo điều kiện thử nghiệm | Cần ghi nhận để xử lý hoặc rà soát |
| ERROR | Có lỗi trong quá trình xử lý hoặc thử nghiệm | Cần kiểm tra nguyên nhân |
| VERIFIED | Đã có bằng chứng xác minh phù hợp | Không sử dụng nếu chưa có bằng chứng |
| PENDING | Đang chờ xác minh hoặc quyết định | Không tự chuyển thành trạng thái đã phê duyệt |
| NOT_RUN | Chưa thực hiện kiểm thử | Dùng cho các trường hợp chưa chạy UAT |

**Lưu ý:** Danh sách trên tổng hợp các trạng thái được sử dụng trong tài liệu phân tích và rà soát. Danh mục trạng thái chính thức của từng chức năng cần được đối chiếu với contract và quyết định của người có thẩm quyền.

## 8. Các nội dung cần xác nhận

| STT | Nội dung cần xác nhận | Lý do | Trạng thái |
|---|---|---|---|
| 1 | Tên trường dữ liệu chính thức trong database và API | Tên trong tài liệu hiện là tên minh họa | NOT_PROVIDED |
| 2 | Quy ước xác định tuần lập kế hoạch | Chưa có định nghĩa đầy đủ về kỳ kế hoạch | NOT_PROVIDED |
| 3 | Loại tiền tệ và đơn vị tính chi phí | Cần thống nhất trước khi đặc tả tính toán | NOT_PROVIDED |
| 4 | Cấu trúc và danh mục trạng thái kế hoạch | Cần đối chiếu với thiết kế và contract hiện hành | NOT_PROVIDED |
| 5 | Định dạng thời gian và múi giờ của EIR | Chưa có quy định nguồn đầy đủ | NOT_PROVIDED |
| 6 | Hệ số và phương pháp tính CO₂e | Cần nguồn dữ liệu và phương pháp tính được xác nhận | NOT_PROVIDED |
| 7 | Quy tắc kiểm tra dữ liệu bắt buộc của từng nhóm nghiệp vụ | Cần đối chiếu với yêu cầu chức năng và quyết định được duyệt | PENDING_APPROVAL |

## 9. Nguồn tham chiếu

1. BA.docx – Phân công nhiệm vụ và yêu cầu bàn giao TV4.
2. Bảng trả lời rà soát định tuyến – Cơ sở cho các thuật ngữ và dữ liệu liên quan đến tuyến đường, kết quả thử nghiệm và chính sách P1–P6.
3. Red_River_BargeLink_Bao_cao_ban_giao_TV4.docx – Tài liệu bàn giao và phân tích nghiệp vụ trước đó.
4. Repository Red River BargeLink – Các tài liệu hiện hành trong `docs/`, `data/` và các thư mục liên quan.

**Trạng thái tài liệu:** DRAFT – READY_FOR_REVIEW. Tài liệu cần được đối chiếu với nguồn dự án và các quyết định được phê duyệt trước khi sử dụng làm căn cứ đặc tả chính thức.
