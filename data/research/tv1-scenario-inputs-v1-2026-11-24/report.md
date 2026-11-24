# TV1 SCENARIO INPUTS v1 — 24/11/2026

Đã tạo **bộ đề xuất đủ trường theo template**, dùng schema thực `f5-offline.1`, không thay contract hoặc MILP. Có 16 lô synthetic bao phủ 8 KCN × 20ft/40ft, 2 chuyến giả định và 32 cặp lô–chuyến. Seed `20261124`. Trạng thái **PROPOSED_PENDING_DECISION**, `research_approved=false`, `logistics_ready=false`. Chưa xuất `f5_input.json`, chưa chạy tối ưu.

Đọc template, bảng 53 trường, DATA CONTRACT, validator thực và logic eligibility/mục tiêu F5 trong worktree TV1. Root hiện không có AGENTS.md và PROJECT_MEMORY.md; đối chiếu bản tham khảo trong pre-contract audit và bối cảnh phục hồi đã ghi trong contract, không tạo lại file root. Giữ nhánh `feat/tv2-logistics-data`, HEAD `6a98e5e101cdfad31eff0bcea2d3ad1d470dbfc7`; worktree F5 vẫn `feature/optimizer-f4` tại `b192e68`. Không sửa stash hoặc dữ liệu đã chốt; không commit/push.

## Các tham số đã chuẩn bị

`tv1_inputs.proposed.json` là wrapper đúng template gồm payload F5, source bindings, sidecar và external checks. `tv1_parameters.proposed.csv` điền **53/53 đường dẫn trường** từ bảng gốc bằng giá trị cụ thể; mảng được liệt kê đầy đủ. `assumptions.csv` giải thích từng giá trị số, kể cả các số 0 có chủ đích. Đây là đề xuất nghiên cứu, chưa phải chấp thuận tham số.

| Nhóm | Giá trị đề xuất | Cơ sở và giới hạn |
|---|---|---|
| Lô hàng | 16 lô; mỗi lô chỉ một cỡ, 1 hoặc 2 container | Random(seed) xáo 5 lớp deadline và chọn số lượng; không dùng đơn thật |
| Giá xe trực tiếp 20/40 | 4.500.000 / 5.000.000 VND/container gross | Mốc tròn stress-test, có bối cảnh TTL trong dữ liệu TV2; không coi là báo giá đúng OD |
| Giá xe feeder 20/40 | 2.000.000 / 3.200.000 VND/container gross | Giả thuyết tác giả để thử chênh lệch và ngưỡng COST_MODEL; chưa hiệu chỉnh thực tế |
| Phí sà lan | 70 / 100 USD × 26.000 VND/USD | Chỉ lấy như BASE có điều kiện từ COST_MODEL; FX synthetic, không cập nhật approval nguồn MSC |
| Phí ngoài gói | BASE: ICD nhận xe riêng; ICD xếp sà lan/HICT dỡ đã trong MSC | Giả định phạm vi gói cần chốt; giá nguồn không biến thành dịch vụ miễn phí |
| Penalty | 1.500.000 VND/container | Mức stress-test tổn thất nếu lỡ tàu, không phải khoản phí cảng thực |
| Risk p | Slack ≥24h: 200bps; ≥6h: 800bps; còn lại 1.400bps | Quy tắc giả lập 2%/8%/14%; chưa có hiệu chỉnh xác suất, không dùng tỷ lệ PASS của TIME |
| β | 1.000bps = 10% | Ngưỡng rủi ro tối đa R4; không phải trọng số mục tiêu |
| K | 0 chuyến thuê nguyên | Hai chuyến là mua slot/container; không thêm chi phí charter vào cước MSC |
| CO₂e ROAD 20/40 | 120 / 180 kgCO₂e/container | Hệ số tác giả để thử R7; không tuyên bố đo thực/GLEC/ISO |
| CO₂e MULTIMODAL 20/40 | 60 / 90 kgCO₂e/container | Cùng phạm vi so sánh giả định với ROAD; chưa có inventory vòng đời |
| ε | 3.024 kgCO₂e | ceil(80% × all-ROAD 3.780); tổng phát thải **cả lô** trong F5, không nhân số container lần hai |
| Chuyến | SYN_J1, SYN_J2; 48 TEU/chuyến; gross khả dụng giả định 1.000.000 kg/chuyến | CAPACITY BASE; hai tàu giả định riêng, không chia hai lần sức chở một tàu, không phải booking |
| Khối lượng | 18.000 / 26.000 kg/container 20/40, gồm vỏ | Synthetic; không phải VGM, tải trọng tổ hợp xe hoặc chứng nhận stowage |
| ROAD elapsed | 8h/lô, gồm chạy/chờ/xử lý/buffer | SCHEDULE BASE, không suy từ km; cùng hệ số do chưa hiệu chỉnh theo KCN |

Mốc TTL ở `reference_prices_context.json` có URL, locator, accessed_at lịch sử và trạng thái REFERENCE_ONLY. Ví dụ Quế Võ I: 4.674.000 / 4.981.500 VND cho cột 20/40; cảng Hải Phòng chung, chiều vận chuyển, hàng có tải và VAT chưa xác nhận. Vì thế **không dùng làm báo giá KCN → HICT năm 2026**. Giá feeder không có báo giá đúng OD để đối chiếu. Tất cả 32 ô ROAD_PRICE gốc vẫn MISSING.

Giả định xe gross bao gồm linehaul, VAT, BOT/phụ phí thông thường và tác nghiệp vỏ rỗng trong phạm vi nghiên cứu; loại trừ các khoản terminal đã cộng riêng. Đây là boundary đề xuất, không phải phạm vi nhà xe đã xác nhận. Không cộng VAT lần hai vào giá xe gross hoặc MSC inclusive-tax. BASE dùng VAT giả định 8% trên khoản nguồn chưa VAT và cột HICT gross tương ứng, đúng COST_MODEL; không khẳng định chính sách thuế thực tế.

## Chi phí và thời gian nhất quán

| VND/container | 20ft | 40ft |
|---|---:|---:|
| ROAD: xe + HICT nhận xe + phụ phí nhiên liệu bãi–xe | 5.850.000 | 6.879.200 |
| MULTIMODAL: feeder + ICD nhận xe + MSC có điều kiện | 4.640.800 | 7.009.600 |
| MULTIMODAL − ROAD, chưa expected penalty | −1.209.200 | +130.400 |

Risk penalty trong mục tiêu là số container × penalty/container × p_bps/10.000; không cộng trước vào giá vận tải rồi để F5 cộng lần hai. Không mặc định đa phương thức luôn rẻ hơn. Các khoản chung THC/xếp tàu biển, hạ tầng, seal/chứng từ, cước biển bị loại khỏi **cả hai** phương án theo giả định bằng nhau; tổng trong bảng là chi phí so sánh trong boundary này, không phải toàn bộ hóa đơn door-to-door. Chênh lệch thực tế của các khoản chung chưa được chứng minh bằng 0.

Joint scenario `TV1_BASE_REVIEW_20261124` chọn COST BASE, TIME BASE, CAPACITY BASE và candidate ROAD ACCESS `KNOWN_BANS_AND_SIMPLE_TURNS_CANDIDATES`, kèm đúng phiên bản từng axis. Không join các bảng chỉ vì cùng chữ BASE: 6 binding chỉ đích danh dòng capacity/ETD/ETA của hai trip và kiểm tra departure giữa hai bộ nguồn.

Hai trip cùng synthetic ETD **24/11 10:00**, ETA sà lan **25/11 00:00** giờ Việt Nam (UTC lưu trong JSON); không phải lịch đang khai thác. HICT queue 3h + dỡ 2h + reserve 1h được cộng một lần sau ETA. `drayage_h` = ETD − ready, bằng 27h hoặc 11h, **gồm cả chờ chuyến**, không phải thời gian lái xe; integer đúng, không làm tròn 6,5h thành 6h. Kiểm riêng nhận ICD ready+4,5h ≤ cutoff giả định 24/11 08:00. Chênh 2h từ cutoff ICD tới ETD phục vụ phần loading đã có trong timeline BASE.

Deadline gồm EARLY_TIGHT, EARLY_STANDARD, LATE_STANDARD từ TIME và hai lớp tác giả SHORT_CY_WINDOW (25/11 07:00), LONG_CY_WINDOW (26/11 12:00). Hàng sớm sẵn sàng 23/11 07:00; hàng muộn 23/11 23:00. Mốc thời gian là fixture cố định, không phải đơn hàng ngày hiện tại. Giữ đủ 32 pair kể cả pair không đạt R3/R4; không xóa pair để lách validator. Chưa kiểm nghiệm tính khả thi đồng thời của R1–R7 bằng solver.

## ROAD ACCESS và kiểm tra ngoài MILP

`route_allowlist.proposed.csv` liệt kê riêng 32 candidate/profile cho 16 OD và hai cỡ container, với trạng thái gốc và lý do dùng cho mô phỏng. Không đưa raw path OSM_RESTRICTED vào allowlist; nếu nguồn candidate đổi sang OSM_RESTRICTED hoặc UNROUTABLE, generator dừng. UNKNOWN/NEEDS_VERIFICATION chỉ được đề xuất sử dụng có danh sách cụ thể, **chờ quyết định policy**, không mặc định hợp lệ ngoài thực tế. Các hạn chế về gross xe/kích thước/giờ/rẽ/quyền tiếp cận chưa được xác minh vẫn còn nguyên. Không dùng gross container để kết luận maxweight đường bộ đã đạt.

Validator độc lập kiểm 16/16 deadline ROAD và 2/2 gross theo trip: mỗi chuyến có tổng tất cả lô đủ R3/R4 **308.000 kg**, dưới ngân sách giả định 1.000.000 kg; không gộp hai ngân sách thành một. Cả 16 kiểm tra cutoff nhận ICD đạt. Đây là precheck bảo thủ, không thay kiểm TEU R2, stowage/lashing hoặc tối ưu MILP.

## Provenance, quyết định và bước xuất dữ liệu

`source_lock.json` khóa nguồn thực đọc qua Snapshot: recovery ZIP đúng SHA, manifest và từng member đúng historical hash; file ngoài ZIP phải khớp protected map; ROAD ACCESS có manifest riêng. Không đọc bản nguồn đã drift để làm căn cứ giá. `cost_provenance.csv` nối từng event tới result_id/source_id của COST_MODEL. Các giá trị do tác giả đề xuất có lý do theo từng numeric path; không tạo quote/web-access timestamp giả. `manifest.json` khóa artifact mới, generator/tests và tham chiếu nguồn. Không chỉnh manifest lịch sử, không truy cập web lại hoặc tuyên bố nguồn còn hiệu lực mới.

Cần chốt **một bộ giả định nghiên cứu**, không cần chờ báo giá doanh nghiệp để hoàn thành mô phỏng: (1) cước gross và boundary phí/MSC/FX/VAT; (2) risk/penalty/CO₂e và β/K/ε; (3) chấp nhận candidate allowlist chưa xác minh cho nghiên cứu; (4) lô/deadline và time/capacity/gross synthetic. Giá trị đầy đủ nằm trong file đề xuất, không còn numeric bắt buộc để null hoặc thay thiếu bằng 0. Các quyết định này hiện PENDING vì không có căn cứ hiệu chỉnh đủ để tự gọi là đã duyệt.

**Schema F5 PASS; DATA CONTRACT technical probe PASS_RESEARCH_ONLY.** Probe chỉ đổi approval trên bản sao trong bộ nhớ để kiểm thử contract rồi bỏ, không lưu file được duyệt, không chạy solver. Với cấu hình thực lưu `research_approved=false`, pipeline vẫn BLOCKED duy nhất bởi `TV1_PROVISION_AND_RESEARCH_APPROVAL_REQUIRED`. Do đó chưa đủ điều kiện xuất `f5_input.json` chính thức; sau khi chốt giả định, tạo một bản cấu hình mới ghi quyết định TV1 và chạy pipeline vào thư mục run mới. Không sửa nguồn TV2, không sửa MILP và không nâng logistics_ready.

Tests và lệnh tái lập ở `verification.md`. Môi trường thực dùng Windows Python 3.13.5/Pydantic 2.14.1; chưa xác nhận Python 3.11/Linux/CI theo khai báo project. Không cần GraphML để kiểm contract; muốn tính lại đường phải có đúng graph/hash theo ROAD ACCESS, không thay graph khác cho tương đương.
