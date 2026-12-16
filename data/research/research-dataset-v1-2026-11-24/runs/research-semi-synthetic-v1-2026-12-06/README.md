# RESEARCH_SEMI_SYNTHETIC_V1 (ứng viên, chờ nghiệm thu)

- **Dataset ID:** RESEARCH_SEMI_SYNTHETIC_V1, version 1.0.0-candidate, scenario_id `RESEARCH_SEMI_SYNTHETIC_V1_20261206`.
- **Trạng thái:** CANDIDATE_PENDING_APPROVAL. Chưa được Backend kích hoạt. Không phải dữ liệu vận hành thực tế.
- **File đầu vào chính duy nhất:** `f5_input.json` (contract `f5-offline.1`, `data_status = synthetic`).
- **SHA-256:** xem `f5_input.sha256` (băm byte file) và `dataset_metadata.json` (thêm băm JCS RFC 8785 dùng cho `input_sha256` của HTTP envelope).

## Bản chất của bộ dữ liệu

Mọi giá trị số và boolean được kế thừa nguyên vẹn từ F5 BASE synthetic đã khóa
(`runs/base-control-approved-v1-2026-11-24`, SHA-256 `0afcf30a...`). Chỉ 3 trường chuỗi khác BASE:
`scenario_id`, `generation_method`, `model.reason`. Dữ liệu nghiên cứu TV2 (DATA-02 đến DATA-06) được
gắn vào dưới dạng provenance theo từng trường và từng thành phần chi phí; chưa có bằng chứng đủ để
thay bất kỳ giá trị nào. Vì vậy bộ này **không cải thiện độ chính xác dữ liệu vận hành**; nó làm rõ
nguồn gốc, điều kiện áp dụng và các giả định.

## File

| File | Nội dung |
|---|---|
| `f5_input.json` | Đầu vào F5 chính thức duy nhất |
| `f5_input.sha256` | SHA-256 byte file |
| `dataset_metadata.json` | ID, version, scenario, schema, phân loại, seed, hash, kế thừa, giới hạn |
| `source_manifest.csv` | Nguồn dùng/tham chiếu (URL, ngày truy cập, hash ghi nhận và hash kiểm lại) |
| `provenance_mapping.csv` | 53 trường F5: Origin (ID_META, F, D, E, MIXED_D_B), trạng thái repo, độ nhạy |
| `provenance_components.csv` | Provenance theo thành phần chi phí (cấp thành phần, không chỉ cấp tổng) |
| `assumptions.csv` | Các giả định của nghiên cứu |
| `sensitivity_plan.csv` | Kế hoạch độ nhạy (chưa tạo, chưa chạy) |
| `validation.json` | Kết quả kiểm tra |
| `build_research_v1.py` | Script dựng và kiểm tra lại |

## Tái lập

Từ thư mục gốc repo:

```
services/optimizer/.venv/Scripts/python.exe -X utf8 data/research/research-dataset-v1-2026-11-24/runs/research-semi-synthetic-v1-2026-12-06/build_research_v1.py --check
```

Bỏ `--check` để ghi lại file. Script đọc BASE, kiểm SHA của BASE, đổi 3 chuỗi, kiểm `F5Input`,
kiểm số liệu bằng BASE, kiểm tổng thành phần chi phí, đối chiếu 53 trường và ghi các file trên.
Không gọi MILP, solver hay Backend.

## Giới hạn đã biết

- Pipeline TV2 `research_dataset.artifacts` hiện không chạy lại được trên checkout này (Snapshot bản phục hồi
  báo lệch `acquisition.json`; kiểm tra export BASE báo lệch file bảo vệ `.github/workflows/ci.yml`).
  Không sửa validator; bộ này dựng bằng kế thừa metadata và kiểm bằng `F5Input` cùng các kiểm tra của script.
- 4 file bằng chứng tham chiếu (TTL, TTL2, ANT, HL) có hash hiện tại khác hash ghi trong gói road-price;
  các nguồn này chỉ là tham chiếu, không dùng để thay giá trị nào.
- Không dùng sức chở danh định (72/96 TEU), sức chứa bến (128 TEU), lịch quảng bá (2 chuyến/tuần) hay hệ số
  GLEC thứ cấp làm giá trị thực.
