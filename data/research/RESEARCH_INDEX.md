# CHỈ MỤC TỔNG HỢP CÁC BỘ DỮ LIỆU NGHIÊN CỨU TV2 (RESEARCH INDEX)

**Dự án:** Red River BargeLink – Tối ưu hóa phân bổ container xuất khẩu Bắc Ninh – Hải Phòng  
**Phân hệ phụ trách:** TV2 (Logistics Data Specialist)  
**Cập nhật:** 24/11/2026  

Tài liệu này tổng hợp toàn bộ 14 gói nghiên cứu chuyên sâu, báo cáo kỹ thuật và dữ liệu nguồn của TV2. Mọi thành viên trong nhóm (TV1, TV5, TV4, TV6) có thể tra cứu nhanh chóng theo bảng chỉ mục bên dưới.

---

## 1. Bảng Chỉ mục 14 Gói Nghiên cứu TV2

| Gói Nghiên cứu | Ngày cập nhật | Mục tiêu chính | Báo cáo chi tiết | Tập tin dữ liệu cốt lõi | Trạng thái sẵn sàng |
| :--- | :---: | :--- | :--- | :--- | :---: |
| **`identity-routing-v1-2026-11-22`** | 22/11/2026 | Chuẩn hóa 12 tọa độ và định tuyến 16 cặp tuyến đường bộ cơ sở | [report.md](identity-routing-v1-2026-11-22/report.md) | `nodes.csv`<br>`routes.csv` | `RESEARCH_APPROVED`<br>`logistics_ready=false` |
| **`handling-price-v1-2026-11-22`** | 22/11/2026 | Biểu phí nâng hạ bãi, xe tải, sà lan tại ICD Quế Võ và TC-HICT | [report.md](handling-price-v1-2026-11-22/report.md) | `fees.csv`<br>`fuel_tiers.csv` | `VERIFIED_DOCUMENTS`<br>`all_in=UNVERIFIED` |
| **`barge-price-v1-2026-11-23`** | 23/11/2026 | Biểu cước sà lan xuất khẩu MSC (70/100 USD) và quy đổi FX | [report.md](barge-price-v1-2026-11-23/report.md) | `tariffs.csv`<br>`cost_boundaries.csv` | `CONDITIONAL_TARIFF`<br>`charter_Fj=MISSING` |
| **`road-price-v1-2026-11-23`** | 23/11/2026 | Khảo sát cước đường bộ thị trường và lưu vết 32 ô cước thiếu | [report.md](road-price-v1-2026-11-23/report.md) | `prices.csv` (32 missing)<br>`reference_prices.csv` (24 ref) | `32/32 MISSING`<br>`logistics_ready=false` |
| **`cost-model-v1-2026-11-23`** | 23/11/2026 | Mô hình tổng chi phí cửa-đến-cửa, LOW/BASE/HIGH và ngưỡng $G_{crit}$ | [report.md](cost-model-v1-2026-11-23/report.md) | `scenario_results.csv`<br>`cost_breakdown.csv` | `RESEARCH_SCENARIO`<br>`G_crit_20ft=1.29tr` |
| **`schedule-time-v1-2026-11-23`** | 23/11/2026 | Mô phỏng 288 ca thời gian, phân rã 9 công đoạn và hạn cut-off | [report.md](schedule-time-v1-2026-11-23/report.md) | `scenario_times.csv`<br>`time_components.csv` | `RESEARCH_SCENARIO`<br>`frequency=2/week` |
| **`capacity-v1-2026-11-23`** | 23/11/2026 | Ràng buộc thể tích (TEU) và tải trọng (Gross Weight) sà lan theo chuyến | [report.md](capacity-v1-2026-11-23/report.md) | `capacity_scenarios.csv`<br>`vessel_references.csv` | `RESEARCH_SCENARIO`<br>`24/48/72 TEU` |
| **`road-access-v1-2026-11-23`** | 23/11/2026 | Hạn chế đường, né biển cấm rẽ (+76.4m), lọc 16 tuyến candidate | [report.md](road-access-v1-2026-11-23/report.md) | `route_access.csv`<br>`alternative_routes.csv` | `CANDIDATE_FOUND`<br>`NEEDS_VERIFICATION` |
| **`tv2-pre-contract-audit-v1-2026-11-24`** | 24/11/2026 | Kiểm toán mã băm SHA-256, phân tích 38 sai lệch EOL CRLF/LF | [report.md](tv2-pre-contract-audit-v1-2026-11-24/report.md) | `provenance_38.csv`<br>`test_failures.csv` | `AUDIT_COMPLETED`<br>`fail-closed guard` |
| **`provenance-recovery-v1-2026-11-24`** | 24/11/2026 | Phục hồi chính xác 100% byte cho 56 file dữ liệu/metadata gốc | [report.md](provenance-recovery-v1-2026-11-24/report.md) | `recovered_originals.zip`<br>`recovery_inventory.json` | `RECOVERED_100%`<br>`138/138 PASS (mirror)` |
| **`data-contract-v1-2026-11-24`** | 24/11/2026 | Ánh xạ 53 trường dữ liệu lá của Pydantic schema F5Input (`f5-offline.1`) | [report.md](data-contract-v1-2026-11-24/report.md) | `mapping.csv`<br>`source_field_mapping.csv` | `CONTRACT_V1_PASS`<br>`10/10 tests PASS` |
| **`research-dataset-v1-2026-11-24`** | 24/11/2026 | Pipeline staging tạo dataset cho optimizer từ template và catalog | [report.md](research-dataset-v1-2026-11-24/report.md) | `f5_input.blank.json`<br>`tv1_parameters_to_fill.csv` | `PIPELINE_READY`<br>`12/12 tests PASS` |
| **`tv1-scenario-inputs-v1-2026-11-24`** | 24/11/2026 | Khởi tạo kịch bản 16 lô hàng (25 cont = 38 TEU) và 2 chuyến sà lan | [report.md](tv1-scenario-inputs-v1-2026-11-24/report.md) | `shipments.csv`<br>`tv1_inputs.proposed.json` | `PROPOSED_SCENARIO`<br>`25cont_38teu` |
| **`tv1-scenario-signoff-v1-2026-11-24`** | 24/11/2026 | Ký duyệt kỹ thuật kịch bản BASE_CONTROL với nghiệm witness R1–R7 | [report.md](tv1-scenario-signoff-v1-2026-11-24/report.md) | `signoff.csv`<br>`field_audit.csv` | `APPROVABLE_SYNTHETIC`<br>`witness=3000kgCO2e` |
| **`hybrid-scenarios-v1-2026-12-11`** | 11/12/2026 | 30 kịch bản tuần bán giả lập (3 mức nhu cầu × 2 mùa × 5 seed) từ dữ liệu TV2 + nhu cầu/lịch sinh có seed | [README.md](hybrid-scenarios-v1-2026-12-11/README.md) | `scenario_index.csv`<br>`scenarios/<id>/f5_input.json` | `RESEARCH_ONLY`<br>`TV1: 19 OPTIMAL / 11 admission reject` |

---

## 2. Tài liệu Thực hành Tổng hợp

- **Jupyter Notebook thực hành**: [`notebooks/TV2_Logistics_Data_Research_v1.ipynb`](../../notebooks/TV2_Logistics_Data_Research_v1.ipynb)  
  Tổng hợp toàn bộ 11 chuyên đề nghiên cứu với đầy đủ bảng dữ liệu, biểu đồ trực quan hóa và mã nguồn Python có thể thực thi độc lập.
- **Hướng dẫn sử dụng Notebook**: [`notebooks/README.md`](../../notebooks/README.md)

---

## 3. Hướng dẫn Bàn giao cho các Thành viên

### A. Dành cho TV1 (Optimizer / Algorithm Lead):
- Đọc [`data-contract-v1-2026-11-24/mapping.csv`](data-contract-v1-2026-11-24/mapping.csv) để nắm định dạng 53 trường dữ liệu đầu vào của F5.
- Đọc [`tv1-scenario-signoff-v1-2026-11-24/report.md`](tv1-scenario-signoff-v1-2026-11-24/report.md) để sử dụng kịch bản mô phỏng chuẩn `BASE_CONTROL` (16 lô hàng, 25 container, 38 TEU, phát thải witness 3.000 kgCO2e).
- Chú ý: Dữ liệu hiện tại chỉ phục vụ chạy mô phỏng (`data_status = synthetic`), xuất dữ liệu thực tế đang bị `BLOCKED`.

### B. Dành cho TV5 (Backend Engineer):
- Đọc [`identity-routing-v1-2026-11-22/nodes.csv`](identity-routing-v1-2026-11-22/nodes.csv) để nạp bảng danh mục địa điểm (Locations: 8 KCN, 2 Gate, 2 Berth).
- Đọc [`identity-routing-v1-2026-11-22/routes.csv`](identity-routing-v1-2026-11-22/routes.csv) để nạp bảng khoảng cách 16 tuyến đường bộ cơ sở.
- Đọc [`handling-price-v1-2026-11-22/fees.csv`](handling-price-v1-2026-11-22/fees.csv) để nạp bảng biểu phí nâng hạ bãi và xe tải.
