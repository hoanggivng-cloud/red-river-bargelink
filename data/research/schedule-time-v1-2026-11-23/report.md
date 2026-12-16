# SCHEDULE & TIME v1 — Red River BargeLink

Ngày đối chiếu: 23/11/2026. Phạm vi TV2, nghiên cứu độc lập; không tích hợp F5.
Mọi kết quả `logistics_ready=false`, actual time `UNDETERMINED`.

## Bằng chứng và giới hạn

- **Có bằng chứng dịch vụ được chào cung cấp trên hành lang Quế Võ–Hải Phòng**: chiến dịch CMA CGM ghi năm 2026, tần suất quảng bá hai chuyến/tuần, hai chiều xuất/nhập và transit hai ngày. Tài liệu không chỉ rõ HICT trong cặp bến này, không nêu ngày giờ chuyến cụ thể. Không thể xác nhận một chuyến ICD Quế Võ → HICT đang chạy trong tuần chỉ từ tài liệu này. Nguồn: [CMA CGM](https://www.cma-cgm.com/assets/public/documents/SALES%20CAMPAIGN%20VIETNAM%20BARGE%20QUE%20VO%20VIA%20HAIPHONG_1.pdf), trang 1. Bản lưu là JSON kết quả đọc web, chưa phải PDF gốc hoặc kiểm tra hình ảnh. `accessed_at` ghi đúng thời điểm nhận trích xuất, không giả HTTP200.
- [Nam Dương](https://namduongjsc.com.vn/) giới thiệu mạng kết nối có HICT và Quế Võ. Các chặng được quảng bá không đủ chứng minh chuyến đơn trực tiếp Quế Võ–HICT hoặc còn chỗ. [Bài của chính doanh nghiệp](https://namduongjsc.com.vn/bai-viet/van-chuyen-container-bac-ninh-hai-phong) nêu khoảng 10 giờ chạy, ngoài xếp dỡ hai đầu. Đây là tham khảo hành lang, chưa phải thời gian đo của OD chính xác; confidence tối đa medium.
- [Tân Cảng Sài Gòn, diễn đàn 21/09/2026](https://saigonnewport.com.vn/tin-tuc/pdf/tin-tuc-chuyen-nganh/tan-cang-sai-gon-tai-dien-dan-logistics-vung-lan-vii-goc-nhin-ket-noi-hau-phuong-logistics-de-phat-huy-vai-tro-cang-cua-ngo-lach-huyen.html) mô tả kết nối hậu phương Quế Võ–Lạch Huyện; không phải lịch chuyến.
- **Biểu phí MSC chỉ là bằng chứng phạm vi giá**: bộ BARGE_PRICE v1 đã đọc có HICT trong danh sách cảng và 70/100 USD; không nhập biểu phí thành lịch chạy, không sửa `approved_for_model` hay dữ liệu cũ.
- [ePort HICT](https://eport.hict.net.vn/Home?page=1) đang hiển thị thông báo nhận hàng xuất không sớm quá bảy ngày so với ETA tàu biển, áp dụng từ 20/02/2025 (web lines 85–93). Đây là giới hạn mở nhận, không phải CY closing, SI/VGM cutoff hay thời gian lưu bãi miễn phí. Chưa xác nhận cách làm tròn theo ngày và booking cụ thể nên không tự chuyển thành cửa sổ chính xác ETA−168h. Thông báo áp dụng cổng tự động cho mọi tác nghiệp từ 01/12/2026 vẫn ở tương lai tại ngày kiểm tra; không coi đã có hiệu lực.
- [Tra cứu tàu HICT](https://eport.hict.net.vn/Ships) có trường closing tại cảng/ICD và dry drop-off. Phiên trực tiếp timeout; chỉ lưu search extract của giao diện, không tuyên bố đã truy vấn chuyến. Màn hình mặc định không có dữ liệu không có nghĩa là không có dịch vụ. Thiếu vessel/voyage/booking thực nên không điền ETD/ETA hoặc cutoff.
- [Hướng dẫn HHIT](https://hhit.com.vn/vnt_upload/document/01_2026/HD_Khai_bao_Booking_1.pdf) được tải PDF gốc và xem hình trang 8. Đây là ví dụ booking năm 2025 tại **HHIT**, khác HICT; loại khỏi thông số lịch hiện hành. Ví dụ cho thấy SI, VGM và port cutoff là các mốc riêng; không sao chép khách hàng, tàu hay ngày giờ ví dụ vào mô hình.

## Dữ liệu thực còn trống

`road_times.csv`: 16 OD từ ROUTING v1, cả thời gian chạy, chờ và xử lý thực đều MISSING, không dùng distance/speed để lấp. `actual_schedule.csv`: một OD ICD001_BERTH→PORT001_BERTH, không có chuyến xác nhận, ETD/ETA, lịch nhận, cutoff hoặc capacity. `source_parameters.csv`: bốn tham số tham khảo có provenance; mọi `auto_include=false` và `approved_for_model=false`. Tần suất quảng bá và transit không được nhập vào lịch thực.

Đọc trực tiếp nodes/routes OSM và route_audit của COST_MODEL; đối chiếu các bộ nguồn đã hoàn thành qua protected_inputs SHA256. Đọc HANDLING_PRICE/ROAD_PRICE/BARGE_PRICE/COST_MODEL trước khi xây mô hình; không sửa nguồn. KCN005 chỉ đại diện Yên Phong II-C. Tuyến OSM vẫn UNVERIFIED về xe container: raw KCN004/005→ICD có access=no; các tuyến PORT có maxweight20 và một số điều kiện hgv/maxheight. Tuyến lọc no/private không trở thành tuyến container hợp lệ.

## Phương pháp và giả định

Không có mẫu đo nên đây là **stress test xác định**, không phải phân vị xác suất, dự báo hay SLA. Không Monte Carlo và không tính xác suất lỡ tàu. Mỗi KCN và cả 20/40ft tạm dùng cùng tham số để thử logic, chưa hiệu chỉnh theo địa điểm/loại cont. Không suy thời gian từ quãng đường hoặc giả định tốc độ giao thông.

| Thành phần (giờ) | LOW | BASE | HIGH |
|---|---:|---:|---:|
| Chuẩn bị/xếp tại KCN | 0,5 | 1 | 2 |
| Chạy xe trực tiếp HICT | 3 | 4 | 6 |
| Chạy xe đến ICD | 1 | 1,5 | 3 |
| Chờ hàng xe tại HICT | 0,5 | 1 | 3 |
| Hạ/nhận container xe tại HICT | 0,5 | 1 | 2 |
| Chờ ICD | 0,5 | 1 | 3 |
| ICD nhận container | 0,5 | 1 | 2 |
| Xếp lên sà lan | 1 | 2 | 3 |
| Sà lan chạy | 10 | 14 | 20 |
| Chờ bến HICT | 1 | 3 | 8 |
| Dỡ/hoàn tất CY HICT | 1 | 2 | 4 |
| Dự phòng kế hoạch, ngoài thời gian vật lý | 0 | 1 | 2 |

Tất cả số trong bảng là synthetic. LOW sà lan dùng 10h làm giả thuyết tham khảo lỏng từ phát biểu doanh nghiệp, không nâng thành số đo. BASE/HIGH tăng mức stress do tác giả chọn; chưa có nguồn hiệu chỉnh. Transit hai ngày CMA chưa rõ bao gồm gì, **không cộng thêm** vào chuỗi chạy/xếp/dỡ. Hai chuyến/tuần không được biến thành thứ/ngày/giờ cố định hoặc thời gian chờ trung bình.

ROAD: `CY_ready = ready + factory_load + road_run + wait_open + queue + drop_process`.

MULTIMODAL: nhận ICD sau `ready + factory_load + feeder_run + wait_open + icd_queue + icd_receipt`; sau đó chờ đến thời điểm xếp và xếp xong trước ETD được chọn. Nếu bắt được chuyến: `CY_ready = ETD + barge_run + HICT_wait_open + berth_queue + unload_process`. `planned_ready = CY_ready + buffer`. Thời gian chờ được tính theo đồng hồ, không có một khoản waiting tổng cộng thêm lần nữa.

Điều kiện: nhận xong ICD ≤ min(ICD close, ICD cutoff); xếp xong ≤ ETD. Tại HICT, bắt đầu xử lý phải trong cửa sổ giả định và hoàn tất cộng buffer ≤ deadline. Dấu bằng được chấp nhận. Các mốc cutoff là quy ước kịch bản cần đổi theo booking thực, không tuyên bố luật tác nghiệp của terminal. Hàng đến trước giờ mở thì chờ; đến sau cutoff thì không đạt. Lỡ chuyến không tự lấy chuyến tiếp theo từ tần suất quảng bá; bỏ trống giờ đến/CY và tổng thời gian còn lại.

Deadline ở đây là **hoàn tất CY sẵn sàng tại HICT**, không phải ETD tàu biển. Chưa có cutoffs SI, VGM, customs, sức chở và xác nhận booking nên vượt kiểm tra vật lý vẫn chưa đảm bảo xuất tàu.

## Kết quả thử nghiệm có điều kiện

Toàn bộ đồng hồ sau là **fixture giả lập**, không phải lịch sà lan thật. Chuyến chọn: 24/11/2026 10:00 giờ Việt Nam. ICD mở 23/11 08:00, nhận xong trước 24/11 08:00. HICT xe mở 23/11 07:00, đóng nhận 25/11 10:00; HICT sà lan mở 24/11 07:00, đóng 25/11 17:00. Các cửa sổ không suy từ chính sách bảy ngày. Timestamps lưu UTC, hiển thị UTC+7.

EARLY_STANDARD: hàng sẵn 23/11 07:00, deadline 25/11 12:00.

| Phương án | LOW | BASE | HIGH |
|---|---|---|---|
| ROAD, giờ vật lý | 4,5h → 23/11 11:30 | 7h → 23/11 14:00 | 13h → 23/11 20:00 |
| ROAD, gồm buffer | 4,5h, đạt | 8h, đạt | 15h, đạt |
| MULTIMODAL, giờ vật lý | 39h → 24/11 22:00 | 46h → 25/11 05:00 | 59h → 25/11 18:00 |
| MULTIMODAL, gồm buffer | 39h, đạt | 47h, đạt | 61h, trễ |

Chờ đến lúc xếp tại ICD lần lượt 23,5/20,5/14h, phát sinh vì chọn chuyến hôm sau; đã tách khỏi thời gian chạy và xếp.

LATE_STANDARD: hàng sẵn 23/11 23:00, cùng chuyến và deadline: ROAD cả ba đạt; MULTIMODAL LOW/BASE bắt kịp, HIGH lỡ chuyến (không điền thời điểm đến giả). EARLY_TIGHT: sẵn 23/11 07:00, deadline 23/11 18:00: ROAD LOW/BASE đạt, HIGH trễ; MULTIMODAL cả ba trễ.

Với cửa sổ này, hạn sẵn hàng để kịp chuyến được chọn: LOW 24/11 05:30; BASE 24/11 03:30; HIGH 23/11 21:00 (giờ Việt Nam). Đây là hạn bắt chuyến, chưa đủ bảo đảm deadline: HIGH dù bắt được vẫn đến quá deadline chuẩn. Ngưỡng tổng quát: `ready ≤ min(ICD cutoff, ICD close, ETD−load) − (factory + feeder + ICD queue + receipt)`; đồng thời cửa mở phải cho phép nhận kịp. Đa phương thức đáp ứng khi bắt kịp chuyến, tiếp nhận HICT hợp lệ và `ETD + run + wait_open + berth_queue + unload + buffer ≤ deadline`.

8 KCN × 2 loại cont × 3 kịch bản × 3 fixture × 2 phương án = 288 trường hợp. Kết quả thực chạy và số đạt/trượt đọc tại validation.json, không coi tỷ lệ synthetic là xác suất vận hành. `time_components.csv` lưu từng đoạn thời gian không chồng lấn. Ngưỡng cho deadline và cho bắt chuyến được lưu riêng.

## Thiếu gì để dùng thực tế

Xem data_gaps.csv: lịch chuyến công khai đúng OD, ETD/ETA cập nhật, booking tàu biển và ETA/CY cutoffs; quy tắc nhận sà lan tại HICT; SI/VGM/customs và ngày nghỉ/giờ làm; thời gian chạy/chờ/xếp dỡ có mẫu, mùa và biến động; tình trạng xe và quyền đi container theo hạn chế OSM; sức chở còn chỗ và xác nhận ICD/cảng. Có thể bổ sung bằng dữ liệu công khai, thông báo hãng tàu, lịch cảng và EIR đã khử thông tin cá nhân; không phụ thuộc phỏng vấn và không liên hệ doanh nghiệp trong bước này. Không kết luận khả thi vận hành.

## Tái lập và kiểm thử

Chạy từ repo: `.tools/road-routing/Scripts/python.exe data/schedule_time.py`, sau đó cùng lệnh thêm `--check` để tính lại trong bộ nhớ và so byte/hash, không gọi mạng. `manifest.json` có SHA256 code/config/evidence/outputs; `protected_inputs.json` bảo vệ dữ liệu cũ. Thời điểm creation là sự kiện tạo mô hình local, không phải truy cập nguồn web. Source registry phiên bản này giữ 21 cột hiện có, tách official/company reference và synthetic/derived; `local-calculation://` không phải URL nguồn bên ngoài.

Test: `.tools/road-routing/Scripts/python.exe -m unittest discover -s data/tests -p test_schedule_time.py -v`. Kết quả chạy thật ghi verification.md/tests.log. `validation_status=PASS` chỉ xác nhận nội bộ schema/provenance/arithmetic/hashes; không thay thế test suite hoặc VERIFIED logistics. Không sửa baseline/ROUTING/HANDLING_PRICE/ROAD_PRICE/BARGE_PRICE/COST_MODEL/F4/F5/stash, không commit/push.
