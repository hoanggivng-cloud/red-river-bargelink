# ĐẶC TẢ YÊU CẦU PHẦN MỀM (SRS)

## Thông tin tài liệu

| Thuộc tính | Nội dung |
|---|---|
| Tên dự án | Red River BargeLink |
| Mã tài liệu | TV4-04 |
| Phiên bản | 0.1 |
| Người soạn | TV4 – BA/QA |
| Trạng thái | DRAFT – READY_FOR_REVIEW |
| Tài liệu cơ sở | SRSv0.1.docx |
| Phạm vi | Đặc tả yêu cầu nghiệp vụ và yêu cầu phần mềm |

## 1. Mục đích tài liệu

Tài liệu này mô tả các yêu cầu phần mềm của dự án Red River BargeLink, làm cơ sở để nhóm thống nhất nghiệp vụ, thiết kế, phát triển và kiểm thử hệ thống.

Nội dung được kế thừa từ SRS v0.1 hiện có và các tài liệu phân tích nghiệp vụ của TV4.

Các nội dung chưa có bằng chứng hoặc chưa được nhóm phê duyệt sẽ được ghi nhận với trạng thái phù hợp, không tự ý xem là quyết định chính thức.

## 2. Cơ sở xây dựng tài liệu

- SRSv0.1.docx – tài liệu đặc tả ban đầu.
- docs/ba/source-baseline-and-gaps.md – cơ sở nguồn và khoảng trống thông tin.
- docs/ba/decision-register.md – sổ đăng ký quyết định.
- docs/ba/business-glossary-and-data-dictionary.md – từ điển nghiệp vụ và dữ liệu.
- Repository Red River BargeLink – đối chiếu cấu trúc và bằng chứng hiện có.
## 3. Tổng quan và phạm vi hệ thống

### 3.1. Tổng quan hệ thống

Red River BargeLink là hệ thống hỗ trợ lập kế hoạch phân bổ container hàng xuất khẩu giữa vận tải đường bộ và vận tải đường thủy bằng sà lan trên tuyến Bắc Ninh – Hải Phòng.

Hệ thống hỗ trợ người điều phối xem xét chi phí, thời gian, lịch chạy, sức chứa sà lan, rủi ro lỡ chuyến và phát thải CO₂e trước khi lựa chọn phương án vận chuyển.

Hệ thống đóng vai trò hỗ trợ ra quyết định. Người điều phối vẫn là người xem xét và quyết định phương án cuối cùng.

### 3.2. Phạm vi trong hệ thống

Các nội dung thuộc phạm vi ban đầu:

- Container hàng khô loại 20 ft và 40 ft.
- Tuyến vận tải Bắc Ninh – Hải Phòng.
- Lập kế hoạch phân bổ theo tuần.
- Nhập lô hàng qua biểu mẫu hoặc file Excel mẫu.
- Quản lý danh mục nghiệp vụ phục vụ lập kế hoạch.
- Số hóa phiếu EIR bằng OCR, có bước người dùng kiểm tra, chỉnh sửa và xác nhận.
- So sánh phương án xe tải đi thẳng và phương án kết hợp sà lan.
- Lập kế hoạch theo mục tiêu rẻ nhất, cân bằng hoặc xanh nhất và mức rủi ro β.
- Hiển thị kết quả phân bổ, tuyến, lịch/Gantt sà lan và thông tin rủi ro theo phạm vi dữ liệu, mô hình có sẵn.
- So sánh phương án đề xuất với phương án toàn bộ đi xe tải và phương án theo luật kinh nghiệm.
- Các chức năng P1 được xem xét sau khi chức năng P0 ổn định.

### 3.3. Ngoài phạm vi và nội dung có điều kiện

- Không bao gồm IoT, GPS hoặc theo dõi thời gian thực.
- Không huấn luyện mô hình OCR mới.
- F15 – Kết nối trực tiếp ePort: ngoài phạm vi hiện tại.
- F14 – Phân quyền: chức năng tùy chọn, phụ thuộc quyết định và nguồn lực của nhóm.

### 3.4. Giới hạn của phạm vi

Các chức năng và kết quả phụ thuộc vào dữ liệu, mô hình và quy tắc đã được nhóm xác nhận. Những nội dung chưa có đủ dữ liệu hoặc chưa được phê duyệt phải được ghi nhận là nội dung cần xác nhận, không được mặc định là chức năng đã triển khai.

## 4. Đối tượng sử dụng và tác nhân (Actors)

### 4.1. Tác nhân chính

| Tác nhân | Mô tả | Trạng thái |
|---|---|---|
| Forwarder Coordinator (Điều phối viên Forwarder) | Người nhập và quản lý thông tin lô hàng, theo dõi và lập kế hoạch phân bổ container giữa vận tải đường bộ và đường thủy. | SOURCE_BASED |

### 4.2. Tác nhân khác

Danh sách tác nhân bổ sung và phạm vi quyền hạn cần được đối chiếu với tài liệu đề xuất dự án và repository hiện hành trước khi đặc tả chi tiết.

Trạng thái: NOT_PROVIDED – cần xác minh nguồn.

## 5. Giả định và phụ thuộc (Assumptions & Dependencies)

### 5.1. Giả định

| Mã | Nội dung giả định | Trạng thái |
|---|---|---|
| ASM-01 | Dữ liệu lô hàng đầu vào được cung cấp bởi người dùng hoặc file Excel theo mẫu. | SOURCE_BASED |
| ASM-02 | Hệ thống sử dụng dữ liệu mạng lưới logistics và danh mục điểm phục vụ lập kế hoạch. | SOURCE_BASED |
| ASM-03 | Người điều phối kiểm tra, chỉnh sửa và xác nhận thông tin OCR từ phiếu EIR trước khi sử dụng. | SOURCE_BASED |
| ASM-04 | Kết quả lập kế hoạch là thông tin hỗ trợ ra quyết định; người điều phối xem xét và quyết định phương án cuối cùng. | SOURCE_BASED |

### 5.2. Phụ thuộc

| Mã | Nội dung phụ thuộc | Trạng thái |
|---|---|---|
| DEP-01 | Danh mục KCN, ICD, cảng và thông tin điểm đi/điểm đến. | SOURCE_BASED |
| DEP-02 | Dữ liệu mạng lưới đường bộ và các điều kiện hạn chế giao thông. | SOURCE_BASED |
| DEP-03 | Dữ liệu tuyến đường thủy, lịch và sức chứa sà lan. | NOT_PROVIDED |
| DEP-04 | Dữ liệu chi phí vận tải và các tham số tính toán điểm hòa vốn. | NOT_PROVIDED |
| DEP-05 | Dữ liệu EIR đầu vào phục vụ OCR và xác nhận thông tin. | SOURCE_BASED |

**Lưu ý:** Các nội dung SOURCE_BASED vẫn cần đối chiếu nguồn cụ thể khi hoàn thiện SRS. NOT_PROVIDED là dữ liệu chưa có đủ căn cứ trong tài liệu đã kiểm tra.
