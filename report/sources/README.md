# Quy ước nguồn tài liệu tham khảo

Thư mục này quản lý nguồn của các mục trong `references/refs.bib`. Mục tiêu: mọi trích dẫn và mọi con số trong báo cáo đều truy được về một nguồn đã kiểm tra.

## 1. Nhãn trong `refs.bib`

Mỗi mục bib phải có trường `keywords` gồm đúng hai loại nhãn:

| Nhóm | Nhãn | Ý nghĩa |
|---|---|---|
| Loại nguồn | `so-cap` | Nguồn gốc: bài báo khoa học, tiêu chuẩn, văn bản pháp luật, báo cáo chính thức |
| | `thu-cap` | Nguồn trích lại: blog doanh nghiệp, bài tổng hợp, trang tin nhắc lại số liệu của nguồn khác |
| Trạng thái | `chua-xac-minh` | Chưa có người đối chiếu với bản gốc |
| | `da-xac-minh` | Đã đối chiếu, registry có đủ thông tin (xem mục 3) |

Ví dụ: `keywords = {so-cap, chua-xac-minh}`.

## 2. `registry.csv`

Mỗi key trong `refs.bib` có **đúng một** dòng. Các cột:

| Cột | Nội dung |
|---|---|
| `key` | Key bib, trùng với `refs.bib` |
| `loai` | `so-cap` hoặc `thu-cap` |
| `nguon_goc` | Tạp chí, tổ chức ban hành hoặc tờ báo |
| `url_or_doi` | DOI (ưu tiên) hoặc URL |
| `accessed_at` | Ngày truy cập, dạng `YYYY-MM-DD` |
| `evidence_path` | Đường dẫn tới file bằng chứng trên Google Drive của nhóm |
| `sha256` | Mã băm SHA-256 của file bằng chứng |
| `nguoi_xac_minh` | Thành viên đã đối chiếu (ghi mã TV, ví dụ `TV4`) |
| `ngay_xac_minh` | Ngày đối chiếu, dạng `YYYY-MM-DD` |
| `ghi_chu` | Việc còn phải làm, con số lấy từ nguồn, mâu thuẫn với nguồn khác, giới hạn bản quyền |
| `kieu` | Loại tài liệu: `bai-bao`, `bao-cao`, `van-ban`, `bao-chi`, `bao-chi-co-quan`, `tieu-chuan`, `huong-dan` |

Registry có thể chứa nguồn **chưa có trong `refs.bib`** (nguồn dự trữ để đối chiếu). Script chỉ báo WARN cho các dòng này. Khi đưa một nguồn vào văn bản, tạo mục bib bằng metadata đọc từ bản gốc, không suy từ URL.

Quy ước trong `ghi_chu`: `[>3 năm]` = nguồn cũ hơn 3 năm, khi dùng phải ghi năm; `MÂU THUẪN`/`LỆCH` = số liệu không khớp với nguồn khác, phải giải thích trước khi dùng.

Mở và lưu file bằng UTF-8 (không dùng Excel lưu lại dạng ANSI).

## 3. File bằng chứng

- File PDF/HTML bằng chứng **không commit** vào repo. Lưu trên Google Drive của nhóm.
- Ghi đường dẫn vào `evidence_path` và mã băm vào `sha256`. Lấy mã băm bằng:
  - PowerShell: `Get-FileHash <file> -Algorithm SHA256`
  - Bash: `sha256sum <file>`
- Tài liệu có bản quyền (ví dụ ISO 14083) không lưu bản PDF; chỉ ghi số hiệu, phiên bản, trang và câu trích.

## 4. Đổi sang `da-xac-minh`

Chỉ đổi nhãn trong `refs.bib` từ `chua-xac-minh` sang `da-xac-minh` khi registry đã điền đủ cả bốn cột:
`url_or_doi`, `accessed_at`, `nguoi_xac_minh`, `ngay_xac_minh`.

Sau khi sửa, chạy kiểm tra:

```bash
python3 report/scripts/check_sources.py
```

- **ERROR** (thoát mã 1): key được cite nhưng không có trong bib; mục bib không có (hoặc có nhiều hơn một) dòng registry; mục `da-xac-minh` thiếu cột bắt buộc; mục bib thiếu nhãn.
- **WARN**: registry có key mà bib không có; key được cite nhưng còn `chua-xac-minh`; mục bib còn chữ `TODO`.

Báo cáo chỉ được nộp khi 0 ERROR và không còn WARN `chua-xac-minh` cho key được cite.
