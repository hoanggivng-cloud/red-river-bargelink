# Thông tin cần hỏi/xác nhận về cước xe — CHƯA GỬI

Tài liệu chuẩn bị theo yêu cầu ROAD_PRICE; không phải thư đã gửi, không phải báo giá. Ưu tiên yêu cầu dẫn tới biểu giá hoặc văn bản có thể lưu làm bằng chứng công khai. Không tự liên hệ doanh nghiệp trong tác vụ này.

## Phạm vi đề nghị xác nhận

Với mỗi dòng bên dưới, cần tách20DC và40DC/HC, container khô có hàng, **chiều xuất từ KCN tới cổng nhận hàng**. Điểm nghiên cứu được dẫn đúng ID trong bộ routing v1; cần doanh nghiệp xác nhận cổng/kho thực tế thay vì mặc định tọa độ nghiên cứu là cổng chính thức.

| Điểm đầu | Đích1 | Đích2 | Điều cần làm rõ ở điểm đầu |
|---|---|---|---|
| KCN001 Quế VõI | ICD001_GATE | PORT001_GATE TC-HICT | Kho/cổng lấy hàng trong KCN |
| KCN002 Quế VõII | ICD001_GATE | PORT001_GATE TC-HICT | Giai đoạn/phạm vi và kho/cổng |
| KCN003 Quế VõIII | ICD001_GATE | PORT001_GATE TC-HICT | Kho/cổng lấy hàng |
| KCN004 Yên Phong | ICD001_GATE | PORT001_GATE TC-HICT | Có đúng phạm vi “Yên Phong1” trong bảng tham khảo không |
| KCN005 Yên PhongII-C Viglacera | ICD001_GATE | PORT001_GATE TC-HICT | Chỉ phân khuII-C, không báo giá chung mọi phân khuII |
| KCN006 Tiên Sơn | ICD001_GATE | PORT001_GATE TC-HICT | Kho/cổng và đường xe vào |
| KCN007 Đại Đồng–Hoàn Sơn | ICD001_GATE | PORT001_GATE TC-HICT | Không dùng nhãn “Đại Đồng” rút gọn nếu chưa đối chiếu |
| KCN008 Nam Sơn–Hạp Lĩnh | ICD001_GATE | PORT001_GATE TC-HICT | Không coi địa danh “Hạp Lĩnh” là đủ xác định KCN |

## Câu hỏi cho từng OD/cỡ container

1. Đây có phải giá cho container khô **có hàng xuất** từ đúng điểm đầu tới đúng cổng TC-HICT/ICD Tân Cảng Quế Võ không? Cảng/ICD có nhận booking/hãng tàu này không?
2. Đơn giá bằng VND là bao nhiêu? Đơn vị mỗi container, chuyến một chiều hay một vòng xe?40DC và40HC có cùng giá không? Có điều kiện ghép xe, số lượng tối thiểu hoặc chỉ áp dụng khi có hàng chiều về không?
3. Cước bắt đầu tại đâu: lấy vỏ rỗng tại depot, kéo về nhà máy, chở hàng ra cổng và trả vỏ sau đó gồm những chặng nào? Ai chỉ định depot, khoảng cách depot phát sinh được tính thế nào?
4. Khối lượng hàng, trọng lượng cả vỏ và tổ hợp xe nào được áp dụng? Có phụ thu hàng nặng, điều kiện đường/giờ vào nhà máy hoặc TC-HICT/ICD không?
5. Giá đã/chưa VAT? Thuế suất và ngày lập hóa đơn nào? Có bảng giá hoặc văn bản lưu được với URL, ngày phát hành và hiệu lực từ/đến không?
6. Nhiên liệu, tài xế, BOT/cao tốc và phí cầu đường đã gồm chưa? Có phụ thu Lạch Huyện riêng không? Nếu có, khoản đó là vận tải hay thu hộ terminal, dựa trên chứng từ nào?
7. Nâng/hạ tại kho, ICD và HICT, phí cổng/đăng ký, hạ tầng Hải Phòng, cân/VGM, kiểm hóa và khai hải quan nằm trong cước hay tách riêng? Ai chịu từng khoản?
8. Miễn chờ bao lâu, tính chờ từ mốc nào? Phí vượt thời gian tính theo giờ/ca/ngày ra sao? Ngoài giờ, qua đêm, ngày lễ, hủy chuyến hoặc đổi booking tính thế nào?
9. Giá áp dụng trong khoảng ngày nào năm2026? Biến động nhiên liệu/sản lượng/mùa cao điểm có làm thay giá không? Cam kết điều xe/lịch giao nhận cần điều kiện nào?
10. Nếu là giá trọn gói xe+ICD+sà lan+nâng hạ, vui lòng chỉ rõ các sự kiện đã bao gồm để không cộng lại HANDLING_PRICE/BARGE_PRICE. Nếu chỉ là cước xe, xác nhận rõ ranh giới dịch vụ.

Đối với TTL: xác nhận riêng việc giá ghi “cảng Hải Phòng” có áp dụng **xuất vào TC-HICT** hay không, VAT/BOT/hiệu lực và điểm đầu cụ thể. Đối với VTM: xác nhận thêm mẫu số tính tiền của giá bảng. Đối với ANT: cần xác nhận hiệu lực2026 thay cho bài2025. Đối với HL: cần một công bố giá thật; số trong bài toán mô phỏng không phải báo giá dùng cho OD.
