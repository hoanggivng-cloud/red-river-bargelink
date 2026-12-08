"""Real PaddleOCR runs on generated SYNTHETIC pages (skipped without the [ocr] extra).

The expectations are the generator's ground truth, not the extraction output. The
safety property under test: a wrong container number is never silently accepted.
"""

import io
import random

import pytest
from PIL import Image, ImageFilter

pytest.importorskip("cv2", reason="OpenCV (extra [ocr]) not installed")
pytest.importorskip("paddleocr", reason="PaddleOCR (extra [ocr]) not installed")

from bargelink_ocr.engine import get_engine  # noqa: E402
from bargelink_ocr.pipeline import process  # noqa: E402
from tools.synth_eir import generator as g  # noqa: E402


@pytest.fixture(scope="module")
def sample():
    assert get_engine() is not None
    s = g.generate_sample(777, 1, source_kind="pdf_text")
    return s.ground_truth, list(s.lines)


def jpeg(img: Image.Image, quality: int = 75) -> bytes:
    buf = io.BytesIO()
    img.convert("RGB").save(buf, "JPEG", quality=quality)
    return buf.getvalue()


def page(lines: list[str], seed: int = 7) -> Image.Image:
    img = g._page_image(g.render_pdf_text(lines, 12), 130)
    return g.degrade(img, random.Random(seed))[0]


def record(data: bytes):
    return process(data, "scenario").records[0]


@pytest.mark.parametrize("degrees", [10, 15])
def test_strong_skew_is_still_read(sample, degrees):
    gt, lines = sample
    clean = g._page_image(g.render_pdf_text(lines, 12), 130)
    rotated = clean.rotate(
        degrees, resample=Image.Resampling.BICUBIC, expand=True, fillcolor=(235,) * 3
    )
    f = record(jpeg(rotated)).extracted_fields
    assert f.container_number == gt["container_number"]
    assert f.event_time_utc == gt["event_time_utc"]


@pytest.mark.parametrize("sigma", [1.5, 2.5, 3.5])
def test_blur_never_gives_a_silently_wrong_container(sample, sigma):
    gt, lines = sample
    clean = g._page_image(g.render_pdf_text(lines, 12), 130)
    rec = record(jpeg(clean.filter(ImageFilter.GaussianBlur(sigma))))
    got = rec.extracted_fields.container_number
    blocked = any(e.blocking for e in rec.validation_errors)
    assert got == gt["container_number"] or blocked or got is None


def test_vehicle_line_is_read_when_the_layout_has_an_extra_line(sample):
    gt, lines = sample
    shifted = lines[:2] + ["Ghi chu / Remark: -"] + lines[2:]
    f = record(jpeg(page(shifted))).extracted_fields
    assert f.vehicle_mode.value == gt["vehicle_mode"]


def test_extra_container_number_on_a_photo_is_flagged(sample):
    gt, lines = sample
    other = g.make_container_number(random.Random(99))
    i = next(i for i, ln in enumerate(lines) if ln.startswith("So container"))
    lines2 = lines[: i + 1] + [f"Booking ref / Seal: {other}"] + lines[i + 1 :]
    rec = record(jpeg(page(lines2)))
    assert rec.extracted_fields.container_number == gt["container_number"]
    assert "MULTIPLE_CONTAINER_NUMBERS" in rec.review_reasons
    assert rec.review_required is True
    assert rec.can_confirm is False


def test_unreadable_label_value_is_not_replaced_by_a_remark_number(sample):
    gt, lines = sample
    other = g.make_container_number(random.Random(99))
    i = next(i for i, ln in enumerate(lines) if ln.startswith("So container"))
    lines2 = (
        lines[:i]
        + ["So container / Container No: ??--??", f"Ghi chu / Remark: {other}"]
        + lines[i + 1 :]
    )
    rec = record(jpeg(page(lines2)))
    assert rec.extracted_fields.container_number is None
    assert any(e.blocking for e in rec.validation_errors)


def test_container_number_printed_below_its_label(sample):
    gt, lines = sample
    number = gt["container_number"]
    i = next(k for k, line in enumerate(lines) if number in line)
    split = [*lines[:i], lines[i].replace(number, "").rstrip(), number, *lines[i + 1 :]]
    rec = record(jpeg(page(split)))
    assert rec.extracted_fields.container_number == number
    assert "MULTIPLE_CONTAINER_NUMBERS" not in rec.review_reasons


def test_noisy_upside_down_scan_is_still_read():
    """Regression 08/12: a 180-degree noisy scan whose top lines were unreadable."""
    import json
    from pathlib import Path

    root = Path(__file__).resolve().parents[1] / "datasets"
    sample = root / "samples" / "SYN-20261114-0085.pdf"
    if not sample.exists():
        pytest.skip("datasets/samples not generated")
    gt = json.loads(
        (root / "ground_truth" / "SYN-20261114-0085.json").read_text("utf-8")
    )
    f = record(sample.read_bytes()).extracted_fields
    assert f.container_number == gt["container_number"]
    assert f.issuer_code == gt["issuer_code"]
