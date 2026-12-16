# Dữ liệu nghiên cứu — mục lục hiện hành

TV2 chuẩn bị dữ liệu có nguồn cho bài toán phân bổ container xuất khẩu Bắc Ninh–Hải Phòng. Phần có nguồn, phần tính suy ra, phần giả lập và phần chưa biết phải được phân biệt; có hồ sơ nguồn không đồng nghĩa đã phù hợp vận hành.

## Chọn đúng loại dữ liệu

| Loại | Dùng để làm gì | Giới hạn |
|---|---|---|
| BASE synthetic | Hồi quy/kiểm thử F5; bộ cụ thể được duyệt riêng cho nghiên cứu và ghim hash qua HTTP | Không phải đơn hàng hoặc cước thực tế |
| Hybrid Research Dataset | Nghiên cứu các tuần nhu cầu/mùa; ghép nguồn, derived, synthetic và assumptions | Chưa logistics-ready; không có REAL_VERIFIED trong gói; API F5 vẫn chỉ nhận BASE |
| ALL_ROAD/GREEDY | Phương án baseline thuật toán trên cùng input | Khác dataset; F7 chưa có baseline/API hoàn chỉnh trong main |

## Nguồn cần đọc

- [Hybrid và giới hạn kết quả](../../data/research/hybrid-scenarios-v1-2026-12-11/README.md), [handoff TV5](../../data/research/hybrid-scenarios-v1-2026-12-11/HANDOFF_TV5.md).
- [Inventory nguồn](../../data/research/tv2-source-inventory-v1-2026-12-11/README.md), [tọa độ](../../data/research/node-coordinate-review-v1-2026-12-10/README.md).
- [ROAD-FINAL](../../data/research/road-final-review-v1-2026-12-10/README.md), [ROAD-LEGAL](../../data/research/road-legal-review-v1-2026-12-10/README.md); [identity-routing 22/11](../../data/research/identity-routing-v1-2026-11-22/README.md) là mốc lịch sử.
- [Thời gian DATA-19](../../data/research/time-parameters-v1-2026-12-08/README.md), [CO₂e DATA-20A](../../data/research/emission-factors-v1-2026-12-08/README.md).
- [Source Lock v2](../../data/research/source-lock-v2-2026-12-10/README.md), [Pipeline Guard](../../data/research/pipeline-guard-v1-2026-12-06/README.md), [quy tắc/pipeline nền](../../data/README.md).

README trong mỗi gói mô tả phiên bản của gói, không phải hiện trạng toàn ứng dụng. Ví dụ, DATA-20A có ghi HTTP v2 chưa triển khai ở mốc cũ; code hiện đã có HTTP v2 nhưng vẫn chặn input ngoài BASE. Đối chiếu [BA](../ba/BA-TV4.md#implementation-status) và [optimizer](../../services/optimizer/README.md) khi cần trạng thái tích hợp.

DATA-19 còn ghi Monte Carlo chưa merge; code offline hiện đã có, nhưng HTTP vẫn đóng Monte Carlo. README Pipeline Guard còn dẫn blocker Source Lock/F5Input của giai đoạn cũ; Source Lock v2 và F5Input hiện đã có trong repo. Đọc hướng dẫn hiện hành của đúng gói và kiểm tiền điều kiện; không coi các blocker lịch sử là kết quả kiểm tra mới.

Không có trường «ngưỡng 20 container» chung cần tạo để kích hoạt F5. Chuyển đổi phí phải giữ đúng /container, /TEU, /trip; sức chở tối đa theo chuyến khác ngưỡng kinh tế tính được. Không tự thêm tải tối thiểu từ kết quả hòa vốn. [Mô hình kinh tế BA](../ba/BA-TV4.md#economic-model).

## Quy tắc sử dụng

- Số liệu phải có source registry/evidence, ngày, đơn vị và giới hạn; dữ liệu tự sinh ghi synthetic và seed. EIR hiện dùng phiếu mô phỏng.
- `SOURCE_BASED` khác `REAL_VERIFIED`; hash đúng không xác nhận quyền lưu thông container, giá áp dụng hay khả năng vận hành.
- Đơn vị chuẩn VND, h, km, TEU, kgCO₂e; 20ft = 1 TEU, 40ft = 2 TEU. Phân biệt /container, /TEU, /trip và hệ số phát thải cả lô.
- Thời gian lưu UTC, hiển thị Asia/Ho_Chi_Minh; không suy duration từ khoảng cách hoặc thay MISSING bằng 0.
- Không commit dữ liệu cá nhân; không nâng RESEARCH_APPROVED thành logistics-ready; không sửa hash để vượt kiểm tra.

`data/README.md` và một số README nghiên cứu là artifact được Source Lock ghim. Giữ hồ sơ phiên bản; cập nhật gói có kiểm soát thay vì sửa tại chỗ hoặc tái sinh manifest chỉ để bỏ qua drift. Trang này là đầu mối đọc hiện trạng, không thay registry/manifest.

Lệnh check/rebuild và dependencies nằm trong README của đúng gói. Chỉ đọc báo cáo không yêu cầu rebuild; test dữ liệu PASS không chứng minh dữ liệu đủ dùng cho vận hành.
