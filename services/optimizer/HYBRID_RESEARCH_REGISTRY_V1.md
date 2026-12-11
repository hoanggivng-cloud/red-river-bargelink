# F5 Hybrid: registry kịch bản nghiên cứu (offline, v1)

Trạng thái: **chỉ nghiên cứu offline.**
- Mã nguồn: [`hybrid_research.py`](src/bargelink_optimizer/hybrid_research.py).
- Dữ liệu: gói TV2 [`hybrid-scenarios-v1-2026-12-11`](../../data/research/hybrid-scenarios-v1-2026-12-11/README.md). Gói ở trạng thái `RESEARCH_ONLY_NOT_VERIFIED`, mọi kịch bản có `logistics_ready=false`.
- Registry **không** có route HTTP. `http_v2.py` vẫn chỉ nhận BASE CONTROL đã ghim (`SCENARIO`, `DECISION`), và `APPROVED_TIME_MODEL_SHA256` vẫn rỗng.
- Không ghi DB. Không đổi F1, tuyến, biểu phí, lô hàng hay kế hoạch.

## Cách hoạt động

| Hạng mục | Cách làm |
|---|---|
| Định danh | Allowlist `SCENARIO_IDS` liệt kê đủ 30 ID. Người gọi chỉ truyền ID; ID nằm ngoài allowlist hoặc không phải `str` thì bị từ chối. Không nhận đường dẫn. |
| Manifest | `MANIFEST_SHA256` được ghim; kiểm `package_id`, `scenario_version`, `status`, `scenario_count`, và tập file `scenarios/*` phải đúng 30 × 5 file. |
| File kịch bản | Mỗi file phải khớp sha256 trong manifest. Bốn file còn được kiểm chéo với cột hash của `scenario_index.csv`. |
| Bằng chứng chạy | `solver_results.csv` và `tv1_compat.json` có hash ghim riêng trong `EVIDENCE_SHA256`, vì builder không sinh hai file này nên manifest không ghim. TV1 ref là `12932aaa2c3f`. |
| Admission | Lấy từ bằng chứng TV1, và phải khớp dự báo `classification_tv2`. Kịch bản bị từ chối giữ trạng thái `REJECTED` kèm lý do thật. |
| Chạy offline | `run_scenario` gọi `validate_payload` → `prepare_problem` → `solve_mode` (cheapest/balanced/green), dùng ε/Δ trong `tv1_prechecks.json` (ASSUMED, PENDING_APPROVAL). |
| Không fallback | Nếu admission thất bại, kết quả là `REJECTED` với `runs={}`. Không thay bằng BASE CONTROL hay kịch bản khác. |
| So sánh | `compare_with_evidence` so trạng thái, chi phí, CO₂e, số lô ROAD/sà lan, số chuyến mở, số chuyến thuê nguyên, số vi phạm, và các khối `objective`/`summary` với bằng chứng ghim. |
| Bản xem trước cho frontend | `--write-preview` ghi `apps/frontend/src/data/research/hybrid/hybrid-research-preview.v1.json`, gồm metadata, admission và số liệu bằng chứng; **không có assignment, không phải plan**. Một test bắt buộc file đã commit trùng từng byte với bản xuất. |

```sh
python -m bargelink_optimizer.hybrid_research --repo-root ../.. --list
python -m bargelink_optimizer.hybrid_research --repo-root ../.. --scenario HYB_LOW_DRY_R1
python -m bargelink_optimizer.hybrid_research --repo-root ../.. --write-preview
```

## Kết quả kiểm tra (12/12/2026, Python 3.11.16, mã optimizer giống `12932aa`)

- 30/30 kịch bản qua kiểm tra hash.
- Tổng 671 lô, 1.666 container, 2.694 TEU.
- **19 kịch bản ADMITTED.** Chạy lại 19 × 3 mode, cả 57 lần OPTIMAL, 0 vi phạm, không mở chuyến thuê nguyên; khớp bằng chứng ghim, kể cả `objective`/`summary`.
- **11 kịch bản REJECTED** với lý do `conservative gross precheck failed`: `HYB_MEDIUM_DRY_R4` và 10 kịch bản HIGH. **Không** phải 30/30 kịch bản giải được.
- Chạy lại cùng một kịch bản cho kết quả giống hệt.
- Gói TV2 tái lập: `build_hybrid.py --check` cho 156 đầu ra, 0 sai lệch; `test_hybrid_scenarios.py` 359 test đạt (có kiểm p_bps với TV1).

## Điều kiện trước khi đưa Hybrid vào runtime (chưa có)

1. **TV1:** quyết cách xử lý admission tải trọng thận trọng. Hiện `prepare_problem` cộng tổng trọng lượng mọi lô hợp lệ của một chuyến, nên chặn mọi kịch bản HIGH. Hướng TV2 đề xuất là ràng buộc R2 theo kg trong MILP. Ngoài ra cần chốt ε/Δ: ε hiện không ràng buộc, nên balanced trùng cheapest.
2. **TV5 và TV1:** thống nhất hợp đồng HTTP riêng cho Hybrid, có feature gate riêng.
   - `planning-optimizer-http.v2` chỉ nhận BASE.
   - Chỉ nạp `APPROVED_TIME_MODEL_SHA256` sau khi đã duyệt.
   - TV5 duyệt cách map mùa `dry/wet` (hiện ghi `ASSUMED_PENDING_TV5`).
3. **TV2:** dữ liệu vẫn chưa sẵn sàng vận hành.
   - Vị trí PENDING; tuyến UNVERIFIED/RESTRICTED/BLOCKED.
   - Giá thuê nguyên chuyến và FX còn MISSING.
   - Chuyển F1 sang trạng thái vận hành cần quyết định riêng.
4. **TV6:** màn hình F5/F7/F13 chỉ đọc adapter `hybridResearchPreview.ts`; F6 chỉ đọc `hybridAllocationEvidence.ts` (mục dưới). Mọi màn hình ghi rõ nhãn nghiên cứu và không biến kết quả thành plan.

## Bằng chứng phân bổ F6 (`hybrid-allocation-evidence.v1`)

`bargelink_optimizer.hybrid_allocation` chạy lại `solve_mode` cho 19 kịch bản ADMITTED × 3 mode và xuất quyết định của chính solver: `assignments[]` (`shipment_id`, `option` ROAD/MULTIMODAL, `trip_id`, chi phí, CO₂e, xác suất lỡ tàu) và `opened_trip_costs[]`. Không suy ra phân bổ từ số liệu tổng hợp.

- Mỗi mode phải khớp bằng chứng TV1 đã ghim (`compare_with_evidence` rỗng) và qua 15 phép đối soát độc lập với đầu vào TV2: phủ đủ lô, không trùng; sức chở TEU và slot 40 ft; ngân sách tải trọng chuyến; tổng TEU; số lô và TEU ROAD/sà lan; chuyến mở; tổng chi phí và CO₂e; tải và CO₂e theo chuyến; phạt kỳ vọng; validator 0 vi phạm. Sai một điểm là dừng, không ghi bản thiếu.
- Gắn với `manifest_sha256`, SHA-256 từng tệp đầu vào, `evidence_tv1_ref`; `decision_sha256` = SHA-256 của JSON RFC 8785 gồm `{assignments, opened_trip_costs}`. SHA-256 của cả tệp được ghim trong `ALLOCATION_SHA256` và trong frontend.
- Tạo lại: `python -m bargelink_optimizer.hybrid_allocation --repo-root <repo> --write`. Test kiểm tra tệp commit giống hệt bản xuất.
- **Không có Gantt.** Giờ khởi hành/đến của chuyến là lịch giả định TV2 (H06), xuất dưới tên `assumed_departure_at`/`assumed_arrival_at` với `timing.gantt_eligible=false`. Solver không quyết định thời gian.
- **Không có** hình học tuyến, mã tuyến hay mã phương tiện ngoài mã chuyến TV2. Trọng lượng lô là SYNTHETIC + tare ASSUMED; ngân sách tải trọng chuyến là DERIVED.
