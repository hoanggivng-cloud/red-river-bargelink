# TV2-DATA-20A — Hệ số phát thải CO₂e và dữ liệu mô hình (gói ứng viên, CHƯA được duyệt)

Ngày tạo: 2026-12-08. Nhánh PR sạch `feature/tv2-data20a-clean-handoff` (DATA-20C, 10/12/2026, tách từ `origin/main`; thay nhánh cũ `feature/tv2-data20a-emissions`). Trạng thái: `CANDIDATE_PENDING_REVIEW`, `approved=false`, `activated_on_backend=false`, chưa dùng để chạy Optimizer.

Gói này **không tạo hệ số mới**. Mỗi con số là (a) trích nguyên văn từ nguồn sơ cấp đã lưu bản gốc, hoặc (b) phép nhân thập phân của hai trích dẫn như vậy (nhãn `ESTIMATED`), hoặc (c) `MISSING`. Số CO₂e tổng hợp của BASE_CONTROL (120/180/60/90 kgCO₂e mỗi container, trần 3024) vẫn là **synthetic**, không bị sửa và không bị đổi nhãn.

## Kết luận ngắn

- Phương pháp: GLEC Framework **v3.3** (Smart Freight Centre, công bố 27/10/2026), triển khai ISO 14083:2023, cơ sở **WTW**. Tài liệu dự án còn ghi GLEC v3.0 (AGENTS.md §4, README, `docs/model/milp-spec.md`) và ghi chú DATA cũ ghi v3.2 → cần chốt phiên bản.
- Có số công bố đã kiểm chứng từ văn bản gốc: đường bộ (Châu Âu/Nam Mỹ), nội thủy (châu Âu, tàu container 110 m / 135 m), điểm trung chuyển 18,2 kgCO₂e/container, hệ số nhiên liệu, quy tắc phương pháp, hệ số CO₂ diesel của Việt Nam (QĐ 2626/QĐ-BTNMT, chỉ TTW CO₂).
- **Không có** hệ số đo thực cho xe container hay sà lan tuyến ICD Tân Cảng Quế Võ – TC-HICT. Số "đã kiểm chứng" nghĩa là *nguồn nói như vậy*, không phải *đội xe/sà lan của dự án phát thải như vậy*.
- Ứng viên đường bộ (chờ duyệt): 101 g CO₂e/t-km (GLEC, xe đầu kéo 34–40 t) × 1,22 (hệ số châu Á của GLEC) = **123,22 g CO₂e/t-km**, nhãn `ESTIMATED`.
- Sà lan: chỉ có số tham chiếu 29,3 / 22,6 g CO₂e/t-km (tàu 110 m / 135 m, dữ liệu châu Âu). Chưa có lớp tàu, nhiên liệu mỗi chuyến, khoảng cách ICD–HICT, tải thực → chưa dùng được làm hệ số.
- Điểm F5 chưa nhận được: **F5 không có trường phát thải ở cấp chuyến** (chuyến chỉ có chi phí cố định). Chỉ biểu diễn được hệ số đã phân bổ sẵn theo lô (Mode A). Phát thải cố định khi mở chuyến (Mode B) cần mở rộng schema do TV1/TV5 quyết định; TV2 không sửa F5.
- Tác động mùa (T05): `NOT_ESTABLISHED`. GLEC không có hệ số mùa; không giả định lũ làm tăng hay giảm CO₂e.

## Tệp trong gói

| Tệp | Nội dung |
|---|---|
| `emission_parameters.csv` | 38 dòng: nguồn/suy diễn/quy tắc/thiếu/chưa xác lập. Cột theo yêu cầu DATA-20A (`parameter_id`, `emission_factor`, `unit`, `source_id`, `source_url`, `publication_date`, `accessed_at`, `methodology`, `boundary`, `data_status`, `verification_status`, `assumptions`, `limitations`, …) |
| `emission_boundaries.csv` | Ranh giới ROAD / BARGE / xử lý container, mục nào tính, loại, chung hai phương án, chống đếm đôi |
| `f5_field_mapping.csv` | Ánh xạ sang trường F5 `f5-offline.1`, request/response HTTP v1 và v2 (tách riêng), cột Prisma `KeHoach`/`PhanBo`, và chỗ F5 chưa biểu diễn được |
| `tv1_emission_contract.json` | Hợp đồng dữ liệu đề xuất cho TV1-08: công thức, chế độ A/B, bốn đại lượng, vectơ kiểm thử, việc chờ duyệt |
| `evidence_register.csv` | 35 bằng chứng, 31 cột, hash bản gốc, trích dẫn, kiểm tra trích dẫn |
| `evidence/` | Bản gốc đã lưu (PDF GLEC Framework v3.3, QĐ 2626, robots.txt) + bản trích văn bản `.pdftotext.txt` (UTF-8). PDF World Bank 2019, trang tin SFC v3.3 và Crosswalk SFC (kèm bản trích) **chỉ giữ cục bộ, không đưa vào repo** (xem mục DATA-20F, DATA-20C) |
| `.gitignore` | 5 tệp chỉ giữ cục bộ (2 World Bank, trang tin SFC, Crosswalk PDF + bản trích); phải khớp `LOCAL_ONLY_META` trong builder |
| `manifest.json` | Hash đầu vào/đầu ra, đếm dòng, quyết định chờ duyệt, kiểm kê số synthetic hiện có |
| `build_emission_parameters.py` | Sinh toàn bộ đầu ra, kiểm lại hash/trích dẫn từ bản gốc; `--check` không ghi, `--force` ghi đè |
| `test_emission_parameters.py` | 51 kiểm thử (40 ban đầu + 5 của DATA-20F + 6 của DATA-20C) |

## Nhãn dữ liệu

| Nhãn | Ý nghĩa trong gói này |
|---|---|
| `REAL_VERIFIED` | Nguồn sơ cấp, bản gốc HTTP 200 đã lưu, trích dẫn kiểm lại được từ byte đã lưu. Chỉ xác nhận *nguồn công bố gì* |
| `REAL_UNVERIFIED` | Có nguồn thật nhưng không đủ điều kiện trên (World Bank 2019 là mô hình, ISO 14083 chỉ có bản xem trước của bên thứ ba) |
| `ESTIMATED` | Suy diễn số học từ các số đã kiểm chứng + giả định ghi rõ, hoặc con trỏ tới dữ liệu OSM chưa kiểm chứng |
| `SYNTHETIC` | Không có dòng nào trong bảng tham số; số BASE chỉ nằm ở kiểm kê trong hợp đồng/manifest |
| `MISSING` | Chưa có nguồn; ô số để trống, `tv1_use = BLOCKED_MISSING` |

## Phương pháp (tóm tắt, chi tiết trong hợp đồng)

- Đơn vị: `kgCO₂e = tấn × km × (g CO₂e/t-km) / 1000`; điểm trung chuyển tính theo container (hộp), không theo TEU. F5 nhận **số nguyên kgCO₂e cho cả lô**; làm tròn một lần ở cuối (đề xuất, chờ TV1), không làm tròn từng container.
- ROAD (lô l): `E_R = M·dR·eT/1000 + n·hP`.
- BARGE Mode A (cường độ mặc định, tải trung bình 75% đã nằm trong số): `E_B = M·(dF·eT + dB·eB)/1000 + n·(hI + hP)`.
- BARGE Mode B (nhiên liệu chuyến): `E_trip = Q·fW`, tuyến tính `F·z + k·Σ(t·x)`; cần nhiên liệu đo thực và trường mức-chuyến trong F5. Mỗi chuyến chỉ một chế độ; F và k **thay** phần sà lan của Mode A, không cộng thêm.
- Phân bổ theo TEU thực sau tối ưu **không tuyến tính** (phụ thuộc lô khác): chỉ để báo cáo, không làm hệ số MILP.
- Chuyến không mở (z = 0): phát thải đúng bằng 0 (do x ≤ z), không phải thiếu dữ liệu.
- Điều kiện sà lan thấp hơn đường bộ phụ thuộc quãng đường, tỷ lệ cường độ và xử lý; **không** được mặc định sà lan < xe tải. hP là phần chung nên triệt tiêu trong so sánh.

## Việc chờ duyệt / thiếu

Xem `tv1_emission_contract.json` (`pending_approvals`, `missing_parameters`). Nổi bật: phiên bản GLEC; coi Việt Nam là "châu Á trừ Trung Quốc/Ấn Độ" (×1,22) và lớp xe; lớp sà lan hoặc yêu cầu số liệu sơ cấp; đơn vị "container" của số trung chuyển và việc dùng một số chung cho ICD và TC-HICT; khối lượng hàng thực (F5 chỉ có khối lượng cả bì); khoảng cách ICD–HICT; **đề cương §6.4 không tìm thấy trong kho hoặc trên đĩa** nên mọi ranh giới là đề xuất; DATA-08 cũng không tìm thấy; phần mở rộng F5; quy tắc làm tròn và số 0; định nghĩa mục tiêu Green (thuộc TV1).

## DATA-20F (hoàn thiện sau nghiệm thu DATA-20R)

- **Mapping D1–D4** (`f5_field_mapping.csv`, sinh từ `build_mapping()`):
  - `model.emission_cap_kgco2e` là trường **legacy**: HTTP v1 áp như R7; HTTP v2 không bao giờ áp và không lấy ε từ đó. `balanced` lấy ε từ `objective_params.epsilon_kgco2e` (lưu `KeHoach.emissionLimitKg`). Cap BASE 3024 giữ nguyên.
  - Tách tên field response v1 (`metrics.total_co2e_kg`) và v2 (`total_kgco2e`, `emission_summary`). HTTP v2 mới là contract đã khóa để review, **chưa triển khai**.
  - Nơi lưu Backend dùng đúng tên Prisma: `PhanBo.co2eKg`, `KeHoach.totalCo2eKg`, `KeHoach.emissionLimitKg`, `KeHoach.outputSnapshot`.
  - `truck_kgco2e` và `pairs[].kgco2e` là **phát thải cả lô**; F5 không nhân thêm số container hay TEU. 120/180 (60/90) kg mỗi container 20/40 ft chỉ là cách bộ synthetic BASE được dựng (lô 2 container mang 240/360).
- **D5 (làm tròn, số 0) giữ `PENDING_APPROVAL`:** chỉ là đề xuất, không áp dụng; F5 nhận 0 là giá trị hợp lệ; không chặn số 0; không thay MISSING bằng 0; không đổi schema F5.
- **World Bank 2019:** báo cáo không nêu giấy phép tái sử dụng (câu hỏi về quyền gửi về World Bank), nên PDF và bản trích văn bản **không được phân phối lại** trong repo. Giữ nguyên trong `evidence_register.csv`: URL, tên tài liệu, thời điểm truy cập, SHA-256 (PDF và bản trích), trang, trích dẫn, vai trò `CROSS_CHECK_ONLY`. `manifest.json` ghim hai hash ở `local_only_evidence` và không đưa chúng vào `inputs_sha256`. Khi tệp có mặt (máy tác giả), builder vẫn băm lại và kiểm lại trích dẫn; trên clean clone tệp vắng mặt và dòng này được chấp nhận chỉ vì nó là đối chiếu chưa xác minh (không bao giờ `REAL_VERIFIED`, không dùng cho TV1). Có một trong hai tệp mà thiếu tệp kia → builder từ chối.
- DATA-20A **không** được đưa vào HTTP v2: v2 giai đoạn đầu chỉ nhận BASE synthetic trùng byte.

## DATA-20C (nhánh PR sạch, quyền phân phối evidence)

- Nhánh `feature/tv2-data20a-clean-handoff` tạo từ `origin/main` 8a0fe10, một commit, không chứa lịch sử nhánh cũ. Commit 05455ef **không** được cherry-pick vì chứa Crosswalk PDF và trang tin SFC.
- Rà soát quyền phân phối từng evidence:

| Evidence | Quyết định | Căn cứ |
|---|---|---|
| GLEC Framework v3.3 PDF + bản trích | Phân phối trong repo, kèm ghi nguồn | Trang bản quyền: "may be reproduced in whole or in part in any form for educational or non-profit purposes … provided acknowledgement of the source is made". Đây là đồ án học thuật, repo private; không dùng thương mại |
| QĐ 2626/QĐ-BTNMT PDF + bản trích | Phân phối | Văn bản hành chính nhà nước, không thuộc đối tượng bảo hộ quyền tác giả (Luật SHTT, Điều 15) |
| robots.txt (gzip), `web-extracts-2026-12-08.csv` | Phân phối | Tệp kỹ thuật; trích đoạn ngắn chép tay |
| Trang tin SFC v3.3 (`html.gz`) | **LOCAL_ONLY** | Toàn văn trang web, không tìm thấy điều khoản cho phép tái bản |
| Crosswalk SFC v3.3/v3.2 PDF + bản trích | **LOCAL_ONLY** | Tài liệu SFC-PRO-004-2 v05 không kèm điều khoản cho phép; điều khoản của Framework không mặc nhiên áp cho tài liệu riêng này |
| World Bank 2019 PDF + bản trích | LOCAL_ONLY (từ DATA-20F) | Không nêu giấy phép tái sử dụng |

- Mỗi tệp LOCAL_ONLY giữ URL, nhà xuất bản, ngày truy cập, SHA-256, tham chiếu nguồn và lý do trong `LOCAL_ONLY_META` (builder) và `manifest.json → local_only_evidence.files`. Hash trong register phải trùng; hai tệp Crosswalk được ghi ở cột `supporting_files` dạng `đường_dẫn#sha256`, hash lấy theo manifest 05455ef. Ngày truy cập Crosswalk chỉ ghi ngày (2026-12-08) vì DATA-20A không lưu giờ tải.
- Dòng `EV20A_GLEC_V33_PUBLISHED` (phiên bản GLEC hiện hành) **giữ nguyên `REAL_VERIFIED`** như lúc truy cập, nhưng trên checkout không có tệp gốc được báo `REAL_VERIFIED_LOCAL_ONLY_NOT_VERIFIED_HERE`. Dòng này chỉ là thông tin phiên bản (`VERSION_CURRENCY`), không phải đầu vào số của bất kỳ tham số nào.
- Quy tắc builder: evidence thường thiếu tệp hoặc sai hash → FAIL. LOCAL_ONLY thiếu metadata hoặc metadata sai → FAIL. LOCAL_ONLY vắng mặt → chấp nhận (`LOCAL_ONLY_ABSENT`). LOCAL_ONLY có mặt mà sai hash → FAIL.
- 38 dòng tham số, `emission_boundaries.csv`, `f5_field_mapping.csv` và `tv1_emission_contract.json` **trùng byte** với 05455ef. Chỉ đổi `manifest.json`, builder, test, `.gitignore`, README, và dòng `EV20A_GLEC_V33_PUBLISHED` của register (ghi chú ở `limitations`, hash Crosswalk ở `supporting_files`).
- Ghi nguồn (theo "Suggested Citation", trang 6 của PDF v3.3 đã lưu, SHA-256 `1127a4db…83af`): *Smart Freight Centre. Global Logistics Emissions Council Framework for Logistics Emissions Accounting and Reporting; v3.3 edition, revised and updated (October 2026). ISBN 978-90-833629-0-8, SFC Document ID SFC-GUID-001 v3.3. © Smart Freight Centre. 2026.*
- Điều khoản tái bản v3.3 (trang 6): cho phép tái bản toàn bộ hoặc một phần cho mục đích giáo dục hoặc phi lợi nhuận, không cần xin phép riêng, với điều kiện ghi nguồn; cấm bán lại và mọi mục đích thương mại nếu không có văn bản cho phép của SFC. Gói này dùng PDF trong repo đồ án sinh viên, không thương mại; không được tái sử dụng PDF này cho mục đích thương mại.

## Chạy lại

```
python -I data/research/emission-factors-v1-2026-12-08/build_emission_parameters.py --check
python -I data/research/emission-factors-v1-2026-12-08/test_emission_parameters.py
```

Không có truy cập mạng, không sửa BASE, DATA-13, DATA-19, Optimizer, Backend, Frontend, schema F5. `--check` in thêm trạng thái LOCAL_ONLY (`LOCAL_ONLY_VERIFIED` khi tệp có mặt và đúng hash, `LOCAL_ONLY_ABSENT` khi vắng mặt — không tính là PASS).
