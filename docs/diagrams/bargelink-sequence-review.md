# Sequence Diagram: đối chiếu và kiểm tra

Ngày 21/12/2026, nhánh `chore/local-research-demo-20261218`, mã nguồn `f184aad`.

## Bàn giao

- [Draw.io: 8 trang SD-00 đến SD-07](RedRiver_Sequence_Diagram.drawio).
- [PDF tổng quan A4 ngang](RedRiver_Sequence_Overview.pdf), [PDF đầy đủ 8 trang](RedRiver_Sequence_Full.pdf).
- [PNG tổng quan 3760 × 3952](RedRiver_Sequence_Overview.png), [xem HTML](bargelink-sequence-diagram.html).
- [Nguồn đối chiếu, tọa độ và ánh xạ 65 thông điệp gốc](sequence-source.json).
- [Bản HTML gốc](archive/sequence-before-redesign-2026-12-21/bargelink-sequence-diagram.html); PNG/SVG và metadata gốc được giữ cùng thư mục.

## Bố cục và phạm vi

SD-00 giảm từ 65 xuống 18 thông điệp, vẫn đủ 7 đối tượng. Database đặt gần Backend để rút ngắn các lời gọi thường xuyên. Chi tiết chuyển sang các trang sau; mã SD là mã trang, không đổi mã chức năng/Use Case. Mỗi trang có một khung interaction, participant cùng hàng, lifeline đứng, message ngang và self-message vuông góc. Arial, nền trắng, viền/nét đen; return nét đứt đầu mở theo yêu cầu người dùng.

| Trang | Nội dung | Thông điệp | Khổ in PDF | Chữ nhỏ nhất |
|---|---|---:|---|---:|
| SD-00 | Tổng quan, EIR/F4/ALL_ROAD tùy chọn | 18 | A4 ngang | 9,90 pt |
| SD-01 | Đăng nhập, phiên và kiểm quyền API | 17 | A4 dọc | 10,51 pt |
| SD-02 | Form/Excel, dry-run và chọn scenario | 19 | A3 dọc | 13,43 pt |
| SD-03 | Upload/OCR, reviewer riêng, confirm/reject | 36 | A2 dọc | 10,77 pt |
| SD-04 | F4 một lô và TLC tập lô | 23 | A3 dọc | 10,86 pt |
| SD-05 | Admission, mới/replay/conflict, MILP | 25 | A3 dọc | 10,47 pt |
| SD-06 | Đối soát, lưu và ALL_ROAD | 21 | A3 dọc | 10,85 pt |
| SD-07 | Đọc Plan ID và so sánh F6/F7 | 18 | A3 dọc | 12,64 pt |

Đã xem cả bản giảm xuống A4. Các trang chi tiết nhiều nhánh, đặc biệt EIR, sẽ nhỏ nếu ép xuống A4; PDF đầy đủ dùng khổ trên để giữ chữ đọc được. PNG là ảnh tổng quan không có lề giấy A4 thừa. Không xuất bộ ảnh chi tiết rời trong thư mục bàn giao.

## Các điểm logic đã làm rõ

- **Quyền và dữ liệu:** đăng nhập không thay kiểm quyền từng endpoint. Excel dry-run không ghi và không bị diễn giải thành luôn cần bật quyền ghi. Lô form/Excel không tự trở thành dữ liệu của scenario research đã ghim.
- **EIR:** tài khoản/phiên reviewer riêng; Frontend trong sơ đồ là thành phần giao diện logic, không hàm ý dùng chung cookie giữa hai người. Không tự duyệt phiếu của mình; OCR chỉ đề xuất. Giữ pending khi chưa đủ điều kiện, phân biệt confirmed/rejected, kiểm lại từng trang/hash/revision và audit. Nhánh EIR không tự cấp đầu vào F5.
- **F4:** giữ cả API một lô `/research-planning/breakeven` và TLC `/research-planning/total-cost`, có bước chọn chuyến/eligibility. Cùng dùng lõi `/v1/breakeven`. F4 tùy chọn, không tạo plan và không dùng n* để chặn F5; không suy diễn TLC thay thế mặc định LEGACY.
- **F5:** phân biệt đầu vào bị chặn, replay và yêu cầu mới; replay không redispatch. Lưu running/inputSnapshot/attempt trước HTTP. `solve_selected` gọi MILP và `validate_plan` R1–R7 khi có plan; không khẳng định validator hoàn toàn độc lập về mã nguồn. Không thêm một lần Monte Carlo mới vào endpoint research.
- **Lưu/ALL_ROAD:** kiểm reply/hash/tiền/admission, dữ liệu lô/chuyến/phí chưa đổi và lease; chỉ lưu PhanBo khi có plan. INFEASIBLE/TIMEOUT giữ trạng thái tương ứng. Đối chứng dùng bảng riêng theo hash/version, lỗi không sửa nghiệm MILP. `SD-06#all-road` tham chiếu riêng phần tính đối chứng từ kế hoạch đã commit, dùng được từ F7; không chạy lại F5.
- **F6/F7:** đọc đúng kế hoạch đã lưu, GET đối chứng không tự tính; tính lại là POST có quyền. Thiếu dữ liệu thì nêu lý do, giữ cảnh báo R7, không bù Mock/heuristic. Bỏ cách đọc có thể hiểu nhầm rằng research snapshot luôn có Gantt vận hành; `ResultsPage.tsx` đang giới hạn trường hợp này.

Đường dẫn REST trên sơ đồ chi tiết là đường dẫn tương đối dưới `/api/v1`; đường dẫn Python giữ prefix nội bộ như code. DB chỉ được truy cập từ NestJS/Prisma. Không có React → Python/DB hoặc Python → DB. Activation biểu diễn phạm vi lời gọi theo các nhánh, không phải số đo thời gian chạy. SD-06 tiếp tục phản hồi đã có ở SD-05, không gọi solver lần hai.

Nguồn chính: `docs/ba/BA-TV4.md`, Project Overview, `docs/research-planning-flow.md`, `docs/api/f8-f13-acceptance-status-v1.md`; các controller/service auth, imports, eir-workflow, eir-persistence, research-planning, saved-all-road, plans; Frontend API/F6/F7 và `services/optimizer/src/bargelink_optimizer/research_planning.py`. Hash từng file và ánh xạ thông điệp nằm trong JSON. Bảng quyền BA cũ có chỗ khác implementation; dùng permission map hiện tại thay vì khẳng định mọi quyền ghi đều tắt.

## Kiểm tra thực chạy

- Render Chromium cả 8 trang ở kích thước native; đo bbox chữ thực tế: không chồng chữ, tràn canvas/header hoặc chữ đè message/lifeline/khung. Đã sửa khoảng cách dòng EIR và padding header sau lần kiểm đầu.
- Đã xem các bản render tổng thể, các vùng ở kích thước native và bản in; có bản xem A4 cho từng trang. PDF vector 8 trang có bookmark, không chứa ảnh raster; Arial được nhúng, chữ chọn được. PNG đáp ứng kích thước tối thiểu yêu cầu.
- Draw.io gồm đúng 8 trang, các khung, chữ, lifeline, message và activation là đối tượng native, không nhúng ảnh làm sơ đồ. Self-message có waypoint vuông, request/return có đầu mũi tên riêng. Kiểm XML, không coi riêng XML hợp lệ là bằng chứng đủ về bố cục. Chưa thao tác kéo/thả trong GUI Draw.io.
- Chỉ sửa tài liệu/sơ đồ; không đổi source chức năng, dữ liệu/DB, commit hoặc push. Không chạy lại integration test ứng dụng cho thay đổi tài liệu này.
