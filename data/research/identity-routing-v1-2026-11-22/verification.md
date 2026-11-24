# Kết quả kiểm chứng tọa độ và routing nghiên cứu

Ngày 22/11/2026. Nhánh `feat/tv2-logistics-data`, HEAD `755a40e`. Chỉ phiên bản nghiên cứu riêng; không commit/push, không thay baseline hoặc stash.

## Kiểm tra thực chạy

| Kiểm tra | Kết quả |
|---|---|
| Hash graph gốc | Khớp SHA-256 lịch sử 63115a4f3c41e1bd25916cc789182942b2f2443ecfeef0bf1d67372ae2787c16 |
| Dijkstra tọa độ cũ | Tái lập 16/16 khoảng cách baseline trong sai số số học 0,000001 km |
| Tọa độ mới và graph gốc | SUCCESS 16/16; 13 tuyến đổi khoảng cách, 3 tuyến PORT của KCN004/007/008 không đổi |
| Loại cạnh no/private | SUCCESS 16/16; không cạnh bị chặn bởi chính sách còn trong đường đi; không suy quyền container |
| `research_routes.py --check` | Đọc lại graph, snap/tính lại cả hai kịch bản và so byte 45 artifact: PASS |
| Toàn bộ data/tests | 41/41 PASS, không skip; unittest báo 24,363 giây; log [data-tests.txt](data-tests.txt) và thời gian tiến trình ở [data-tests-run.json](data-tests-run.json) |
| Tests mới | 9 tests, nằm trong bộ 41: scalar/list/conditional, hướng cạnh/parallel edge, đối chiếu NetworkX độc lập, đọc GraphML, phê duyệt/PENDING/phạm vi II-C, nearest node và bỏ bến, serialization, integrity mọi proof/registry |
| Collection offline | 7/7 PASS; không chạy crawler mạng |
| Pipeline baseline --check | PASS 17 đầu ra, tạo 0 file |
| Ruff check và format hai file Python mới | PASS |
| Audit F5 readiness --check | Artifact cũ vẫn khớp; không đổi F4/F5 |
| git diff --check | PASS cho diff tracked |
| Input bảo vệ | 142/142 hash byte khớp snapshot đầu tác vụ, gồm graph/baseline/code ứng dụng/optimizer và hồ sơ cũ; không tính cache sinh |
| HEAD và refs/stash | Giữ nguyên 755a40ec7e21431a60ec57163033c6abbf2b64b0 và d8dcb7c0a1b5d724b8a8fb6d11642a08fae91218 |

Môi trường thực chạy là `.tools/road-routing`, Python 3.13.5, NetworkX 3.7, NumPy 2.5.4, pyproj 3.8.0. Chưa xác nhận Python 3.11/Linux/hosted CI cho bộ mới. Các graph nhỏ tạo trong tests chỉ là fixture thuật toán nội bộ, không được xuất thành dữ liệu nghiên cứu.

## Check data cho phiên bản nghiên cứu

| Nhóm | Kết quả | Chi tiết |
|---|---|---|
| A cấu trúc và khóa | PASS | 12 node duy nhất; hai bộ 16 route đúng 8 KCN × 2 gate; registry/catalog có 130 khóa duy nhất, liên kết đầy đủ |
| B nhất quán | PASS | Mọi điểm RESEARCH_APPROVED đồng thời PENDING/logistics_ready=false; KCN005 chỉ II-C; route length dương, duration_h trống, FK đúng node |
| C quote và giá trị | PASS phạm vi đã kiểm | 24 giá trị tọa độ khớp lời người dùng/evidence gốc; 106 tham số dẫn xuất khớp JSON evidence; không phải xác minh bản đồ |
| C nguồn tọa độ | FAIL về mức sẵn sàng | 11/12 điểm thiếu URL (22 dòng tọa độ), 12/12 điểm thiếu accessed_at thành công (24 dòng tọa độ); không tự điền |
| C nguồn đường đi | PASS dẫn xuất offline | Repo URI tới graph có hash, UTC đọc file cục bộ thật, path u/v/key/OSM way/length/tag; không tuyên bố mới truy cập web |
| D điều kiện vận hành | CHƯA ĐẠT | Không có xác nhận cổng/bến/quyền xe/container/điều kiện thời gian và thiếu turn restrictions/tag không lưu trong GraphML |

Các delta âm là chênh lệch có dấu với baseline, không phải khoảng cách hoặc chi phí âm. Đếm cạnh/tag không đồng nghĩa đếm OSM way/biển báo duy nhất. `restricted_edge_count` đếm cạnh có tag cần review, kể cả permissive/yes hoặc chiều rộng; `no_private_edge_count` mới đếm cạnh bị chính sách no/private chặn. Không coi mọi tag là cấm tuyệt đối.

Hai đường ngắn nhất KCN004/KCN005 → ICD đều có 13 cạnh access=no trong snapshot. Bản đối chiếu không dùng các cạnh đó cho ra 30,427903141 km và 34,717318116 km. Cả 8 tuyến PORT còn tag maxweight=20; KCN004/005/006/008 có hgv:conditional=no @ (weight>=15), KCN004/005 có maxheight=4.75. Chưa có thông số xe/giờ chạy để đánh giá đáp ứng giới hạn; cả bản đối chiếu vẫn UNVERIFIED.

Drift EOL/hash processed với manifest lịch sử không được sửa trong tác vụ này; manifest mới lưu hash byte hiện tại và ghi rõ historical_nodes_manifest_hash_matches=false. Việc tái lập khoảng cách không xóa vấn đề provenance hoặc serialization lịch sử.

Kết luận: **đạt yêu cầu tạo bộ nghiên cứu phiên bản riêng và tái lập kỹ thuật; chưa đủ sử dụng vận hành, không nâng VERIFIED**. Cần URL/UTC và review tọa độ, đúng cổng/bến/ranh giới II-C, đường nối ngoài graph, thông số xe/giờ chạy/quyền giao nhận, hạn chế rẽ và điều kiện hiện hành. Chưa có duration, cước, lịch/capacity hay tuyến thủy vận hành từ tác vụ này.
