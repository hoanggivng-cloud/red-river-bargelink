#!/usr/bin/env python3
"""Kiểm tra nhất quán giữa trích dẫn trong *.tex, references/refs.bib và sources/registry.csv.

ERROR (thoát mã 1):
  - key được cite nhưng không có trong refs.bib
  - mục bib không có dòng trong registry.csv (hoặc có nhiều hơn một dòng)
  - mục có nhãn da-xac-minh nhưng registry thiếu url_or_doi/accessed_at/nguoi_xac_minh/ngay_xac_minh
  - mục bib thiếu nhãn nguồn (so-cap|thu-cap) hoặc nhãn xác minh (da-xac-minh|chua-xac-minh)
WARN:
  - registry có key mà refs.bib không có
  - key được cite nhưng còn chua-xac-minh
  - mục bib còn chữ TODO

Chỉ dùng thư viện chuẩn. Chạy: python3 report/scripts/check_sources.py
"""

from __future__ import annotations

import csv
import re
import sys
from pathlib import Path

REPORT_DIR = Path(__file__).resolve().parent.parent
BIB_PATH = REPORT_DIR / "references" / "refs.bib"
REGISTRY_PATH = REPORT_DIR / "sources" / "registry.csv"
EXCLUDED_DIRS = {"build"}

REQUIRED_VERIFIED_FIELDS = ("url_or_doi", "accessed_at", "nguoi_xac_minh", "ngay_xac_minh")
SOURCE_TAGS = {"so-cap", "thu-cap"}
VERIFY_TAGS = {"da-xac-minh", "chua-xac-minh"}

# Lệnh trích dẫn của biblatex/natbib: \cite, \parencite, \textcite, \autocite, \citeauthor,
# \Textcite, \parencites, \nocite... (tên lệnh chứa "cite").
CITE_CMD = re.compile(r"\\([A-Za-z]*cite[A-Za-z]*)\*?")


def strip_comments(text: str) -> str:
    """Bỏ phần chú thích % (không tính \\%)."""
    return "\n".join(re.sub(r"(?<!\\)%.*", "", line) for line in text.splitlines())


def read_group(text: str, pos: int, open_ch: str, close_ch: str) -> tuple[str, int] | None:
    """Đọc một nhóm cân bằng bắt đầu tại text[pos] == open_ch. Trả về (nội dung, vị trí sau nhóm)."""
    if pos >= len(text) or text[pos] != open_ch:
        return None
    depth = 0
    for i in range(pos, len(text)):
        if text[i] == open_ch:
            depth += 1
        elif text[i] == close_ch:
            depth -= 1
            if depth == 0:
                return text[pos + 1 : i], i + 1
    return None


def skip_ws(text: str, pos: int) -> int:
    while pos < len(text) and text[pos] in " \t\r\n":
        pos += 1
    return pos


def extract_cites(text: str) -> list[str]:
    """Lấy mọi key trong lệnh cite; hỗ trợ dấu *, [tuỳ chọn], (multicite) và nhiều nhóm {}."""
    keys: list[str] = []
    text = strip_comments(text)
    for match in CITE_CMD.finditer(text):
        pos = match.end()
        while True:
            pos = skip_ws(text, pos)
            group = None
            if pos < len(text) and text[pos] in "[(":
                close = "]" if text[pos] == "[" else ")"
                group = read_group(text, pos, text[pos], close)
                if group is None:
                    break
                pos = group[1]
                continue
            group = read_group(text, pos, "{", "}")
            if group is None:
                break
            for key in group[0].split(","):
                key = key.strip()
                if key and key != "*":
                    keys.append(key)
            pos = group[1]
    return keys


def parse_bib(text: str) -> dict[str, dict[str, str]]:
    """Trả về {key: {field: value, '_raw': nội dung thô}} cho các mục bib (bỏ @comment/@string/@preamble)."""
    entries: dict[str, dict[str, str]] = {}
    for match in re.finditer(r"@(\w+)\s*\{", text):
        etype = match.group(1).lower()
        if etype in {"comment", "string", "preamble"}:
            continue
        group = read_group(text, match.end() - 1, "{", "}")
        if group is None:
            continue
        body = group[0]
        key, _, rest = body.partition(",")
        fields: dict[str, str] = {"_raw": body, "_type": etype}
        pos = 0
        field_re = re.compile(r"\s*([A-Za-z_\-]+)\s*=\s*")
        while pos < len(rest):
            fm = field_re.match(rest, pos)
            if not fm:
                pos += 1
                continue
            name = fm.group(1).lower()
            pos = fm.end()
            if pos < len(rest) and rest[pos] == "{":
                g = read_group(rest, pos, "{", "}")
                if g is None:
                    break
                value, pos = g
            elif pos < len(rest) and rest[pos] == '"':
                end = rest.find('"', pos + 1)
                value, pos = rest[pos + 1 : end], end + 1
            else:
                end = rest.find(",", pos)
                end = len(rest) if end == -1 else end
                value, pos = rest[pos:end].strip(), end
            fields[name] = value.strip()
        entries[key.strip()] = fields
    return entries


def main() -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")

    errors: list[str] = []
    warnings: list[str] = []

    # 1. Trích dẫn trong *.tex
    cited: dict[str, list[str]] = {}
    for tex in sorted(REPORT_DIR.rglob("*.tex")):
        if EXCLUDED_DIRS.intersection(tex.relative_to(REPORT_DIR).parts):
            continue
        rel = tex.relative_to(REPORT_DIR).as_posix()
        for key in extract_cites(tex.read_text(encoding="utf-8")):
            cited.setdefault(key, [])
            if rel not in cited[key]:
                cited[key].append(rel)

    # 2. refs.bib
    if not BIB_PATH.exists():
        print(f"ERROR: không tìm thấy {BIB_PATH}")
        return 1
    bib = parse_bib(BIB_PATH.read_text(encoding="utf-8"))

    # 3. registry.csv
    if not REGISTRY_PATH.exists():
        print(f"ERROR: không tìm thấy {REGISTRY_PATH}")
        return 1
    registry: dict[str, list[dict[str, str]]] = {}
    with REGISTRY_PATH.open(encoding="utf-8", newline="") as fh:
        for row in csv.DictReader(fh):
            key = (row.get("key") or "").strip()
            if key:
                registry.setdefault(key, []).append(row)

    # Kiểm tra
    for key, files in sorted(cited.items()):
        if key not in bib:
            errors.append(f"key '{key}' được cite ({', '.join(files)}) nhưng không có trong refs.bib")

    for key, fields in sorted(bib.items()):
        tags = {t.strip() for t in fields.get("keywords", "").split(",") if t.strip()}
        rows = registry.get(key, [])
        if not rows:
            errors.append(f"mục bib '{key}' không có dòng trong registry.csv")
        elif len(rows) > 1:
            errors.append(f"mục bib '{key}' có {len(rows)} dòng trong registry.csv (cần đúng 1)")
        if not tags & SOURCE_TAGS:
            errors.append(f"mục bib '{key}' thiếu nhãn so-cap/thu-cap trong keywords")
        if len(tags & VERIFY_TAGS) != 1:
            errors.append(f"mục bib '{key}' cần đúng một nhãn da-xac-minh/chua-xac-minh trong keywords")
        if "da-xac-minh" in tags and rows:
            missing = [f for f in REQUIRED_VERIFIED_FIELDS if not (rows[0].get(f) or "").strip()]
            if missing:
                errors.append(f"mục '{key}' có nhãn da-xac-minh nhưng registry thiếu: {', '.join(missing)}")
        if "chua-xac-minh" in tags and key in cited:
            warnings.append(f"key '{key}' được cite nhưng còn chua-xac-minh")
        if "TODO" in fields.get("_raw", ""):
            warnings.append(f"mục bib '{key}' còn chữ TODO")

    for key in sorted(set(registry) - set(bib)):
        warnings.append(f"registry.csv có key '{key}' nhưng refs.bib không có")

    for msg in errors:
        print(f"ERROR: {msg}")
    for msg in warnings:
        print(f"WARN: {msg}")
    print(
        f"Tổng kết: {len(errors)} ERROR, {len(warnings)} WARN | "
        f"{len(cited)} key được cite, {len(bib)} mục bib, {len(registry)} dòng registry"
    )
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
