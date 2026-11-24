# Tìm nguồn BARGE_PRICE v1 — 23/11/2026 tại Việt Nam

Đã đọc AGENTS.md, PROJECT_MEMORY.md, data/f5_collection_plan.csv và kiểm Git. Mốc đánh giá giá23/11/2026; các request thực tế UTC22/11 buổi tối tương ứng23/11 ở Việt Nam. Không liên hệ/phỏng vấn doanh nghiệp.

## Truy vấn và đường dẫn

- Mở chính URL export-barge-fee tháng05/2026 người dùng cung cấp và trang MSC Việt Nam.
- Tìm `site:msc.com vietnam "export barge" "2026"`, `"ICD Que Vo" "HICT" "barge" "2026" tariff`.
- Tìm `site:msc.com "EXPORT BARGE" "31" "2026"`, `site:msc.com "export-barge" "2026.pdf"`, `site:msc.com "ICD Que Vo" "70"`.
- Từ mục ICDs and barge fees của MSC Việt Nam, click **Export barge fees**, liên kết31 trong bản công cụ đọc: trả về file export-barge-fee---08 với rev/hash đúng trong nguồn. Lưu riêng bằng chứng giải liên kết, không tự thay tên file để đoán URL.
- Từ cùng trang, click **Export Local Charges** để phân biệt THC/tax và phí carrier; không lấy THC làm cước sà lan.
- Tìm `site:msc.com "export-barge-fee" "2026" "December"`, `site:msc.com "export barge" "November" "2026"`, `site:msc.com "ICD Que Vo" "31st December 2026"`; không có kết quả mới hơn trong lượt này. Bản tháng08 là bản đang được index chính thức liên kết, không khẳng định toàn thị trường không có giá khác.
- Đối chiếu nguồn chính thức khác bằng `site:maersk.com "Que Vo" "2026" barge`, `site:cma-cgm.com "Que Vo" "2026" tariff`, `site:one-line.com "Que Vo" "2026" barge`, `site:msc.com "export barge" "2026" "December" "Que"`.
- CMA CGM có brochure INTERMODAL VIETNAM2026, nêu ICD Quế Võ và Hải Phòng, nhưng không có cước đúng HICT. Tài liệu campaign khác có nhắc tần suất/thời gian; không dùng lời quảng bá đó làm lịch chuyến đang chạy tại ngày kiểm tra. Các bảng pick-up/drop-off vỏ không phải barge freight, không chuyển sang cước sà lan.
- Bài tổng hợp Project Shipping dẫn mức70/100 và hiệu lực cuối2026 chỉ là nguồn phát hiện. Mọi giá trong bộ này dựa vào PDF MSC, không lấy bài tổng hợp thay nguồn gốc.

## Phương pháp lưu bằng chứng và hạn chế

- `acquisition.json` ghi đúng các lần tải local: preflight robots MSC trả403; một lần GET PDF hiện hành cũng trả403. Đã thử HTTP client tiêu chuẩn sau khi kiểm được robots qua công cụ web; vẫn không lấy được PDF. Không đăng nhập, giải CAPTCHA hoặc tìm cách vượt kiểm soát truy cập.
- Robots MSC đọc được qua công cụ web: User-agent:* cho Allow:/, chỉ cấm các URL tìm lịch/tìm shipment/tìm kiếm có tham số. Không quét/crawl site; chỉ mở các tài liệu công khai cụ thể. Bản robots web là trích xuất của công cụ, không giả là byte robots tải local.
- Công cụ web đọc được PDF gốc tại domain MSC và trả văn bản theo trang. Lưu nguyên kết quả công cụ trong JSON với source_url, requested_at_utc và thời điểm kiểm tra sau response bằng đồng hồUTC thực tế. Đó là `WEB_TOOL_EXTRACT_NOT_ORIGINAL_PDF`; hash của JSON không phải hash PDF gốc. Không tạo file PDF từ bản chép để giả làm nguồn gốc.
- Năm bản chính lưu gồm historical/current barge, local charges, index và link resolution; thêm robots và brochure CMA. Một lần đọc local-charge thất bại được giữ riêng trong msc-local-web.json, chỉ có failed_at_utc, không accessed_at. Bản thành công là msc-local-web-success.json.
- Các lần screenshot được yêu cầu nhưng adapter chỉ trả marker ImageDisplayed, không cung cấp ảnh có thể xem/lưu; chưa hoàn tất QA hình ảnh hoặc xác minh layout PDF độc lập. Không dựng ảnh bảng giá. Trang/dòng có căn cứ từ văn bản PDF trả theo trang; giới hạn này ghi trong nguồn/validation.
- Bản tháng05 đọc được khi mở URL cùng path có query rev/hash do kết quả tìm chính thức trả về; URL không query người dùng gửi ban đầu không mở được. Không coi queryhash là SHA256 nội dung file.

## Kết luận phạm vi

Đã kiểm được văn bản MSC p4 §4–5 cho chiều xuất, hàng đầy khô, ICD Que Vo và nhómPOL gồmHICT. Bản cũ01/05–30/06/2026 là HISTORICAL_REFERENCE tại ngày đánh giá. Bản đang liên kết có cùng giá nhưng window01/05–31/12/2026. Chưa chứng minh hiệu lực trên một booking cụ thể, lịch chạy/capacity hiện tại hoặc đầy đủ các khoản nâng hạ/THC/empty đã bao gồm.

Không sửa ROAD_PRICE/HANDLING_PRICE/baseline/F4/F5 hoặc stash. Không tạo tỷ giá, VND, giá thuê nguyên chuyến, lịch chạy, sức chở hay chi phí0. Registry/catalog phiên bản mới giữ schema cột TV2, main registry giữ byte để không đổi provenance/hash của bộ cũ.
