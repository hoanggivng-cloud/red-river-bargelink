# HANDOFF TV1: hybrid-scenarios-v1-2026-12-11

Người nhận: TV1 (optimizer). Phạm vi: chỉ dữ liệu TV2. Gói này không sửa mã optimizer, BASE, expected results hay Source Lock.

## 1. Bàn giao gì

Có 30 kịch bản trong `scenarios/<id>/`. Mỗi kịch bản gồm:

- `f5_input.json`: payload `f5-offline.1`, `data_status=synthetic`, có `seed`.
- `tv1_prechecks.json`:
  - `external_checks`: `road_times`, `shipment_gross`, `trip_weight_budgets`;
  - `icd_loading_checks`: đủ mọi cặp, `status=PASS`, basis `HYBRID_ASSUMED_ICD_WINDOW_NOT_REAL_CUTOFF`;
  - `solver_mode_parameters`: `epsilon_kgco2e`, `delta_vnd` (ASSUMED, PENDING_APPROVAL).
- `time_model.mc.json`: `mc-time-model.v1`, chỉ một mùa (`dry` hoặc `wet`), `data_status=synthetic`.
- `mc_pair_risk.json`: risk PRE với n = 1000 và seed của kịch bản.

Gọi offline:

```text
solve_mode(payload, external_checks=pre["external_checks"], icd_loading_checks=pre["icd_loading_checks"],
           mode="cheapest"|"balanced"|"green", allow_synthetic=True,
           epsilon_kgco2e=pre["solver_mode_parameters"]["epsilon_kgco2e"],   # balanced
           delta_vnd=pre["solver_mode_parameters"]["delta_vnd"])             # green
```

## 2. Đã chạy thật với TV1 main `12932aaa2c3f` (bản trích `git archive`, chỉ đọc)

| Bước | Kết quả |
|---|---|
| `validate_payload(allow_synthetic=True)` | 30/30 PASS |
| `validate_time_model(allow_synthetic=True)` | 30/30 PASS |
| `estimate_pair_risk` so với `pairs[].p_bps` | 30/30 khớp tuyệt đối (2.013 cặp) |
| `prepare_problem` | 19 PASS · 11 `conservative gross precheck failed` |
| `solve_mode` × 3 mode trên 19 kịch bản | 57/57 OPTIMAL, 0 vi phạm, ≤ 0,31 s |

Chi tiết từng dòng ở `solver_results.csv`; objective/summary ở `tv1_compat.json`.

## 3. Cần TV1 quyết định (không tự sửa)

1. **Admission tải trọng thận trọng chặn mọi tuần nhu cầu cao.**
   - `prepare_problem` cộng gross của *mọi lô hợp lệ* với một chuyến, rồi so với ngân sách của chuyến đó.
   - Vì mọi lô phải sẵn sàng trước chuyến đầu (xem mục 4), J1 luôn nhận tổng gần như toàn tuần.
   - Kết quả là 10/10 kịch bản HIGH và HYB_MEDIUM_DRY_R4 bị từ chối, dù phương án ROAD luôn khả thi.
   - Đề xuất cho TV1 cân nhắc: kiểm tra trọng lượng theo *tải được xếp* trong MILP (ràng buộc R2 theo kg), thay cho kiểm tra trước tối ưu. TV2 không đổi dữ liệu để ép qua.
2. **Ràng buộc ICD PASS cho mọi cặp.** Mọi `icd_loading_checks` phải PASS, kể cả cặp không hợp lệ, nên mọi lô phải được ICD nhận trước cut-off của chuyến *sớm nhất*. Gói này buộc phải dồn `ready_at` vào thứ Hai 00:00–20:00Z. Nếu cho phép trạng thái khác PASS cho từng cặp, TV2 có thể sinh lô sẵn sàng giữa tuần.
3. **ε và Δ.** ε = floor(0,85 × E toàn ROAD) không ràng buộc trong 19 kịch bản, nên balanced = cheapest. Cần TV1 chốt chính sách ε/Δ.
4. **HTTP v2 chỉ nhận BASE đã ghim** (`http_v2.py` SCENARIO/DECISION). Kịch bản hybrid chỉ chạy được offline. Registry time-model được duyệt (`APPROVED_TIME_MODEL_SHA256`) vẫn rỗng. TV2 không thêm hash.

## 4. Giới hạn dữ liệu TV1 cần biết

- `barge_departure_delay_h` là ASSUMED trong gói hybrid. DATA-19 T03 vẫn MISSING.
- Mùa: map sang dry/wet là PENDING TV5. Hệ số mùa (sức chở 0,75 mùa dry; transit 1,15 mùa wet) là ASSUMED.
- Phí thuê `fixed_vnd` của C1 là placeholder (giá thuê nguyên chuyến MISSING). Charter không mở trong mọi lời giải.
- Hệ số CO₂e là DATA-20A Mode A, tính sẵn theo lô. Quãng sà lan 115 km và lớp tàu 110 m là ASSUMED.
- Tuyến đường bộ UNVERIFIED/RESTRICTED/BLOCKED; tính hợp pháp cho xe container NOT_DEMONSTRATED.

## 5. Kiểm tra lại

```
python build_hybrid.py --check
BARGELINK_TV1_SRC=<TV1 src> python -m pytest test_hybrid_scenarios.py
python run_tv1_compat.py --tv1-src <TV1 src> --tv1-ref <commit>
```
