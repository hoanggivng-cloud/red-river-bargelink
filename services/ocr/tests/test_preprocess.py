import io

import pytest
from PIL import Image

pytest.importorskip("cv2", reason="OpenCV (extra [ocr]) not installed")

import numpy as np  # noqa: E402

from bargelink_ocr.preprocess import (  # noqa: E402
    crop_to_content,
    deskew,
    estimate_skew,
    preprocess,
)


def page_with_lines(angle: float = 0.0) -> Image.Image:
    """White page with black text-like bars, optionally rotated by ``angle``."""
    img = Image.new("RGB", (900, 1200), "white")
    px = img.load()
    for row in range(10):
        top = 150 + row * 80
        for y in range(top, top + 14):
            for x in range(120, 780):
                px[x, y] = (0, 0, 0)
    return img.rotate(angle, resample=Image.Resampling.BICUBIC, fillcolor=(255,) * 3)


@pytest.mark.parametrize("angle", [-3.0, -1.5, 1.5, 3.0])
def test_deskew_reduces_skew(angle):
    import cv2

    page = np.array(page_with_lines(angle))
    before = abs(estimate_skew(cv2.cvtColor(page, cv2.COLOR_RGB2GRAY)))
    fixed = deskew(page)
    after = abs(estimate_skew(cv2.cvtColor(fixed, cv2.COLOR_RGB2GRAY)))
    assert before >= 1.0
    assert after <= 0.5


def test_straight_page_is_untouched():
    page = np.array(page_with_lines(0.0))
    assert np.array_equal(deskew(page), page)


def test_blank_page_is_safe():
    blank = np.full((300, 200, 3), 255, dtype=np.uint8)
    assert estimate_skew(blank[:, :, 0]) == 0.0
    assert crop_to_content(blank).shape == blank.shape


def test_crop_removes_empty_border():
    page = np.array(page_with_lines(0.0))
    cropped = crop_to_content(page)
    assert cropped.shape[0] < page.shape[0] and cropped.shape[1] < page.shape[1]


def test_preprocess_returns_rgb_and_shrinks_huge_images():
    huge = Image.new("RGB", (5000, 3000), "white")
    out = preprocess(huge)
    assert out.mode == "RGB" and max(out.size) <= 2000


def test_preprocess_accepts_other_modes():
    buf = io.BytesIO()
    Image.new("L", (300, 200), 255).save(buf, format="PNG")
    assert preprocess(Image.open(io.BytesIO(buf.getvalue()))).mode == "RGB"
