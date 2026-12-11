# Ghi chú nguồn cho Chương 2 (danh sách luận điểm được phép dùng)

Truy xuất ngày 12/12/2026. File này giới hạn những gì agent được viết về từng nguồn.
**Quy tắc:** chỉ được gắn `\parencite{key}` cho những luận điểm có trong mục của key đó dưới đây. Luận điểm nào không có ở đây thì không được gán cho nguồn đó. Muốn bổ sung luận điểm thì một thành viên phải đọc nguồn và thêm vào file này trước.

Mức đọc của mỗi nguồn được ghi trong ngoặc vuông:
- [TV] đã đọc toàn văn
- [TT] mới đọc tóm tắt / trang giới thiệu
- [TĐ] mới biết tiêu đề và thông tin thư mục

---

## A. Nguồn quốc tế

### zhang2025synchromodal [TT]
- Bài tổng quan về lập kế hoạch vận tải synchromodal ở **cấp tác nghiệp**.
- Theo bài, lập kế hoạch synchromodal là tối ưu việc di chuyển hàng hóa qua nhiều phương thức, với mục tiêu giảm chi phí, tăng hiệu quả và thúc đẩy tính bền vững.
- Bài đưa ra một lộ trình (roadmap) phân loại các hướng nghiên cứu. Xu hướng được nêu: chuyển sang cách lập kế hoạch linh hoạt hơn, có xét các ràng buộc thực tế và nhiều mục tiêu cùng lúc.
- Các hướng nổi bật: tối ưu động, lập kế hoạch cộng tác, tối ưu đa tiêu chí.

### larsen2025barge [TT]
- Đề xuất phương pháp đồng lập kế hoạch theo thời gian thực, gọi là "departure learning", dựa trên điều khiển dự báo (model predictive control).
- Khi quyết định giờ chạy sà lan, nhà khai thác sà lan tính cả chi phí của mình lẫn chi phí của nhà vận tải xe tải. Nhà vận tải xe tải cho biết chi phí kỳ vọng ứng với từng lịch chạy được đề xuất.
- Phương pháp được kiểm thử bằng mô phỏng trên một mạng lưới hậu phương cảng.

### delbart2021uncertainty [TT]
- Vận tải hàng đường dài vẫn phụ thuộc nhiều vào đường bộ. Vận tải đa phương thức có thể rẻ hơn và thân thiện môi trường hơn, nhưng đường bộ linh hoạt hơn khi gặp gián đoạn.
- Muốn thúc đẩy chuyển dịch phương thức thì cần tăng khả năng chống chịu (resilience) của vận tải đa phương thức.
- Bài tổng quan cách xử lý bất định trong vận tải intermodal/synchromodal, phân loại theo 3 cấp: chiến lược, chiến thuật, tác nghiệp.

### gumuskaya2020barge [TT]
- Vận tải sà lan chịu bất định cao vì container đến không đúng hạn (ví dụ do tàu biển trễ) và vì thông tin lúc lập kế hoạch bị hạn chế.
- Bài lập kế hoạch sà lan theo tuần bằng vòng lặp: giải một bài toán quy hoạch ngẫu nhiên, rồi mô phỏng diễn biến thực tế.
- Kết quả: bất định làm tăng tới 53% tổng chi phí, còn tính động làm tăng tới 20%.

### zweers2020hinterland [TT]
- Sà lan và tàu hỏa thường rẻ hơn và thân thiện môi trường hơn xe tải, nhưng lập kế hoạch cho chúng khó hơn nhiều.
- Nếu mỗi chuyến sà lan chỉ chở ít container xuất khẩu thì phần còn lại phải đi xe tải, làm tăng tổng chi phí. Đây là đánh đổi khi quyết định số container cho mỗi chuyến sà lan.
- Bài phân biệt đa phương thức (multimodal) với synchromodal: synchromodal cho phép đổi phương thức ngay cả khi container đang trên đường.

### steadieseifi2014, crainic2000, roso2009dryport, charnes1959 [TĐ]
- **Chỉ được dẫn đúng khái niệm mà tiêu đề bài nêu**, và phải bọc `\chuaxacminh{}`:
  - steadieseifi2014: tổng quan về lập kế hoạch vận tải hàng hóa đa phương thức.
  - crainic2000: thiết kế mạng dịch vụ (service network design) trong vận tải hàng hóa.
  - roso2009dryport: khái niệm cảng cạn (dry port) kết nối cảng biển với vùng hậu phương.
  - charnes1959: quy hoạch có ràng buộc xác suất (chance-constrained programming).
- Không được viết thêm phương pháp, kết quả hay số liệu nào khác của các bài này.

### glec2023, iso14083 [TĐ]
- Chỉ được nêu rằng đây là khung (GLEC) và tiêu chuẩn (ISO 14083) dùng để tính và báo cáo phát thải khí nhà kính trong chuỗi vận tải.
- Không được viết hệ số phát thải hay công thức cụ thể nào của hai nguồn này.

## B. Nguồn Việt Nam

### hung2025lachhuyen [TV-trích]
- Tuyến sà lan dài khoảng 120 km từ cảng biển Hải Phòng tới ICD Quế Võ, đi qua các sông Cấm, Kinh Thầy, Thái Bình và Đuống.
- ICD Quế Võ nhận được sà lan tối đa 160 TEU. TC-HICT có bến sà lan dài 150 m với 2 cẩu, phục vụ được cùng lúc 2 sà lan 160 TEU.
- Bài dẫn số liệu của Bộ GTVT (2020): với hàng khối lượng lớn, chi phí vận tải thủy nội địa bằng khoảng 30–50% chi phí đường bộ. Đây là nguồn dẫn lại, phải ghi rõ "dẫn theo".
- Đây là nghiên cứu **định tính**, không có số liệu sản lượng hay tỷ trọng phương thức.

### huy2026ninhbinh [TV-trích]
- Xây mô hình door-to-door cho tuyến Hải Phòng – Ninh Bình, lấy ICD Phúc Lộc làm đầu mối. So sánh chi phí, thời gian và phát thải theo kịch bản năm 2026.
- Với container 40 ft: phương án đa phương thức rẻ hơn khoảng một phần ba so với chỉ đi đường bộ, CO₂ giảm khoảng 65%, nhưng thời gian 20–24 giờ so với 4–5 giờ.
- **Không trích con số % tiết kiệm chính xác**, vì trong bài có hai giá trị không khớp nhau.
- Mô hình là so sánh chi phí cho một tuyến cố định, **không phải mô hình tối ưu phân bổ theo lô**.

### nga2026icd [TV-trích]
- Dùng Fuzzy TOPSIS (MCDA) với 15 tiêu chí, lấy ý kiến 22 chuyên gia để xếp hạng 4 cảng cạn phía Bắc. ICD Quế Võ đứng đầu.
- Tiêu chí quan trọng nhất là khả năng giảm chi phí vận tải.
- Hành lang Hải Phòng – Hà Nội – Việt Trì chiếm khoảng 60–70% sản lượng container từ cảng Hải Phòng.
- Hạn chế do chính tác giả nêu: chưa phân tích độ nhạy của trọng số.

### duc_haiphongbacninh [TT]
- Phân tích thực trạng giao thông phía Bắc và đề xuất mô hình vận tải đa phương thức chở container giữa Bắc Ninh và cảng Hải Phòng. Xác định các yếu tố cần có để khai thác mô hình hiệu quả.
- Tác giả nêu rõ đây mới là bước đầu, chưa khảo sát chi phí thực tế.

## C. Nội dung lấy từ tài liệu nội bộ (không cần trích dẫn ngoài)
- Công thức hòa vốn, mô hình MILP (biến, hàm mục tiêu, ràng buộc), phương án cứu hộ và 3 tầng xử lý rủi ro: lấy từ BA v0.3, mục 3 và mục 5. Khi trình bày ở Chương 2 thì viết dưới dạng lý thuyết tổng quát; mô hình cụ thể của đề tài để dành cho chương sau.
