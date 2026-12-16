# TV2 — BARGE_PRICE v1

Mốc đánh giá: **23/11/2026** tại Việt Nam. Bộ này có **2 mức cước trong thời hạn ghi trên tài liệu đang được MSC liên kết**, và **2 dòng lịch sử** từ tài liệu người dùng chỉ định. Nguồn chính thức của carrier đã đọc được qua công cụ web; file PDF gốc chưa tải local được, phần QA hình ảnh chưa hoàn tất. Không nâng logistics_ready hoặc đưa giá tự động vào F5.

## Giá và hiệu lực đã đối chiếu

| Tài liệu MSC | 20’ DV | 40’ DV/HC | Đơn vị / thuế | Hiệu lực ghi trong PDF | Vai trò tại ngày đánh giá |
|---|---:|---:|---|---|---|
| File tháng05/2026 người dùng dẫn | 70 USD | 100 USD | USD/container; inclusive of TAX | 01/05/2026–30/06/2026 | **HISTORICAL_REFERENCE** |
| File tên tháng08/2026, đang được trang MSC Việt Nam liên kết | 70 USD | 100 USD | USD/container; inclusive of TAX | 01/05/2026–31/12/2026 | **WITHIN_PUBLISHED_VALIDITY**, áp dụng booking còn chờ xác nhận |

Hai bản đều tại **PDF trang4/4, mục4 và5**, hàng20’DV/40’DV-HC trong bảng Container Type/Fee. Khác biệt quan trọng là ngày kết thúc hiệu lực; không tự kéo bản tháng05 sang tháng11 dù giá giống nhau. Không suy ngày phát hành từ tên file08; chỉ lưu filename làm version_hint. Không dùng giá ở trang3 dành cho Vũng Tàu/Đồng Nai hoặc loại reefer/DG thay cho tuyến Hải Phòng khô.

- [MSC Việt Nam — mục ICDs and barge fees](https://www.msc.com/en/local-information/asia-pacific/vietnam).
- [PDF bản tháng05](https://www.msc.com/-/media/files/msc-cargo/local-information/asia-pacific/vietnam/export-barge-fee---05%2C-d-%2C2026.pdf?hash=A7ADE673F22EA72E31C1A42809F49540&rev=-1).
- [PDF đang được liên kết, tên tháng08](https://www.msc.com/-/media/files/msc-cargo/local-information/asia-pacific/vietnam/export-barge-fee---08,-d-,2026.pdf?hash=F8F404DA3A7712C53BD99FA034ECB167&rev=a7c696c6ea27420095d3990e00afe6cc).

`inclusive of TAX` xác nhận giá công bố đã gồm thuế theo cách ghi của MSC. PDF không tách VAT hay thuế suất, nên không tự gán8%/10%, không chia giá để tìm giá trước thuế. Giữ USD gốc; VND và tỷ giá đều để trống.

## Bằng chứng về tuyến, chiều và hàng

Trang4 mục4 ghi từ ICD tới POL Hải Phòng với nhóm terminal **NDV / HICT / HTIT / HHIT**, liệt kê **ICD Que Vo** trong điểm chấp nhận **laden drop-off**, mục hàng **Dry Container**. Vì vậy văn bản xác nhận phạm vi biểu cước có **chiều xuất ICD Quế Võ → HICT cho container khô có hàng**.

Đây là phạm vi biểu cước carrier MSC, không tự thành mức giá phổ quát cho mọi hãng tàu, nhà vận hành hay booking. Cần xác nhận booking/điểm nhận/terminal và thời điểm lô thực sự sử dụng dịch vụ. Hai mã bến ICD001_BERTH/PORT001_BERTH chỉ là liên kết với điểm nghiên cứu đang PENDING; tài liệu giá không xác minh tọa độ bến.

Không lấy export PDF để chứng minh chiều nhập. Không suy một chuyến sà lan hiện có lịch chạy, giờ cắt hàng, ETA, chỗ trống hoặc năng lực tiếp nhận từ việc có bảng phí.

Đã tìm thêm [brochure CMA CGM2026](https://www.cma-cgm.com/assets/public/documents/INTERMODAL%20VIETNAM%202026.pdf) có mạng kết nối ICD Quế Võ–Hải Phòng. Tài liệu này không cung cấp cước đúng HICT và không được dùng để chốt lịch vận hành tại ngày đánh giá. Trong lượt tìm có giới hạn này chưa tìm thấy một biểu cước chính thức khác mới hơn đủ điều kiện thay thế liên kết tháng08 của MSC.

## Cước sà lan, nâng hạ và THC khác nhau thế nào

- **Cước sà lan MSC**: phí carrier công bố theo từng container cho dịch vụ export/drop-off ở ICD được chấp nhận. Không phải báo giá thuê nguyên tàu/chuyến hoặc chi phí đội sà lan của dự án.
- **Nâng/hạ ICD**: tác nghiệp thiết bị đưa container giữa xe/bãi/sà lan tại ICD. Bản barge fee p4 không có bảng kê cho biết tác nghiệp nào đã nằm trong70/100USD, ai chịu từng phần.
- **Nâng/hạ HICT**: tác nghiệp dỡ sà lan vào bãi hoặc tác nghiệp khác tại terminal. Có biểu terminal riêng trong HANDLING_PRICE nhưng không vì thế mà mặc định cộng vào giá carrier.
- **THC của MSC**: [PDF Export Local Charges](https://www.msc.com/-/media/files/msc-cargo/local-information/asia-pacific/vietnam/msc-vietnam_export-local-charge.pdf?hash=EEA5D819D8282BC9BCF86A189EEDD887&rev=9ebe78f8d6c148198084f71aa5e87753) có dòng Terminal Handling Charges ở trang1 và ghi chú thuế ở trang2. THC được công bố riêng không tự chứng minh phải cộng cả THC lẫn tất cả phí nâng hạ terminal. Chưa trích số THC vào cước sà lan và chưa xuất tổng cộng.
- **Phí hạ tầng công cộng**: khác phí khai thác terminal và cước vận chuyển. Phạm vi thu hộ/đã gồm hoặc điều kiện giảm phí vẫn chưa rõ trong gói MSC này.
- **Chặng rỗng, depot, vận tải xe, phí tàu và chi phí phát sinh**: chưa được p4 kê đầy đủ; không khẳng định đã gồm hoặc đã loại trừ.

`cost_boundaries.csv` ghi riêng từng thành phần. Các khoản chưa có bằng chứng bao gồm giữ UNVERIFIED, không gán0. Một sự kiện/bên chịu phí chỉ tính một lần; không cộng đồng thời giá trọn gói và các dòng đã bao gồm.

## Khả năng làm tham số kịch bản

**Có thể dùng70USD/20DV và100USD/40DV-HC làm ứng viên tham số nguồn cho kịch bản MSC trong thời hạn tài liệu**, nếu người xây dựng mô hình chốt rõ giả định dịch vụ và phạm vi chi phí. `scenario_candidates.csv` giữ2 giá gốc theo USD/container, `approved_for_model=false`, `auto_include=false`.

Chưa đủ để đưa thẳng vào F5 chạy theo VND:

1. Chưa có tỷ giá USD/VND có nguồn, ngày và quy tắc quy đổi được chọn; không tự lấy một giá thị trường hoặc tỷ giá gần đúng.
2. Chưa làm rõ booking MSC áp dụng và phần nâng hạ/THC/chặng rỗng đã nằm trong cước; chưa thể tổng hợp chi phí cửa-đến-cửa tránh tính trùng.
3. Mô hình thuê nguyên chuyến cần giá cố địnhF_j có căn cứ. Không nhân70/100USD với sức chở đoán để tạo giá thuê chuyến; không vừa tính cước carrier vừa tính thêm một khoản thuê nguyên chuyến trùng dịch vụ.
4. Chưa có lịch chuyến/ETA/capacity thực tế theo mùa và đường thủy/điểm bến đủ xác minh. Bảng giá không giải quyết những blocker này.

Nếu đánh giá sau31/12/2026 mà chưa có tài liệu mới, bản tháng08 cũng phải chuyển thành lịch sử; tests kiểm trường hợp này. Kịch bản lịch sử có thể giữ các mức cũ với đúng window, nhưng không ghi thành giá hiện hành.

## Bằng chứng, giới hạn và file đã tạo

- `tariffs.csv`:4 dòng, tách2 lịch sử và2 trong window tài liệu, có container/thuế/hiệu lực/chiều/nguồn/trang/trạng thái. `scenario_candidates.csv`:2 ứng viênUSD có điều kiện.
- `source_registry.csv`/`param_catalog.csv`:4 tham số giá trong namespace BARGE_PRICE_V1, cùng schema TV2. MSC là nguồn gốc chính thức của carrier; theo quy tắc repo dùng company_web/estimated/medium, không đổi sang dữ liệu cơ quan nhà nước. Main registry giữ nguyên byte.
- `evidence/*web*.json`, `sources.csv`: kết quả công cụ đọc trực tiếp tài liệu MSC/CMA, sourceURL, UTC thực kiểm tra và SHA256 bản trích xuất. SHA này **không phải SHA của PDF gốc**; queryhash trongURL cũng không phải SHA256 được kiểm trên file.
- `acquisition.json`: các lần tải trực tiếp thất bại và robots CMA. MSC trả403 local; robots qua web cho Allow:/ đối với tài liệu; không bypass kiểm soát truy cập. Một trích xuất local-charge lỗi được giữ là lỗi, không ghi accessed_at thành công.
- Phần giá/trang/điều kiện được kiểm trên văn bản PDF mà công cụ trả về. Đã yêu cầu screenshot nhưng adapter không cung cấp ảnh xem được; chưa hoàn tất kiểm hình/layout độc lập hoặc lưu nguyên byte PDF. Giữ giới hạn này trong validation, không tạo PDF/ảnh giả để lấp bằng chứng.
- `data_gaps.csv`:9 mục thiếu/chưa xác nhận. `facts.json`, `search_log.md`, `schema.json`, `manifest.json`, `protected_inputs.json`: dữ liệu tái lập và bảo toàn272file cũ.
- Mã mới `data/barge_price.py`, tests `data/tests/test_barge_price.py`; kết quả thực chạy ở `verification.md`.

Trạng thái tổng thể: **DOCUMENT_TEXT_CONFIRMED_SCENARIO_CONDITIONAL; logistics_ready=false; f5_ready=false**. Không sửa baseline, ROAD_PRICE, HANDLING_PRICE, F4/F5 hoặc stash; không commit/push, không liên hệ doanh nghiệp.
