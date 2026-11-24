"""Image pre-processing with OpenCV (extra ``[ocr]``): deskew, denoise, crop.

``cv2`` is imported inside the functions so the base service never needs it.
Rotation by 90/180/270 degrees is left to the OCR engine's orientation
classifier; this module corrects small skew only.
"""

from __future__ import annotations

from typing import Any

import numpy as np  # type: ignore[import-not-found, unused-ignore]
from PIL import Image

MAX_SIDE = 2000  # larger scans are shrunk: speed matters more than extra pixels
MAX_DESKEW_DEGREES = 15.0
MIN_DESKEW_DEGREES = 0.3
CROP_MARGIN = 20


def _cv2() -> Any:
    import cv2  # type: ignore[import-not-found, import-untyped, unused-ignore]

    return cv2


def estimate_skew(gray: np.ndarray) -> float:
    """Skew in degrees (positive = text runs counter-clockwise), 0 if unsure."""
    cv2 = _cv2()
    blurred = cv2.GaussianBlur(gray, (5, 5), 0)
    _, binary = cv2.threshold(blurred, 0, 255, cv2.THRESH_BINARY_INV + cv2.THRESH_OTSU)
    points = np.column_stack(np.where(binary > 0))
    if len(points) < 200:
        return 0.0
    # Rows of text: fit the rotation with the most "horizontal" projection.
    best_angle, best_score = 0.0, -1.0
    height, width = binary.shape
    small = cv2.resize(binary, (width // 4 or 1, height // 4 or 1))
    for angle in np.arange(-MAX_DESKEW_DEGREES, MAX_DESKEW_DEGREES + 0.01, 0.5):
        matrix = cv2.getRotationMatrix2D(
            (small.shape[1] / 2, small.shape[0] / 2), float(angle), 1.0
        )
        rotated = cv2.warpAffine(small, matrix, (small.shape[1], small.shape[0]))
        profile = rotated.sum(axis=1).astype(np.float64)
        score = float(np.sum(np.diff(profile) ** 2))
        if score > best_score:
            best_angle, best_score = float(angle), score
    return best_angle


def deskew(image: np.ndarray) -> np.ndarray:
    cv2 = _cv2()
    gray = cv2.cvtColor(image, cv2.COLOR_RGB2GRAY)
    angle = estimate_skew(gray)
    if abs(angle) < MIN_DESKEW_DEGREES:
        return image
    height, width = image.shape[:2]
    matrix = cv2.getRotationMatrix2D((width / 2, height / 2), angle, 1.0)
    background = tuple(int(v) for v in np.median(image.reshape(-1, 3), axis=0))
    return cv2.warpAffine(
        image,
        matrix,
        (width, height),
        flags=cv2.INTER_CUBIC,
        borderValue=background,
    )


def crop_to_content(image: np.ndarray) -> np.ndarray:
    cv2 = _cv2()
    gray = cv2.cvtColor(image, cv2.COLOR_RGB2GRAY)
    _, binary = cv2.threshold(
        cv2.GaussianBlur(gray, (5, 5), 0),
        0,
        255,
        cv2.THRESH_BINARY_INV + cv2.THRESH_OTSU,
    )
    ys, xs = np.where(binary > 0)
    if len(xs) < 50:
        return image
    height, width = gray.shape
    x0, x1 = (
        max(int(xs.min()) - CROP_MARGIN, 0),
        min(int(xs.max()) + CROP_MARGIN, width),
    )
    y0, y1 = (
        max(int(ys.min()) - CROP_MARGIN, 0),
        min(int(ys.max()) + CROP_MARGIN, height),
    )
    return image[y0:y1, x0:x1]


def preprocess(image: Image.Image) -> Image.Image:
    """Return an RGB image: shrunk if huge, lightly denoised, deskewed, cropped."""
    cv2 = _cv2()
    array = np.array(image.convert("RGB"))
    scale = MAX_SIDE / max(array.shape[:2])
    if scale < 1:
        array = cv2.resize(
            array, None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA
        )
    array = cv2.medianBlur(array, 3)
    array = deskew(array)
    array = crop_to_content(array)
    return Image.fromarray(array)
