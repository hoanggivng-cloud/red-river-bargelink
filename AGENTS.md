# AGENTS.md – Red River BargeLink

> Bối cảnh dự án cho mọi AI agent (Claude Code, Cursor, Copilot, Codex…). Đọc file này trước khi làm bất kỳ việc gì.
> Giữ file < 200 dòng. Cập nhật mục "Quyết định đã chốt" mỗi khi nhóm chốt điều gì mới.
> Đọc [PROJECT_MEMORY.md](PROJECT_MEMORY.md) trước khi tiếp tục; bộ nhớ có ngày và phạm vi nhánh, phải đối chiếu với Git hiện tại.

## 1. Dự án
- **Tên:** Red River BargeLink – hệ thống tối ưu phân bổ container xuất khẩu giữa xe tải và sà lan, tuyến Bắc Ninh – Hải Phòng.
- **Loại:** đồ án Smart Logistics, 6 thành viên, 8 tuần. Repo private.
- **Người dùng chính:** điều phối viên forwarder lập kế hoạch tuần.
- **Luồng:** nhập lô hàng tuần → tính chi phí cửa-đến-cửa, xác suất lỡ tàu, CO₂e → MILP phân bổ lô cho xe tải hoặc chuyến sà lan → validator kiểm tra R1–R7 → hiển thị bản đồ / bảng / Gantt / so sánh → xuất kế hoạch. OCR phiếu EIR cung cấp thời gian vận chuyển thực tế.
- **Phạm vi:** container khô 20/40 ft, chiều xuất khẩu KCN → cảng; KCN Bắc Ninh, ICD Quế Võ, cảng Hải Phòng & Lạch Huyện; kế hoạch theo tuần; mùa khô / mùa lũ.
- **Ngoài phạm vi:** GPS/IoT/real-time, đường sắt, hàng lạnh/rời, kết nối ePort, tự huấn luyện mô hình OCR.

## 2. Chức năng
P0 (bắt buộc): F1 danh mục · F2 nhập lô (form/Excel) · F3 OCR EIR có bước người xác nhận · F4 hòa vốn nhanh · F5 lập kế hoạch tuần (rẻ nhất/cân bằng/xanh nhất + β) · F6 kết quả (bản đồ, phân bổ, Gantt, xác suất lỡ tàu) · F7 so sánh với "toàn bộ xe tải" và "luật kinh nghiệm".
P1 (chỉ làm khi P0 đạt): F8 khóa lô · F9 chia chi phí · F10 thống kê EIR · F11 dashboard CO₂e · F12 what-if · F13 xuất Excel/PDF. F14 có thể có. F15 ngoài phạm vi.

## 3. Kiến trúc (chốt 15/10/2026)
| Thành phần | Công nghệ | Thư mục | Owner |
|---|---|---|---|
| Backend chính | NestJS + TypeScript strict, REST `/api/v1`, Swagger, class-validator, Jest | `apps/backend` | TV5 |
| Database | PostgreSQL 16 + PostGIS, Prisma | `apps/backend/prisma` | TV5 |
| Frontend | React + TS + Vite, Leaflet | `apps/frontend` | TV6 |
| Optimizer | Python 3.11, OR-Tools/PuLP, NumPy, pandas | `services/optimizer` | TV1 |
| OCR | Python 3.11, OpenCV, PaddleOCR, VietOCR, pdfplumber | `services/ocr` | TV3 |
| Dữ liệu | CSV có nguồn | `data/` | TV2 |
| Tài liệu, SRS, UAT | Markdown | `docs/` | TV4 |

Quy tắc kiến trúc:
- Frontend **chỉ** gọi NestJS. Không gọi trực tiếp Python.
- NestJS gọi Python qua HTTP nội bộ. FastAPI trong Python chỉ là adapter nội bộ, không phải backend.
- Python service **không** truy cập DB; NestJS lấy dữ liệu, gửi sang, nhận kết quả và tự lưu.
- Không thêm microservice, message broker, Kubernetes.

## 4. Mô hình tối ưu (tóm tắt – chi tiết ở `docs/model/milp-spec.md`)
Biến: `y_l` (lô l đi xe), `x_lj` (lô l đi chuyến j), `z_j` (mở chuyến j).
Mục tiêu: min Σ n_l·c^R_l·y_l + Σ F_j·z_j + ΣΣ n_l·(c^B_lj + π_l·p_lj)·x_lj.
R1 mỗi lô đúng 1 phương án · R2 sức chở theo mùa · R3 chỉ ghép lô–chuyến phù hợp · R4 loại p_lj > β · R5 số chuyến thuê nguyên tối đa · R6 lô bị khóa · R7 E ≤ ε.
Monte Carlo 1.000 mẫu trước tối ưu, 10.000 mẫu sau. CO₂e theo GLEC v3.0 / ISO 14083.
Nghiệm thu: khớp ví dụ tính tay (3 lô, 1–2 chuyến); 0 vi phạm ràng buộc; ≤120 lô trong ≤60 s; OCR ≤5 s/phiếu; số container đúng ≥95% trên ≥100 phiếu.

## 5. Quy tắc dữ liệu (BẮT BUỘC)
- **Không bao giờ bịa số liệu.** Mỗi con số phải có 1 dòng trong `data/source_registry.csv` với `source_url`, `accessed_at`, `quote` (câu nguyên văn chứa số) và `evidence_file`.
- `status`: `real` (official) · `estimated` (company_web/article/derived) · `synthetic` (giả lập, phải ghi lý do).
- Blog doanh nghiệp là nguồn thứ cấp → `confidence_level` tối đa `medium`.
- Số liệu năm cũ phải ghi năm khi trình bày (ví dụ thời gian chờ cảng 12–20 h là số liệu 2023).
- Đơn vị chuẩn: VND, h, km, TEU, kgCO2e. 20ft = 1 TEU, 40ft = 2 TEU. Phân biệt /container, /TEU, /trip.
- Thời gian lưu UTC, hiển thị Asia/Ho_Chi_Minh.
- Tôn trọng `robots.txt`. Các trang `*.bacninh.gov.vn` chặn bot → chỉ thu thủ công, không viết crawler.
- Không commit dữ liệu cá nhân, biển số xe, tên khách hàng thật (Nghị định 13/2023/NĐ-CP).
- EIR mô phỏng phải gắn nhãn `synthetic`.

## 6. Quy trình làm việc
- GitHub Flow: không push trực tiếp `main`. Branch: `feature|fix|test/<module>-<task>`, `docs/<task>`, `chore/<task>`.
- Conventional Commits, scope: `backend|frontend|optimizer|ocr|data|docs|infra|ci`.
- PR: ≥1 reviewer khác tác giả, CI xanh, squash merge.
- Branch protection không cưỡng chế được (private repo, GitHub Free) → quy tắc là cam kết nhóm.
- Không báo PASS cho bước chưa chạy thật. Bước chưa làm được ghi TODO.
- Không làm thay phần của owner khác (ví dụ: không tự tạo Prisma domain models – TV5; không dựng 8 màn hình – TV6) trừ khi được giao.

## 7. Lệnh thường dùng
<!-- TODO: cập nhật sau khi scaffold chạy được -->
- Backend: `cd apps/backend && npm run lint && npm run typecheck && npm test`
- Frontend: `cd apps/frontend && npm run lint && npm run typecheck && npm run build`
- Python: `cd services/<svc> && ruff check . && pytest`
- Kiểm tra dữ liệu: lệnh `/check-data` (Claude Code) hoặc prompt trong `.claude/commands/check-data.md`

## 8. Quyết định đã chốt (nhật ký)
| Ngày | Quyết định |
|---|---|
| 15/10/2026 | Backend chính đổi từ FastAPI sang NestJS + TypeScript; Python chỉ làm optimizer và OCR |
| 19/10/2026 | Không phỏng vấn, không xin báo giá doanh nghiệp. Dữ liệu chỉ từ nguồn công khai, bài báo và giả lập (phương án dự phòng mục 5.3 bản đề xuất) |
| 19/10/2026 | Phí cao tốc: Nghị định 130/2024 chỉ áp dụng cao tốc do Nhà nước đầu tư; trạm BOT tra biểu phí riêng |
| 19/10/2026 | Một người đảm nhận cả TV1 và TV2 |
| 16/11/2026 | Người dùng xác nhận phụ trách TV1 + TV2; tác vụ hiện tại chỉ sửa pipeline TV2, giữ nguyên F4/F5 và routing baseline |
| 22/11/2026 | TV1/TV2 chọn KCN001 tại 21.154216, 106.130375 làm REFERENCE_ACCESS_POINT cho nghiên cứu; giữ PENDING, không xác nhận cổng chính thức; chỉ ghi hồ sơ/registry đề xuất, giữ dữ liệu gốc và 16 tuyến baseline |
| 22/11/2026 | Chọn KCN002 tại 21.124054, 106.222169 làm REFERENCE_ACCESS_POINT nghiên cứu ở lối vào đường Võ Văn Kiệt nối QL18; giữ PENDING/logistics_ready=false, chỉ ghi hồ sơ/registry đề xuất, giữ baseline và 16 tuyến |
| 22/11/2026 | Chọn KCN003 tại 21.138441, 106.178677 làm REFERENCE_ACCESS_POINT nghiên cứu; Street View 05/2025 theo người dùng, lối vào đường Võ Nguyên Giáp; giữ PENDING/logistics_ready=false, baseline và 16 tuyến không đổi |
| 22/11/2026 | KCN004 giữ 21.202861, 106.000222 làm REFERENCE_ACCESS_POINT nghiên cứu vì chưa xác định cổng chung; giữ PENDING/logistics_ready=false, không xác nhận cổng hoặc quyền xe container; baseline và routing giữ nguyên |
| 22/11/2026 | KCN005 chọn 21.209353, 105.963097 làm REFERENCE_ACCESS_POINT chỉ cho Yên Phong II-C (Viglacera), không đại diện mọi phân khu; giữ PENDING/logistics_ready=false, chỉ ghi hồ sơ/registry đề xuất, baseline và routing giữ nguyên |
| 22/11/2026 | KCN006 chọn 21.119255, 105.999263 làm REFERENCE_ACCESS_POINT nghiên cứu gần đường lớn; giữ PENDING/logistics_ready=false, không xác nhận quyền xe container; chỉ ghi hồ sơ/registry đề xuất, baseline và routing giữ nguyên |
| 22/11/2026 | Chốt KCN007 21.101399/105.988489 và KCN008 21.130999/106.098371; duyệt 12 điểm cho nghiên cứu trong identity-routing-v1-2026-11-22, dùng RESEARCH_APPROVED riêng và giữ PENDING/logistics_ready=false; cho phép tính 16 tuyến mới bằng graph OSM hiện có, giữ baseline/F4/F5/stash |
| 11/12/2026 | Người dùng thống nhất không áp ngưỡng container cứng: F4 tính hòa vốn theo chi phí/đơn vị/số chuyến; F5 phân bổ theo mục tiêu và ràng buộc hiện có, không dùng n* để chặn chuyến. Chỉ đồng bộ BA/README, không đổi core/contract/dữ liệu hoặc phê duyệt vận hành |
| 13/12/2026 | CORS hỗ trợ danh sách FRONTEND_ORIGINS theo môi trường; local cho localhost và 127.0.0.1, LAN/domain khai báo rõ; giữ tương thích biến đơn khi chạy NestJS trực tiếp |
| 14/12/2026 | Người dùng giao nối cả dữ liệu và chọn lô → tối ưu → lưu → kết quả; triển khai luồng nghiên cứu Hybrid riêng trên DB test, giữ nhãn synthetic/PENDING/logistics_ready=false, BASE v1/v2 và dữ liệu nguồn không đổi |
| 14/12/2026 | F4 dùng Scenario → Lô → Chuyến, giữ cả so chi phí và hòa vốn động bằng lõi f4.1; không cộng phí tùy ý, không tự chia phí charter, thiếu phí/phạm vi thì chặn kết luận; F5 MILP và trạng thái phê duyệt không đổi |
| 14/12/2026 | Người dùng cho phép F4 Total Logistics Cost theo giả định nghiên cứu có căn cứ và công khai nguồn/độ nhạy; thêm overlay riêng, không sửa Hybrid/f4.1/F5. Charter tính toàn tập lô, không chia phí xuống lô; kết quả chưa được xác minh vận hành |
| 14/12/2026 | User approved experimental F4-F5-F7 TLC pipeline on a separate branch; separate terminal fees BASE with disclosed toll/storage/charter assumptions, per-pair risk and charter once per trip; not official cost approval. Preserve original Hybrid/default flow and frozen MILP/core contracts; no push/merge. |
| 14/12/2026 | User authorized multi-scenario TLC E2E for the 19 source-admitted Hybrid scenarios on an independent test DB. Use a pinned per-scenario registry, retain original admission/validator and 11 gross rejections; legacy remains default, assumptions are not officially approved, no MILP/core-contract/Hybrid changes or push/merge. |
| 18/12/2026 | Người dùng duyệt đưa ALL_ROAD vào DB demo local: bổ sung đối chứng từ snapshot cho kế hoạch cũ đủ dữ liệu, tự lưu sau F5 mới; tách LEGACY/TLC, giữ MILP và dữ liệu nguồn. Bật riêng đúng DB nghiên cứu local đã xác nhận, không phê duyệt chi phí vận hành hoặc triển khai production; không commit/push khi chưa giao. |
| (chờ chốt) | Phạm vi KCN: Bắc Ninh cũ (trước sáp nhập Bắc Giang), đề xuất 7 cụm: Quế Võ, Yên Phong, VSIP Bắc Ninh, Tiên Sơn, Đại Đồng–Hoàn Sơn, Thuận Thành, Gia Bình |
| 14/12/2026 | F7 Mô phỏng và Backend Hybrid dùng chung bố cục Frontend; giữ nguyên nghiệp vụ/API/DB/F4/F5/TLC default. ALL_ROAD vi phạm R7 vẫn là tham chiếu có cảnh báo; không thay dữ liệu thiếu bằng 0/Mock hoặc tạo heuristic. |
| 14/12/2026 | F4 Backend dùng một trang ba bước: checkbox chọn lô → chuyến được Backend kiểm tra → so sánh; phần trăm chuyển chính xác sang bps, giữ cấu hình và pipeline TLC/f4.1/F5/Hybrid. Nguồn/giả định/độ nhạy thu gọn; không tự suy đoán khả năng ghép hoặc ngưỡng hòa vốn chung. |
| 14/12/2026 | Người dùng giao hoàn thiện gross-allocation.v1 và E2E mới chỉ trong TLC thử nghiệm: từ chối gross=0 cho lô có container, giữ mặc định/legacy bảo thủ, registry riêng và DB độc lập; đây là cho phép triển khai kiểm thử, không phải phê duyệt chính sách của TV1. |
| 16/12/2026 | PR #88: người dùng yêu cầu Frontend giữ bản main, conflict ngoài Frontend ưu tiên nhánh PR; bảo toàn thay đổi chưa commit và worktree main-merge cũ. |
| 16/12/2026 | Resolve open PR #90/#91/#94/#95/#96/#97 conflicts without losing work: keep main application/UI/data, preserve source variants in docs/archive with SHA-256/Git blob manifests; keep unique documentation. |
| 17/12/2026 | ALL_ROAD cho kế hoạch F5 đã lưu dùng đúng snapshot và validator hiện có, lưu đối chứng riêng theo Plan ID/hash/version; chỉ bật trên DB test riêng. Cho phép commit để mở PR; người dùng tự push/tạo PR, chưa cho phép merge hoặc cập nhật DB nhóm. |
| 18/12/2026 | Người dùng duyệt ALL_ROAD trên DB demo local đã xác nhận: bổ sung đối chứng snapshot cho kế hoạch cũ đủ dữ liệu, tự lưu sau F5; giữ riêng LEGACY/TLC và lõi MILP. Cho phép commit, người dùng tự push/tạo PR; không phê duyệt vận hành/production. |
| 18/12/2026 | Ẩn What-if khỏi menu demo và nút F12 trong màn Hybrid, giữ route/mã/dữ liệu nghiên cứu. Người dùng yêu cầu commit và tự push cùng nhánh PR hiện có. |

| 16/12/2026 | Người dùng xác nhận đăng nhập thử local trên DB nhóm `bargelink_tv2_live_research_20261214` và tạo tài khoản `planner`/PLANNER. Cho phép ngoại lệ development IPv4 loopback có xác nhận đúng tên DB; giữ nguyên permission map 7 role, CSRF/Origin/session và dữ liệu nghiệp vụ. Đây là cho phép thử local, không phải phê duyệt triển khai public/production. |
| 16/12/2026 | F7 hiển thị đúng dữ liệu đã lưu: đối chiếu validator với hash/phân bổ/tổng tiền, LEGACY báo chưa lưu ALL_ROAD và chỉ dẫn sang kế hoạch TLC cùng kịch bản/tập lô; không tự đổi kế hoạch hoặc bịa đối chứng. Người dùng yêu cầu commit, tự push. |
| 17/12/2026 | Triển khai đối chứng ALL_ROAD từ snapshot F5 đã lưu: tái sử dụng bộ tính/validator hiện có, lưu bảng riêng theo Plan ID/hash/version, chỉ bật trên DB test riêng; giữ nghiệm MILP, dữ liệu nguồn và lịch sử. Không triển khai heuristic, không commit/push/merge hoặc tạo báo cáo riêng. |
| 18/12/2026 | Người dùng chọn ẩn What-if khỏi menu demo và liên kết F12 trong màn nghiên cứu Hybrid; giữ mã, dữ liệu và route nghiên cứu để có thể khôi phục. |

## 9. Câu hỏi còn mở
- Chọn solver chính: OR-Tools hay PuLP + CBC.
- Văn bản gốc phí hạ tầng cảng Hải Phòng đang hiệu lực.
- Cảng đích đại diện cho khu Đình Vũ.

## 10. Bộ nhớ tiến độ
- Đầu phiên đọc PROJECT_MEMORY.md; kiểm tra nhánh, status và commit mới trước khi dùng kết quả cũ.
- Sau công việc đáng kể, cập nhật memory với kết quả kiểm tra thực chạy và bước tiếp theo; không dùng báo cáo lịch sử để tự đánh PASS.
- Bảo toàn sửa đổi chưa commit và stash; không tự apply/pop/drop stash, commit hoặc push khi chưa được giao.
