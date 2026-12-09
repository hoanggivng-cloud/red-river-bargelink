# time-parameters-v1-2026-12-08 (TV2-DATA-19A + 19B)

**Trạng thái: CANDIDATE_PENDING_REVIEW. Chưa phê duyệt, chưa kích hoạt trên Backend, `logistics_ready=false`. Không có thời lượng nào được xác minh thực tế (`real_verified_values = 0`).**

**DATA-19 đã hoàn thành phần nghiên cứu nhưng chưa đủ điều kiện chạy Monte Carlo vận hành thực tế** (`operational_mc_ready=false`). Bàn giao cho TV1: [`HANDOFF_TV1.md`](HANDOFF_TV1.md).

Gói này chuẩn bị đầu vào thời gian cho Monte Carlo của TV1 (`mc-time-model.v1`). Nó **không tạo số mới**: mọi giá trị đọc từ dữ liệu TV2 đã ghi nhận (`schedule-time-v1-2026-11-23`), từ một mẫu cut-off hãng tàu, hoặc từ bằng chứng DATA-19B lưu kèm; mỗi dòng mang nhãn đúng bản chất của nó. Không sửa BASE, registry, catalog, manifest lịch sử, DATA-13, F5, Backend hay Frontend. Phạm vi khóa: 8 KCN Bắc Ninh → ICD Tân Cảng Quế Võ → TC-HICT.

> Trạng thái contract TV1 (kiểm tra Git ngày 10/12/2026):
> - **Đã commit:** `mc-time-model.v1`, `MONTE_CARLO_V1.md`, `simulation.py` nằm trong commit `4c27f3f` ("feat(optimizer): implement Monte Carlo v1 risk simulation and tests"). Ba file này giống từng byte với dấu vân tay ghi trong `manifest.json` (đọc ngày 08/12/2026, lúc đó chưa commit).
> - **Đã push:** lên nhánh `origin/feature/tv1-postmerge-integration` (head `4c27f3f`). Các commit TV1 sau đó (`75050cc` freeze contract F5 v2, `2197e02` endpoint HTTP v2) chỉ có ở máy cục bộ, chưa push; ba file trên không đổi.
> - **Chưa merge main:** `origin/main` (`e7c6887`) không có `MONTE_CARLO_V1.md` và fixture MC, `simulation.py` ở main là bản khác.
> - **Chưa kích hoạt:** trong `2197e02`, `http_v2.py` có `APPROVED_TIME_MODEL_SHA256 = frozenset()`, nên mọi yêu cầu `monte_carlo` qua HTTP v2 bị từ chối (`PROVENANCE_NOT_ALLOWED`). DATA-19 không thêm hash nào.
>
> Dấu vân tay trong `manifest.json` (`read_time_fingerprint_sha256_not_a_pin`) **không phải bản ghim chính thức**; contract chưa merge và còn có thể đổi.

## File

| File | Vai trò |
|---|---|
| `time_parameters.csv` | 35 dòng ánh xạ có máy đọc được (tham số, địa điểm, mùa, họ phân phối, giá trị, đơn vị, nhãn, nguồn, giả định, xác minh, sẵn sàng cho MC) |
| `evidence_register.csv` | 15 dòng lý lịch bằng chứng DATA-19B: nguồn, URL, ngày truy cập, ngày xuất bản, phạm vi địa lý, giai đoạn quan sát, giá trị gốc, đơn vị, trích dẫn, cách lấy, kiểm tra robots, hash, nhãn, quyết định dùng |
| `season_boundaries.csv` | 7 dòng định nghĩa mùa có nguồn, đối chiếu với enum mùa của TV1 (chưa gán nhãn nào) |
| `build_time_parameters.py` | Sinh CSV + manifest xác định; `--check` tính lại và so byte; không ghi đè khi khác (cần `--force`) |
| `manifest.json` | SHA-256 mọi đầu vào (kể cả `evidence/`, trừ file local-only), hash đã ghi của file local-only (`local_only_evidence`), quyết định còn chờ |
| `HANDOFF_TV1.md` | Bàn giao ngắn cho TV1 (A–J): thành phần, phân phối synthetic, mục MISSING, ánh xạ sang `mc-time-model.v1`, admission HTTP v2 |
| `.gitignore` | 5 file toàn văn chưa xác minh quyền phân phối (local-only, xem mục Quyền phân phối) |
| `evidence/` | Bản gốc đã tải (PDF; HTML lưu dạng `.gz` vì `.gitattributes` chuẩn hóa xuống dòng của file text), văn bản trích từ PDF (`*.pdftotext.txt`, file dẫn xuất), `web-extracts-2026-12-08.csv` (trích đoạn chép tay, không phải byte gốc), `carrier-port-cutoff-extract-2026-12-08.csv`, `robots/` (robots.txt của từng domain đã chạm tới). 5 file toàn văn là local-only, không có trong Git từ DATA-19F |
| `test_time_parameters.py` | 36 test, gồm kiểm tra rằng mỗi bộ kiểm tra bắt được dữ liệu bị làm hỏng |

```
python data/research/time-parameters-v1-2026-12-08/build_time_parameters.py --check
python -m unittest discover -s data/research/time-parameters-v1-2026-12-08 -p test_time_parameters.py -v
```

Chỉ dùng thư viện chuẩn Python (3.13.5 / Windows; chưa chạy trên Python 3.11 hay hệ điều hành khác). Văn bản trong `*.pdftotext.txt` được tạo bằng `pdftotext -raw` rồi bỏ khoảng trắng cuối dòng; bộ test không kiểm tra độ khớp giữa văn bản này và PDF.

## Cách đọc nhãn

- `data_status`: `REAL_VERIFIED` · `REAL_UNVERIFIED` · `ESTIMATED` · `SYNTHETIC` · `MISSING` (`N/A` chỉ cho quy tắc dự án).
- **`REAL_VERIFIED` chỉ được dùng khi đủ bốn điều kiện** (test ép buộc): (1) có byte gốc tải về (`HTTP_200_ORIGINAL_BYTES`); (2) nguồn sơ cấp (cơ quan ban hành hoặc thông báo của chính đơn vị vận hành); (3) trích dẫn khớp trong văn bản đã lưu; (4) không phải thời lượng. Một trích đoạn tìm kiếm, bài báo, blog, bài đăng mạng xã hội hay trích đoạn do công cụ web trả về **không bao giờ** được nâng lên `REAL_VERIFIED`; khớp SHA-256 chỉ chứng minh file không đổi, không chứng minh con số phản ánh thực tế.
- `SYNTHETIC` là **kịch bản căng thẳng LOW/BASE/HIGH do tác giả TV2 đặt** (schedule-time v1), không phải thống kê quan sát. Ánh xạ sang `triangular(low, mode, high)` chỉ để khớp họ phân phối của TV1.
- `observed_data_status`: bằng chứng quan sát đo được cho đại lượng đó. Với mọi tham số MC hiện là `MISSING`.
- `ready_for_mc`: `SYNTHETIC_ONLY` · `NO_MISSING` · `NO_PENDING_APPROVAL` · `REFERENCE_ONLY` · `NOT_APPLICABLE`.
- `season = UNSPECIFIED`, `season_status = PENDING_APPROVAL` cho mọi dòng thời gian. **Mùa thủy văn khác kịch bản LOW/BASE/HIGH**: mùa là phân loại theo lịch (lũ/cạn), kịch bản là mức căng thẳng của giả định; không dùng cái này thay cái kia.

## Kết quả DATA-19B (08/12/2026)

| Mục | Tìm được gì | Nhãn / trạng thái |
|---|---|---|
| T01 `road_transit_h` | Không có số đo thời gian xe KCN → ICD. Các kết quả chỉ là giá cước/khoảng cách (bị cấm suy thời gian từ km/tốc độ) | Đo = MISSING; `tri(1.5; 2.5; 6)` SYNTHETIC giữ nguyên |
| T02 `icd_processing_h` | Không có nguồn riêng cho ICD Quế Võ (kết quả tìm được là của ICD khác, không dùng). Hàng chờ ngoài cổng vẫn chỉ tính trong T01, không trùng đếm | Đo = MISSING; `tri(0.5; 1; 2)` SYNTHETIC giữ nguyên |
| T03 `barge_departure_delay_h` | Không có độ trễ khởi hành. Chỉ có tiêu đề bài đăng của đơn vị vận hành (chưa tải) cho biết ICD tạm dừng sà lan từ 22h00 20/07/2025 | **MISSING**, không bao giờ đặt 0 |
| T04 `barge_transit_h` | Xác nhận hành lang ICD Quế Võ → sông Đuống → Thái Bình → Kinh Thầy → sông Hàn → sông Cấm → kênh Cái Tráp → Cảng Lạch Huyện, 115 km (tin 01/10/2022). Con số "9 - 10h/lượt" của ICD bị cắt giữa câu, chưa tải | Số 9–10 h **không dùng**; hai tham chiếu 19A giữ nguyên; `tri(10; 14; 20)` SYNTHETIC |
| T05 `terminal_wait_h` | "thường kéo dài từ 12 - 20 giờ" (tin 2022) và "có khi lên đến khoảng 15 giờ" (tạp chí 2025, dẫn số liệu 2022), cho cảng biển Hải Phòng nói chung, tàu thủy nội địa chờ cầu | REAL_UNVERIFIED, `REFERENCE_ONLY`; không phải TC-HICT; không phải chuỗi chờ + dỡ đến cut-off |
| T06 lịch / cut-off | Không có lịch chuyến có ngày, không có cut-off ICD. Thông báo TC-HICT 1365/TB-HICT (08/12/2023, hiệu lực 01/01/2024): nhận container xuất "không quá 05 ngày" trước ETA | Thông báo đó `REAL_VERIFIED` nhưng **lịch sử** (bản ghi 19A nói 7 ngày từ 20/02/2025, chỉ là trích đoạn) và là giờ mở nhận, không phải cut-off |

Mâu thuẫn / lưu ý cần TV1–TV5 biết:
- Hai số chờ cảng (12–20 h "thường" và "có khi" 15 h) không nhất quán và có thể cùng một nguồn gốc 2022: không lấy trung bình. `HIGH` của `terminal_wait_h` synthetic là 12 h, bằng cận dưới của khoảng 12–20 h được báo cáo: nếu số của cảng Hải Phòng nói chung áp dụng cho TC-HICT thì kịch bản synthetic có thể thấp. Không đổi số synthetic (bằng chứng yếu, không phải TC-HICT).
- Cut-off: mẫu hãng tàu cho ETA − 24 h (n = 5, REAL_UNVERIFIED); một blog nêu "trước 4 giờ ETD" (khác mốc tham chiếu, không dùng). Chưa quy tắc nào được áp.
- Hiệu lực của Quyết định 1936/QĐ-TTg: văn bản quyết định ghi "có hiệu lực thi hành kể từ ngày ký ban hành"; bài báo của Cổng TTĐT Chính phủ ghi Quy trình "có hiệu lực từ ngày 1/11/2026". Không tự dung hòa; định nghĩa mùa giống nhau ở cả hai.

## Mùa (`season_boundaries.csv`)

| Mùa | Khoảng ngày | Nguồn | Giai đoạn quan sát | Phạm vi địa lý | Xác minh |
|---|---|---|---|---|---|
| mùa lũ (vận hành hồ chứa) | 15/6 – 31/10 | Quy trình kèm QĐ 1936/QĐ-TTg (06/10/2026), Điều 2; văn bản sơ cấp, byte gốc | định nghĩa pháp lý từ 2026, không phải chuỗi quan sát | hồ Sơn La, Hòa Bình, Thác Bà, Tuyên Quang, Lai Châu, Bản Chát, Huội Quảng và hạ du (Hà Nội, Bắc Ninh, Hưng Yên, Ninh Bình, Hải Phòng) | REAL_VERIFIED (là định nghĩa) |
| ba thời kỳ vận hành trong mùa lũ | 15/6–19/7; 20/7–31/8; 01/9–31/10 | cùng Điều 2 | như trên | như trên | REAL_VERIFIED |
| mùa cạn (vận hành hồ chứa) | 01/11 – 14/6 năm sau (vắt qua năm) | cùng Điều 2 | như trên | như trên | REAL_VERIFIED |
| mùa lũ sông Bắc Bộ (quy định chung) | 15/6 – 31/10 | QĐ 18/2021/QĐ-TTg Điều 5 khoản 27, qua trang hỏi đáp pháp luật (trích đoạn); PDF sơ cấp là ảnh, chưa đối chiếu máy | hiệu lực từ 01/07/2021 | sông Bắc Bộ | REAL_UNVERIFIED |
| mưa lũ tháng 7–8 khó qua cầu Đuống | 07–08 (định tính) | tin 01/10/2022 về tuyến Hải Phòng – Việt Trì năm 2017 | 2017 | khu vực cầu Đuống | REAL_UNVERIFIED, không có thời lượng |

- Ba dòng sơ cấp là **chế độ vận hành hồ chứa**, không phải điều kiện giao thông thủy trên hành lang Đuống – Thái Bình – Kinh Thầy – Cấm. Không nguồn nào gắn khoảng ngày này với thời gian chạy, chờ hay trễ (`navigation_effect_status = NOT_ESTABLISHED`). Các chế độ cũ (QĐ 740/QĐ-TTg 2019, 922/QĐ-TTg 2025) dùng phân kỳ khác: không áp ngược cho dữ liệu trước 2026.
- So với enum của TV1 (`dry`, `wet`, `all_year`; từ chối `flood`): nguồn dùng "mùa lũ"/"mùa cạn". Ánh xạ lũ → `wet`, cạn → `dry` chỉ là đề xuất, **PENDING_APPROVAL (TV5)**; `all_year` vẫn khớp với việc chưa có bằng chứng khác biệt theo mùa. TV1 hiện dùng một mùa cho cả kế hoạch trong khi Prisma có `season` theo chuyến; quy tắc ngày → mùa (cần xử lý khoảng vắt năm của mùa cạn) vẫn chờ duyệt.
- Không có dòng thời gian nào được gán mùa.

## So với contract TV1 (`mc-time-model.v1`: đã commit `4c27f3f`, chưa merge main)

| Mục TV1 | Tương thích | Không tương thích / chưa đủ |
|---|---|---|
| `road_transit_h[park]`, giờ, gồm xếp hàng ngoài cổng | Cấu trúc khớp (8 KCN); hàng chờ ngoài cổng nằm ở đây | Giá trị chỉ SYNTHETIC, giống nhau cho 8 KCN, chưa hiệu chỉnh |
| `icd_processing_h[icd]`, từ vào cổng đến nhận xong | Khớp cấu trúc; không trùng đếm hàng chờ | SYNTHETIC; thủ tục + nâng hạ + bàn giao gộp, chưa tách |
| `barge_departure_delay_h` ≥ 0 | — | **MISSING**: TV1 sẽ báo thiếu dữ liệu; chạy được chỉ khi TV1 tự nêu giả định có nhãn |
| `barge_transit_h`, thời gian chạy thực | 10 h (Nam Dương) cùng định nghĩa "chạy, chưa kể xếp dỡ" | 2 ngày (CMA) gộp ranh giới không rõ, không cộng; không có số đo OD, mùa, chiều |
| `terminal_wait_h`, chờ + dỡ đến khi kịp cut-off tàu | Cấu trúc khớp | Số tham chiếu 12–20 h / ~15 h chỉ nói chờ cầu, cảng Hải Phòng chung, 2022; synthetic HIGH = 12 h |
| `season` ∈ {dry, wet, all_year} | Định nghĩa lũ/cạn có nguồn sơ cấp | Nhãn, quy tắc ngày → mùa, mùa theo chuyến đều chờ duyệt; không có bằng chứng tác động lên thời gian |
| Lịch chuyến `trips[]` (UTC) | — | Không có lịch có ngày |
| `icd_cutoff_utc` | TV1 báo `InsufficientDataError` khi thiếu: khớp | **MISSING** |
| `shipments[].cutoff_at` | — | Chưa có quy tắc cut-off được xác minh; không áp ETA − 24 h |
| UTC | Quy tắc dự án: lưu UTC, hiển thị Asia/Ho_Chi_Minh | Nguồn dùng giờ +07 và giờ không ghi múi; phải đổi |

**Điều kiện để TV1 nhận:** (1) chỉ qua đường `allow_synthetic=True` và giữ nguyên nhãn; (2) kết quả MC không được trình bày là xác suất vận hành; (3) TV1 chốt thành phần nào của chuỗi thuộc component nào (`factory_load`, `wait_open` hiện không thuộc component nào); (4) không đi qua HTTP: registry `APPROVED_TIME_MODEL_SHA256` của HTTP v2 rỗng và DATA-19 không đề xuất hash nào.

## Quyền phân phối bằng chứng (DATA-19F, 10/12/2026)

| File | Nhà xuất bản | Điều kiện tìm thấy | Toàn văn trong Git |
|---|---|---|---|
| `evidence/tapchicongthuong-bac-ninh-hai-phong-so14-2025.pdf` + `.pdftotext.txt` | Tạp chí Công Thương – Các kết quả nghiên cứu | "Chủ sở hữu bản quyền 2025 Tạp chí Công Thương…"; chân trang "Ghi rõ nguồn … khi phát hành từ Website này"; trang chính sách không nêu giấy phép mở | Không (local-only) |
| `evidence/baochinhphu-qd1936-season-news-2026-10-15.html.gz` | Báo Điện tử Chính phủ | "Bản quyền thuộc Báo Điện tử Chính phủ… Ghi rõ nguồn … khi phát hành lại thông tin": điều kiện trích nguồn, không phải giấy phép sao lưu toàn trang | Không (local-only) |
| `evidence/hict-notice-export-receiving-2023-12-11.html.gz`, `…-2023-12-08.pdf` | Cảng Công-ten-nơ Quốc tế Hải Phòng (HICT) | Chỉ có "© Copyright 2018 – … (HICT)", không có điều khoản sử dụng | Không (local-only) |
| PDF và văn bản QĐ 1936/QĐ-TTg | Chính phủ | Văn bản quy phạm / hành chính, không thuộc đối tượng bảo hộ quyền tác giả (Luật SHTT, Điều 15) | Có |
| `web-extracts-2026-12-08.csv`, `carrier-port-cutoff-extract-2026-12-08.csv`, `robots/` | nhiều nguồn | trích đoạn ngắn chép tay kèm nguồn; robots.txt | Có |

- File local-only vẫn ở máy đã tải và được kiểm tra byte/hash/trích dẫn ở đó. Bản checkout sạch giữ URL, ngày truy cập, SHA-256 và trích dẫn trong `evidence_register.csv`, `manifest.json#local_only_evidence`; kiểm tra byte chỉ được bỏ qua cho đúng 5 đường dẫn này.
- Năm file này **vẫn còn trong commit `751930f` đã push** lên `feature/tv2-data19a-time-parameters`. Lịch sử không bị viết lại. Merge kiểu squash (quy trình nhóm) chỉ đưa cây cuối vào `main`, nên `main` sẽ không chứa các file này; việc xóa khỏi lịch sử nhánh feature (hoặc xóa nhánh sau khi merge) do chủ dự án quyết định.

## Hồ sơ cần xin trực tiếp từ doanh nghiệp / ICD / cảng

Danh sách này **chỉ liệt kê**; theo quyết định ngày 19/10/2026 không phỏng vấn và không gửi yêu cầu báo giá, nên chưa liên hệ ai.

- **ICD Tân Cảng Quế Võ:** nhật ký giờ vào cổng / nhận xong theo container (UTC), quy tắc cut-off nhận hàng trước ETD của từng chuyến sà lan, lịch sà lan có ngày và bản sửa đổi, xác nhận bằng văn bản ý nghĩa của "9 - 10h/lượt".
- **Đơn vị chạy sà lan:** giờ khởi hành kế hoạch và thực tế, giờ đến, nguyên nhân trễ (thời tiết, chờ hàng, chờ cầu) theo chuyến, theo chiều, theo ngày.
- **TC-HICT:** thời gian từ sà lan đến cầu → dỡ xong → container sẵn sàng cho tàu mẹ; quy tắc cut-off theo chuyến tàu; hiệu lực hiện hành của khoảng "không quá 07 ngày" trước ETA (thông báo 2023 nói 05 ngày).
- **Cơ quan quản lý luồng / thủy văn:** thông báo hạn chế luồng và chuỗi mực nước theo ngày tại các trạm trên sông Đuống, Thái Bình, Kinh Thầy, Cấm; bản đọc được bằng máy của QĐ 18/2021/QĐ-TTg Điều 5.

## Giới hạn và chưa làm

- Không có mẫu thực, nên không dựng phân phối empirical/lognormal (cần ≥ 30 mẫu kèm cỡ mẫu, thời gian quan sát, phương pháp); OCR EIR của TV3 là ứng viên cấp mẫu cho `barge_transit_h`.
- Facebook (`facebook.com/robots.txt` cấm thu thập tự động nếu không có văn bản cho phép) **không bị tải**; hai bài đăng chỉ có trích đoạn do công cụ tìm kiếm trả về. Một số trang báo/hỏi đáp trả HTTP 403 cho `curl`: chỉ có trích đoạn từ công cụ web, ghi rõ không phải byte gốc.
- PDF QĐ 18/2021/QĐ-TTg (4,3 MB) là ảnh, không có lớp chữ và không có OCR trên máy: điều khoản chưa được đối chiếu máy và PDF không được lưu.
- Số "12–20 giờ chờ cảng (2023)" trong AGENTS.md là ví dụ cách ghi năm, không có nguồn trong repo; số 12–20 h ở trên đến từ tin 2022, không phải từ AGENTS.md.
- Mẫu cut-off hãng tàu: chép tay từ trích đoạn tìm kiếm; SI/VGM/booking cut-off trong cùng các dòng không đều nên không tóm tắt.
