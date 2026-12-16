# Database Design — Domain Schema v1

**Trạng thái:** đề xuất triển khai TV5 trên `feature/backend-domain-schema`; các quyết định ghi là “giả định triển khai” cần TV1/TV4 rà soát trước khi chốt contract. Tài liệu này không biến các phần DRAFT trong optimizer/OCR contract hoặc MILP spec thành quyết định của nhóm.

## 1. Tổng quan

Database dùng PostgreSQL 16 + PostGIS 3.4, truy cập từ NestJS qua Prisma 7 và `@prisma/adapter-pg`. Tên model Prisma theo PascalCase; tên bảng/cột PostgreSQL dùng tiếng Việt không dấu `snake_case` qua `@@map`/`@map`. Khóa chính là UUID. Thời điểm dùng `timestamptz(6)` và được lưu UTC.

Schema v1 gồm đúng chín bảng nghiệp vụ: `diem_nut`, `tuyen`, `bieu_phi`, `chuyen_sa_lan`, `lo_hang`, `ke_hoach`, `phan_bo`, `phieu_eir`, `ban_ghi_eir`. Không thêm bảng kỹ thuật hoặc bảng dùng chung ngoài phạm vi. Enum PostgreSQL mô tả các trạng thái/nhãn có tập giá trị ổn định.

Tọa độ điểm logistics lưu trong cột PostGIS `geometry(Point, 4326)` không-null. Prisma biểu diễn cột này bằng `Unsupported`; truy vấn/ghi tọa độ cần dùng raw SQL tham số hóa qua tagged template (`$queryRaw`/`$executeRaw`), không nội suy chuỗi SQL từ đầu vào. SRID 4326 dùng thứ tự kinh độ, vĩ độ khi gọi `ST_MakePoint(longitude, latitude)`.

## 2. Danh sách bảng

| Bảng | Mục đích |
|---|---|
| `diem_nut` | KCN, ICD, cảng và địa điểm logistics có tọa độ. |
| `tuyen` | Hành lang đường bộ/đường thủy giữa hai điểm; lưu khoảng cách và thời gian nếu có nguồn. |
| `bieu_phi` | Thành phần phí, đơn vị tính, phạm vi tuyến tùy chọn, hiệu lực và provenance. |
| `chuyen_sa_lan` | Lịch chuyến sà lan gắn với tuyến, sức chở TEU và mùa. |
| `lo_hang` | Lô xuất khẩu, điểm đi/đến, thời điểm sẵn sàng/cut-off và cơ cấu container. |
| `ke_hoach` | Một lần chạy lập kế hoạch, tham số, trạng thái, snapshot đầu vào/đầu ra và kết quả tổng. |
| `phan_bo` | Quyết định xe tải hoặc chuyến sà lan cho một lô trong một kế hoạch. |
| `phieu_eir` | Metadata file EIR, liên kết lô tùy chọn và trạng thái xác nhận. |
| `ban_ghi_eir` | Một lần OCR/trích xuất và dữ liệu được người dùng xác nhận; giữ lịch sử lần thử. |

## 3. ERD

```mermaid
erDiagram
  DIEM_NUT ||--o{ TUYEN : origin
  DIEM_NUT ||--o{ TUYEN : destination
  TUYEN o|--o{ BIEU_PHI : tariff_scope
  TUYEN ||--o{ CHUYEN_SA_LAN : schedules
  DIEM_NUT ||--o{ LO_HANG : origin
  DIEM_NUT ||--o{ LO_HANG : destination
  KE_HOACH ||--o{ PHAN_BO : contains
  LO_HANG ||--o{ PHAN_BO : assigned_in
  CHUYEN_SA_LAN o|--o{ PHAN_BO : selected_trip
  LO_HANG o|--o{ PHIEU_EIR : evidence
  PHIEU_EIR ||--o{ BAN_GHI_EIR : extraction_attempts
  KE_HOACH o|--o{ KE_HOACH : rerun_from
```

`o|` thể hiện FK nullable. Mỗi `phan_bo` đại diện toàn bộ một `lo_hang` trong một kế hoạch; schema v1 chưa chia một lô thành nhiều phương thức/chuyến.

## 4. Bảng và cột

`?` nghĩa là nullable. `UUID`, `JSONB`, `geometry` và các native type được ghi theo kiểu PostgreSQL. Tất cả bảng có `id UUID` làm PK, trừ khi ghi khác; các cột thời gian đều là `timestamptz(6)` UTC.

### `diem_nut`

| Cột | PostgreSQL / Prisma | Null | Ý nghĩa |
|---|---|---:|---|
| `id` | UUID / `String @db.Uuid` | Không | PK, UUID sinh từ ứng dụng/Prisma. |
| `ma` | varchar(64) / `code` | Không | Mã ổn định, unique. |
| `ten` | varchar(200) / `name` | Không | Tên địa điểm. |
| `loai` | `node_type` enum / `nodeType` | Không | `industrial_cluster`, `icd`, `seaport`, `inland_port`, `other`. |
| `tinh_thanh` | varchar(100) / `province` | Có | Tỉnh/thành. |
| `dia_chi` | varchar(500) / `address` | Có | Địa chỉ mô tả. |
| `geom` | geometry(Point,4326) / `Unsupported` | Không | Tọa độ điểm, SRID 4326. |
| `dang_hoat_dong` | boolean / `isActive` | Không | Mặc định true. |
| `nhan_du_lieu` | `data_label` enum / `dataLabel` | Không | `real`, `estimated`, `synthetic`; không mặc định synthetic. |
| `ten_nguon` | varchar(200) / `sourceName` | Không | Tên nguồn/đơn vị hoặc tên bộ dữ liệu synthetic. |
| `url_nguon` | varchar(1000) / `sourceUrl` | Có | URL nguồn nếu có. |
| `lay_nguon_luc` | timestamptz / `sourceRetrievedAt` | Có | Thời điểm lấy nguồn. |
| `tao_luc`, `cap_nhat_luc` | timestamptz / `createdAt`, `updatedAt` | Không | Audit thời gian; `updatedAt` do Prisma cập nhật. |

### `tuyen`

| Cột | PostgreSQL / Prisma | Null | Ý nghĩa |
|---|---|---:|---|
| `id` | UUID | Không | PK. |
| `ma` | varchar(64) | Không | Mã tuyến, unique; cho phép nhiều hành lang giữa cùng cặp điểm. |
| `diem_di_id`, `diem_den_id` | UUID | Không | FK đến `diem_nut`; phải khác nhau. |
| `loai_phuong_thuc` | `transport_mode` enum | Không | `road` hoặc `waterway`. |
| `khoang_cach_km` | numeric(10,2) / `Decimal` | Có | Km, không âm; null nếu chưa có nguồn đáng tin. |
| `thoi_gian_gio` | numeric(8,2) / `Decimal` | Có | Giờ, dương; null nếu chưa có nguồn. |
| `nhan_du_lieu`, `ten_nguon`, `url_nguon`, `lay_nguon_luc` | enum/varchar/timestamptz | Không/không/có/có | Nhãn và provenance cho thông số tuyến. |
| `tao_luc`, `cap_nhat_luc` | timestamptz | Không | Audit thời gian. |

### `bieu_phi`

| Cột | PostgreSQL / Prisma | Null | Ý nghĩa |
|---|---|---:|---|
| `id` | UUID | Không | PK. |
| `ma` | varchar(64) | Không | Mã loại biểu phí; kết hợp `hieu_luc_tu` unique để lưu phiên bản. |
| `ten` | varchar(200) | Không | Tên phí. |
| `loai_phuong_thuc` | `transport_mode` enum | Không | Đường bộ/đường thủy. |
| `loai_phi` | `fee_kind` enum | Không | `linehaul`, `fixed_trip`, `variable`, `first_mile`, `last_mile`, `handling`, `other`. |
| `don_vi_tinh` | `fee_basis` enum | Không | `per_container`, `per_teu`, `per_trip`. |
| `so_tien_vnd` | numeric(18,0) / `Decimal` | Không | VND nguyên, không dùng Float; không âm. |
| `tuyen_id` | UUID | Có | FK tuyến nếu phí áp dụng theo tuyến; null nghĩa phạm vi không gắn tuyến cụ thể. |
| `hieu_luc_tu`, `hieu_luc_den` | timestamptz | Không/Có | Khoảng hiệu lực dạng `[từ, đến)`; nếu có ngày kết thúc thì phải sau ngày bắt đầu. |
| `nhan_du_lieu`, `ten_nguon`, `url_nguon`, `lay_nguon_luc` | enum/varchar/timestamptz | Không/không/có/có | Provenance bắt buộc có nhãn và tên nguồn. |
| `tao_luc`, `cap_nhat_luc` | timestamptz | Không | Audit thời gian. |

### `chuyen_sa_lan`

| Cột | PostgreSQL / Prisma | Null | Ý nghĩa |
|---|---|---:|---|
| `id` | UUID | Không | PK. |
| `ma` | varchar(64) | Không | Mã chuyến, unique. |
| `tuyen_id` | UUID | Không | FK đến tuyến đường thủy. |
| `roi_cang_luc`, `du_kien_den_luc` | timestamptz | Không | Lịch chuyến theo UTC; thời điểm đến sau thời điểm rời. |
| `suc_chua_teu` | integer / `Int` | Không | Sức chở TEU dương. |
| `mua` | `season` enum | Không | `dry`, `wet`, `all_year`. |
| `thue_nguyen_chuyen` | boolean | Không | Ghi nhận loại chuyến; mặc định false, không áp đặt giới hạn K. |
| `nhan_du_lieu`, `ten_nguon`, `url_nguon`, `lay_nguon_luc` | enum/varchar/timestamptz | Không/không/có/có | Provenance lịch/sức chở. |
| `tao_luc`, `cap_nhat_luc` | timestamptz | Không | Audit thời gian. |

### `lo_hang`

| Cột | PostgreSQL / Prisma | Null | Ý nghĩa |
|---|---|---:|---|
| `id` | UUID | Không | PK. |
| `ma_tham_chieu` | varchar(100) | Có | Mã tham chiếu nguồn/import, không unique toàn cục vì chưa có customer scope. |
| `diem_di_id`, `diem_den_id` | UUID | Không | FK đến `diem_nut`; phải khác nhau. |
| `container_20ft`, `container_40ft` | integer / `Int` | Không | Số lượng theo loại; không âm và tổng phải lớn hơn 0. |
| `san_sang_luc`, `cutoff_luc` | timestamptz | Không | Mốc thời gian UTC; cut-off sau thời điểm sẵn sàng. |
| `nhan_du_lieu`, `ten_nguon`, `url_nguon`, `lay_nguon_luc` | enum/varchar/timestamptz | Không/không/có/có | Provenance; lô tổng hợp phải gắn `synthetic`. |
| `tao_luc`, `cap_nhat_luc` | timestamptz | Không | Audit thời gian. |

TEU là giá trị suy ra: `container_20ft + 2 × container_40ft`; không lưu bản sao `teu_total` để tránh lệch với số container. Một lô có thể trộn 20/40 ft. `container_count` dùng trong objective là tổng hai số lượng.

### `ke_hoach`

| Cột | PostgreSQL / Prisma | Null | Ý nghĩa |
|---|---|---:|---|
| `id` | UUID | Không | PK, định danh lần chạy. |
| `ke_hoach_goc_id` | UUID | Có | FK self-reference đến kế hoạch được chạy lại. |
| `trang_thai` | `plan_status` enum | Không | `queued`, `running`, `succeeded`, `feasible`, `infeasible`, `timed_out`, `failed`. |
| `muc_tieu` | `objective_mode` enum | Không | `cheapest`, `balanced`, `green`; weights/epsilon chưa được schema áp đặt. |
| `risk_beta` | numeric(5,4) / `Decimal` | Không | Ngưỡng rủi ro [0,1]. |
| `gioi_han_phat_thai_kg` | numeric(18,3) / `Decimal` | Có | Giới hạn CO₂e tùy chọn. |
| `cua_so_tu`, `cua_so_den` | timestamptz | Không | Kỳ lập kế hoạch, cuối kỳ sau đầu kỳ. |
| `seed` | bigint / `BigInt` | Có | Seed mô phỏng tái lập nếu optimizer dùng. |
| `phien_ban_solver` | varchar(100) | Có | Phiên bản thuật toán/runtime ghi nhận. |
| `snapshot_dau_vao` | JSONB / `Json` | Không | Bản chụp canonical của lô, chuyến, biểu phí, tham số, nguồn/nhãn và phiên bản contract dùng khi chạy. |
| `snapshot_dau_ra` | JSONB / `Json` | Có | Response nguyên bản/canonical của solver, gồm status, totals, assignment và validator violations. |
| `tong_chi_phi_vnd` | numeric(18,0) / `Decimal` | Có | Tổng VND khi có kết quả hợp lệ/khả thi. |
| `tong_co2e_kg` | numeric(18,3) / `Decimal` | Có | Tổng kgCO₂e khi có kết quả. |
| `tao_luc`, `cap_nhat_luc` | timestamptz | Không | Audit thời gian của lần chạy. |

### `phan_bo`

| Cột | PostgreSQL / Prisma | Null | Ý nghĩa |
|---|---|---:|---|
| `id` | UUID | Không | PK. |
| `ke_hoach_id`, `lo_hang_id` | UUID | Không | FK kế hoạch và lô. Cặp này unique. |
| `phuong_thuc` | `assignment_mode` enum | Không | `truck` hoặc `barge`. |
| `chuyen_sa_lan_id` | UUID | Có | FK chuyến; bắt buộc nếu `barge`, null nếu `truck` (DB check). |
| `chi_phi_vnd` | numeric(18,0) / `Decimal` | Có | Chi phí phân bổ nếu solver cung cấp; không âm. |
| `co2e_kg` | numeric(18,3) / `Decimal` | Có | Phát thải kgCO₂e nếu solver cung cấp; không âm. |
| `xac_suat_lo_tau` | numeric(5,4) / `Decimal` | Có | Xác suất [0,1], nếu contract cung cấp. |
| `tao_luc` | timestamptz | Không | Thời điểm lưu kết quả. |

### `phieu_eir`

| Cột | PostgreSQL / Prisma | Null | Ý nghĩa |
|---|---|---:|---|
| `id` | UUID | Không | PK. |
| `lo_hang_id` | UUID | Có | FK lô; nullable để cho phép nhận EIR trước khi ghép vào lô. |
| `storage_key` | varchar(500) | Không | Khóa nội bộ do backend quản lý; không nhận đường dẫn tùy ý từ client. Không lưu bytes trong PostgreSQL. |
| `ten_file_goc` | varchar(255) | Có | Tên hiển thị tùy chọn; không dùng làm đường dẫn. |
| `mime_type` | varchar(100) | Không | Loại file được backend xác nhận. |
| `kich_thuoc_bytes` | bigint / `BigInt` | Không | Dung lượng dương. |
| `sha256` | char(64) | Không | Hash kiểm tra tính toàn vẹn, không unique mặc định. |
| `trang_thai` | `eir_status` enum | Không | `pending`, `confirmed`, `rejected`; mặc định pending. |
| `nhan_du_lieu` | `data_label` enum | Không | EIR synthetic cần đánh dấu rõ. |
| `tai_len_luc`, `xac_nhan_luc` | timestamptz | Không/Có | Thời điểm UTC. |

### `ban_ghi_eir`

| Cột | PostgreSQL / Prisma | Null | Ý nghĩa |
|---|---|---:|---|
| `id` | UUID | Không | PK. |
| `phieu_eir_id` | UUID | Không | FK phiếu EIR. |
| `lan_thu` | integer / `Int` | Không | Số lần OCR dương; unique theo EIR. |
| `ocr_provider`, `ocr_version` | varchar(100) | Có | Engine/version nếu có. |
| `du_lieu_trich_xuat` | JSONB / `Json` | Không | Trường OCR đề xuất; giữ nguyên để audit. |
| `confidence_theo_truong` | JSONB / `Json` | Có | Confidence theo trường; schema contract chưa chốt scale. |
| `loi_xac_thuc` | JSONB / `Json` | Có | Lỗi validation theo trường, gồm ISO 6346 nếu có. |
| `du_lieu_da_xac_nhan` | JSONB / `Json` | Có | Bản người dùng xác nhận/sửa; null khi chưa xác nhận. |
| `nguoi_xac_nhan_id` | varchar(100) | Có | Actor ID dự kiến; auth/user domain hiện ngoài schema v1. |
| `tao_luc`, `xac_nhan_luc` | timestamptz | Không/Có | Thời điểm UTC. |

## 5. Quan hệ

- Một điểm nút có thể là đầu/cuối của nhiều tuyến và lô hàng; `tuyen`/`lo_hang` giữ hai FK riêng cho điểm đi, điểm đến.
- Một tuyến có nhiều biểu phí theo thời gian và nhiều chuyến; biểu phí có thể không gắn tuyến cụ thể.
- Một kế hoạch có nhiều phân bổ; mỗi phân bổ thuộc đúng một lô. Một lô có thể xuất hiện trong nhiều lần lập kế hoạch.
- Phân bổ sà lan tham chiếu một chuyến; phân bổ xe tải không tham chiếu chuyến.
- EIR có thể được liên kết với lô sau khi nhận; mỗi phiếu có nhiều bản ghi OCR theo lần thử.
- Kế hoạch có thể trỏ về kế hoạch gốc để thể hiện chạy lại; snapshot vẫn độc lập, không phụ thuộc vào dữ liệu hiện hành.

## 6. Constraints và indexes

### Unique

- `diem_nut(ma)`, `tuyen(ma)`, `chuyen_sa_lan(ma)`.
- `bieu_phi(ma, hieu_luc_tu)`.
- `phan_bo(ke_hoach_id, lo_hang_id)` — tối đa một lựa chọn nguyên lô trong một lần chạy.
- `ban_ghi_eir(phieu_eir_id, lan_thu)`.
- `phieu_eir(storage_key)`.

### Check constraints (SQL migration)

- Điểm nút: geometry không rỗng; kiểu Point/SRID 4326 được giới hạn bởi PostGIS typmod; kinh độ trong [-180,180], vĩ độ trong [-90,90].
- Tuyến: điểm đi khác điểm đến; khoảng cách nếu có không âm; thời gian nếu có dương.
- Biểu phí: `so_tien_vnd >= 0`; `hieu_luc_den IS NULL OR hieu_luc_den > hieu_luc_tu`.
- Chuyến: sức chở TEU dương; thời gian đến sau thời gian rời; tuyến phải là `waterway` cần được xác thực ở service (check xuyên bảng không dùng CHECK PostgreSQL).
- Lô: hai số container không âm và tổng lớn hơn 0; điểm đi khác điểm đến; cut-off sau sẵn sàng.
- Kế hoạch: `risk_beta` trong [0,1]; cửa sổ có thứ tự; giới hạn CO₂e, tổng chi phí và tổng CO₂e nếu có không âm.
- Phân bổ: phương thức `barge` cần `chuyen_sa_lan_id`; `truck` cần null; các metric không âm; xác suất trong [0,1].
- EIR: dung lượng dương; hash đủ 64 ký tự hex; `confirmed` cần `xac_nhan_luc`.
- Bản ghi EIR: lần thử dương; `xac_nhan_luc` và `du_lieu_da_xac_nhan` cùng null hoặc cùng có giá trị.

Không có unique exclusion constraint cho khoảng hiệu lực biểu phí trong v1; không chồng lấn cần được service kiểm tra trong transaction trước khi tạo/cập nhật. Tính đúng của xác nhận EIR giữa hai bảng, tính phương thức tuyến/chuyến, thời gian phù hợp và sức chứa tổng của chuyến so với TEU được phân bổ cũng là quy tắc service/optimizer validator; không thể bảo đảm bằng CHECK đơn bảng. DB cũng chỉ giới hạn tối đa một phân bổ cho mỗi cặp kế hoạch/lô, không bắt buộc mọi lô trong snapshot phải có phân bổ.

### Index

- `tuyen(diem_di_id, diem_den_id, loai_phuong_thuc)`.
- `bieu_phi(tuyen_id, loai_phuong_thuc, loai_phi, hieu_luc_tu, hieu_luc_den)`.
- `chuyen_sa_lan(tuyen_id, roi_cang_luc)`.
- `lo_hang(diem_di_id, diem_den_id, san_sang_luc, cutoff_luc)` và `lo_hang(cutoff_luc)`.
- `ke_hoach(trang_thai, tao_luc)`; `ke_hoach_goc_id`.
- `phan_bo(lo_hang_id)`, `phan_bo(chuyen_sa_lan_id)`.
- `phieu_eir(lo_hang_id, trang_thai)`, `ban_ghi_eir(phieu_eir_id, tao_luc)`.
- GiST trên `diem_nut.geom` cho tìm kiếm không gian.

Foreign key dùng `RESTRICT` khi xóa để tránh xóa mất lịch sử; xóa mềm danh mục qua `dang_hoat_dong`. Lịch sử OCR/EIR được giữ cùng bản ghi.

Migration `20261118000000_domain_schema_v1` tạo các enum, chín bảng, foreign keys, check constraints và index nêu trên; index không gian có tên `diem_nut_geom_gist_idx`. Migration trước đó bật extension PostGIS và được giữ nguyên.

## 7. Quy tắc dữ liệu

- **TEU:** 20 ft = 1 TEU, 40 ft = 2 TEU. Lưu hai số lượng container nguyên; tính TEU từ hai cột, không dùng Float.
- **Tiền:** VND nguyên trong `numeric(18,0)`/Prisma `Decimal`; không dùng Float. Đơn vị tính phí được lưu riêng (`per_container`, `per_teu`, `per_trip`). Phạm vi cửa-đến-cửa cần được mô tả trong tên/nguồn phí và contract sau này.
- **Thời gian:** lưu `timestamptz(6)` UTC; UI hiển thị `Asia/Ho_Chi_Minh`. Không lưu chuỗi giờ địa phương không timezone.
- **Tọa độ:** PostGIS Point SRID 4326; thứ tự đối số là longitude, latitude; DB chặn tọa độ ngoài miền kinh/vĩ độ hợp lệ. Không tạo geometry giả khi chưa có tọa độ; do cột hiện được thiết kế non-null, điểm chưa có tọa độ cần được giữ ngoài bảng đến khi có tọa độ đã xác minh (hoặc TV1 duyệt đổi nullability).
- **Nguồn:** thông số tham chiếu có nhãn, tên nguồn và URL/thời điểm lấy nếu có. Bảng phí lưu khoảng hiệu lực. Đơn vị và ranh giới tính phải được giữ trong snapshot đầu vào.
- **Nhãn dữ liệu:** `real` là dữ liệu lấy từ nguồn/hoạt động thực, `estimated` là ước lượng có nguồn/phương pháp, `synthetic` là dữ liệu tạo cho demo/kiểm thử. Không gắn nhãn real cho giá trị ví dụ hoặc mặc định.
- **EIR:** không đưa ảnh/PDF hoặc dữ liệu cá nhân vào Git. `storage_key` là tham chiếu tới storage do backend quản lý; cần chính sách retention/authorization trước khi xử lý file thực.

## 8. Snapshot tái lập planning

Mỗi `ke_hoach` lưu snapshot input/output của lần chạy: danh sách lô (số 20/40 ft và TEU suy ra), tuyến/chuyến và lịch, biểu phí áp dụng cùng nguồn/hiệu lực/nhãn/đơn vị, assumptions/time distributions, objective/risk/emission settings, seed, timezone convention, schema/contract version và solver version nếu có. Snapshot đầu ra giữ response solver nguyên trạng cùng status, totals, assignments, xác suất và validator violations. `phan_bo` là các cột có kiểu để tra cứu kết quả; JSON snapshot là bản audit/tái lập và cho phép giữ fields chưa được contract chốt.

Schema v1 không có trigger hoặc quyền DB riêng để chặn sửa snapshot. Quy tắc triển khai dự kiến là giữ input snapshot write-once khi tạo lần chạy, ghi output snapshot khi kết thúc, rồi không sửa hai snapshot; tầng service cần thực thi quy tắc này. Nếu cần bảo đảm bất biến ngay cả khi ghi SQL trực tiếp, cần bổ sung trigger hoặc cơ chế audit được TV1 duyệt.

Snapshot không thay thế backup hoặc lưu trữ phiên bản solver/model. Độ tái lập phụ thuộc vào snapshot đủ đầy, versioned code/runtime và seed; cập nhật ngữ nghĩa contract cần tăng version. Snapshot nên được ghi cùng hàng kế hoạch trong cùng transaction với các phân bổ sau khi solver trả kết quả.

## 9. Giả định triển khai TV5 và giới hạn v1

1. Dùng UUID cho toàn bộ PK; không có customer/user/auth tables trong scope.
2. Một lô là một đơn vị phân bổ nguyên lô; lưu cả số 20 ft và 40 ft để không mất cơ cấu container. Nếu contract sau này cho phép chia lô, cần bảng chi tiết phân bổ hoặc quantity theo phân bổ.
3. Biểu phí có thể gắn tuyến tùy chọn; không mô hình riêng nhà xe, chủ sà lan, cảng trung chuyển, phụ phí hoặc nhiều currency vì chưa có contract/domain được chốt.
4. Một chuyến sà lan gắn một tuyến và một sức chở tổng; chưa mô hình nhiều chặng, nhiều cảng ghé, sức chở theo nhiều đoạn hay trạng thái vận hành phong phú.
5. Kế hoạch lưu snapshot JSONB để giữ đầu vào/đầu ra mở rộng mà không tự đóng băng DRAFT contract; các cột typed chỉ là phần ổn định tối thiểu.
6. Điểm nút yêu cầu geometry; nguồn nào chưa có tọa độ không được điền tọa độ đoán. Cần TV1/TV2 duyệt nếu muốn lưu node thiếu tọa độ.
7. `risk_beta`, status và `objective_mode` là kiểu lưu trữ tối thiểu theo contract/spec hiện tại; trọng số balanced/green, ý nghĩa chi phí kỳ vọng/thực trả, R5/R7, seed policy và timeout phải được nhóm thống nhất riêng.
8. EIR chỉ lưu metadata/reference file và lịch sử OCR/xác nhận; lưu trữ file, authorization, retention, người dùng thực, validation schema và scale confidence chưa được giải quyết ở schema v1.
9. Không bao gồm API/CRUD, upload implementation, optimizer/OCR workflow, report/export hoặc performance tuning.

## 10. Điểm cần review trước khi merge

- TV1 xác nhận cách hiểu lô nguyên khối, các trường planning snapshot và việc lưu objective/risk trong DB.
- TV1 + TV2 xác nhận phân loại loại phí/đơn vị, nguồn và khoảng hiệu lực; TV4 xác nhận acceptance về cắt lô, thời gian và trạng thái.
- TV1/TV2 xác nhận bắt buộc tọa độ cho `diem_nut`; dữ liệu thiếu tọa độ cần được xử lý thế nào.
- TV3 + TV5 chốt actor xác nhận EIR, retention/storage và schema extracted/confirmed fields trước khi làm OCR API.
- Review thủ công SQL migration cho PostGIS `geometry`, GiST và CHECK constraints trên đúng PostgreSQL/PostGIS target.
