# Dữ liệu cần bổ sung để chạy F5 trên tuyến Bắc Ninh Quế Võ TC HICT

Ngày đối chiếu: 22/11/2026. Phạm vi triển khai lần này là lập bảng thiếu dữ liệu bám đúng input F5, kiểm kê TV2 và xác định thứ tự bổ sung. Chưa thu thêm nguồn công khai, chưa điền biểu phí, chưa nối dữ liệu vận hành vào solver.

**Kết luận: chưa có bộ dữ liệu vận hành đủ để chạy F5 cho tuyến này.** TV1 có công cụ giải và so sánh trên dữ liệu giả lập. TV2 có danh mục, tọa độ ứng viên và khoảng cách đường bộ nghiên cứu. Những dữ liệu chi phí, thời gian, lịch, sức chở và hệ số mô hình còn thiếu. Ngoài dữ liệu, schema F5 hiện chỉ nhận `synthetic`; cần thống nhất contract với TV5 trước khi sử dụng dữ liệu có nguồn cho vận hành.

## Các tệp bàn giao

| Tệp | Mục đích |
|---|---|
| [Bảng đối chiếu trường F5](f5-readiness-2026-11-22.csv) | Từng trường khai báo trong code, kiểu, đơn vị, trạng thái, owner, việc cần làm, tiêu chí và vị trí định nghĩa |
| [Kế hoạch thu thập](../f5_collection_plan.csv) | Các nhóm việc P0, bằng chứng cần lưu, điều kiện hoàn tất và phụ thuộc |
| [Biên bản kiểm kê](f5-readiness-2026-11-22.json) | Số bản ghi, lỗi metadata, danh sách nhóm việc và SHA-256 các đầu vào đã đọc |
| [Script đối chiếu](../audit_f5_readiness.py) | Đọc AST của code TV1, đối chiếu inventory TV2 và tái tạo CSV/JSON |
| [Kiểm thử](../tests/test_f5_readiness.py) | Kiểm tra tái lập, bảo toàn dữ liệu và từ chối trường schema mới hoặc bị bỏ chưa review |

CSV đối chiếu và kế hoạch là tài liệu công việc, không phải bảng tham số để solver sử dụng. Không append số liệu hoặc placeholder vào registry/catalog/gaps đang được pipeline quản lý. Vì vậy normalizer không thể xóa nhầm phần kế hoạch này khi sinh lại các view.

## Vị trí code và giới hạn của F5

Thư mục chính đang ở `feat/tv2-logistics-data`, HEAD `755a40e`. Code F5 được đọc từ worktree `.cache/worktrees/f5-offline`, nhánh `feature/optimizer-f4`, HEAD `b192e68`. Optimizer foundation ở thư mục chính không đại diện cho tiến độ mới của TV1. Đây là đối chiếu giữa hai checkout tại máy, không phải một bản tích hợp đã merge.

Code tham chiếu: [F5Input và cấu phần phí](../../.cache/worktrees/f5-offline/services/optimizer/src/bargelink_optimizer/f5_models.py), [Shipment Trip Pair ToyInput](../../.cache/worktrees/f5-offline/services/optimizer/src/bargelink_optimizer/toy_milp.py), [đặc tả offline](../../.cache/worktrees/f5-offline/docs/model/f5-offline-spec.md).

Các điểm ảnh hưởng trực tiếp đến cách thu và chuẩn bị dữ liệu:

- Mỗi input có một ICD và một cảng đích; có thể nhiều KCN, lô và chuyến.
- Đơn giá ROAD/MULTIMODAL là VND/container, còn fixed cost là VND/trip. Loại 20/40 có đơn giá khác nhau phải tách thành lô riêng.
- Mỗi lựa chọn phải có cấu phần phí đối soát đúng tổng. Phí all-in đã bao gồm nâng hạ hoặc cảng không được cộng lại.
- `capacity_teu` là sức chở sử dụng cho đúng chuyến/kịch bản. Sandbox hiện từ chối capacity lẻ; không làm tròn số liệu thực để vượt guard.
- `drayage_h` và `terminal_buffer_h` đang là số nguyên giờ. Cần thống nhất xử lý thời gian lẻ trước khi tích hợp; không tự làm tròn.
- `p_bps` là xác suất nhập sẵn theo đơn vị basis point. F5 chưa tự chạy Monte Carlo.
- `truck_kgco2e` và `Pair.kgco2e` là tổng phát thải của cả lô theo phương án, không phải hệ số trên mỗi container. F5 chưa tự tính theo GLEC.
- ROAD được giả định khả thi từ đầu vào; validator chưa chứng minh xe kịp cut-off hoặc có quyền đi trên toàn tuyến.
- `data_status` và `model.status` chỉ nhận `synthetic`. Không đổi nhãn dữ liệu có nguồn thành synthetic chỉ để schema chấp nhận.

## Kết quả đối chiếu trường đầu vào

Đã đối chiếu **57 trường khai báo trực tiếp** của các lớp input. Những trường RoadCosts được MultimodalCosts kế thừa không đếm lại. Đây là số trường schema, không phải số tham số độc lập hay phần trăm hoàn thành dự án.

| Trạng thái | Số trường | Ý nghĩa |
|---|---:|---|
| MISSING_TV2 | 10 | Thiếu dữ liệu chi phí, lịch, sức chở, thời gian hoặc cấu phần kế toán |
| BLOCKED_TV1 | 3 | Xác suất và phát thải phải được tính từ dữ liệu nền bằng mô hình chưa có |
| CANDIDATE_ONLY | 5 | Có định danh/địa điểm ứng viên, chưa đủ xác minh vận hành |
| USER_INPUT_REQUIRED | 16 | Thông tin lô, ID và liên kết phải khai báo theo tuần; không phải cước thị trường |
| POLICY_REQUIRED | 4 | Ngưỡng rủi ro, giới hạn thuê, cap phát thải và phạt lỡ tàu cần lựa chọn có căn cứ |
| DECLARATION_REQUIRED | 6 | Nhãn, phương pháp sinh, seed, lý do và mã cấu phần cần khai báo |
| CODE_ONLY | 3 | Phiên bản và đơn vị đã được schema quy định |
| STRUCTURE_ONLY | 9 | Container cấu trúc lồng nhau, không chứng minh có dữ liệu bên trong |
| OPTIONAL_INPUT | 1 | Khóa lô theo kịch bản; không bắt buộc phải có lô bị khóa |

Không thể kết luận “đã có dữ liệu” từ các trường CODE_ONLY hoặc STRUCTURE_ONLY. Những lớp giá tổng hợp cũng không bao quát hết đầu vào upstream như biểu phí, đường thủy, phân phối thời gian và hệ số phát thải; các phần đó nằm riêng trong kế hoạch thu thập.

## Dữ liệu TV2 đang có

| Thành phần | Số bản ghi | Mức sử dụng hiện tại |
|---|---:|---|
| locations | 8 | Danh mục KCN; không chứng minh đã có cổng xe được duyệt |
| nodes_candidates | 12 | Tọa độ ứng viên, chưa có điểm VERIFIED |
| nodes_pending | 19 | Hàng chờ nghiên cứu/xác minh, không cộng vào số điểm dùng được |
| routes | 16 | Khoảng cách nghiên cứu từ OSM; toàn bộ duration_h trống |
| waterway_research | 1 | Tuyến ICD đến TC-HICT còn thiếu distance, duration và schedule |
| source_registry | 81 | 34 real và 47 estimated; chủ yếu danh mục, địa lý và khoảng cách |
| param_catalog | 77 | Catalog hiện tại chưa bao phủ nhu cầu dữ liệu F5 |
| data_gaps | 159 | Khoảng trống sẵn có; kế hoạch F5 được giữ riêng để không phá đầu ra pipeline |

Có 24 dòng registry thiếu URL hoặc ngày truy cập. Nguồn mô tả một cơ sở có dịch vụ sà lan không chứng minh có chuyến hiện hành ICD Quế Võ → TC-HICT chiều xuất. Bằng chứng chuyến VIP Green → ICD năm 2020 khác cả terminal và chiều vận chuyển.

## Các nhóm dữ liệu cần thu theo thứ tự

### Xác minh tuyến và điều kiện khai thác

TV2 cần hoàn thiện ID, nguồn tọa độ, vai trò cổng/bến, đường nối cổng và quyền đi của xe container. Hai tuyến đến ICD có cạnh access=no và các tuyến đến HICT có tag giới hạn tải trọng/conditional trong audit trước; cần đối chiếu đúng phương tiện và thời điểm. Các tag snapshot không thay xác minh điều kiện khai thác.

Đồng thời cần bằng chứng tuyến thủy đúng ICD Quế Võ đến TC-HICT chiều xuất: đơn vị vận hành, hiện trạng, luồng, điều kiện mùa và phương tiện. Nếu chưa tìm được bằng chứng công khai đúng tuyến, ghi thiếu hoặc định nghĩa kịch bản synthetic riêng, không suy từ một bài mô tả mạng lưới chung.

### Thu chi phí cửa đến cửa

Các nhóm ROAD_PRICE, HANDLING_PRICE và BARGE_PRICE trong kế hoạch cần được thu song song khi đã xác định đúng phạm vi tuyến. Mỗi biểu phí phải có loại container khô, chiều xuất, dịch vụ, đơn vị, VAT, phụ phí, khoản bao gồm/loại trừ và thời điểm hiệu lực.

Với ROAD, tách cước xe trực tiếp và xe đầu đến ICD. Với MULTIMODAL, rà xe đầu, phí ICD, nâng hạ, cước sà lan và phí tại cảng; chỉ giữ các khoản thực sự áp dụng. Với thuê nguyên chuyến, phải phân biệt fixed cost mở chuyến với giá mua chỗ đã có phần chi phí tàu trong cước. Không mặc định khoản thiếu bằng 0.

Phí BOT phải theo biểu phí trạm và nhóm phương tiện đúng tuyến. Phí hạ tầng cần văn bản và đối tượng áp dụng đúng trường hợp. Công việc này chưa xác minh văn bản hoặc biểu phí hiện hành.

### Thu lịch sức chở và thời gian

SCHEDULE cần lịch chuyến, departure/arrival, timezone, loại tàu, phương thức thuê và chỗ khả dụng theo mùa. Sức chở danh nghĩa của một sà lan không đồng nghĩa sức chở còn lại trên chuyến cụ thể.

TIME cần định nghĩa riêng thời gian xe đầu, chờ, xử lý tại ICD, hành trình thủy và buffer tại cảng. Nếu nguồn cho khoảng, giữ khoảng. Nếu nguồn không có số liệu đo hoặc phương pháp, không tạo phân phối tam giác tùy ý. Khoảng cách OSM không đủ để suy thời gian bằng một tốc độ giả định.

### Chuẩn bị lô hàng và chính sách thử nghiệm

SHIPMENTS gồm số container theo loại, ready_at, cut-off của đúng booking/cảng và cảng đích. Đây là thông tin theo tuần do người lập kế hoạch nhập. Khi chưa có bộ lô được phép chia sẻ, dùng fixture synthetic có lý do và seed; không dùng khách hàng hoặc biển số thật.

POLICY gồm β, K, ε và chi phí phạt lỡ tàu. Cần ghi người chọn, lý do, phạm vi kịch bản. Các ngưỡng này không tự trở thành dữ liệu thực chỉ vì tìm được một bài báo nhắc đến một tỷ lệ.

### Tính hệ số và thống nhất contract

TV1 nhận phân phối thời gian và lịch để triển khai RISK; nhận dữ liệu hoạt động và hệ số có nguồn từ TV2 để triển khai EMISSIONS. Cần thống nhất ranh giới WTW/TTW, đơn vị, chặng rỗng, nâng hạ và phân bổ theo tải trước khi cộng phát thải.

ACCOUNTING nối từng source_id với cấu phần và phép quy đổi. Sau đó TV1 cùng TV5 thống nhất contract nhận dữ liệu có nguồn, thời gian lẻ, độ chính xác, capacity và provenance. Chưa có API F5 trong phạm vi hiện tại.

## Tiêu chí để chạy một kịch bản có thể đánh giá

Một bộ kịch bản phải có tuyến và phạm vi rõ; mọi khoản giá có nguồn hoặc giả định được khai báo; đủ lô, chuyến, số lượng, UTC và cut-off; các hệ số rủi ro/phát thải có cách tính hoặc ghi rõ synthetic. Phải đối soát chi phí trước solve, kiểm R1–R7 sau solve và so sánh F7 trên cùng bộ đầu vào, cùng giả định.

Có thể tiếp tục demo synthetic với công cụ đang có. Kết quả demo không phải bằng chứng tiết kiệm thực tế của tuyến Bắc Ninh–Hải Phòng. Để đưa dữ liệu có nguồn vào luồng vận hành, cần hoàn tất CONTRACT; không bỏ guard hoặc sửa validator chỉ để chạy được một file.

## Kiểm tra dữ liệu và giới hạn kiểm chứng

| Nhóm kiểm tra | Kết quả | Chi tiết |
|---|---|---|
| A cấu trúc chuẩn | FAIL | Thiếu raw/nodes.csv và raw/routes.csv; các khóa inventory được script kiểm riêng |
| B nhất quán metadata | PASS phần inventory | Không phát hiện lỗi param_id, unit, source_type/status hoặc OD theo candidates; FK raw chính thức chưa thể đạt |
| C nguồn tọa độ | FAIL | 24 dòng thiếu URL hoặc ngày truy cập; không nâng VERIFIED |
| C quote và con số | Theo bộ test dữ liệu | Script mới không thay audit từng quote; không dùng test xanh để phủ nhận lỗi nguồn |
| D độ phủ P0 cho F5 | FAIL | Thiếu bộ giá, lịch, sức chở, thời gian và hệ số mô hình |
| Gate vận hành | CHƯA ĐẠT | Thiếu dữ liệu và contract; audit thành công không đồng nghĩa sẵn sàng vận hành |

Biên bản JSON lưu chi tiết lỗi A–D và hash các đầu vào: nhóm A có 2 mục thiếu file, nhóm C có 24 dòng thiếu metadata, nhóm D liệt kê 5 nhóm dữ liệu vận hành chưa có. Đây là phạm vi kiểm kê của script, không phải tổng mọi vấn đề toàn dự án. Các số đếm trong báo cáo là kết quả kiểm kê repo, không phải số liệu logistics mới. Không thay digest kỳ vọng của routing hoặc xử lý lỗi serialization trong đợt đối chiếu này.

Kết quả thực chạy ngày 22/11/2026:

| Lệnh hoặc kiểm tra | Kết quả |
|---|---|
| Audit tạo artifact và chạy lại --check | Đạt; CSV/JSON khớp input và mapping |
| Toàn bộ data/tests | 32/32 đạt; 25,349 giây trong lần chạy đầy đủ |
| Ba test audit sau chỉnh style | 3/3 đạt; 0,039 giây |
| pipeline.py --check | Đạt 17 đầu ra tái lập; tạo 0 file |
| Ruff check hai file Python mới | Đạt theo cấu hình đang có |
| Ruff format --check hai file mới | Đạt |
| git diff --check | Đạt cho diff tracked; không phải kiểm toàn bộ untracked |

Các lần kiểm dữ liệu dùng Python 3.13.5 trong `.tools/road-routing`. Ruff dùng venv optimizer hiện có. Không chạy lại bộ test optimizer hoặc benchmark, không kiểm chứng Python 3.11/Linux/hosted CI trong tác vụ này. Test mới cần checkout TV1 riêng; nếu không có checkout, unittest báo skip rõ thay vì coi schema đã được đối chiếu.

## Chạy lại

Từ thư mục gốc repo:

```powershell
.tools/road-routing/Scripts/python.exe data/audit_f5_readiness.py
.tools/road-routing/Scripts/python.exe data/audit_f5_readiness.py --check
.tools/road-routing/Scripts/python.exe -m unittest discover -s data/tests -p 'test_*.py'
.tools/road-routing/Scripts/python.exe data/pipeline.py --check
```

Nếu worktree TV1 ở vị trí khác, truyền `--tv1-root` với đường dẫn checkout. Code mới hoặc trường schema bị bỏ chưa có mapping sẽ làm audit dừng để review. `--check` trả thành công khi artifact khớp các đầu vào; nó không xác nhận operational_ready. Script mặc định chỉ ghi hai file audit CSV/JSON trong validation, không sửa dataset, registry, catalog hay code TV1.
