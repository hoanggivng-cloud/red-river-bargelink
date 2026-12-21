# ERD Red River BargeLink – đối chiếu cấu trúc và bố cục

Ngày 21/12/2026; nhánh `chore/local-research-demo-20261218`, HEAD `f184aad`.

## Phạm vi và căn cứ

- **21 bảng ứng dụng, 256 cột vật lý, 24 FK**, đối chiếu `apps/backend/prisma/schema.prisma` và **15 migrations** đến `20261216100100_business_write_audit`.
- **16 enum PostgreSQL, 19 nhóm UNIQUE/index UNIQUE ngoài PK (có 1 partial), 62 CHECK và 3 trigger** theo DDL sau khi xét các lệnh ADD/DROP/VALIDATE. Không tính index tự sinh cho PK/UNIQUE vào danh sách 46 lệnh CREATE INDEX tường minh.
- Docker Desktop Linux engine không chạy; **chưa truy vấn catalog DB live**. Đây là kiểm tra Prisma và DDL được lưu trong repo, không phải chứng nhận DB đang chạy đã migrate đủ. Không khởi động dịch vụ, không chạy migration hoặc sửa DB.
- Số 21 là số bảng ứng dụng tương ứng Prisma models; không tính `_prisma_migrations`, bảng hệ thống và bảng do extension quản lý như `spatial_ref_sys`.
- `docs/database/database-design.md` mô tả Domain Schema v1 gồm 9 bảng lịch sử. Bản này dùng cấu trúc hiện tại, không lấy tài liệu v1 làm danh sách đầy đủ.

## File bàn giao

- [RedRiver_ERD.drawio](RedRiver_ERD.drawio): trang 1 tổng quan, trang 2 vật lý đủ 256 cột; tiếp theo là 6 trang module A–F. Entity, cột và connector đều là đối tượng native, chỉnh sửa được.
- [RedRiver_ERD_TongQuan.pdf](RedRiver_ERD_TongQuan.pdf): một sơ đồ toàn hệ thống, đủ 21 bảng và 24 FK; hiển thị 99 cột PK/FK và thuộc tính chính.
- [RedRiver_ERD_ChiTiet.pdf](RedRiver_ERD_ChiTiet.pdf): trang đầu là ERD vật lý đầy đủ; 6 trang sau để đọc theo module. Các trang module không thay thế sơ đồ toàn hệ thống.
- [PNG tổng quan](RedRiver_ERD_TongQuan.png): **6040 × 3680**; [PNG vật lý](RedRiver_ERD_ChiTiet.png): **5820 × 5439**.
- [Từ điển dữ liệu](bargelink-erd-reference.html): mapping Prisma ↔ tên cột vật lý, SQL type, NULL, default DB, đầy đủ constraint/index/trigger và enum.
- [erd-source.json](erd-source.json): cấu trúc, nguồn/hash, cardinality, điểm neo, waypoint và kết quả kiểm tra. [Bản HTML gốc](archive/erd-before-redesign-2026-12-21/bargelink-erd.html); SVG/PNG/reference/metadata gốc được giữ cùng thư mục.

## Danh sách bảng theo module

| Module | Model / bảng PostgreSQL |
|---|---|
| A – Mạng lưới vận tải | `DiemNut` / `diem_nut`; `Tuyen` / `tuyen`; `ChuyenSaLan` / `chuyen_sa_lan`; `BieuPhi` / `bieu_phi` |
| B – Lô hàng và kế hoạch | `LoHang` / `lo_hang`; `KeHoach` / `ke_hoach`; `PhanBo` / `phan_bo` |
| C – Thực thi và đối chứng | `KeHoachAttempt` / `ke_hoach_attempt`; `PlanAllRoadComparison` / `plan_all_road_comparison` |
| D – OCR/EIR | `PhieuEir` / `phieu_eir`; `EirOriginalDocument` / `eir_original_document`; `BanGhiEir` / `ban_ghi_eir`; `EirReviewAudit` / `eir_review_audit` |
| E – Tài khoản và audit | `AuthUser` / `auth_user`; `AuthSession` / `auth_session`; `AuthEvent` / `auth_event`; `AuthLoginThrottle` / `auth_login_throttle`; `BusinessWriteAudit` / `business_write_audit` |
| F – Nghiên cứu/nguồn | `ResearchScenario` / `research_scenario`; `Tv2SourceInventory` / `tv2_source_inventory`; `Tv2ResearchRoute` / `tv2_research_route` |

Trang C lặp lại bảng `KeHoach` làm ngữ cảnh cho hai FK; đây là cùng bảng hiện có. Với FK ra ngoài module, phần cuối bảng ghi rõ bảng/cột đích và referential actions; không tạo entity hoặc quan hệ giả để lấp chỗ trống.

## Các điểm cấu trúc quan trọng

- 23 quan hệ có tối đa nhiều bản ghi con; quan hệ `PhieuEir`–`EirOriginalDocument` có tối đa một bản gốc cho mỗi phiếu, vì FK `phieu_eir_id` đồng thời là PK. Mỗi bản gốc bắt buộc có một phiếu; một phiếu có thể chưa có hoặc không còn bản gốc.
- 2 quan hệ tự tham chiếu: `KeHoach.basedOnPlanId` và `PhieuEir.duplicateOfId`. Điểm đi/điểm đến, actor/target được giữ thành các FK riêng, không gộp đường.
- `Tv2ResearchRoute.dataset_key` tham chiếu **UK `Tv2SourceInventory.dataset_key`**, không tham chiếu `id`.
- `AuthLoginThrottle` có PK ghép `(kind, keyHash)`; `ResearchScenario.id` là `varchar(64)`. Không diễn giải mọi PK thành `id uuid`.
- `PhanBo` có PK riêng và UK ghép `(ke_hoach_id, lo_hang_id)`; hai FK biểu diễn liên kết kế hoạch–lô. Không thêm một đường M:N trực tiếp ngoài các FK vật lý.
- `UKn` đánh dấu các thành viên **cùng một nhóm unique**, không khẳng định từng cột tự unique. `UKnp` là unique có điều kiện. Index `ke_hoach_attempt_one_running_per_plan_key` chỉ unique khi `trang_thai = 'running'`, nên **KeHoach–KeHoachAttempt vẫn là 1–N**.
- `NN` = NOT NULL; `NULL` = nullable. Ở tổng quan, `?` đánh dấu nullable và kiểu dữ liệu được rút gọn; bản vật lý giữ SQL type đầy đủ, precision/scale, `timestamptz(6)`, `geometry(Point,4326)` và enum/array đúng tên. GiST `(geom)` được ghi riêng.
- Relation fields của Prisma không xuất hiện như cột DB. `ResearchScenario.uuidBindings` là JSON, `AuthUser.roles` là enum array; không tạo bảng role/junction hoặc FK từ JSON. `confirmedBy`, `resourceId` không tự trở thành FK khi DDL không khai báo.
- DEFAULT trong từ điển là default DB. UUID do `@default(uuid())` ở Prisma Client không bị trình bày thành default PostgreSQL nếu migration không có.

## Khác biệt giữa schema, migrations và ERD cũ

ERD cũ đã có đúng **21 model và 24 quan hệ**; không thêm/xóa bảng để làm đẹp. Bản mới sửa cách trình bày: SQL type vật lý thay cho type Prisma rút gọn, PK/FK/UK theo nhóm, NULL/NN, unique index có điều kiện, GiST và cardinality Crow’s Foot gắn đúng hàng cột. Các CHECK/trigger được đếm trên sơ đồ và liệt kê đầy đủ trong từ điển/JSON.

Đối chiếu cột, kiểu, NULL, PK, các UK toàn phần và 24 cặp FK đều khớp về cấu trúc. Những phần cần phân biệt:

| Nội dung | Theo migrations | Theo Prisma |
|---|---|---|
| FK inventory | `tv2_research_route_dataset_inventory_fkey` | Không chỉ định `map`; tên mặc định suy ra là `tv2_research_route_dataset_key_fkey` |
| FK uploader | `phieu_eir_uploader_fk` | Không chỉ định `map`; tên mặc định suy ra là `phieu_eir_uploader_user_id_fkey` |
| FK reviewer | `eir_review_audit_reviewer_fk` | Không chỉ định `map`; tên mặc định suy ra là `eir_review_audit_reviewer_user_id_fkey` |
| Partial unique, CHECK, trigger, GiST | Có trong DDL | Không được biểu diễn đầy đủ trong Prisma schema |

Sơ đồ vật lý lấy tên constraint và cấu trúc bổ sung từ migrations; không đổi schema để ép tên khớp. Các khác biệt tên FK trên không đổi bảng/cột tham chiếu hoặc cardinality. Hash nguồn và migration cụ thể nằm trong JSON.

Theo chuỗi migrations, `eir_verified_identity_check` được tạo **NOT VALID** và không có bước VALIDATE tiếp theo trong repo. CHECK vẫn áp dụng cho ghi mới/cập nhật, nhưng migrations chưa xác nhận toàn bộ dữ liệu cũ thỏa điều kiện này. Từ điển/JSON giữ trạng thái đó; trạng thái catalog live chưa được kiểm tra.

## Bố cục và kiểm tra thực chạy

- Hai bản toàn hệ thống dùng lưới **5 cột × 5 hàng**, mép trên theo hàng và mép trái theo cột. Bảng giữ chiều cao theo số thuộc tính. FK được nhóm gần PK; một số hàng FK được đổi thứ tự để giảm đường vòng, không đổi cấu trúc.
- Cả hai bản toàn hệ thống và 6 trang module: **0 giao cắt, 0 chồng đoạn, 0 đường xuyên bảng**. Kiểm cả điểm tiếp xúc đầu đoạn; khoảng cách các đoạn song song có miền chiếu trùng nhau tối thiểu **16 px**. Trong mỗi bản toàn hệ thống, 21/24 quan hệ có 0–2 góc gấp, 3 quan hệ cần 4 góc.
- FK nối vào đúng hàng cột nguồn/đích với điểm neo tách biệt. Cardinality nằm ngoài bảng; không đè chữ. Nét xiên nhỏ của ký hiệu Crow’s Foot là thành phần ký pháp; thân connector chỉ gồm đoạn ngang/dọc, không có đường cong.
- Render Chromium cả 8 trang, đo bbox thực tế: **0 chồng chữ, 0 chữ tràn bảng/cột/canvas, 0 chữ đè tuyến nối hoặc ký hiệu**. Đã xem bản tổng thể và bản native; đã xuất các bản xem A4 để đánh giá mức thu nhỏ.
- `verify_geometry.py` báo 0 finding. `self_check.py` có 5 cảnh báo tràn chữ theo ước lượng 0,60 em/ký tự; đo glyph Arial thực tế trong Chromium xác nhận cả 5 nhãn vẫn nằm trong cột/bảng. Không coi lần chạy heuristic này là PASS và không cắt tên SQL type để né cảnh báo.
- PDF chứa đường vector, Arial được nhúng và chữ chọn được; không chứa ảnh raster thay cho sơ đồ. Bản tổng quan dùng **A2 ngang** để giữ thuộc tính khoảng **12,06 pt**; bản vật lý toàn hệ thống dùng **A0 ngang**, thuộc tính khoảng **11,70 pt**. Ép các bản toàn hệ thống xuống A4 làm chữ quá nhỏ, nên không lấy bản thu nhỏ đó làm bản bàn giao chính.
- PDF chi tiết có 7 trang: toàn hệ thống A0; A/B/E/F ở A3 ngang, D ở A3 dọc, C ở A2 ngang. Các trang module có chữ thuộc tính khoảng **9,74–13,19 pt**. PNG đáp ứng kích thước yêu cầu.
- XML Draw.io được kiểm số trang/entity/connector và không nhúng ảnh; đã render HTML/SVG/PDF, không kết luận chỉ từ XML. Chưa thao tác kéo/thả trong GUI Draw.io. Kiểm tra không thay cho việc xác minh migration đã chạy trên DB live.

Không thay đổi database, Prisma schema, migrations, source chức năng hoặc dữ liệu nghiệp vụ. Không commit/push.
