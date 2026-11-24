# Nhật ký tìm nguồn ROAD_PRICE v1

Ngày đánh giá địa phương23/11/2026, múi giờ Asia/Ho_Chi_Minh. `acquisition.json` lưu đúng thời gian truy cập thực tế UTC22/11/2026 buổi tối, tương ứng23/11 tại Việt Nam. Không dùng ngày xuất bản/cập nhật làm accessed_at hoặc ngày hiệu lực giá.

## Truy vấn đã dùng

Các truy vấn sau được chạy qua công cụ tìm web trong lượt này; không gán timestamp riêng cho từng truy vấn vì công cụ tìm không cung cấp timestamp đó:

1. `"cước" "container" "Quế Võ" "2026" "Hải Phòng"`
2. `"giá" "container" "Quế Võ" "HICT"`
3. `"bảng giá" "container" "Bắc Ninh" "2026"`
4. `"container" "HICT" "Bắc Ninh" "giá"`
5. `"cước" "ICD Quế Võ" "xe"`
6. `"giá" "container" "Tiên Sơn" "Hải Phòng"`
7. `"giá" "container" "Yên Phong" "Lạch Huyện"`
8. `"giá cước" "KCN" "ICD" "Quế Võ"`
9. `"container" "Nam Sơn" "HICT" "giá"`
10. `"container" "Quế Võ" "Lạch Huyện" "bảng giá"`
11. `"container" "Yên Phong II" "ICD Quế Võ" "cước"`
12. `"Quế Võ" "ICD" "bảng giá" "vận tải" -site:thuvienphapluat.vn -site:scribd.com`
13. `"container" "HICT" "báo giá" "Yên Phong"`
14. `"Nam Sơn Hạp Lĩnh" "container" "cước"`
15. `"Đại Đồng" "container" "HICT" "giá"`
16. `"KCN Quế Võ" "ICD Tân Cảng Quế Võ" "giá cước"`
17. `"KCN Tiên Sơn" "ICD Quế Võ" "vận chuyển" "giá"`
18. `"KCN Đại Đồng" "HICT" "cước"`
19. `"KCN Nam Sơn" "Lạch Huyện" "cước"`

## Chọn và loại nguồn

- Mở và lưu7 trang công khai trên6 domain:2 trang TTL cùng một nhà cung cấp, VTM, ANT VINA, HL Shipping, Vinalogs và Hoa Tiêu. Kiểm robots bằng trình tải trước từng trang; các lần lưu thành công có HTTP200, URL, UTC, SHA256 và file byte gốc. Không chạy crawler toàn site, không truy cập bacninh.gov.vn.
- TTL bảng chung và trang chuyên tuyến có metadata2026 trong snapshot local. Một kết quả web cache trang chuyên tuyến hiển thị ngày cũ2024 trong lúc mở, nên ngày trong bộ dựa vào datePublished của snapshot đã lưu và được validator đối chiếu; đây vẫn chỉ là ngày công bố metadata, không bảo đảm giá còn hiệu lực hoặc quote ràng buộc. Không sửa snapshot để khớp cache.
- Bảng TTL có các nhãn Quế Võ1/2/3, Tiên Sơn, Yên Phong1/2, Đại Đồng, Hạp Lĩnh. Lưu ứng viên theo đúng nhãn và chỉ rõ các alias/phân khu còn mơ hồ. Trang chuyên tuyến có phạm vi2 chiều/Lạch Huyện nhưng không chốt giá từng ô cho đúng TC-HICT.
- VTM ghi rõ tham khảo và chưa VAT/nâng hạ; không biến khung tỉnh thành giá từng KCN, không tự chốt mẫu số tính tiền chưa nêu trong bảng.
- ANT là bài2025; lưu năm, cơ sở đơn vị triệu VND/container, các khoản loại trừ/phụ phí và ngưỡng điều kiện. Không kéo hiệu lực sang2026 hoặc ghép phụ phí ANT vào cước TTL.
- HL có tên mục “bài toán mô phỏng”; cả cước đường dài và kéo ngắn vào ICD giữ loại illustrative, không gọi là báo giá doanh nghiệp đã xác minh. Không thu giá gói đa phương thức vào cước xe.
- Vinalogs là đầu mối dịch vụ không có giá số trong phần kiểm; không liên hệ để xin báo giá. Hoa Tiêu tự ghi chi phí xe là giả định, loại khỏi bảng reference giá.
- Kết quả khác gồm báo chí, cước sà lan/local charges, cước Bắc–Nam, mua bán vỏ container, bốc xếp, LCL và nguồn mô phỏng. Không dùng thay thế cước đầu kéo khô có hàng của16OD. Không tải thêm dữ liệu ngoài phạm vi hoặc sửa HANDLING_PRICE.

## Giới hạn kết luận

Không tìm thấy báo giá công khai đủ toàn bộ OD/cỡ/chiều xuất/phạm vi/hiệu lực trong lượt tìm có giới hạn này; không khẳng định thị trường không có giá.32 ô MISSING là kết quả thiếu bằng chứng đủ điều kiện, không phải kết quả tính chi phí0.

Giữ nguyên nhánh `feat/tv2-logistics-data`, HEAD755a40ec7e21431a60ec57163033c6abbf2b64b0. Snapshot239 file bảo vệ chụp trước khi sửa dữ liệu cũ; bao gồm toàn bộ HANDLING_PRICE và routing v1, thêm mã handling/tests và kế hoạch thu thập. Mọi thao tác mới nằm trong bộ ROAD_PRICE/code/tests mới và cập nhật memory. Không commit/push/stash hoặc gửi thư/tin nhắn.
