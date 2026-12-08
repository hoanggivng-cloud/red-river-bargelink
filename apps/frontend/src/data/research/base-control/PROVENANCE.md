# Provenance — Bộ dữ liệu nghiên cứu BASE CONTROL (TV1)

- **Nguồn trích xuất:** `e:\Download\red-river-bargelink-main (2).zip` (chỉ đọc đối chiếu, không ghi đè workspace chính).
- **Mục đích tại Frontend:** Chỉ hiển thị bộ kết quả MILP đã lưu từ TV1 trên dữ liệu `synthetic` (`TV1_BASE_CONTROL_APPROVED_20261124`) trong chế độ xem nghiên cứu của F5/F6; không gắn lên 6 lô hàng Mock F2 và không gửi ID bộ nghiên cứu sang Backend Read API.
- **Trạng thái dữ liệu nguồn:** `data_status = synthetic`, `research_approved = true`, `logistics_ready = false` (`APPROVED_RESEARCH_ONLY`).

## Danh sách file sao chép nguyên trạng (byte-identical) & SHA-256

| Tên file trong `apps/frontend/src/data/research/base-control/` | Đường dẫn gốc trong `red-river-bargelink-main (2).zip` | Dung lượng (bytes) | SHA-256 |
|---|---|---|---|
| `base-control-http-v1.json` | `services/optimizer/evidence/base-control-http-v1.json` | 5,255 | `32d2326a47f27f141581ea9c31c79516913ac5779015149b5b547f6d6b171f00` |
| `base-control-milp-v1.json` | `services/optimizer/evidence/base-control-milp-v1.json` | 5,869 | `1a9a54a1385e6964df2bb718cec0fc129b49e7f63cf7c60337fc77aec769d218` |
| `f5_input.json` | `data/research/research-dataset-v1-2026-11-24/runs/base-control-approved-v1-2026-11-24/f5_input.json` | 34,290 | `0afcf30a84cb44aabe048ed3e40180d52b29c654d2640e6e280c0433c364a524` |
| `manifest.json` | `data/research/research-dataset-v1-2026-11-24/runs/base-control-approved-v1-2026-11-24/manifest.json` | 4,895 | `fc3e23a7981204816446db86a5fdba9edbfab9cc157a3c24616e2ccaa5a8f15a` |
| `decision.json` | `data/research/research-dataset-v1-2026-11-24/runs/base-control-approved-v1-2026-11-24/decision.json` | 2,315 | `7221544550dd844214fb1ac2116d47e487648a336eacbafc32c18b950be44721` |
| `validation.json` | `data/research/research-dataset-v1-2026-11-24/runs/base-control-approved-v1-2026-11-24/validation.json` | 17,184 | `04cb860cc43e970ac663de1a8cb6edb13f45493724430e8cb9e9687d82ace98b` |
