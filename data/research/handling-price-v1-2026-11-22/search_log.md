# Nhật ký thu nguồn HANDLING_PRICE

- Phạm vi giá: container khô có hàng 20ft/40ft, xuất khẩu qua ICD Tân Cảng Quế Võ và TC-HICT; mốc đánh giá 22/11/2026. Hoàn tất kiểm tra offline ngày 23/11/2026.
- Truy cập mạng thực tế, URL, UTC và SHA256 nằm trong `acquisition.json`. Không dùng ngày người dùng yêu cầu làm `accessed_at`. Các nguồn đã lưu được truy cập ngày 22/11/2026 UTC; không gán lại thời gian khi kiểm offline.
- Đọc AGENTS.md, PROJECT_MEMORY.md và `data/f5_collection_plan.csv`; acceptance yêu cầu đúng sự kiện, bên trả phí, VAT, hiệu lực và không tính trùng all-in.

## Tìm và tải nguồn

1. Tìm `site:hict.net.vn biểu giá 2026`, mở trang biểu giá chính thức HICT. Chọn bản đối nội tiếng Việt tháng 02/2026 và văn bản bổ sung tháng 04/2026; giữ bản PDF gốc, không suy giá từ bản quốc tế USD.
2. Tìm `site:saigonnewport.com.vn Quế Võ biểu giá`. Trang chính cần JavaScript; đọc script công khai của trang để tìm endpoint danh sách công khai `/bang-gia/ajax/list`. Snapshot JSON chứa liên kết biểu 21/KD-CNMB từ 01/02/2024 và phụ lục từ 15/04/2025. Tải đúng hai URL download do chỉ mục công bố, không tự tạo đường dẫn PDF.
3. Render PDF bằng Poppler để đọc trực quan các trang có bảng giá và điều kiện. `quevo-2024.pdf` và HICT đối nội là scan; `facts.json` là chép lại ô/bảng được đọc, có trang PDF tính từ 1, dòng/cột và token gốc. Không tuyên bố OCR hoặc xác minh độc lập. Phụ lục Quế Võ có ngày ký 16/04/2025 nhưng hiệu lực ghi 15/04/2025; giữ cả hai mốc.
4. Tìm `site:vbpl.vn/haiphong 148/2016/NQ-HĐND`, `site:haiphong.gov.vn 24/2017/NQ-HĐND`, `21/2022/NQ-HĐND`, `01/2026/NQ-HĐND`. VBPL mở bằng web gặp 502/403; trình tải local gặp DNS ở bước robots của vbpl.moj.gov.vn. Không có file NQ148 tải thành công nên không có accessed_at local cho văn bản đó. Không bypass robots.
5. Lưu NQ52/NQ-HĐND ngày 26/10/2025 từ HĐND Hải Phòng và Công báo số 28 ngày 24/04/2026 từ cổng Công báo. NQ52 tiếp tục áp dụng các văn bản cũ có giới hạn thời gian; NQ01/2026 chỉ liên quan mặt hàng lỏng xăng/dầu/khí. Hai văn bản này không tự cung cấp đầy đủ biểu thu container đang áp dụng.
6. Lưu hai bài Báo Chính phủ: bài năm 2017 nêu mức thu container theo NQ148, bài năm 2022 nêu điều kiện giảm phí theo NQ21. Các khoản này gắn `article/estimated/medium`, giữ UNVERIFIED về số phải nộp hiện tại. Không dùng dự thảo chưa ban hành làm luật có hiệu lực.
7. Có tìm thấy công văn trả lời doanh nghiệp trên cdn.haiphong.gov.vn; robots trả 403 nên dừng, không tải công văn. Lỗi này xảy ra trước khi phiên bản trình tải hiện tại được hoàn thiện nên không có bản ghi trong acquisition; chỉ ghi rõ tại đây, không bịa timestamp.
8. Tìm `site:petrolimex.com.vn 19.11.2026 DO`, mở trang chủ chính thức, đi theo liên kết thông cáo ngày 19/11/2026 và ảnh bảng giá của chính thông cáo. DO 0,05S mức 2 vùng 1 là 26.340 VND/lít, chọn bậc 25.001–30.000 của phụ thu HICT. Đây là căn cứ tham chiếu, chưa phải xác nhận thu theo bảng cập nhật HICT lúc 09:00 cho lô hàng cụ thể.

## Giới hạn kết luận

- Chỉ mục được tải tại thời điểm truy cập là căn cứ chọn bản công khai mới nhất tìm được; không chứng minh không tồn tại hợp đồng hoặc thông báo khác.
- Không hỏi doanh nghiệp, không xin báo giá riêng, không tạo invoice, giá trọn gói hoặc giá còn thiếu.
- Registry/catalog nằm trong bộ nghiên cứu mới, cùng schema cột TV2. Main registry/catalog là input hash của routing v1 và pipeline baseline nên giữ nguyên byte; chưa nhập bộ phí vào dữ liệu chạy F4/F5.
- Tất cả giá trị được xuất là giá nguồn hoặc quy tắc nguồn. Không xuất tổng tiền lô, phí hạ tầng đã giảm, cước sà lan, quy đổi /TEU hay phân bổ phí tàu /container khi chưa có căn cứ.
