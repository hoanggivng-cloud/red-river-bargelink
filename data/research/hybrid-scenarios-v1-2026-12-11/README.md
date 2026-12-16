# hybrid-scenarios-v1-2026-12-11 (TV2-DATA-HYBRID)

Bộ 30 kịch bản tuần **bán giả lập (semi-synthetic)** để nghiên cứu F5. Bộ này ghép dữ liệu nghiên cứu TV2 sẵn có (vị trí, tuyến, khoảng cách, cước, phí nâng hạ, sức chở, thời gian, hệ số CO₂e) với nhu cầu và lịch chuyến sinh có seed.

> **Chỉ dùng cho nghiên cứu.** Đây không phải đơn hàng thật, không phải lịch ICD/hãng tàu thật và chưa được duyệt vận hành. Mọi kịch bản có `logistics_ready=false` và `verification_status=NOT_VERIFIED_RESEARCH_ONLY`. BASE synthetic vẫn là bộ hồi quy và không bị sửa.

## 1. Thiết kế

| Yếu tố | Mức |
|---|---|
| Nhu cầu | LOW 40 · MEDIUM 80 · HIGH 140 TEU/tuần (mode; tổng tuần = triangular 0,8m–1,2m) |
| Mùa | `dry` (thứ Hai 04/01–01/02/2027, trong S2_DRY_OPERATING) · `wet` (05/07–02/08/2027, trong S1_FLOOD_OPERATING) |
| Lặp | 5 lần, seed `2026121101…2026121130`. Lần lặp r dùng tuần r cho mọi mức nhu cầu (thiết kế ghép cặp) |
| Lịch | J1 thứ Ba và J2 thứ Sáu 03:00Z (mua slot, phí MSC) + C1 thứ Năm 03:00Z (thuê nguyên chuyến, tối đa 1) |

ID kịch bản: `HYB_<LEVEL>_<SEASON>_R<n>`. ID lô: `<scenario>_L001…`. ID chuyến: `<scenario>_J1|J2|C1`.

## 2. Nhãn dữ liệu

Mỗi trường trong `data_dictionary.csv` và mỗi tham số trong `parameters.csv` mang đúng một nhãn:

| Nhãn | Nghĩa trong gói này | Số tham số |
|---|---|---|
| REAL_VERIFIED | Không dùng. Không có giá trị nào được nâng hạng | 0 |
| SOURCE_BASED | Đọc nguyên từ gói TV2, có source ID; mức phù hợp chưa xác minh | 51 |
| DERIVED | Công thức tất định trên SOURCE_BASED/ASSUMED | 26 |
| SYNTHETIC | Rút từ bộ sinh có seed, hoặc phân phối DATA-19 SYNTHETIC_ONLY | 11 |
| ASSUMED | Giả định thiết kế, có ghi cơ sở và mức ảnh hưởng | 36 |
| MISSING | Không có giá trị; ghi lại khoảng trống, không dùng số 0 thay thế | 9 |

`f5_input.json` bắt buộc có `data_status="synthetic"` theo hợp đồng `f5-offline.1`. Nhãn chi tiết nằm trong các bảng của gói.

## 3. Dữ liệu TV2 được dùng (đọc theo đường dẫn, ghim sha256 trong `provenance.csv`, không sao chép, không sửa)

- **Vị trí:** `identity-routing-v1/nodes.csv`. 8 KCN, ICD001 và PORT001, tất cả PENDING.
- **Khoảng cách:** `road-final-review-v1/route_review.csv`, 16 tuyến ứng viên.
  - Tuyến đi ICD: UNVERIFIED. Tuyến đi cảng: RESTRICTED. KCN006: BLOCKED_ORIGIN_CONNECTOR.
  - Chỉ dùng để tính cước feeder và CO₂e. Không tự duyệt tuyến.
- **Cước đường bộ:** `road-price-v1/reference_prices.csv`, TTL_KCN*_20/40 (web doanh nghiệp, 13/11/2026, REFERENCE_ONLY).
- **Phí nâng hạ:**
  - Phí nhận xe tại ICD/HICT và phụ phí nhiên liệu lấy từ `research-semi-synthetic/provenance_components.csv`.
  - QV_BARGE và H_BARGE.8 lấy từ `handling-price-v1/fees.csv`.
- **Sà lan:** MSC 70/100 USD từ `barge-price-v1/scenario_candidates.csv`. FX và giá thuê nguyên chuyến vẫn MISSING trong `data_gaps.csv`.
- **Sức chở:** `capacity-v1/source_parameters.csv`.
  - Tân Cảng 011: 96 TEU, 2.500 t (2022).
  - Nam Dương 54: 72 TEU, 1.689,6 t.
- **Thời gian:** DATA-19 T01, T02, T04, T05 (SYNTHETIC_ONLY) và ranh giới mùa. T03 vẫn MISSING.
- **CO₂e:** DATA-20A.
  - Đường bộ: 123,22 g/t-km (ESTIMATED).
  - Sà lan 110 m: 29,3 g/t-km.
  - Nâng hạ: 18,2 kg/container.

## 4. Giá trị giả định và giả lập

Danh sách đầy đủ ở `assumptions.csv` (H01–H22) và `hybrid_config.json`, mỗi mục có cơ sở và mức ảnh hưởng. Các giả định quan trọng nhất:

- **Nhu cầu:** tỷ trọng KCN rút theo Dirichlet(2) cho từng kịch bản, không mặc định chia đều. 60% là container 40ft. Mỗi lô 1–4 container.
- **Thời điểm sẵn sàng:** thứ Hai 00:00–20:00Z. Đây là ràng buộc hợp đồng: F5 yêu cầu dòng ICD PASS cho mọi cặp lô–chuyến.
- **Cut-off:** ready + triangular(48, 96, 168) h.
- **Lịch chạy:** chiều đi `departure_delay` dry (0,1,6) h, wet (0,2,8) h, chỉ có trong gói hybrid. DATA-19 T03 không bị sửa và không bao giờ đặt bằng 0.
- **Thời gian chạy theo mùa:** mùa wet nhân 1,15. Mùa dry giảm sức chở còn 0,75 lần. Ảnh hưởng của mùa NOT_ESTABLISHED trong nguồn.
- **Chi phí:**
  - Phí thuê nguyên chuyến: 60 × phí MSC 20ft = 109.200.000 VND (placeholder).
  - FX: 26.000 VND/USD.
  - Feeder = max(mức sàn, TTL × d_ICD/d_PORT × 1,5).
- **Đường bộ:** thời gian tổng 8 h. ICD cut-off = departure − 2 h. Quãng sà lan 115 km (CONTEXT_ONLY). Tàu lớp 110 m.
- **Chính sách:** penalty 1.500.000 VND/container và β = 1000 bps, giống BASE. ε = 0,85 × E toàn đường bộ, Δ = 2% chi phí toàn đường bộ (PENDING_APPROVAL).

**Hiệu chỉnh thiết kế trước khi phát hành:** bản nháp đầu dùng cut-off triangular(40, 72, 120) h. Với khoảng này, chuyến thứ Sáu J2 không còn lô nào hợp lệ về thời gian ở cả 30 kịch bản, nên lịch tuần không được kiểm tra thực sự. Khoảng đã được nới thành (48, 96, 168). Việc hiệu chỉnh không dựa trên kết quả solver và không sửa dữ liệu nguồn.

## 5. Kết quả

| Chỉ số | Giá trị |
|---|---|
| Kịch bản | 30 |
| Lô | 671 (LOW 8–15, MEDIUM 17–28, HIGH 30–45 lô/kịch bản) |
| Container / TEU | 1.666 / 2.694 |
| Chuyến | 90 (60 lịch cố định + 30 thuê nguyên chuyến tùy chọn) |
| Cặp lô–chuyến | 2.013. Có 1.261 cặp p_bps ≤ β |
| Lô không có phương án sà lan hợp lệ | 10 (chỉ đi ROAD; vẫn khả thi) |

**Tương thích TV1** (`solver_results.csv`, `run_tv1_compat.py`, TV1 tại main `12932aaa2c3f`):

- `validate_payload` 30/30 PASS. `validate_time_model` 30/30 PASS.
- p_bps do TV1 `estimate_pair_risk` tính lại khớp tuyệt đối 30/30 (2.013 cặp).
- `prepare_problem`: 19/30 PASS. 11/30 bị **TV1_ADMISSION_REJECTION** ("conservative gross precheck failed").
  - Các kịch bản bị loại: HYB_MEDIUM_DRY_R4 và cả 10 kịch bản HIGH.
  - Quy tắc của TV1 cộng tổng trọng lượng mọi lô *hợp lệ* với một chuyến, không phải các lô được xếp lên chuyến. Mọi lô sẵn sàng trước J1 nên tổng này vượt ngân sách DWT.
  - Đây không phải lỗi dữ liệu và **không** được sửa để ép khả thi.
- `solve_mode` cheapest/balanced/green: 57/57 OPTIMAL, 0 vi phạm, mỗi lần ≤ 0,31 s.
- Phương án cheapest: 250 lô đi sà lan, 42 lô đi ROAD. Charter không được mở lần nào.
- Dự báo phân loại phía TV2 (`scenario_index.csv` → `classification_tv2`) khớp 30/30 với kết quả TV1.

Phân loại kết quả: INVALID_DATA · MISSING_PARAMETER · TV1_ADMISSION_REJECTION · NO_TRANSPORT_OPTION · CORRECT_INFEASIBLE · SOLVED_OPTIMAL.

## 6. Giới hạn độ tin cậy

- Kết quả sà lan áp đảo phụ thuộc vào giả định feeder (H12) và ranh giới phí MSC (H14). Phí nâng hạ sà lan trong gói MSC chưa xác minh.
- Charter không bao giờ được chọn. Phí thuê là placeholder, và các kịch bản HIGH (nơi charter có ý nghĩa) bị chặn ở admission.
- ε = 0,85 không ràng buộc trong 19 kịch bản giải được, vì sà lan đã giảm E nhiều hơn 15%. Kết quả balanced vì vậy trùng cheapest.
- Dữ liệu hiện có không phân biệt được ảnh hưởng của mùa. Mọi khác biệt dry/wet trong gói này đều là giả định.
- Không dùng làm số liệu vận hành, báo giá hay cam kết.

## 7. Tái lập

```
cd data/research/hybrid-scenarios-v1-2026-12-11
python build_hybrid.py --check        # sinh lại trong bộ nhớ, so từng byte; exit 0 = khớp
python build_hybrid.py                # ghi lại toàn bộ đầu ra (tất định theo seed + config)
python -m pytest test_hybrid_scenarios.py
BARGELINK_TV1_SRC=<services/optimizer/src của TV1> python -m pytest test_hybrid_scenarios.py   # thêm test p_bps với TV1
python run_tv1_compat.py --tv1-src <services/optimizer/src> --tv1-ref <commit>                 # ghi lại solver_results.csv
```

Cần Python 3.11+ và numpy. Đầu ra giống hệt từng byte đã được kiểm trên Python 3.11.17 + numpy 2.4.6 và Python 3.13.5 + numpy 2.5.4; manifest không ghi phiên bản môi trường. Bộ sinh không import mã TV1. Monte Carlo dựng lại đúng cách khóa luồng ngẫu nhiên PCG64 của `mc-risk.v1`.

`manifest.json` ghim sha256 của config, builder, từng đầu vào và từng đầu ra. `solver_results.csv` và `tv1_compat.json` là bằng chứng chạy, không do builder sinh.

## 8. Tệp

`hybrid_config.json` · `build_hybrid.py` · `run_tv1_compat.py` · `test_hybrid_scenarios.py` · `parameters.csv` · `data_dictionary.csv` · `assumptions.csv` · `provenance.csv` · `scenario_index.csv` · `solver_results.csv` · `tv1_compat.json` · `backend_mapping.csv` · `manifest.json` · `HANDOFF_TV1.md` · `HANDOFF_TV5.md` · `scenarios/<id>/{f5_input.json, tv1_prechecks.json, time_model.mc.json, mc_pair_risk.json, scenario.json}`
