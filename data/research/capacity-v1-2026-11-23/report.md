# CAPACITY v1 — Red River BargeLink

Đối chiếu nguồn ngày 23/11/2026. Phạm vi TV2, chiều xuất ICD Quế Võ → TC-HICT. Không tích hợp F5. Toàn bộ `logistics_ready=false`, `f5_ready=false`. Dữ liệu actual giữ MISSING/UNVERIFIED; vượt kiểm tra giả định không là xác nhận khai thác.

## 1. Sức chở có nguồn và phạm vi xác minh

| Phương tiện/thông tin | Sức chở công bố | Trọng tải công bố | Phạm vi |
|---|---:|---:|---|
| Tân Cảng 011 | 96 TEU | 2.500 tấn | Nguồn chính thức Tân Cảng năm 2022; tham khảo lịch sử |
| Tân Cảng 012 | 96 TEU | 2.500 tấn | Cùng tài liệu năm 2022; chưa có chứng thư hiện hành |
| Nam Dương 54 | 72 TEU | 1.689,6 tấn toàn phần | Website đơn vị khai thác, năng lực cập nhật 08/2026; confidence medium |
| Nam Dương 98 | 72 TEU | MISSING | Không gán trọng tải của Nam Dương54 sang98 |
| Bến ICD Quế Võ | Nhận sà lan đến128 TEU | Không phải tải tàu | Công bố Tân Cảng25/02/2023; giới hạn tiếp nhận lịch sử |

Nguồn chính thức [Tân Cảng, 19/04/2022](https://saigonnewport.com.vn/tin-tuc/pdf/hoat-dong-kinh-doanh/cong-ty-co-phan-van-tai-thuy-tan-cang-ha-thuy-thanh-cong-2-sa-lan-moi.html) mô tả cặp sà lan mới96TEU, trọng tải2.500t. Giữ nguyên ý nghĩa công bố “trọng tải”; chưa xác minh chứng thư đăng kiểm hoặc cargo allowance hiện tại. Nguồn [Nam Dương](https://namduongjsc.com.vn/) nêu72TEU mỗi sà lan và riêng thông số Nam Dương54; đây là tự công bố của đơn vị, không là chứng nhận sức chở chuyến. Không lấy năng lực tàu biển hàng rời14.000DWT của cùng công ty làm tải sà lan.

[Nguồn ICD năm2023](https://saigonnewport.com.vn/tin-tuc/hoat-dong-kinh-doanh/icd-tan-cang-que-vo-tiep-nhan-lo-cont-hang-cang-dich-dau-tien-cua-hang-tau-one.html) là năng lực tiếp nhận bến. Không lấy128TEU làm sức chở của mọi tàu hoặc số chỗ còn lại cho booking; các con số mới hơn từ nguồn thứ cấp chưa kiểm chứng gốc không được nhập làm giới hạn hiện hành.

`source_parameters.csv` có8facts (gồm lặp thông số theo từng tàu để giữ định danh); `source_documents.csv` có5HTML gốc, SHA256, UTC truy cập thật và robots. Registry/catalog phiên bản riêng theo schema21cột/7cột củaTV2. Không sửa main registry hay nguồn đã hoàn thành. Những UTC local-calculation là sự kiện tạo mô hình, không phải truy cập web.

## 2. Có xác nhận tàu và chỗ đúng Quế Võ → HICT không?

**Chưa có xác nhận hiện hành cho tàu/chuyến cụ thể hoặc sức chở khả dụng booking đúng OD.**

- [Bàn giao30/05/2022](https://saigonnewport.com.vn/tin-tuc/hoat-dong-kinh-doanh/van-tai-thuy-tan-cang-dua-vao-khai-thac-2-sa-lan-moi-tai-khu-vuc-phia-bac.html) mô tả những chuyến đầu từ Tân Cảng128 đến HICT và từ HICT lên ICD Quế Võ. Đây là lịch sử, chiều/đầu tuyến khác; không đảo chiều để coi là chuyến xuất Quế Võ→HICT năm2026.
- [Khảo sát công bố12/07/2022](https://saigonnewport.com.vn/tin-tuc/hoat-dong-kinh-doanh/cuc-duong-thuy-noi-dia-cung-tan-cang-sai-gon-khao-sat-tuyen-van-tai-hang-hoa-ket-noi-hai-phong-bac-ninh.html) có tàu Tân Cảng012 và xuất phát từ Quế Võ, nhưng đích là **Tân Cảng128**, không phải HICT; không chứng minh lịch khai thác thường kỳ hiện tại.
- Nam Dương công bố mạng kết nối Quế Võ/cụm Hải Phòng/HICT nhưng không gắn tàu với chuyến có thời điểm và chỗ còn lại. Công bố CMA CGM/MSC trong SCHEDULE/BARGE chỉ cung cấp bằng chứng dịch vụ quảng bá/phạm vi giá, không là vessel assignment hoặc booking inventory.
- Kết quả tìm thấy giao diện Maersk cho tên Tân Cảng012 nhưng khi mở chỉ có HTML khung/iframe, không có hàng lịch đọc được. Không nhập snippet ngày giờ thành lịch xác nhận. Dữ liệu AIS thứ cấp cũng không chứng minh container booking, chiều tuyến hay tàu được chỉ định cho OD.

`actual_capacity.csv` giữ trống vessel/voyage/ETD, nominal của chuyến, operational, available TEU và available mass. Các thông số tàu tham khảo nằm riêng tại `vessel_references.csv`; nominal có nguồn không tự động gán cho chuyến chưa định danh.

## 3. Ba tầng sức chở

1. **Danh định:** thông số TEU/trọng tải phương tiện được công bố; không bảo đảm số container thực xếp được với mọi cơ cấu20/40ft hoặc khối lượng.
2. **Vận hành:** giới hạn của đúng tàu và hành trình tại thời điểm đó, sau điều kiện mớn nước, tĩnh không, mùa, ổn định, thiết bị, sơ đồ xếp và chứng nhận. Hiện chưa có số thực.
3. **Khả dụng booking:** phần vận hành còn lại sau booking đã nhận và phần nhà khai thác giữ lại. Hiện chưa có inventory thực; không coi danh định bằng khả dụng.

Trọng tải/DWT không là khối lượng container được phép nhận: còn nhiên liệu, nước, vật tư và các tải khác. Khối lượng container để kiểm tra phải gồm **hàng + vỏ container**, không chỉ cargo payload. Chưa có chứng thư từng box, CSC hoặc giới hạn riêng20ft/40ft nên các trường này giữ MISSING. Không suy vị trí40ft hoặc số tầng chỉ từ TEU; kiểm tra TEU là điều kiện cần, chưa đủ thành sơ đồ xếp an toàn.

## 4. Giả định LOW/BASE/HIGH

LOW/BASE/HIGH biểu thị mức **sức chở giả định tăng dần**, không phải mùa khô/lũ đã hiệu chỉnh, percentile hay xác suất. Dùng96TEU của lớp tàu lịch sử làm mốc nghiên cứu, không gán Tân Cảng012 thật cho chuyến.

| Thành phần TEU/chuyến | LOW | BASE | HIGH |
|---|---:|---:|---:|
| Danh định tham chiếu giả định | 96 | 96 | 96 |
| Giới hạn vận hành giả định | 72 | 84 | 96 |
| Booking đã nhận giả định | 36 | 24 | 12 |
| Nhà khai thác giữ lại giả định | 12 | 12 | 12 |
| **Còn khả dụng cho phân bổ mới** | **24** | **48** | **72** |

Giới hạn vận hành TEU bằng75%/87,5%/100% của96, chỉ là mức stress tác giả chọn, không có dữ liệu mùa để hiệu chỉnh. Các booking/hold là fixture rõ ràng, không lấy từ doanh nghiệp hoặc giả là inventory thực.

| Khối lượng gross (tấn/chuyến), đều synthetic | LOW | BASE | HIGH |
|---|---:|---:|---:|
| Ngân sách container gross vận hành | 1.200 | 1.600 | 2.000 |
| Gross booking đã nhận | 600 | 400 | 200 |
| Gross giữ lại | 200 | 200 | 200 |
| **Gross khả dụng cho lô mới** | **400** | **1.000** | **1.600** |

Ngân sách vận hành được chọn thấp hơn trọng tải lịch sử2.500t chỉ để tạo bài thử có ràng buộc khối lượng. Không tuyên bố chênh lệch là nhiên liệu thực, không tính cargo allowance bằng cách trừ DWT với tải phụ tự đoán. Các giá trị lưukg, dùngDecimal, không có random.

`assumptions.csv` ghi21tham số đầu vào; các mức khả dụng là số dẫn xuất, không giả định thêm lần nữa. `capacity_scenarios.csv` có6dòng: ba kịch bản × hai chuyến độc lập.

## 5. Kiểm theo từng chuyến và liên kết thời gian

Quy ước dự án:20ft=1TEU,40ft=2TEU. Với chuyếnj:

`used_TEU_j = Σ(quantity_20ft) + 2 × Σ(quantity_40ft) ≤ available_TEU_j`.

`used_gross_kg_j = Σ(quantity × gross_kg_per_container) ≤ available_container_gross_kg_j`.

Trong kịch bản: `available = operational − previous_booked − operator_hold`, áp riêng TEU và gross. Không trừ lại khối lượng/số TEU lô mới vào available trước khi tính used, không cộng lại booking cũ vào used. Giá trị thiếu không trở thành0; nếu một lô thiếu gross thì tổng gross để trống, chỉ biết cận dưới và trạng thái UNDETERMINED. Nếu riêng phần đã biết đã vượt giới hạn thì vẫn xác định FAIL. Giới hạn bằng được chấp nhận, remaining âm thể hiện mức vượt thay vì cắt về0.

API kiểm thêm giới hạn vị trí20/40ft và gross mỗi box **nếu được cung cấp**; bộ dữ liệu chính giữ trống vì thiếu nguồn. Tests có biến thể synthetic để kiểm logic này. 20/40ft khác hệ số TEU; không mặc định40ft có trọng lượng bằng hai20ft.

Hai chuyến **SYN_J1/SYN_J2**, tàu giả **SYN_BOAT_A/B**, cùng mốc khởi hành giả định của SCHEDULE & TIME v1:24/11/2026 10:00giờVN (03:00UTC). Hai tàu khác nhau được tạo rõ ràng để thử độc lập sức chở, không là hai chuyến có thật hoặc lịch suy từ hai chuyến/tuần. Dù cùng giờ, không gộp thành một nhóm sức chở. Các experiment/case/scenario là những phương án thay thế độc lập, không cộng booking giữa chúng.

Mỗi phân bổ tra đúng `origin × container_ft × scenario × time_fixture × MULTIMODAL` trong SCHEDULE & TIME v1; xác nhận timestamp chuyến trùng fixture. `allocation_time_checks.csv` lưu60liên kết và lý do thời gian từ bộ cũ. Capacity và time có kết quả riêng. HIGH có thêm chỗ nhưng vẫn có thể trễ deadline; LATE_GOODS HIGH lỡ chuyến dù đủ sức chở. Không sửa trạng thái capacity MISSING trong SCHEDULE v1, không cập nhật F5.

## 6. Các tình huống thử

| Case | Hàng mới trên chuyến | Kết quả kiểm aggregate |
|---|---|---|
| MIXED_FIT | 8×20ft +4×40ft =16TEU;272t | Cả ba mức đủ TEU/gross |
| TEU_EXACT_LOW | 8×20ft +8×40ft =24TEU;384t | Bằng hạn TEU LOW, được chấp nhận |
| TEU_OVER_LOW | 25×20ft =25TEU;250t | LOW thiếu1TEU; đủ gross |
| WEIGHT_OVER_LOW | 20×20ft =20TEU;600t | LOW đủ TEU nhưng vượt200t gross |
| LARGE_MIXED | 24×20ft +24×40ft =72TEU;1.152t | LOW/BASE vượt TEU và gross; HIGH đủ aggregate |
| PER_TRIP_TRAP | J1 chở60TEU/400t; J2 rỗng | BASE J1 vẫn vượt48TEU, dù hai chuyến cộng lại có96TEU |
| SPLIT_ACROSS_TRIPS | Mỗi chuyến30TEU/200t | LOW mỗi chuyến thiếu6TEU; BASE/HIGH đủ aggregate |
| UNKNOWN_GROSS | 20TEU, một lô chưa có gross | TEU kiểm được, khối lượng chưa kết luận; không tự báo đủ tải |
| LATE_GOODS | 16TEU/272t, hàng sẵn muộn | Capacity đủ; HIGH lỡ chuyến theo SCHEDULE |

Tất cả lô, số lượng, gross và phân bổ trong bảng đều synthetic; KCN005 vẫn chỉ Yên Phong II-C. Không dùng khách hàng thật. Có18lô giả thuộc8KCN,20phân bổ,9cases×3scenario×2chuyến=54dòng kiểm. Dòng chuyến rỗng được ghi rõ EMPTY_TRIP, không coi là giao hàng thành công. Số PASS/FAIL thực chạy lưu validation.json; không biến tỷ lệ bài thử thành tỷ lệ khả thi thực tế.

## 7. Còn thiếu gì?

Xem data_gaps.csv: vessel/voyage hiện tại đúng chiều xuất/OD; đăng kiểm, loadline và slot/bay plan20/40ft; operational limits theo mực nước/tĩnh không/mùa; gross allowance sau tải phụ; booking đã nhận/hold và inventory cập nhật từng chuyến; khối lượng gross thực của từng box; SI/VGM/customs/cutoffs/booking; xác nhận luồng và tiếp nhận bến. Không có dữ liệu này thì không nâng VERIFIED hoặc logistics_ready. Có thể bổ sung từ công bố đơn vị, lịch cảng, tài liệu kỹ thuật và dữ liệu khử thông tin cá nhân; không yêu cầu hoặc tiến hành phỏng vấn trong bước này.

## 8. Tái lập và kiểm thử

Từ repo: `.tools/road-routing/Scripts/python.exe data/capacity.py` tạo bộ; thêm `--check` tính lại trong bộ nhớ và so byte, không truy cập mạng. Manifest SHA256 code/config/evidence/outputs; protected_inputs bảo vệ toàn bộ bộ cũ và các file quan trọng. `python -m unittest discover -s data/tests -p test_capacity.py -v` kiểm các biên/ràng buộc, thiếu dữ liệu, nhiều lô/chuyến và provenance. Kết quả chạy thật ở verification.md/tests.log.

Đầu phiên Git đang ởmain7a0ab67, khác memory. Đã chuyển lại nhánhTV2 `feat/tv2-logistics-data` HEAD755a40e bằng git switch, giữ nguyên modified/untracked và stash. Không merge/reset/apply/pop/drop/commit/push. Không sửa baseline/ROUTING/PRICE/COST/SCHEDULE/F4/F5. Việc PASS ở đây chỉ là xác minh nội bộ dữ liệu tham khảo và mô hình synthetic; không xác nhận vận hành.
