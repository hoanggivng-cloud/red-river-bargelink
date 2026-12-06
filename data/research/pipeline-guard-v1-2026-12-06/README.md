# pipeline-guard-v1-2026-12-06 (PROPOSED, not applied to main)

Tách kiểm tra bảo vệ của pipeline thành ba lớp, không sửa `export_base.py` (đã khóa hash trong manifest BASE) và không sửa `protected_inputs.json` lịch sử.

| Lớp | Nội dung | Mức |
|---|---|---|
| A | Manifest lịch sử TV1/sign-off + `provenance-recovery` `package_sha256` | Nghiêm ngặt. Riêng `acquisition.json` chấp nhận dựng lại LF→CRLF nếu hash khớp giá trị đã khóa. |
| B | `protected_data_v2.json`: 397 file `data/` | Nghiêm ngặt. Chỉ khác bản lịch sử ở các mục `supersedes` (byte gốc đã đối chiếu zip + inventory + manifest gói). |
| C | Các file ngoài `data/` trong `protected_inputs.json` | Chỉ báo drift, không FAIL. |

Chạy: `python guard.py` (báo cáo) hoặc `python guard.py --export-check` (chạy `export_base.py --check` với lớp A+B).
`build_manifest_v2.py --check` sinh lại `protected_data_v2.json` từ bản lịch sử; không cập nhật hash hàng loạt.

## Phụ thuộc
- `python guard.py` (báo cáo lớp A/B/C) chỉ cần Python chuẩn; không cần F5Input hay `.cache/worktrees`.
- `python guard.py --export-check` chạy `export_base.py`, mà `data/data_contract.py` import `F5Input` (pydantic) từ `.cache/worktrees/f5-offline/services/optimizer` — nằm ngoài Git (nhánh `feature/optimizer-f4`). Chưa được giải quyết; chờ quyết định của TV1.
- Tái dựng LF→CRLF chỉ áp dụng cho 4 file đồng nhất CRLF (acquisition.json và 3 file collection), và chỉ khi hash dựng lại khớp hash khóa.
- `protected_data_v2.json` còn 5 mục `supersedes` chờ khôi phục byte gốc (`restore_evidence.py --apply`) sau khi có bản sao ngoài máy.
