# Báo cáo đồ án – Red River BargeLink

Mã nguồn LaTeX của báo cáo đồ án Smart Logistics. Biên dịch bằng XeLaTeX + biber qua latexmk.

## 1. Cài đặt

1. Cài một bản phân phối TeX có `xelatex`, `biber` và `latexmk`:
   - **TeX Live** (khuyên dùng, bản đầy đủ có sẵn mọi gói, kể cả Perl cho latexmk): trình cài `install-tl-windows.exe` tại <https://tug.org/texlive/acquire-netinstall.html>.
   - **MiKTeX**: `winget install MiKTeX.MiKTeX` và `winget install StrawberryPerl.StrawberryPerl` (latexmk cần Perl); bật tự cài gói thiếu trong MiKTeX Console, rồi cài `biber`, `latexmk`.
2. Kiểm tra: `xelatex --version`, `biber --version`, `latexmk --version`.
3. Font: TeX Gyre Termes có sẵn trong TeX Live/MiKTeX. Muốn dùng Times New Roman, sửa `\setmainfont` trong `preamble.tex`.
4. VS Code: cài extension **LaTeX Workshop** (`James-Yu.latex-workshop`). Cấu hình build nằm trong `.vscode/settings.json` ở gốc repo (recipe `latexmk`, xuất ra `report/build/`, tự build khi lưu). Thư mục `.vscode/` đang bị `.gitignore` gốc bỏ qua, nên mỗi máy cần tự thêm cấu hình ở mục 6.

## 2. Biên dịch

```bash
cd report
latexmk            # dựng build/main.pdf, rồi tự cắt build/main-ch1.pdf, build/main-ch2.pdf từ main.pdf
python scripts/split_chapters.py  # cắt lại bản từng chương thủ công (cần: pip install pymupdf)
latexmk -c         # xoá file phụ, giữ PDF
python scripts/check_sources.py   # kiểm tra nguồn trích dẫn
```

Bản từng chương gồm các trang của chương đó cộng phần Tài liệu tham khảo, lấy nguyên từ `main.pdf`: số trang, số mục, số hình/bảng và số trích dẫn luôn trùng với bản đầy đủ. Chỉ sửa nội dung trong `chapters/`, không có file `.tex` riêng cho từng chương.

`main.tex` đang đặt `\draftfalse` (bản nộp). Đổi thành `\drafttrue` khi cần xem nháp: hiện `\todo`, tô màu `\chuaxacminh` và in thêm danh sách nguồn chưa xác minh.

Danh mục tài liệu tham khảo theo chuẩn IEEE (`biblatex-ieee`), giữ chữ thẳng và giữ nguyên chữ hoa/thường của tên tài liệu như trong `refs.bib`.

Lưu ý: trích dẫn nằm **bên trong** `\todo{...}` sẽ biến mất khi tắt nháp. Khi viết xong một mục, chuyển trích dẫn ra ngoài `\todo`.

## 3. Cấu trúc thư mục

| Đường dẫn | Nội dung |
|---|---|
| `main.tex` | File gốc: thứ tự trang, cờ nháp, nạp chương, in tài liệu tham khảo |
| `preamble.tex` | Gói, font, lề, định dạng tiêu đề, macro |
| `.latexmkrc` | Cấu hình latexmk (XeLaTeX, biber, thư mục `build/`, gọi `split_chapters.py` sau khi dựng) |
| `frontmatter/` | Trang bìa, tóm tắt, danh mục từ viết tắt |
| `chapters/` | Mỗi chương một file `0n-ten.tex` |
| `figures/` | Hình ảnh (gọi bằng tên file, không cần đường dẫn) |
| `references/refs.bib` | Cơ sở dữ liệu tài liệu tham khảo |
| `sources/registry.csv` | Sổ nguồn: DOI/URL, ngày truy cập, người xác minh (xem `sources/README.md`) |
| `scripts/check_sources.py` | Kiểm tra cite ↔ bib ↔ registry |
| `scripts/split_chapters.py` | Cắt bản từng chương từ `main.pdf` |
| `build/` | Kết quả biên dịch (không commit) |

## 4. Macro dự án

| Macro | Kết quả | Dùng khi |
|---|---|---|
| `\todo{...}` | Chữ đỏ `[TODO: ...]`, chỉ hiện khi bật nháp | Ghi chú việc cần viết |
| `\chuaxacminh{...}` | Nền cam khi nháp, chữ thường khi tắt nháp | Con số/nhận định chưa đối chiếu nguồn |
| `\gialap{...}` | Nội dung kèm chỉ số trên `(gl)` | Số liệu giả lập (`synthetic`) |
| `\COe{}` | CO₂e | Đơn vị phát thải trong văn bản |
| `\cR[l]` | $c^R_l$ | Cước xe tải mỗi container của lô l (ký hiệu của `docs/model/milp-spec.md`) |
| `\cT[i]` | $c^T_i$ | Chi phí xe tải của lô i (theo spec báo cáo; nhóm chốt dùng `\cR` hay `\cT`) |
| `\cB[i]` | $c^B_i$ | Chi phí sà lan của lô i |
| `\Cmiss[i]` | $C^{miss}_i$ | Chi phí khi lỡ cut-off của lô i (*) |
| `\Tswitch` | $T_{switch}$ | Thời gian chuyển phương thức (*) |
| `\qn` | $q_{95}$ | Phân vị 95% (*) |

Các macro ký hiệu dùng được cả trong và ngoài môi trường toán.
(*) Mô hình hiện tại không có các thành phần này (BA §10.2); chỉ dùng khi trình bày lý thuyết hoặc hướng mở rộng.

## 5. Thêm chương mới

1. Tạo `chapters/0n-ten-chuong.tex` (n là số thứ tự, tên không dấu, nối bằng gạch ngang), mở đầu bằng:
   ```latex
   \chapter{Tên chương}
   \label{ch:ten-chuong}
   ```
2. Thêm dòng `\include{chapters/0n-ten-chuong}` vào `main.tex`, sau chương liền trước và trước `\printbibliography`.
3. Cập nhật mục "Cấu trúc báo cáo" ở Chương 1.

Trích dẫn: `\textcite{key}` → Tác giả (năm); `\parencite{key}` → (Tác giả, năm). Mọi key mới phải có dòng trong `sources/registry.csv`.

## 6. Cấu hình LaTeX Workshop

Thêm vào `.vscode/settings.json` ở gốc repo:

```json
{
  "latex-workshop.latex.tools": [
    {
      "name": "latexmk",
      "command": "latexmk",
      "args": ["-synctex=1", "-interaction=nonstopmode", "-file-line-error", "-outdir=%OUTDIR%", "%DOC%"]
    }
  ],
  "latex-workshop.latex.recipes": [
    { "name": "latexmk", "tools": ["latexmk"] }
  ],
  "latex-workshop.latex.recipe.default": "latexmk",
  "latex-workshop.latex.outDir": "%DIR%/build",
  "latex-workshop.latex.autoBuild.run": "onSave"
}
```
