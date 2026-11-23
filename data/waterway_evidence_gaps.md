# Waterway evidence gaps – ICD001_BERTH → PORT001_BERTH

Chỉ kiểm tra tài liệu đã lưu trong dự án, không tìm thêm hoặc liên hệ đơn vị khai thác. Distance, duration và barge_schedule đều NULL; operational_status=PENDING_VERIFICATION.

| Nguồn đã lưu | Bằng chứng hỗ trợ | Không chứng minh |
|---|---|---|
| ICD001: [ICD Tân Cảng - Quế Võ](https://saigonnewport.com.vn/cang-cong-ty/tan-cang-que-vo-icd) — `data/geospatial/evidence/a8f80aed4b4a95a4.html` | SOURCE_DOCUMENTED | Tuyến xuất ICD Quế Võ→TC-HICT hiện khai thác, chiều dài/thời gian/lịch chưa xác minh |
| BERTH001: [Bến thủy tại ICD Tân Cảng - Quế Võ (chưa định vị riêng)](https://saigonnewport.com.vn/tin-tuc/hoat-dong-kinh-doanh/chuyen-sa-lan-dau-tien-cap-icd-tan-cang-que-vo.html) — `data/geospatial/evidence/a5cda1c34b90f275.html` | HISTORICAL_CALL_DOCUMENTED | Tuyến xuất ICD Quế Võ→TC-HICT hiện khai thác, chiều dài/thời gian/lịch chưa xác minh |
| TER001: [Tân Cảng HICT - Lạch Huyện](https://hict.net.vn/en/service/Pages/barging-transport.aspx) — `data/geospatial/evidence/4828ce696db5b161.html` | SOURCE_DOCUMENTED | Tuyến xuất ICD Quế Võ→TC-HICT hiện khai thác, chiều dài/thời gian/lịch chưa xác minh |
| TER002: [Bến cảng số 4 và bến sà lan Lạch Huyện (khu bến 3–4)](https://haiphongport.com.vn/vi/tin-tuc-su-kien/chinh-thuc-cong-bo-mo-ben-cang-so-4-cang-cua-ngo-quoc-te-hai-phong-tai-lach-huyen.html) — `data/geospatial/evidence/bf8e02bb4ec33e79.html` | SOURCE_DOCUMENTED_2025 | Tuyến xuất ICD Quế Võ→TC-HICT hiện khai thác, chiều dài/thời gian/lịch chưa xác minh |
| TER003: [VIP Green Port](https://saigonnewport.com.vn/tin-tuc/hoat-dong-kinh-doanh/chuyen-sa-lan-dau-tien-cap-icd-tan-cang-que-vo.html) — `data/geospatial/evidence/a5cda1c34b90f275.html` | HISTORICAL_CALL_DOCUMENTED | Tuyến xuất ICD Quế Võ→TC-HICT hiện khai thác, chiều dài/thời gian/lịch chưa xác minh |
| TER004: [Tân Cảng - 128 Hải Phòng](https://hict.net.vn/en/news/Pages/hict-the-first-deep-water-terminal-in-the-north-of-vietnam.aspx) — `data/geospatial/evidence/26118a07d95272fe.html` | PENDING | Tuyến xuất ICD Quế Võ→TC-HICT hiện khai thác, chiều dài/thời gian/lịch chưa xác minh |
| TER005: [Tân Cảng - 189 Hải Phòng](https://hict.net.vn/en/news/Pages/hict-the-first-deep-water-terminal-in-the-north-of-vietnam.aspx) — `data/geospatial/evidence/26118a07d95272fe.html` | PENDING | Tuyến xuất ICD Quế Võ→TC-HICT hiện khai thác, chiều dài/thời gian/lịch chưa xác minh |

Nguồn chuyến VIP Green→ICD là chuyến lịch sử năm 2020, khác terminal/chiều xuất đang nghiên cứu. Tài liệu mạng kết nối HICT năm 2018 và bài mở bến số 4 Lạch Huyện năm 2025 không xác nhận tuyến trực tiếp ICD→TC-HICT. Bến số 4 không tự đồng nhất TC-HICT. Tọa độ PORT001_BERTH chỉ do người dùng chọn, chưa chứng minh đúng bến sà lan.

## Dữ liệu TV2 cần đối chiếu với công bố của đơn vị khai thác

- Tên pháp lý, tọa độ/cầu bến thực và khả năng tiếp nhận sà lan tại đúng ICD và TC-HICT; nguồn/ngày hiệu lực.
- Bằng chứng hiện hành tuyến trực tiếp, chiều xuất, điểm trung chuyển nếu có, đơn vị vận hành và tình trạng khai thác.
- Hải trình/luồng được phép và chiều dài tuyến có nguồn đo/công bố; không dùng Haversine hoặc tự nối sông.
- Điều kiện mớn nước, tĩnh không, thủy văn/mùa, phương tiện và tải trọng cho phép của tuyến/luồng.
- Thời gian thực tế có ngày/mùa và phương pháp thống kê, thời gian chờ/bốc dỡ/tập kết, lịch chạy và cut-off có nguồn.
- Biểu phí công khai/điều kiện áp dụng và đơn vị phí nếu bước sau cần; không tự tạo giá hoặc xin báo giá khi dự án chưa cho phép.

Danh sách trên là đầu việc xác minh bằng nguồn công khai, không phải yêu cầu đã gửi tới doanh nghiệp. Không tự gán VERIFIED.
