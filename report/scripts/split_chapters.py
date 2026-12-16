"""Cắt bản từng chương từ bản đầy đủ build/main.pdf.

main-ch1.pdf, main-ch2.pdf, ... = các trang của chương đó + các trang "Tài liệu tham khảo",
lấy nguyên từ main.pdf. Nhờ vậy số trang, số mục, số hình/bảng và số trích dẫn [n]
trong bản từng chương luôn trùng với bản đầy đủ.

Chạy tự động sau mỗi lần latexmk dựng xong main.tex (xem .latexmkrc), hoặc thủ công:
    cd report && python scripts/split_chapters.py
Cần thư viện PyMuPDF: pip install pymupdf
"""
import re
import sys
from pathlib import Path

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")  # console Windows cp1252

BUILD = Path(__file__).resolve().parent.parent / "build"
SRC = BUILD / "main.pdf"

try:
    import pymupdf
except ImportError:
    sys.exit("split_chapters: thiếu PyMuPDF (pip install pymupdf) – chưa tạo bản từng chương.")


def main() -> None:
    doc = pymupdf.open(SRC)
    chapters: list[tuple[int, int]] = []  # (số chương, trang bắt đầu tính từ 0)
    bib_start = None
    for i, page in enumerate(doc):
        head = page.get_text().lstrip()[:40]
        m = re.match(r"CHƯƠNG\s+(\d+)\s", head)
        if m:
            chapters.append((int(m.group(1)), i))
        elif head.startswith("TÀI LIỆU THAM KHẢO") and bib_start is None:
            bib_start = i
    if not chapters or bib_start is None:
        sys.exit("split_chapters: không tìm thấy đầu chương hoặc trang Tài liệu tham khảo trong main.pdf.")

    bounds = [p for _, p in chapters[1:]] + [bib_start]
    for (num, start), end in zip(chapters, bounds):
        out = pymupdf.open()
        out.insert_pdf(doc, from_page=start, to_page=end - 1)
        out.insert_pdf(doc, from_page=bib_start, to_page=len(doc) - 1)
        target = BUILD / f"main-ch{num}.pdf"
        out.save(target, garbage=3, deflate=True)
        print(f"split_chapters: {target.name} = trang {start + 1}–{end} + tài liệu tham khảo "
              f"({out.page_count} trang)")


if __name__ == "__main__":
    main()
