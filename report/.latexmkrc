$pdf_mode = 5;
$bibtex_use = 2;
$out_dir = 'build';
@default_files = ('main.tex');
# Bản từng chương (build/main-ch1.pdf, main-ch2.pdf) được cắt từ main.pdf sau mỗi lần dựng thành công,
# nên số trang, số mục và số trích dẫn luôn trùng với bản đầy đủ.
$success_cmd = 'python scripts/split_chapters.py';
