# TV2 — ROAD_PRICE v1

Mốc kiểm tra theo ngày địa phương: **23/11/2026**. Phạm vi: container khô có hàng20ft/40ft, chiều xuất từ8 KCN trong `identity-routing-v1-2026-11-22` đến `ICD001_GATE` hoặc `PORT001_GATE` TC-HICT.

**Kết quả: 0 giá đủ điều kiện đúng OD; 32/32 ô giá bắt buộc MISSING.** Đã thu24 bản ghi giá tham khảo:22 cước chính và2 phụ phí, từ4 nhà cung cấp có công bố số. Có7 trang nguồn được lưu; trang thứ hai của TTL không tính là nhà cung cấp độc lập hoặc báo giá mới.

Không đồng nhất việc truy xuất được một trang doanh nghiệp với việc đã có báo giá ràng buộc, đúng hai cổng, đúng chiều xuất và còn hiệu lực. Bộ này **F5 NOT READY, logistics_ready=false**; không tự gán số0, giá bình quân, hoặc cước theo km.

## Các giá công khai tìm được

### TTL Cargo Max — công bố tháng11/2026

Nguồn chính: [bảng trucking từ cảng Hải Phòng](https://mlc-ttl.com/bang-gia-trucking-container-khu-vuc-hai-phong-moi-nhat/). Snapshot HTML và metadata công bố13/11/2026, bảng ghi giá dầu12/11/2026. Giá theo VND/container, giữ nguyên số của nhà cung cấp, không tự điều chỉnh theo giá dầu hiện tại.

| Nhãn trong nguồn | Gợi ý liên hệ điểm nghiên cứu | 20DC | 40DC/HC | Giới hạn |
|---|---|---:|---:|---|
| KCN Quế Võ1 | KCN001 | 4.674.000 | 4.981.500 | Có tên KCN, chưa đúng cổng nghiên cứu/cảng TC-HICT |
| KCN Quế Võ2 | KCN002 | 4.674.000 | 4.981.500 | Như trên |
| KCN Quế Võ3 | KCN003 | 4.674.000 | 4.981.500 | Như trên |
| KCN Yên Phong1 | KCN004 | 4.797.000 | 5.166.000 | Phạm vi tên gọi cần đối chiếu |
| KCN Yên Phong2 | KCN005 | 4.797.000 | 5.166.000 | Không xác nhận riêng phân khuII-C; không mặc định đại diện điểm KCN005 |
| KCN Tiên Sơn | KCN006 | 4.797.000 | 5.166.000 | Chưa xác nhận cổng/kho và chiều xuất |
| KCN Đại Đồng | KCN007 | 4.797.000 | 5.166.000 | Tên rút gọn, chưa xác nhận Đại Đồng–Hoàn Sơn/điểm đã chọn |
| Hạp Lĩnh | KCN008 | 4.797.000 | 5.166.000 | Chưa đủ để xác nhận KCN Nam Sơn–Hạp Lĩnh/điểm đã chọn |

**Chưa rõ VAT, BOT/cao tốc, phụ phí, lấy/trả rỗng, nâng hạ và hiệu lực thương mại.** Không lấy ngày cập nhật bài làm ngày hiệu lực báo giá. Bảng chính viết “từ cảng Hải Phòng”, chưa chỉ đích TC-HICT. [Trang cùng nhà cung cấp về tuyến Bắc Ninh](https://mlc-ttl.com/van-tai-hang-hoa-cang-hai-phong-bac-ninh-chuyen-tuyen/) mô tả vận tải2 chiều và có nhắc Lạch Huyện trong phạm vi dịch vụ, nhưng không xác nhận từng giá bảng áp dụng xuất vào đúng TC-HICT. Không đảo chiều giá hoặc gán thêm phụ phí của hãng khác để tạo giá HICT.

### VTM Logistics — bài công bố20/07/2026

[Nguồn](https://vantaihaiphong.com.vn/blog/bai-49-van-tai-container-hai-phong-bac-ninh.php):20ft khô **2.300.000–3.200.000 VND**,40ft khô **3.200.000–4.500.000 VND**. Nguồn nói rõ giá tham khảo, chưa VAT, chưa nâng hạ. Chưa rõ BOT/cao tốc; không có ngày hiệu lực và giá riêng từng KCN/TC-HICT. Bảng này chưa diễn đạt rõ mẫu số tính tiền mỗi container/chuyến nên `unit=VND/UNVERIFIED_BASIS`, không tự chuẩn hóa thành chi phí một lô.

### ANT VINA — tham khảo năm2025

[Nguồn](https://antvina.com/cuoc-dich-vu-van-tai-container-hai-phong/), metadata30/07/2025:

- Bắc Ninh:20ft **3.900.000–4.500.000 VND/container**;40ft **4.300.000–4.800.000 VND/container**. Bảng dùng triệu đồng/cont; đổi đơn vị chính xác bằng Decimal, không suy ra cước mới.
- Chưa gồm VAT, nâng hạ, phí đường cấm, bồi dưỡng bốc xếp nếu có. BOT/cao tốc không được xác nhận đã gồm. Khoản trả hộ thanh toán theo chứng từ.
- Phụ thu lấy/hạ tại khu vực Lạch Huyện **200.000–300.000 VND/chuyến**; không coi là biểu phí riêng TC-HICT hoặc phí terminal đã được xác minh.
- Lưu xe quá8tiếng: **1.000.000 VND/ca**, không đổi thành đơn giá giờ.
- Bảng dựa trên dầu Diesel19.000 VND/lít, hàng nhẹ/tiêu chuẩn; hàng trên23tấn hoặc quá khổ cần mức khác. Đây là điều kiện giá của nhà cung cấp, không phải xác nhận quyền lưu thông trên các tuyến OSM.

Không có xác nhận tiếp tục hiệu lực2026. Không ghép giá ANT năm2025 với giá TTL/VTM để tạo báo giá mới.

### HL Shipping — ví dụ mô phỏng, không phải báo giá

[Nguồn](https://hlshipping.com/vi-sao-container-qua-cang-hai-phong-phu-thuoc-98-duong-bo/), metadata công bố25/09/2026. Chính tiêu đề mục gọi là bài toán mô phỏng lô50container40ft xuất từ nhà máy Bắc Ninh ra Lạch Huyện:

- Đi thẳng đường bộ: **4.500.000–4.800.000 VND/chuyến xe**, bài nói đã gồm BOT. VAT, các khoản terminal và lấy/trả rỗng chưa rõ.
- Kéo ngắn ra ICD Quế Võ: **khoảng1.200.000 VND/container**, đặt trong ví dụ40ft; không có địa chỉ nhà máy/cổng hay hiệu lực báo giá.

Hai dòng giữ `ILLUSTRATIVE_CASE_NOT_QUOTATION`, confidence low và `auto_include=false`. Không nhân giá kéo ngắn cho8 KCN, không suy giá20ft hoặc cước theo km. Giá trọn gói xe+sà lan+nâng hạ trong cùng ví dụ nằm ngoài ROAD_PRICE, không đưa vào cước xe.

## Nguồn không tạo thêm giá

- [Vinalogs](https://www.container-transportation.com/van-tai-container-hai-phong.html) nêu phạm vi dịch vụ các KCN, nhưng yêu cầu liên hệ để có giá chính xác; không có giá số đủ điều kiện trong phần được kiểm. Chỉ lưu làm đầu mối xác nhận, chưa liên hệ.
- [Hoa Tiêu Logistics](https://hoatieulogistics.vn/sa-lan-hay-xe-container-online) nói chi phí xe là giả định, có công cụ tính theo km và các ô sửa được. Loại khỏi tập báo giá; không chạy simulator để tự điền ROAD_PRICE.
- Chỉ mục terminal và HANDLING_PRICE là phí tác nghiệp cảng/ICD, không thay cho cước xe. Không sửa bộ HANDLING_PRICE hoặc lấy số của bộ đó làm cước kéo.

## Ma trận còn thiếu và điều kiện F5

`prices.csv` có32 khóa duy nhất =16OD×2cỡ. Mỗi KCN có hai đích và hai ô20/40, toàn bộ giữ MISSING:

| KCN nghiên cứu | TC-HICT20/40 | ICD Quế Võ20/40 |
|---|---|---|
| KCN001 Quế VõI | MISSING / MISSING | MISSING / MISSING |
| KCN002 Quế VõII | MISSING / MISSING | MISSING / MISSING |
| KCN003 Quế VõIII | MISSING / MISSING | MISSING / MISSING |
| KCN004 Yên Phong | MISSING / MISSING | MISSING / MISSING |
| KCN005 Yên PhongII-C | MISSING / MISSING | MISSING / MISSING |
| KCN006 Tiên Sơn | MISSING / MISSING | MISSING / MISSING |
| KCN007 Đại Đồng–Hoàn Sơn | MISSING / MISSING | MISSING / MISSING |
| KCN008 Nam Sơn–Hạp Lĩnh | MISSING / MISSING | MISSING / MISSING |

Các giá tham khảo chỉ là candidate có mã liên kết và lý do loại cho từng ô; giá/phạm vi/URL báo giá đúng OD còn thiếu được để trống, không gắn URL tham khảo như một báo giá đã chốt. Thời điểm thực truy cập nguồn nằm ở `reference_prices.csv`, `sources.csv`, `acquisition.json`. UTC22/11 buổi tối trong nhật ký tương ứng ngày23/11 tại Việt Nam.

Để F5 có cước xe sử dụng được, cần xác nhận qua nguồn có thể truy vết:

1. Kho/cổng lấy container trong từng KCN, đúng phân khuII-C cho KCN005; đích nhận container xuất TC-HICT hoặc ICD Quế Võ, không chỉ “Hải Phòng”.
2. Đơn giá20DC và40DC/HC hàng khô có hàng, tải trọng hàng/tổng trọng lượng, chiều xuất và đơn vị một cont/một chuyến/vòng xe; giá không cần hai xe ghép hoặc số lượng tối thiểu chưa biết.
3. Ngày bắt đầu/kết thúc hiệu lực2026, cơ sở điều chỉnh nhiên liệu, điều kiện sản lượng/lịch xe và mùa cao điểm.
4. VAT và từng khoản đã gồm/chưa gồm: BOT/cao tốc, nhiên liệu/tài xế, lấy/trả vỏ rỗng, phí cổng/đăng ký, nâng hạ hai đầu, hạ tầng, chờ/lưu xe, ngoài giờ và trả hộ.
5. Phân biệt cước kéo thuần với gói đã có ICD/sà lan/nâng hạ; một sự kiện chỉ tính một lần, không vừa cộng all-in vừa cộng lại HANDLING_PRICE.

Danh sách câu hỏi cụ thể có ở `questions_for_carrier.md`; **chưa gửi cho doanh nghiệp**. Việc tìm giá công khai vẫn tuân thủ quyết định không phỏng vấn/xin báo giá riêng. Không có số liệu khẳng định mọi giá trên thị trường đều thiếu; kết luận chỉ trong phạm vi nguồn và truy vấn đã kiểm.

Ngoài giá, routing v1 vẫn PENDING/logistics_ready=false và còn các hạn chế/quyền lưu thông chưa xác nhận. Có đủ cước cũng không tự làm toàn bộ F5 đủ điều kiện vận hành.

## Lưu trữ và kiểm chứng

- `reference_prices.csv`:24 bản ghi giá/khung giá và phụ phí, đầy đủ source URL/UTC/quote/locator, VAT, phí đường bộ, bao gồm/loại trừ, ngày công bố và khoảng trống hiệu lực.
- `source_registry.csv`/`param_catalog.csv`: namespace ROAD_PRICE_V1, cùng cột TV2; chỉ đăng ký số thực có nguồn. Main registry/catalog giữ byte cũ do đang là input đã hash của bộ trước.
- `observations.json`: khai báo lựa chọn dòng nguồn, phạm vi/alias và giá đoạn văn. Bảng TTL/VTM/ANT được đọc lại từ HTML gốc khi build/check; riêng triệu VND chỉ đổi đơn vị, không nội suy.
- `sources.csv`/`acquisition.json`/`evidence/`:7 trang gốc, robots, URL, accessed_atUTC thật, SHA256. Cập nhật trang không bị đổi thành hiệu lực thương mại.
- `data_gaps.csv`:32 ô chưa có báo giá đúng OD và thông tin cần xác nhận. `schema.json` ghi0 accepted/32 missing và F5NOTREADY.
- `manifest.json` và `protected_inputs.json`: hash dữ liệu mới và239 file cũ, bao gồm routing v1, HANDLING_PRICE, baseline và code được bảo vệ. Không thay expected hash lịch sử.
- Mã mới `data/road_price.py` và tests `data/tests/test_road_price.py`. Lệnh tái lập `.tools/road-routing/Scripts/python.exe data/road_price.py --check`; kết quả thực chạy ghi ở `verification.md`.

Không sửa baseline/routing/HANDLING_PRICE/F4/F5/stash, không commit/push. Bộ nghiên cứu chưa tích hợp production hoặc cấp giá đầu vào cho optimizer.
