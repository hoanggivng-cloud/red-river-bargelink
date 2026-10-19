# Data Collection – Role 2: 8 KCN Bắc Ninh cũ

Kết quả chạy nguồn trực tiếp ngày 19/10/2026: **8/8 bài chi tiết, 0 lỗi crawl**, 9 HTTP requests thành công (1 danh sách, 8 chi tiết). Thời điểm UTC cụ thể của mỗi request nằm trong JSON và `accessed_at` của CSV. Không bổ sung KCN ngoài danh sách 8 mục do nhiệm vụ quy định.

## Tệp và cách chạy

- Dữ liệu chính: `data/raw/kcn_bac_ninh_cu.csv` (UTF-8 BOM).
- Bằng chứng từng trường, URL, thời gian, SHA-256 snapshot, pagination và lỗi: `data/collection/kcn_bac_ninh_cu_report.json`.
- HTML nguồn: `data/collection/kcn_bac_ninh_cu_evidence/`.
- Hàng đợi tra cứu OSM riêng: `data/collection/kcn_bac_ninh_cu_osm_queue.csv`.
- Tệp `data/collection/kcn_bac_ninh_cu_raw.csv` cũ được giữ làm lịch sử; không dùng làm dữ liệu hoàn chỉnh. Nội dung cũ là menu/footer, không phải mô tả chi tiết từng KCN.

```powershell
python data/collection/crawl_kcn_bac_ninh_cu.py
# Nếu proxy của môi trường không hoạt động và có quyền truy cập mạng trực tiếp:
python data/collection/crawl_kcn_bac_ninh_cu.py --direct
python -m unittest discover -s data/collection -p test_crawl_kcn_bac_ninh_cu.py
```

## Cấu trúc nguồn và sửa crawler

Các thẻ `a` mang tên KCN trỏ đến danh mục Liferay với `_newsbycategory_WAR_bacninhportlet_cateId`, không phải bài chi tiết. Nội dung danh mục được truyền cho `renderListByCategoryPage({...}, selector)` dưới dạng JSON trong script; `items[].urlDetail` mới là URL cần tải. Crawler giải mã JSON bằng `json.JSONDecoder`, không thực thi JavaScript nguồn. Tên được chuẩn hóa dấu, khoảng trắng, dấu gạch và tiền tố KCN để khớp chính xác; Quế Võ không khớp Quế Võ II/III, Tiên Sơn không khớp Tiên Sơn - Ninh Sơn.

Trang chi tiết có `h1.title` và `#contentDetail`. Chỉ trích xuất nếu tên bài khớp mục tiêu. Giữ ranh giới đoạn HTML nhưng nối các thẻ inline để nhãn in đậm không bị tách khỏi giá trị. Không lấy footer/menu hay địa chỉ trụ sở chủ đầu tư làm địa chỉ KCN.

29 khối danh mục quan sát được đều có `totalPageNum=1`, `currentPageNum=1`, `loadPageURL=null`: lần chạy này không có trang tiếp theo. Đã kiểm tra `/o/bn.portal.news/js/news.js`, hàm `getPage_new`: pagination AJAX dùng `loadPageURL` với `pageNum`, `recordPerPage`, `keyword`. Crawler hỗ trợ phản hồi JSON này, liên kết pagination HTML, chống vòng lặp và giới hạn 100 trang; nếu metadata báo nhiều trang mà thiếu URL thì ghi lỗi rõ ràng. Nhánh trang thứ hai được kiểm thử offline, chưa có pagination nhiều trang thực tế ở nguồn hiện tại.

## Mức hoàn chỉnh

| Trường nghiệp vụ | Có giá trị đã đối chiếu nguồn | Còn thiếu/chờ kiểm tra |
|---|---:|---:|
| Tên | 8/8 | 0 |
| Địa chỉ KCN | 2/8 | 6 |
| Diện tích quy hoạch KCN (ha) | 3/8 | 5 |
| Chủ đầu tư | 8/8 | 0 |
| Tình trạng hoạt động | 0/8 | 8 |
| Mô tả vị trí | 8/8 | 0 |
| **Tổng 6 trường × 8 bản ghi** | **29/48** | **19** |

8/8 bản ghi có `source_url`, `category_source_url`, `accessed_at`, `raw_excerpt`. `area_evidence` giữ các số liệu diện tích còn mơ hồ. `field_verification` ghi trạng thái riêng từng trường. Toàn bộ bản ghi ở mức `PARTIALLY_VERIFIED`, không bản ghi nào được gắn VERIFIED toàn bộ. VERIFIED ở cấp trường chỉ có nghĩa giá trị đã đối chiếu với bài nguồn cụ thể, không xác nhận thông tin còn hiệu lực hiện tại. Bài nguồn có thông tin lịch sử; không dùng thời hạn hoạt động, hạ tầng hoặc năm khởi công để suy ra đang hoạt động.

## Dữ liệu cần kiểm tra thủ công

| KCN | Diện tích ghi vào CSV | Vấn đề cần giải quyết |
|---|---:|---|
| Quế Võ | trống | Không có tổng diện tích KCN trong bài; 20 ha là ICD, 17,46 ha là cây xanh. Thiếu địa chỉ cụ thể và trạng thái. |
| Quế Võ II | trống | Tóm tắt 270 ha, nội dung 569,4 ha: mâu thuẫn cần văn bản quy hoạch. Địa chỉ tại KCN được ghi rõ xã Ngọc Xá, huyện Quế Võ, Bắc Ninh. Thiếu trạng thái. |
| Quế Võ III | 300 | 68 ha là đô thị dịch vụ, không cộng vào KCN. Địa chỉ lấy từ câu nêu thuộc các xã Việt Hùng, Quế Tân, Phù Lương. Thiếu trạng thái. |
| Yên Phong | trống | Giai đoạn 1: 351 ha; giai đoạn 2: 314 ha. Không tự cộng. Thiếu địa chỉ cụ thể và trạng thái. |
| Yên Phong II | 1000 | Nguồn nêu tổng hỗn hợp 1200 ha, trong đó KCN 1000 ha, đô thị 200 ha. Giữ đủ 3 chủ đầu tư/phân khu theo nguồn; cần kiểm tra tính hiện hành. Thiếu địa chỉ KCN và trạng thái. |
| Tiên Sơn | trống | 449 ha gồm cả 2 giai đoạn và 30 ha đất đô thị. Không tự trừ thành diện tích KCN. Thiếu địa chỉ cụ thể và trạng thái. |
| Đại Đồng-Hoàn Sơn | trống | Giai đoạn 1: 272 ha; giai đoạn 2: 96 ha. Không tự cộng. Thiếu địa chỉ cụ thể và trạng thái. |
| Nam Sơn - Hạp Lĩnh | 800 | Tổng hỗn hợp 1000 ha, trong đó KCN 800 ha, đô thị 200 ha. Giữ 2 chủ đầu tư lịch sử như nguồn; cần xác minh hiện hành. Địa chỉ Quế Võ trong mục liên hệ là của chủ đầu tư, không gán cho KCN này. Thiếu địa chỉ KCN và trạng thái. |

Tất cả URL bài chi tiết và trích đoạn nằm trong CSV/JSON, kèm HTML đã tải để có thể kiểm tra lại khi website thay đổi.

## OSM và kiểm chứng

Tạo 8 yêu cầu tra cứu OSM riêng; chưa gọi geocoding và chưa ghi tọa độ. Cần tìm đúng ranh giới KCN, lưu loại đối tượng/id/URL OSM, sau đó xác định cổng riêng bằng `entrance`, đường vào, khả năng xe tải tiếp cận và kiểm tra thủ công. Kết quả tìm tên hoặc tâm polygon không đủ để xác nhận cổng logistics. `representative_gate`, `latitude`, `longitude` đều trống.

7 kiểm thử offline đã đạt: khớp chính xác phạm vi, nhãn HTML inline, loại địa chỉ doanh nghiệp, diện tích mâu thuẫn/hạng mục phụ, phần diện tích KCN được nguồn ghi rõ, không cộng giai đoạn/không suy ra trạng thái, và pagination JSON hai trang. Kiểm tra tích hợp trên nguồn thực tế đạt 8 bài khớp tên; lỗi proxy ban đầu được xử lý bằng `--direct`, không phải lỗi website. Không sửa module ngoài phần data collection và đầu ra data/raw.
