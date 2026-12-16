# Yêu cầu nghiệp vụ — TV4

Tài liệu chính là [BA-TV4](../ba/BA-TV4.md): bài toán, phạm vi, FR/NFR, Use Case, workflow, tiêu chí nghiệm thu và truy vết. [Báo cáo rà soát](../ba/BA-REVIEW-REPORT.md) ghi bằng chứng và các vấn đề chờ nhóm quyết định.

Giữ mã hiện hành: 75 FR, 13 NFR, UC-01…UC-11 và bổ sung UC-F14-01 cho FR-F14-01; F10 chưa có UC được chốt. F1–F7 là P0, F8–F13 là P1, F14 tùy chọn trong phạm vi gốc nhưng MVP session/RBAC đã có code (D1–D9 IMPLEMENTER_DECIDED, phê duyệt nghiệp vụ PENDING_APPROVAL), F15 ngoài phạm vi. Không tạo thêm SRS song song từ README. Nguyên tắc hiện hành: F4 tính hòa vốn theo chi phí và điều kiện cụ thể; F5 không áp ngưỡng số lượng cứng hoặc dùng n* làm điều kiện mở chuyến. [Công thức BA](../ba/BA-TV4.md#economic-model).

Yêu cầu dự kiến, code, API, tích hợp, kiểm thử, nghiệm thu và phê duyệt là các trạng thái riêng. Mục tiêu và fixture không chứng minh chức năng đã hoàn thành. Thay business rule hoặc contract cần đúng owner xác nhận.

Xem [UAT](../uat/README.md), [hiện trạng đề tài](../../README.md) và [dữ liệu nghiên cứu](../data/README.md).

[RTM hiện hành](../ba/BA-TV4.md#rtm) giữ 75 FR/13 NFR và truy vết TC038–TC052 cho F14/pipeline. Không đổi test kỹ thuật lịch sử thành UAT PASS.
