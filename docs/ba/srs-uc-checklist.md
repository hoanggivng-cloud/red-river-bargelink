# Bảng tự kiểm tra SRS và Use Case (TV4)

> **Trạng thái: DRAFT.** Đây là tự kiểm tra của TV4; chưa phải xác nhận của owner module.

| Mục | Nội dung |
|---|---|
| Phạm vi | TV4-04 (SRS) và TV4-05 (Use Case) |
| Đường dẫn 5 file | docs/ba/srs-v0.1.md · docs/ba/use-case-overview.drawio · docs/ba/use-case-overview.png · docs/ba/use-case-specifications.md · docs/ba/srs-uc-checklist.md |
| SRS | Viết mới; SRS cũ chỉ còn trong lịch sử Git (xem OQ-01) |

## 1. Tình trạng đầu vào

| Đầu vào theo phiếu | Có trong repo? | Xử lý |
|---|---|---|
| SRS v0.1 cũ | Có trong lịch sử Git (`381c8b8:docs/requirements/SRS_v0.1.md`, xóa ở `33a134d`, 29/10/2026) | Viết mới; đã đối chiếu phạm vi F1–F15 với SRS cũ. OQ-01 |
| Sơ đồ UC cũ, danh sách UC-01–UC-11 | Có | Giữ mã UC-01–UC-11; gộp UC; F7 gộp vào UC-06; F10 chưa có UC; bảng đối chiếu ở use-case-specifications.md mục 3 |
| Đề xuất đồ án (1.3, 2.2, 4.1–4.3, 8.4) | Không | Dùng README/AGENTS/ARCH thay thế; actor và 8 màn hình lấy từ repo |
| Backlog F1–F15 | Có (README) | Dùng làm khung |
| Báo cáo Q1–Q7/P1–P6 | Nội dung có ở docs/ba/decision-register.md (file gốc `bảng trả lời.docx` không có trong repo) | Dùng decision-register.md; OQ-01, OQ-15 |
| Từ điển dữ liệu / quy tắc nghiệp vụ | Không có tệp riêng | Dùng database-design, excel-import-v1, eir-field-mapping |
| Hợp đồng F4/F5 | Có nhưng DRAFT | Ghi TBD_CONTRACT; không tự đặt route/field |

## 2. Tự kiểm tra theo checklist phiếu giao việc

| Mục | Kết quả | Ghi chú / bằng chứng |
|---|---|---|
| Hoàn thiện SRS F1–F7 trước, sau đó F8–F15 và NFR | ✔ | SRS mục 4 và 5 |
| Vẽ 01 sơ đồ UC tổng thể, xuất .drawio + .png | ✔ | Vẽ mới (không có sơ đồ cũ để chỉnh) |
| Hoàn thiện đặc tả UC bắt buộc; bổ sung F10 | Một phần | UC-01…UC-11 đã có; F10 chưa có UC (sơ đồ cũ không có, chờ nhóm xác nhận), không thêm UC-12 |
| FR ↔ UC ↔ F thống nhất; ghi vấn đề chưa chốt | ✔ | Kiểm tra tự động khi sinh tài liệu; vấn đề ở mục 5 |
| Nộp đủ 5 file; nội dung chưa duyệt có nhãn | ✔ | Mọi FR có nhãn trạng thái |

## 3. Tiêu chí ĐẠT

| Tiêu chí | Kết quả | Ghi chú |
|---|---|---|
| F1–F7 có input/output, lỗi, acceptance rõ | ✔ | 54 FR, mỗi FR đủ 6 trường (kích hoạt, input, xử lý, output, lỗi, tiêu chí đạt) |
| F1–F15 đủ phạm vi | ✔ | Bảng mục 4 |
| Mỗi FR có ID, nguồn, trạng thái | ✔ | 75 FR |
| F1–F7: mỗi FR có điều kiện kích hoạt, input, xử lý, output, lỗi, tiêu chí đạt | ✔ | 54 FR; ba FR mang nhãn NOT_PROVIDED (FR-F1-04, FR-F1-07, FR-F11-01) và FR-F7-02 mang PENDING_APPROVAL (OQ-07), ghi rõ thay vì tự đặt nội dung; không còn «Không áp dụng» ở mục Lỗi của F1–F13 |
| Sơ đồ dễ đọc, đúng actor/phạm vi | ✔ | Sơ đồ trên git có UC-01…UC-11, 4 actor; actor Đại diện ICD/sà lan giữ lại nhưng chưa có liên kết (chưa có UC được duyệt); F14 và F15 không vẽ |
| UC bắt buộc có luồng chính và ngoại lệ | ✔ | UC-01 đến UC-11 |
| Mỗi UC liên kết tới FR và không trái SRS | ✔ | Bảng mục 5 của use-case-specifications.md |
| NFR ghi TARGET khi chưa đo | ✔ | NFR-01 đến NFR-06 |
| Không tự đặt tên API/field | ✔ | Chỉ trích dẫn tên trong tài liệu nguồn kèm nhãn |

## 4. Bao phủ F1–F15

| F | Mức | Số FR | UC | Ghi chú |
|---|---|---:|---|---|
| F1 | P0 – Bắt buộc | 8 | UC-01 | FR-F1-07 NOT_PROVIDED (nhà xe/tham số) |
| F2 | P0 – Bắt buộc | 9 | UC-02 | D5, D14 chờ chốt |
| F3 | P0 – Bắt buộc | 9 | UC-03 | Contract OCR chờ TV5; phiếu mô phỏng |
| F4 | P0 – Bắt buộc | 5 | UC-04 | Công thức có trong `breakeven.py`/contract f4.1, chưa nghiệm thu (OQ-06) |
| F5 | P0 – Bắt buộc | 11 | UC-05 | Contract HTTP nội bộ v1 đã TV5 chấp nhận, chờ xác minh tích hợp (OQ-11); route công khai PROPOSED; D6, D12 chờ chốt |
| F6 | P0 – Bắt buộc | 7 | UC-06 | API đọc đề xuất |
| F7 | P0 – Bắt buộc | 5 | UC-06 | Có 3 baseline (ALL_ROAD, ALL_MULTIMODAL, GREEDY); chưa rõ baseline nào là «luật kinh nghiệm» (OQ-07) |
| F8 | P1 – Nên có | 3 | UC-07 |  |
| F9 | P1 – Nên có | 2 | UC-08 | Công thức TBD_CONTRACT |
| F10 | P1 – Nên có | 5 | chưa có UC | Dữ liệu EIR synthetic; ngưỡng chưa chốt |
| F11 | P1 – Nên có | 3 | UC-10 | Hệ số CO₂e NOT_PROVIDED (OQ-14) |
| F12 | P1 – Nên có | 3 | UC-09 | Giới hạn tham số chưa chốt |
| F13 | P1 – Nên có | 3 | UC-11 | Nội dung file chưa chốt |
| F14 | Có thể có (Optional) | 1 | — | Không vẽ UC; chờ quyết định MVP (OQ-17) |
| F15 | Ngoài phạm vi | 1 | — | Ngoài phạm vi |

Tổng FR: 75. Phân bố nhãn: DRAFT = 64; NOT_PROVIDED = 3; PENDING_APPROVAL = 26; TBD_CONTRACT = 25. (Một FR có thể mang nhiều nhãn.)

### 4.1 Đối chiếu tài liệu cũ với phạm vi F1–F15

Sơ đồ UC cũ (UC-01–UC-11) đã nhận dưới dạng ảnh; SRS v0.1 cũ (lịch sử Git) và Q1–Q7/P1–P6 (decision-register.md) đã tìm thấy; đề xuất đồ án **không có** (OQ-01). Cột «Nội dung cũ» chỉ nói về sơ đồ UC cũ.

| F | Mức theo phạm vi | Nội dung cũ | Kết quả đối chiếu | Việc cần làm |
|---|---|---|---|---|
| F1–F7 | P0 | Sơ đồ cũ có UC-01…UC-06 cho F1–F6; **không có UC riêng cho F7** (tài liệu use_case của nhóm gộp F7 vào UC-06) | Có FR (54 FR) và UC-01…UC-06 (UC-06 gộp cả F7) | Đã đối chiếu: F7 gộp vào UC-06 theo tài liệu use_case của nhóm |
| F8–F9, F11–F13 | P1 | Sơ đồ cũ có UC-07…UC-11 | Có FR và UC-07…UC-11 (giữ mã cũ) | Đã đối chiếu; không đổi mã |
| **F10** | P1 | **Không có UC trên sơ đồ cũ** | **Thống kê thời gian vận chuyển từ EIR** có 5 FR (FR-F10-01…05); **chưa có UC** (chờ nhóm xác nhận). Chỉ dùng bản ghi EIR đã confirmed; dữ liệu hiện là synthetic | Không thêm UC-12; chờ nhóm xác nhận |
| F14 | Optional | Sơ đồ cũ có đề xuất «Quản lý tk & phân quyền» (Admin), chưa mã UC | Có 1 FR (FR-F14-01, PENDING_APPROVAL); chỉ vẽ như đề xuất Optional, không đánh mã | Chờ quyết định MVP (OQ-17) |
| F15 | Ngoài phạm vi | Không có trên sơ đồ cũ | Có 1 FR ghi rõ ngoài phạm vi; **không có UC, không vẽ** | Không triển khai |

### 4.2 Bảng ánh xạ thống nhất F ↔ FR ↔ UC ↔ màn hình

Tám màn hình do TV6 sở hữu; cột màn hình là **đề xuất của TV4, chờ TV6 xác nhận**. Danh sách FR đầy đủ ở SRS mục 10.1 và use-case-specifications.md mục 5.

| F | Tên chức năng | Mức | FR | UC | Màn hình (đề xuất) |
|---|---|---|---|---|---|
| F1 | Quản lý danh mục | P0 | FR-F1-01…08 (8) | UC-01 | Danh mục |
| F2 | Nhập lô hàng (form, Excel) | P0 | FR-F2-01…09 (9) | UC-02 | Lô hàng |
| F3 | Số hóa phiếu EIR (OCR) | P0 | FR-F3-01…09 (9) | UC-03 | Số hóa EIR |
| F4 | Tính hòa vốn | P0 | FR-F4-01…05 (5) | UC-04 | Tổng quan (TV6 xác nhận) |
| F5 | Lập kế hoạch tuần | P0 | FR-F5-01…11 (11) | UC-05 | Lập kế hoạch |
| F6 | Xem kết quả phân bổ | P0 | FR-F6-01…07 (7) | UC-06 | Kết quả |
| F7 | So sánh phương án | P0 | FR-F7-01…05 (5) | UC-06 | So sánh & xanh |
| F8 | Khóa lô và chạy lại | P1 | FR-F8-01…03 (3) | UC-07 | Lập kế hoạch / Kết quả |
| F9 | Chia chi phí sà lan theo TEU | P1 | FR-F9-01…02 (2) | UC-08 | Kết quả |
| F10 | Thống kê thời gian vận chuyển từ EIR | P1 | FR-F10-01…05 (5) | chưa có UC | Số hóa EIR (TV6 xác nhận) |
| F11 | Dashboard CO₂e | P1 | FR-F11-01…03 (3) | UC-10 | So sánh & xanh |
| F12 | What-if | P1 | FR-F12-01…03 (3) | UC-09 | What-if |
| F13 | Xuất Excel / PDF | P1 | FR-F13-01…03 (3) | UC-11 | Kết quả |
| F14 | Phân quyền | Optional | FR-F14-01 (1) | — | — |
| F15 | Kết nối ePort | Ngoài phạm vi | FR-F15-01 (1) | — | — |

Màn hình Tổng quan hiện chưa có F nào được xác nhận.

## 5. Vấn đề chưa chốt

| Mã | Vấn đề | Nhãn | Người phản hồi | Cần làm |
|---|---|---|---|---|
| OQ-01 | Nguồn cũ: SRS v0.1 cũ **tìm thấy** trong Git (`381c8b8:docs/requirements/SRS_v0.1.md`, xóa ở `33a134d`, 29/10/2026); nội dung Q1–Q7/P1–P6 **tìm thấy** ở `docs/ba/decision-register.md` (commit `9849c16`; file gốc `bảng trả lời.docx` không có trong repo); đề xuất đồ án **không tìm thấy** ở đâu trong repo (xác nhận bởi `source-baseline-and-gaps.md` GAP-01); sơ đồ UC cũ chỉ có ảnh. | NOT_PROVIDED (đề xuất đồ án, `bảng trả lời.docx`, file nguồn sơ đồ UC cũ) | TV4 / nhóm | Cung cấp đề xuất đồ án và `bảng trả lời.docx` nếu có; TV4 đã đối chiếu phạm vi F1–F15 với SRS cũ. |
| OQ-02 | D5: một lô có thể trộn 20ft và 40ft không? Ảnh hưởng schema, mẫu Excel và FR-F2-02. | PENDING_APPROVAL | TV1 | Chốt D5. |
| OQ-03 | D6: K và ε để trống (null) nghĩa là không ràng buộc, khác 0. TV4 là người cần xác nhận cách kiểm thử UAT. Đề xuất TV4: chấp nhận cách hiểu này và kiểm thử 3 trường hợp (để trống, 0, giá trị dương). | PENDING_APPROVAL | TV4 → TV1 | TV4 xác nhận bằng văn bản sau khi nhóm đồng ý. |
| OQ-04 | D12: ràng buộc 40ft ≤ ⌊Q/2⌋ khi sức chở lẻ. | PENDING_APPROVAL | TV1 | Chốt D12. |
| OQ-05 | D14: cột π (penalty_vnd_per_container) trong lô và mẫu Excel F2. | PENDING_APPROVAL | TV4, TV2 | Xác nhận cột và nhãn dữ liệu mô phỏng. |
| OQ-06 | Công thức hòa vốn F4: **đã có** trong `breakeven.py` và contract f4.1 (APPROVED bởi TV1 01/11/2026, TV5 có 24 giờ phản đối — repo không ghi nhận kết quả); code nằm ở nhánh `feature/optimizer-f4`, chưa merge `main` (ở `main`, `breakeven.py` vẫn là stub 6 dòng). `f4-breakeven-spec.md` còn ghi «DRAFT v0.2, chưa triển khai» và dùng tên TRUCK/BARGE khác contract (ROAD/MULTIMODAL). Giá trị cước/phí thật chưa có: chỉ chạy được với synthetic. | PENDING_APPROVAL | TV1, TV5 | Merge nhánh vào `main`; cập nhật spec cho khớp contract; ghi nhận TV5 chấp nhận f4.1; cung cấp biểu phí thật. |
| OQ-07 | F7 «luật kinh nghiệm»: repo có 3 baseline ALL_ROAD, ALL_MULTIMODAL, GREEDY (`f7_baselines.py`) nhưng README chỉ nêu «luật kinh nghiệm» mà không nói baseline nào tương ứng. | PENDING_APPROVAL | TV1 | Xác nhận tên/phạm vi baseline hiển thị cho người dùng. |
| OQ-08 | Nhà xe và tham số hệ thống (F1) chưa có thực thể trong thiết kế CSDL. | NOT_PROVIDED | TV5, TV1 | Bổ sung hoặc loại khỏi F1. |
| OQ-09 | Tên route/endpoint chưa thống nhất giữa các tài liệu: architecture.md (/lo-hang/import, /hoa-von, /ke-hoach, /what-if) với excel-import-v1 (/api/v1/imports/excel) và planning-read-api-v1 (/api/v1/plans). | TBD_CONTRACT | TV5, TV1 | Thống nhất danh sách endpoint trước khi viết test API. |
| OQ-10 | Enum mùa không thống nhất: DB design dùng dry/wet/all_year; D4 dùng DRY/FLOOD. | TBD_CONTRACT | TV2, TV5 | Thống nhất enum và ranh giới mùa. |
| OQ-11 | Hợp đồng optimizer F5: `docs/api/f5-http-integration-contract-v1.md` ghi «TV5 BASELINE v1 — ACCEPTED_BY_TV5; Optimizer compatibility: PENDING_INTEGRATION_VERIFICATION»; service Python `planning-optimizer-http.v1` (input `f5-offline.1`) chỉ chạy kịch bản synthetic BASE đã duyệt, chưa có mTLS/auth, chưa production-ready (`services/optimizer/F5_HTTP_SERVICE_V1.md`). `optimizer-contract.md` vẫn ghi DRAFT v0.1 cho phần F5 và `milp-spec.md` ghi «Chưa triển khai solver» — lệch với code. | PENDING_APPROVAL | TV1, TV5 | Đồng bộ các tài liệu contract; chốt hủy/thử lại/state transition (OQ-18). |
| OQ-12 | Contract OCR v0.2-proposed chờ TV5 duyệt; timeout /v1/extract và giới hạn đồng thời chưa chốt; ≤5 giây/phiếu chưa đạt với scan/ảnh (benchmark p95 59–122 giây, tối đa 671 giây). | PENDING_APPROVAL | TV3, TV5, TV1 | Chốt ngân sách chờ; đo lại. |
| OQ-13 | Chưa có phiếu EIR thật; toàn bộ là mẫu mô phỏng (phương án B). Độ chính xác đo trên phiếu mô phỏng không suy ra phiếu thật. | NOT_PROVIDED | TV2, TV3 | Cung cấp phiếu thật (đã ẩn danh) nếu có. |
| OQ-14 | Hệ số CO₂e, phạm vi phát thải, phương pháp (GLEC v3.0 / ISO 14083 dự kiến). | NOT_PROVIDED | TV1, TV2 | Cung cấp nguồn hệ số. |
| OQ-15 | Chính sách định tuyến Q1–Q7/P1–P6: nội dung ở `docs/ba/decision-register.md`, **tất cả 13 mục PENDING_APPROVAL**. Kết quả tuyến mới nhất (`data/research/identity-routing-v1-2026-11-22`): 16/16 tuyến tính SUCCESS; so với baseline cũ **13/16 tuyến đổi khoảng cách, 3 không đổi** (KCN004/007/008 → PORT001_GATE); theo `truck_access_status`: 14 UNVERIFIED + 2 KNOWN_PROHIBITION (KCN004 và KCN005 → ICD001_GATE, mỗi tuyến 13 cạnh access=no); sau khi loại cạnh no/private: 16 UNVERIFIED; `verification_status` = PENDING 16/16, 0 VERIFIED, `logistics_ready` = false. | PENDING_APPROVAL | TV1, TV2 | Chốt chính sách và quy trình xác minh tuyến; không tự đổi trạng thái tuyến. |
| OQ-16 | Bộ `TV1_BASE_CONTROL_APPROVED_20261124` (thư mục `data/research/research-dataset-v1-2026-11-24/runs/base-control-approved-v1-2026-11-24/`, nhánh `main`): `decision.json` ghi **APPROVED_RESEARCH_ONLY** (24/11/2026, phạm vi so sánh chi phí–rủi ro–phát thải synthetic, không vận hành); 16 lô = 25 container = 38 TEU, 2 chuyến synthetic SYN_J1/J2 (48 TEU/chuyến). Đã chạy solver: `services/optimizer/evidence/base-control-milp-v1.json` (04/12/2026) **OPTIMAL**, 0 vi phạm, 9 lô xe thẳng + 7 lô đa phương thức (SYN_J1 11 TEU, SYN_J2 4 TEU), tổng 152.556.800 VND, 3.000 kgCO₂e, seed 20261124, SCIP 10.0.0; `base-control-http-v1.json` (05/12/2026) qua HTTP: 200, OPTIMAL, cùng tổng. Vẫn `logistics_ready` = false (`manifest.json`, `validation.json`, `verification.json`): giá xe/ICD là giả định, 32 giá ROAD_PRICE MISSING, MSC là giá có điều kiện (theo `report.md` cùng thư mục), lịch/cut-off/risk/CO₂ là synthetic. Phê duyệt này **không** phải phê duyệt vận hành. | PENDING_APPROVAL (dữ liệu vận hành); APPROVED_RESEARCH_ONLY (BASE, theo `decision.json`) | TV2, TV1 | Báo giá đúng OD, lịch hiện hành, số đo risk/CO₂ trước khi dùng cho vận hành. |
| OQ-17 | Quyền và vai trò: backlog liệt kê vai trò quản trị, ICD/sà lan, cán bộ what-if nhưng F14 phân quyền chỉ «Có thể có»; chưa rõ MVP có đăng nhập hay không và ai được sửa danh mục. | PENDING_APPROVAL | Cả nhóm | Chốt phạm vi MVP về vai trò. |
| OQ-18 | Chạy lại, hủy, thử lại và chống submit trùng cho F5 chưa được định nghĩa. | PENDING_APPROVAL | TV1, TV5 | Định nghĩa vòng đời kế hoạch. |
| OQ-19 | Báo cáo kiểm tra nền tảng ghi backend npm audit còn 25 cảnh báo (4 mức high); khi bỏ gói dev còn 6 cảnh báo, trong đó 4 high; chưa được coi là PASS. | PENDING_APPROVAL | TV1, TV5 | Rà bản vá trước khi phát hành. |
| OQ-20 | Chỉ tiêu chưa nghiệm thu: ≤120 lô/≤60 giây (có số đo synthetic, xem NFR-01), OCR ≤5 giây/phiếu, đúng số container ≥95% trên ≥100 phiếu, khớp tính tay 3 lô; tất cả vẫn là TARGET. | TARGET | TV1, TV3 | Đo trọn luồng và ghi cấu hình máy, tập test. |
| OQ-21 | Hai cách đánh mã UC cùng tồn tại trong repo: UC-01…UC-11 (có gạch; sơ đồ cũ, SRS này) và UC01…UC12 (không gạch; `business-workflows.md`, `docs/qa/requirements-traceability-matrix.csv`, 22/11/2026). Cùng mã «UC04/UC05» chỉ EIR ở bản không gạch nhưng là hòa vốn/lập kế hoạch ở bản có gạch. Một số mã còn gom nhiều F khác nhau (xem bảng quy đổi ở use-case-specifications.md mục 3.1). | PENDING_APPROVAL | TV4, TV1 | Chốt một cách đánh mã; cập nhật workflow và RTM theo bảng quy đổi (cần nhóm đồng ý). |

## 6. Việc TV4 không tự quyết
- Không tự duyệt Q1–Q7/P1–P6, D1–D14 (trừ phần được giao xác nhận: D6, cột π, nhãn dữ liệu mô phỏng — vẫn cần nhóm đồng ý).
- Không đổi tuyến thành VERIFIED; không tạo dữ liệu thực tế; không sửa code/API/dữ liệu của owner khác.
- Không chạy UAT thật khi ứng dụng chưa sẵn sàng; mọi test giữ NOT_RUN.

## 7. Đối chiếu báo cáo bàn giao hiện có (Bao_cao_ban_giao_TV4_Red_River.docx)

| # | Phát hiện | Mức | Đề nghị |
|---|---|---|---|
| 1 | Báo cáo là văn bản điều phối review, không chứa nội dung SRS/UC; các tệp nó nêu (srs-v0.1.md, use-case-specifications.md…) không có trong repo đã nhận (main không có docs/ba/), nên không đối chiếu được nội dung. | Cao | Nộp bản SRS/UC thật (5 file) và nêu đường dẫn nhánh/commit. |
| 2 | Số liệu định tuyến «14 UNCHANGED, 2 CHANGED (KCN004/005 → ICD001_GATE), 0 VERIFIED» không khớp báo cáo mới nhất trong repo (identity-routing-v1, 22/11/2026): 13/16 tuyến đổi khoảng cách, 3 không đổi; hai tuyến KCN004/KCN005 → ICD001_GATE ở trạng thái KNOWN_PROHIBITION (13 cạnh no/private). | Cao | Ghi rõ lần chạy/phiên bản nguồn của số liệu hoặc cập nhật theo báo cáo mới. |
| 3 | Báo cáo ngày 22/11/2026 nhưng repo có các bản dữ liệu và kiểm tra ngày 23–24/11/2026 (cước, sức chở, lịch, data contract, scenario sign-off); báo cáo có thể đã lạc hậu. | Trung bình | Cập nhật phần dữ liệu theo bản mới nhất. |
| 4 | Báo cáo nêu Q1–Q7/P1–P6 và «báo cáo review P0.1F 30/10/2026» nhưng cả hai không có trong repo. | Trung bình | Đính kèm hoặc ghi NOT_PROVIDED. |
| 5 | Mục 3.7 thêm TV7 «nếu được phân công»; README và AGENTS ghi nhóm 6 thành viên. | Thấp | Bỏ mục TV7 hoặc ghi rõ là giả định. |
| 6 | Mục 5 gắn F4 với màn hình «Tổng quan/Break-even» và F13 với TV4 làm owner; repo không có ánh xạ này. | Thấp | Đánh dấu «TV6 xác nhận» hoặc bỏ. |
| 7 | Bỏ sót các việc TV4 đang được giao: D6, cột π (D14), nhãn dữ liệu mô phỏng (DEC, việc cần làm). | Trung bình | Thêm vào danh sách TV4 cần phản hồi. |
| 8 | Chưa nêu các điểm kiểm thử đã biết: OCR ≤5 giây chưa đạt với scan/ảnh; npm audit còn 4 cảnh báo high; endpoint và enum mùa chưa thống nhất. | Trung bình | Bổ sung vào rủi ro (OQ-09, OQ-10, OQ-12, OQ-19). |
| 9 | Báo cáo yêu cầu TV1 và TV2 phản hồi riêng; AGENTS ghi một người đảm nhận cả TV1 và TV2. | Thấp | Gộp yêu cầu phản hồi hoặc ghi rõ cùng một người. |
| 10 | Trạng thái PR #15 «Open» chỉ dựa trên ảnh chụp; không kiểm chứng được từ repo. | Thấp | Kiểm tra lại trên GitHub trước khi gửi. |
| 11 | Báo cáo nhắc «UC04–UC05 / Workflow EIR», nhưng sơ đồ UC cũ ghi UC-03 là «Số hóa và xác nhận EIR» và UC-04 là «Tính hòa vốn xe tải – sà lan». | Trung bình | Sửa mã UC trong báo cáo cho khớp sơ đồ cũ. |

## 8. Việc tiếp theo
1. Bổ sung đề xuất đồ án và `bảng trả lời.docx` nếu có → đối chiếu và cập nhật; nếu có file nguồn của sơ đồ UC cũ thì xác nhận lại bảng UC cũ (hiện đọc từ ảnh).
2. TV1/TV5 chốt contract F4/F5 và các D5, D12, D14 → bỏ nhãn TBD_CONTRACT tương ứng.
3. TV6 xác nhận ánh xạ F → màn hình; TV3 xác nhận luồng EIR.

## 9. Trạng thái hoàn thành 5 đầu ra TV4

| Đầu ra | Nhiệm vụ | Trạng thái | Còn thiếu |
|---|---|---|---|
| docs/ba/srs-v0.1.md | TV4-04 | Đã viết bản DRAFT đủ mục: phạm vi, actor, FR (75), NFR (13), dữ liệu, ngoại lệ (4.17), tiêu chí nghiệm thu (8.1), vấn đề mở (OQ-01…21) | Đã đối chiếu phạm vi với SRS cũ trong Git; còn thiếu đề xuất đồ án (OQ-01); nhiều FR còn TBD_CONTRACT/PENDING_APPROVAL |
| docs/ba/use-case-overview.drawio | TV4-05 | Đã vẽ UC-01…UC-11 trong khung «Red River BargeLink», 4 actor ngoài khung có tên tiếng Anh (ICD/sà lan chưa liên kết UC nào), F14/F15 không vẽ | Chưa đối chiếu sơ đồ cũ |
| docs/ba/use-case-overview.png | TV4-05 | Đã xuất lại từ sơ đồ | — |
| docs/ba/use-case-specifications.md | TV4-05 | Đã viết UC-01…UC-11 (11 trường; giữ mã cũ); F10 chưa có UC, bảng đối chiếu UC cũ, bảng F/FR/UC kèm màn hình, bảng tình huống bắt buộc | Cột «UC cũ» đọc từ ảnh (không có file nguồn); UC-06 (F7) cần nhóm xác nhận |
| docs/ba/srs-uc-checklist.md | TV4-05 | Đã cập nhật: đối chiếu cũ–mới, ánh xạ F↔FR↔UC↔màn hình, trạng thái hoàn thành | Cần tài liệu cũ để đối chiếu thật |

Không có mục nào được ghi PASS khi chưa chạy; mọi UAT là NOT_RUN. TV4 chưa duyệt Q1–Q7, P1–P6 và không đổi trạng thái tuyến nào sang VERIFIED.
