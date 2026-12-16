# UAT — TV4

[BA-TV4](../ba/BA-TV4.md#uat) giữ TC001–TC052 và ma trận truy vết; các ca vẫn `NOT_RUN`. TC038–TC052 bổ sung session/RBAC F14 và pipeline hiện hành; UC-F14-01 liên kết FR-F14-01. Ma trận quyền tại [mục F14](../ba/BA-TV4.md#rbac), không mặc định ADMIN được ghi nghiệp vụ. TC024–TC037 bổ sung F3 theo [baseline MVP](../ba/f3-mvp-contract-v1.md). Test kỹ thuật đã chạy ở các phiên khác không tự chuyển UAT thành PASS.

## Mục tiêu nghiệm thu

- P0 chạy được trong demo; khớp tính tay 3 lô/1–2 chuyến; validator không có vi phạm R1–R7.
- ≤120 lô trong ≤60 giây trọn luồng; OCR ≤5 giây/phiếu; số container đúng ≥95% trên ≥100 phiếu.
- So sánh trên 30 tuần kịch bản theo thiết kế nhu cầu/mùa/seed; không cam kết trước mức tiết kiệm.

Đây là mục tiêu, chưa phải kết quả đạt. Hybrid đã có báo cáo offline nhưng một phần bị admission từ chối; không đồng nghĩa đã hoàn thành đánh giá F7 hoặc UAT 30 tuần.

Kiểm F4 theo đơn vị phí, loại container, phí cố định và số chuyến; có trường hợp biên tiết kiệm không dương/F=0/lô trộn. Kiểm F5 không đòi F4 hoặc n* trước giải và vẫn tôn trọng cut-off/β/sức chở/mode. Đây là tiêu chí cần chạy, không phải kết quả test mới.

## Cách ghi kết quả

Ghi build/commit, môi trường, dữ liệu và nhãn nguồn, người chạy, ngày chạy, actual result và evidence trước khi đổi PASS/FAIL/BLOCKED. Test bị skip/chưa chạy không ghi PASS; demo BASE không thay kiểm thử input vận hành.

TV4 điều phối nghiệm thu; TV1 cung cấp bằng chứng solver, TV2 nguồn dữ liệu, TV3 OCR, TV5 API/DB và TV6 UI. Các ca cũ còn ở mức F; cần tách dữ liệu/ca cụ thể cho từng FR và NFR. Không giấu khoảng trống UC F10.

Xem [báo cáo BA](../ba/BA-REVIEW-REPORT.md), [kiểm thử kỹ thuật](../../tests/README.md) và [bằng chứng browser demo](../evidence/optimizer-live-browser/README.md).

F14 UAT cần kiểm login đúng/sai, thiếu quyền, PLANNER tạo plan, PLANNER upload EIR, PLANNER khác người upload confirm/reject (code v2 hiện dùng role kỹ thuật cũ OCR_UPLOADER/EIR_REVIEWER, ánh xạ sang PLANNER theo BA mục 6.14), cấm self-review, ADMIN không ghi nghiệp vụ, expiry/logout/revoke và CSRF/Origin. [Checklist M4](f14-m4-browser-checklist.md) là nguồn kiểm kỹ thuật theo milestone, không thay trạng thái UAT hiện tại.
