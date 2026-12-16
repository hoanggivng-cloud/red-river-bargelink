# HANDOFF TV5: hybrid-scenarios-v1-2026-12-11

Người nhận: TV5 (backend). Đây là tài liệu mapping. **Không** có thay đổi mã TV5, không migration, không import, không kích hoạt dữ liệu, không thay đổi API.

Đã đọc trên main `12932aaa2c3f`:

- `apps/backend/prisma/schema.prisma`: DiemNut, Tuyen, BieuPhi, ChuyenSaLan, LoHang, KeHoach, PhanBo, Tv2SourceInventory, Tv2ResearchRoute;
- `research-optimizer.service.ts`;
- `integrations/f5-v2-optimizer.client.ts`;
- `plans.controller.ts`.

## 1. Mapping

Chi tiết từng trường ở `backend_mapping.csv` (trạng thái: MAPPABLE · MAPPABLE_WITH_LOSS · NO_TARGET_FIELD · NOT_STORED_BY_DESIGN).

| Dữ liệu hybrid | Model | Ghi chú |
|---|---|---|
| Lô (`scenario.json` → `shipments`) | LoHang | Ánh xạ được: mã, điểm đi/đến, số 20/40ft, readyAt, cutoffAt. **Thiếu** trọng lượng và penalty. |
| Chuyến (`barge_schedules`) | ChuyenSaLan | Ánh xạ được: code, departsAt, arrivesAt, capacityTeu, season, fullCharter. **Thiếu** ngân sách kg, chi phí, phân phối trễ. |
| Phí/cước | BieuPhi | Không có cột cỡ container nên phải mã hóa 20/40 trong `code`. FX và phí thuê là ASSUMED. |
| Payload F5 + prechecks | KeHoach.inputSnapshot (+ sha256), randomSeed | Toàn bộ trường không có cột riêng chỉ lưu được tại đây. |
| Kết quả phân bổ | PhanBo | `missProbability` = p_bps/10000, chỉ cho cặp được xếp. |
| Gói | Tv2SourceInventory | Một dòng: datasetKey `hybrid-scenarios-v1-2026-12-11`, manifest sha256, recordCount 30. |

Nhãn `DataLabel` chỉ có real/estimated/synthetic. Mọi giá trị hybrid map về **synthetic**. Nhãn chi tiết (SOURCE_BASED/DERIVED/…) cần lưu ở JSON provenance; không nâng thành `estimated` hoặc `real`.

## 2. Blocker (ghi nhận, không tự xử lý)

1. **Không có `POST /plans`.** `plans.controller.ts` trên main chỉ có GET. F5 HTTP v2 qua backend **chưa hoàn chỉnh** cho dữ liệu ngoài BASE.
2. **API research optimizer chỉ giải BASE đã ghim.** `RUN_RELATIVE`, `EXPECTED_MANIFEST_SHA256`, `APPROVED_SCENARIO` trỏ vào `base-control-approved-v1-2026-11-24`. Client F5 v2 dùng `F5_V2_BASE_INPUT_SHA256`, và `http_v2.py` của TV1 cũng chỉ nhận BASE. Kịch bản hybrid không đi qua backend được nếu TV5 và TV1 chưa cùng quyết định cho phép.
3. **Thiếu cột cho prechecks TV1.** Gồm: `LoHang.grossKg`, `ChuyenSaLan.capacityWeightKg`, phí và trễ theo chuyến. Nếu không thêm cột, các giá trị này phải nằm trong `inputSnapshot`. Đây là quyết định schema của TV5; TV2 không tạo migration.
4. **Mùa:** cần TV5 duyệt map dry/wet ↔ S2_DRY_OPERATING / S1_FLOOD_OPERATING (DATA-19 PENDING_APPROVAL).
5. **Node:** cần TV5 chọn điểm đến của LoHang là PORT001 hay PORT001_GATE. ChuyenSaLan cần Tuyen waterway ICD001_BERTH → PORT001_BERTH, với `distanceKm` để trống vì 115 km chỉ là ASSUMED.

## 3. Nếu TV5 quyết định nạp (việc của TV5)

- **Thứ tự nạp:** Tv2SourceInventory → DiemNut (đã có) → Tuyen → BieuPhi → ChuyenSaLan → LoHang → KeHoach (inputSnapshot = `f5_input.json` + `tv1_prechecks.json` + `time_model.mc.json`).
- **Kiểm tra trước khi nạp:** `python build_hybrid.py --check` (exit 0), so `manifest.json`.
- Mọi bản ghi đều phải giữ `logistics_ready=false`.
