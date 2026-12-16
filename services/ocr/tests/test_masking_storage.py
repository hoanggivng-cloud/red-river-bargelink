"""Only masked pages are stored; the original upload never is."""

import hashlib
import io

import pdfplumber
import pytest
from fastapi.testclient import TestClient
from fpdf import FPDF
from PIL import Image

from bargelink_ocr.app import app
from bargelink_ocr.engine import PageOcr, Row, set_engine
from bargelink_ocr.masking import mask, sensitive_boxes
from bargelink_ocr.pipeline import MASK_DPI, process
from tools.synth_eir.generator import BANNER

PLATE = "99Z-000.00"  # deliberately fake


@pytest.fixture
def storage(tmp_path, monkeypatch):
    folder = tmp_path / "storage"
    monkeypatch.setenv("BARGELINK_OCR_STORAGE_DIR", str(folder))
    return folder


def make_pdf(with_sensitive_line=True) -> bytes:
    lines = [
        BANNER,
        "Noi phat / Issuer: ICD001 - ICD QUE VO (MAU)",
        "So container / Container No: CSQU3054383",
    ]
    if with_sensitive_line:
        lines.append(f"Bien so / Plate: {PLATE}")
    pdf = FPDF(unit="mm", format=(148, 210))
    pdf.add_page()
    pdf.set_font("Helvetica", size=12)
    for i, line in enumerate(lines):
        pdf.set_xy(10, 20 + 12 * i)
        pdf.cell(0, 8, line)
    return bytes(pdf.output())


def plate_pixels(data: bytes, image: Image.Image) -> list[int]:
    """Grey levels inside the box where the plate text sits on the page."""
    with pdfplumber.open(io.BytesIO(data)) as doc:
        word = next(w for w in doc.pages[0].extract_words() if w["text"] == PLATE)
    s = MASK_DPI / 72
    box = (word["x0"] * s, word["top"] * s, word["x1"] * s, word["bottom"] * s)
    region = image.convert("L").crop(tuple(int(v) for v in box))
    return list(region.tobytes())


def test_stored_page_has_the_plate_blacked_out(storage):
    data = make_pdf()
    record = process(data, "m-1").records[0]
    files = list(storage.iterdir())
    assert [f.name for f in files] == [record.masked_image]
    pixels = plate_pixels(data, Image.open(files[0]))
    assert pixels and max(pixels) == 0  # every pixel of the plate is black


def test_unmasked_rendering_would_have_shown_the_plate():
    """Guard: the region we check really contains visible text before masking."""
    data = make_pdf()
    with pdfplumber.open(io.BytesIO(data)) as doc:
        original = doc.pages[0].to_image(resolution=MASK_DPI).original
    pixels = plate_pixels(data, original)
    assert min(pixels) < 80 and max(pixels) > 200


def test_original_upload_is_not_in_storage(storage):
    data = make_pdf()
    process(data, "m-2")
    digest = hashlib.sha256(data).hexdigest()
    for f in storage.rglob("*"):
        assert f.suffix == ".png"
        assert hashlib.sha256(f.read_bytes()).hexdigest() != digest
        assert PLATE.encode() not in f.read_bytes()


def test_nothing_is_stored_when_no_sensitive_line_is_found(storage):
    record = process(make_pdf(with_sensitive_line=False), "m-3").records[0]
    assert record.masked_image is None
    assert not storage.exists() or not list(storage.iterdir())


def test_storage_is_off_by_default(tmp_path, monkeypatch):
    monkeypatch.delenv("BARGELINK_OCR_STORAGE_DIR", raising=False)
    monkeypatch.chdir(tmp_path)
    assert process(make_pdf(), "m-4").records[0].masked_image is None
    assert list(tmp_path.iterdir()) == []


def test_ocr_pages_are_masked_with_the_engine_line_boxes(storage):
    page = Image.new("RGB", (400, 200), "white")

    class Engine:
        name, version = "fake", "0"

        def read_page(self, image, hints=None):
            assert hints.read_all  # every line is needed to find what to mask
            rows = (
                Row("So container: CSQU3054383", 0.9, (20, 20, 300, 50)),
                Row("Ten PT/bien so / Name-Plate: SYN-0001", 0.9, (20, 100, 300, 130)),
            )
            return PageOcr("\n".join(r.text for r in rows), 0.9, rows=rows, image=page)

    set_engine(Engine())
    try:
        buf = io.BytesIO()
        page.save(buf, format="PNG")
        r = TestClient(app).post(
            "/v1/extract",
            files={"file": ("a.png", buf.getvalue())},
            data={"file_id": "m-5"},
        )
    finally:
        set_engine(None)
    name = r.json()["records"][0]["masked_image"]
    stored = Image.open(storage / name).convert("L")
    assert stored.getpixel((200, 115)) == 0  # plate line masked
    assert stored.getpixel((200, 35)) == 255  # container line untouched


@pytest.mark.parametrize(
    "text",
    [
        "Bien so: 12345",
        "Tai xe: ten",
        "Khach hang: x",
        "Phuong tien / Vehicle: XE TAI",
        f"ghi chu {PLATE} vao cong",
        "SYN-0007",
    ],
)
def test_sensitive_lines_are_recognised(text):
    assert sensitive_boxes([(text, (0, 0, 1, 1))]) == [(0, 0, 1, 1)]


def test_mask_extends_to_the_right_edge():
    out = mask(Image.new("RGB", (100, 50), "white"), [(10, 20, 30, 30)])
    assert out.getpixel((99, 25)) == (0, 0, 0)
    assert out.getpixel((50, 2)) == (255, 255, 255)
