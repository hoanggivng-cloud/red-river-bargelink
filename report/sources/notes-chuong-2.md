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

### glec2023, iso14083, glec2024v31 [TT]
- GLEC Framework phiên bản 3 (2023) đã tích hợp các yêu cầu của ISO 14083:2023 vào khung GLEC. ISO 14083 được ban hành vào tháng 3/2023. Hai tài liệu này là khung và tiêu chuẩn để tính toán và báo cáo phát thải khí nhà kính trong chuỗi vận tải.
- GLEC v3.1 (2024) nêu rằng vận tải hàng hóa và logistics hiện chiếm khoảng 8% phát thải khí nhà kính toàn cầu, và nhu cầu vận tải hàng hóa dự kiến tăng khoảng gấp đôi vào năm 2050 (GLEC dẫn theo ITF).
- GLEC v3.1 có bảng hệ số cường độ phát thải mặc định cho vận tải thủy nội địa. **Không được ghi giá trị hệ số cụ thể** cho tới khi nhóm mở bảng gốc.

### demir2016green [TT]
- Đề xuất bài toán thiết kế mạng dịch vụ đa phương thức "xanh" có thời gian di chuyển bất định, cho quyết định định tuyến nhiều loại hàng.
- Dùng mô hình ngẫu nhiên với phương pháp xấp xỉ trung bình mẫu (SAA), xét bất định của cả thời gian di chuyển và nhu cầu, để tạo kế hoạch vận chuyển vững theo các mục tiêu khác nhau: chi phí, thời gian, phát thải khí nhà kính.
- Áp dụng trên một mạng lưới thực tế; kết quả cho thấy cách tiếp cận ngẫu nhiên giúp có kế hoạch vững hơn.

### binsfeld2025green [TT]
- Bài toán định tuyến đa phương thức hai mục tiêu: tối thiểu chi phí vận tải và tối thiểu phát thải khí nhà kính, trong đó phát thải được tính theo phương pháp EcoTransIT.
- Mô hình chọn phương thức (xe tải hoặc đường thủy nội địa), khối lượng cho từng phương thức và cảng chuyển tải.
- Nghiên cứu điển hình: hệ thống kênh đào Tây Đức. Do thời gian qua âu thuyền dài, phương án đa phương thức giảm chi phí khoảng 23% so với chỉ dùng đường thủy. Khi âu thuyền gặp sự cố, phương án đa phương thức cũng hạn chế được mức tăng chi phí.

### ferguson2025review [TV-phần đầu, preprint]
- Tổng quan các nghiên cứu vận trù học về vận tải đa phương thức và giảm phát thải trong giai đoạn 2010–2024.
- Phát thải được đưa vào mô hình dưới các dạng: ước tính phát thải, trần phát thải, chi phí carbon, cơ chế mua bán phát thải. Trong đó chi phí carbon và ước tính phát thải là phổ biến nhất; phát thải là **một hàm mục tiêu** chỉ ở khoảng một phần ba số nghiên cứu.
- Tổ hợp bộ – sắt được nghiên cứu nhiều; phương án đường thủy nội địa xuất hiện ít hơn.
- Nghiên cứu ở cấp tác nghiệp có xu hướng giảm. Tác giả đề xuất phát triển mô hình ngẫu nhiên nhiều giai đoạn để xử lý gián đoạn và bất định.
- Đây là **bản preprint**. Khi trích phải ghi rõ là preprint, hoặc thay bằng bản đã đăng trên Future Transportation sau khi đối chiếu.

### futuretransp2026partII — ĐÃ XÓA khỏi refs.bib (12/12/2026, không được trích)
- Luận điểm cũ (8–11% phát thải; nhu cầu tăng gấp ba vào 2050) chỉ dùng lại sau khi thêm lại key.

### qd876_2022 [TT, bản tiếng Việt đăng lại trên Luật Minh Khuê]
- QĐ 876/QĐ-TTg (22/7/2022) hướng tới phát thải ròng khí nhà kính của ngành giao thông vận tải bằng 0 vào năm 2050; đến năm 2050 phương tiện và hạ tầng chuyển sang dùng điện, năng lượng xanh.
- (vtc2022_qd876, dbnd2026_qd876 đã xóa khỏi refs.bib ngày 12/12/2026.)

### baoxaydung2026_qd876 [TT]
- Ngày 17/9/2026, Bộ Xây dựng tổ chức hội nghị tham vấn báo cáo tổng kết thực hiện QĐ 876 và dự thảo quyết định thay thế.
- Dự thảo cụ thể hóa lộ trình chuyển đổi năng lượng xanh theo từng loại công nghệ, phương thức vận tải, địa phương và hạ tầng trạm sạc; tăng phân cấp, lấy doanh nghiệp làm trung tâm.
- **Bài KHÔNG nói dự thảo giữ mục tiêu phát thải ròng bằng 0 năm 2050** → không gán ý này cho nguồn.

## B. Nguồn Việt Nam

### hung2025lachhuyen [TV-trích]
- Tuyến sà lan dài khoảng 120 km từ cảng biển Hải Phòng tới ICD Quế Võ, đi qua các sông Cấm, Kinh Thầy, Thái Bình và Đuống.
- ICD Quế Võ nhận được sà lan tối đa 160 TEU. TC-HICT có bến sà lan dài 150 m với 2 cẩu, phục vụ được cùng lúc 2 sà lan 160 TEU.
- Bài dẫn số liệu của Bộ GTVT (2020): với hàng khối lượng lớn, chi phí vận tải thủy nội địa bằng khoảng 30–50% chi phí đường bộ. Đây là nguồn dẫn lại, phải ghi rõ "dẫn theo".
- Đây là nghiên cứu **định tính**, không có số liệu sản lượng hay tỷ trọng phương thức.

### huy2026ninhbinh [TV-trích] — cũng dùng cho mục 2.2.3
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

---

## Bổ sung (12/12/2026)

### wolsey2020integer [TĐ+mục lục]
- Giáo trình quy hoạch nguyên. Dùng cho: định nghĩa bài toán quy hoạch nguyên / nguyên hỗn hợp, biến nhị phân, phương pháp nhánh cận và mặt cắt (branch-and-cut), cách mô hình hóa ràng buộc có chi phí cố định.

### birge2011stochastic [TT]
- Giáo trình quy hoạch ngẫu nhiên: mục tiêu là tìm quyết định tối ưu khi dữ liệu bất định. Dùng cho: mô hình hai giai đoạn, ràng buộc xác suất, các phương pháp xấp xỉ và lấy mẫu.

### rubinstein2016montecarlo [TĐ+mục lục]
- Giáo trình mô phỏng Monte Carlo. Dùng cho: ước lượng bằng mô phỏng, ước lượng và khoảng tin cậy (mục 4.2), các kỹ thuật giảm phương sai.

### sprague1980dss [TT]
- Bài nền tảng về hệ hỗ trợ quyết định (DSS). Đề xuất khung phát triển DSS với ba thành phần đối thoại (giao diện), dữ liệu và mô hình, thường gọi là mô hình DDM (theo bài tổng kết của Watson, 2018).

### gumuskaya2021tree [TT]
- Kết hợp tối ưu và học máy trong lập kế hoạch sà lan có giới hạn sức chở: dự báo của cây quyết định được dùng để sinh kịch bản cho mô hình quy hoạch ngẫu nhiên hai giai đoạn, nhằm lập lịch ghé cảng của nhà khai thác sà lan khi thời điểm container đến là bất định.
- Đã xác nhận tác giả và DOI 10.1016/j.trc.2021.103383 (Crossref + research.tue.nl, 12/12/2026).

### vbhn39_2026 [TV-trích]
- Theo khoản 1 Điều 2 Nghị định 87/2009/NĐ-CP (bản hợp nhất 2026): vận tải đa phương thức là việc vận chuyển hàng hóa bằng ít nhất hai phương thức vận tải khác nhau, trên cơ sở hợp đồng vận tải đa phương thức.

### ortools, scip [phần mềm]
- Chỉ dùng để ghi nhận công cụ mà đề tài sử dụng. Không gán thêm nhận định nào khác cho hai nguồn này.

### glec2024v31 (bổ sung, thứ cấp)
- GLEC v3.1 có bảng giá trị cường độ phát thải mặc định theo đơn vị kg CO₂e/tấn-km cho từng loại phương tiện, trong đó có vận tải thủy nội địa (thông tin lấy qua cơ sở dữ liệu Climatiq, nên phải bọc `\chuaxacminh`).

## D. Ghi chú đối chiếu của Claude (12/12/2026, chưa phải xác nhận của thành viên)
- binsfeld2025green, demir2016green: các luận điểm ở trên khớp với tóm tắt trên trang nhà xuất bản.
- ferguson2025review: tóm tắt arXiv KHÔNG chứa ý "~1/3 nghiên cứu dùng phát thải làm hàm mục tiêu" và "đường thủy nội địa ít được nghiên cứu"; hai ý này dựa vào phần thân bản HTML theo người đọc. Cùng công trình với futuretransp2026partII → không trích cả hai cho cùng một ý.
- glec2023 (v3.0) và glec2024v31 (v3.1) là hai ấn bản khác nhau, không trùng. AGENTS.md ghi dự án dùng GLEC v3.0 → thống nhất ấn bản trước khi trích số liệu.
- dbnd2026_qd876, vtc2022_qd876, futuretransp2026partII đã xóa khỏi refs.bib (không được trích).
- hung2025lachhuyen: trang JMST chỉ ghi một tác giả (Nguyễn Hữu Hưng); không thêm "Lê Mạnh Hưng".
- Phiên bản GLEC: BA 0.4-review ghi GLEC v3.0 → Chương 2 và Hình 2.1 dùng v3.0 (glec2023); glec2024v31 chỉ dùng cho ý bảng cường độ mặc định.
