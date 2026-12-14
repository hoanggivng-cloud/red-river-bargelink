"""PaddleOCR text detection + recognition (extra ``[ocr]``), loaded lazily.

Uses PaddleOCR's published models as they are: nothing is trained or fine-tuned.
Default runtime is ONNX Runtime (official ONNX exports of the same models): on
CPU it is about ten times faster than Paddle without oneDNN, which cannot be
enabled on paddlepaddle 3.3.1. No orientation, unwarping or textline-orientation
model is used. VietOCR is NOT integrated.
"""

from __future__ import annotations

import os
import threading
from typing import Any

import numpy as np  # type: ignore[import-not-found, unused-ignore]
from PIL import Image

from bargelink_ocr import settings
from bargelink_ocr.engine import PageOcr, ReadHints, Row
from bargelink_ocr.preprocess import preprocess, second_pass_variants

# Skip PaddleX's connectivity probe to model hosts; models are cached after first use.
os.environ.setdefault("PADDLE_PDX_DISABLE_MODEL_SOURCE_CHECK", "True")

# "medium" is the standard model set. "mobile" is kept only for comparison.
PROFILES: dict[str, tuple[str, str]] = {
    "medium": ("PP-OCRv6_medium_det", "PP-OCRv6_medium_rec"),
    "mobile": ("PP-OCRv5_mobile_det", "en_PP-OCRv5_mobile_rec"),
}
DEFAULT_PROFILE = "medium"
RUNTIMES: dict[str, dict[str, Any]] = {
    "onnxruntime": {"engine": "onnxruntime"},
    "paddle": {"enable_mkldnn": False},
}
DEFAULT_RUNTIME = "onnxruntime"
PAD = 4  # pixels around a line when re-reading it
PROBE_ROWS = 5  # top lines read first to decide whether the page is upside down
ORIENTATION_CONF_MIN = 0.80
ORIENTATION_CONF_GAP = 0.15
# Longest side the detector works on; lines are still cut from the 1600 px page.
DET_PARAMS: dict[str, Any] = {"limit_side_len": 736, "limit_type": "max"}

Box = tuple[int, int, int, int]


def _choice(variable: str, default: str, allowed: dict[str, Any]) -> str:
    name = os.environ.get(variable, default)
    if name not in allowed:
        raise ValueError(f"{variable} must be one of {sorted(allowed)}")
    return name


def runtime_options(runtime: str) -> dict[str, Any]:
    options = dict(RUNTIMES[runtime])
    if runtime == "onnxruntime":
        # Hybrid laptop CPUs are slower with every core; 8 worked best here.
        default = min(8, os.cpu_count() or 8)
        threads = int(os.environ.get("BARGELINK_OCR_THREADS", default))
        options["engine_config"] = {"intra_op_num_threads": threads}
    return options


def selected_profile() -> str:
    return _choice("BARGELINK_OCR_PROFILE", DEFAULT_PROFILE, PROFILES)


Line = list[np.ndarray]  # the quadrilaterals of one text line, left to right


def group_rows(polys: list[Any]) -> list[Line]:
    """Group detected quadrilaterals into text lines, top to bottom.

    Uses the height of each quadrilateral (not of its upright bounding box), so
    a slightly skewed page does not merge neighbouring lines.
    """
    quads = [np.asarray(p, dtype=np.float32) for p in polys]

    def centre(q: np.ndarray) -> tuple[float, float]:
        return float(q[:, 0].mean()), float(q[:, 1].mean())

    def height(q: np.ndarray) -> float:
        return float(np.linalg.norm(q[3] - q[0]))

    rows: list[Line] = []
    for quad in sorted(quads, key=lambda q: centre(q)[1]):
        cx, cy = centre(quad)
        for row in rows:
            last = row[-1]
            apart_x = (
                quad[:, 0].min() >= last[:, 0].max() - 2
                or quad[:, 0].max() <= last[:, 0].min() + 2
            )
            if apart_x and abs(centre(last)[1] - cy) < 0.7 * height(last):
                row.append(quad)
                break
        else:
            rows.append([quad])
    return [sorted(row, key=lambda q: centre(q)[0]) for row in rows]


def line_box(line: Line) -> Box:
    points = np.concatenate(line)
    return (
        int(points[:, 0].min()),
        int(points[:, 1].min()),
        int(points[:, 0].max()),
        int(points[:, 1].max()),
    )


def straighten(bgr: np.ndarray, quad: np.ndarray) -> np.ndarray:
    """Cut one quadrilateral out and rectify it to a horizontal strip."""
    import cv2  # type: ignore[import-not-found, import-untyped, unused-ignore]

    width = int(
        max(np.linalg.norm(quad[1] - quad[0]), np.linalg.norm(quad[2] - quad[3]))
    )
    height = int(
        max(np.linalg.norm(quad[3] - quad[0]), np.linalg.norm(quad[2] - quad[1]))
    )
    width, height = max(width, 1), max(height, 1)
    target = np.array(
        [[0, 0], [width, 0], [width, height], [0, height]], dtype=np.float32
    )
    matrix = cv2.getPerspectiveTransform(quad.astype(np.float32), target)
    strip = cv2.warpPerspective(
        bgr,
        matrix,
        (width, height),
        flags=cv2.INTER_CUBIC,
        borderMode=cv2.BORDER_REPLICATE,
    )
    return np.rot90(strip).copy() if height >= 1.5 * width else strip


def _mostly_vertical(polys: list[Any]) -> bool:
    """True when most detected lines are taller than wide (page turned 90/270)."""
    tall = 0
    for poly in polys:
        pts = np.asarray(poly)
        width = pts[:, 0].max() - pts[:, 0].min()
        height = pts[:, 1].max() - pts[:, 1].min()
        tall += height > 1.5 * width
    return bool(polys) and tall > len(polys) / 2


def turn_polys(polys: list[Any], angle: int, size: tuple[int, int]) -> list[Any]:
    """Move detected quadrilaterals with the page instead of detecting again.

    ``angle`` is counter-clockwise (90 or 180), ``size`` the page (w, h) before.
    Corners are re-ordered to top-left, top-right, bottom-right, bottom-left.
    """
    width, height = size
    out = []
    for poly in polys:
        pts = np.asarray(poly, dtype=np.float32)
        x, y = pts[:, 0], pts[:, 1]
        if angle == 90:
            moved = np.stack([y, width - x], axis=1)
        else:
            moved = np.stack([width - x, height - y], axis=1)
        total, diff = moved.sum(axis=1), moved[:, 1] - moved[:, 0]
        order = [total.argmin(), diff.argmin(), total.argmax(), diff.argmax()]
        out.append(moved[order])
    return out


class PaddleEngine:
    name = "paddleocr"

    def __init__(self) -> None:
        import paddleocr  # type: ignore[import-not-found, import-untyped, unused-ignore]
        from paddleocr import (  # type: ignore[import-not-found, import-untyped, unused-ignore]
            TextDetection,
            TextRecognition,
        )

        profile = selected_profile()
        runtime = _choice("BARGELINK_OCR_RUNTIME", DEFAULT_RUNTIME, RUNTIMES)
        det_model, rec_model = PROFILES[profile]
        self.version = f"{paddleocr.__version__} ({profile}, {runtime})"
        options = runtime_options(runtime)
        self._det = TextDetection(model_name=det_model, **DET_PARAMS, **options)
        self._rec = TextRecognition(model_name=rec_model, **options)
        self._lock = threading.Lock()  # one predictor, requests are serialised

    def warmup(self) -> None:
        """Run both models once so the first request does not pay for it."""
        blank = np.full((64, 320, 3), 255, dtype=np.uint8)
        with self._lock:
            list(self._det.predict(blank))
            list(self._rec.predict(blank))

    def _polys(self, bgr: np.ndarray) -> list[Any]:
        return list(next(iter(self._det.predict(bgr)))["dt_polys"])

    def _recognise_strip(self, bgr: np.ndarray) -> tuple[str, float]:
        result = next(iter(self._rec.predict(bgr)))
        return str(result["rec_text"]), float(result["rec_score"])

    def _recognise_lines(
        self, bgr: np.ndarray, lines: list[Line], indices: list[int]
    ) -> dict[int, tuple[str, float]]:
        # Single-strip prediction avoids PaddleX max-width padding on variable lines.
        return {
            idx: self._recognise(bgr, lines[idx]) if lines[idx] else ("", 0.0)
            for idx in indices
        }

    def _recognise(self, bgr: np.ndarray, line: Line) -> tuple[str, float]:
        parts = [self._recognise_strip(straighten(bgr, quad)) for quad in line]
        return " ".join(t for t, _ in parts), min(score for _, score in parts)

    @staticmethod
    def _probe_mean_score(done: dict[int, tuple[str, float]]) -> float:
        scores = [score for text, score in done.values() if text.strip()]
        return sum(scores) / len(scores) if scores else 0.0

    def _read_rows(
        self,
        bgr: np.ndarray,
        lines: list[Line],
        hints: ReadHints,
        done: dict[int, tuple[str, float]] | None = None,
    ) -> dict[int, tuple[str, float]]:
        wanted = [i for i in settings.roi_rows() if i < len(lines)]
        if hints.read_all or hints.is_complete is None or not wanted:
            wanted = list(range(len(lines)))
        read = dict(done or {})
        missing = [i for i in wanted if i not in read]
        if missing:
            read.update(self._recognise_lines(bgr, lines, missing))
        return read

    def _probe(
        self, bgr: np.ndarray, lines: list[Line]
    ) -> dict[int, tuple[str, float]]:
        """Read only the top lines, enough to tell whether the page is upright."""
        return self._recognise_lines(
            bgr, lines, list(range(min(PROBE_ROWS, len(lines))))
        )

    def read_page(self, image: Image.Image, hints: ReadHints | None = None) -> PageOcr:
        hints = hints or ReadHints()
        page = preprocess(image).convert("RGB")

        def pixels(img: Image.Image) -> np.ndarray:
            return np.ascontiguousarray(np.asarray(img)[:, :, ::-1])

        def joined(found: dict[int, tuple[str, float]]) -> str:
            return "\n".join(found[i][0] for i in sorted(found))

        with self._lock:
            bgr = pixels(page)
            polys = self._polys(bgr)  # detection runs once per page
            if _mostly_vertical(polys):
                polys = turn_polys(polys, 90, page.size)
                page = page.rotate(90, expand=True)
                bgr = pixels(page)
            lines = group_rows(polys)
            done: dict[int, tuple[str, float]] = {}
            if hints.is_upright:
                # Decide the orientation on a few lines before reading the page, so
                # an upside-down page is not recognised twice in full.
                done = self._probe(bgr, lines)
                if not hints.is_upright(joined(done)):
                    flipped_polys = turn_polys(polys, 180, page.size)
                    flipped = page.rotate(180)
                    flipped_bgr = pixels(flipped)
                    flipped_lines = group_rows(flipped_polys)
                    flipped_done = self._probe(flipped_bgr, flipped_lines)
                    if hints.is_upright(joined(flipped_done)):
                        page, bgr = flipped, flipped_bgr
                        lines, done = flipped_lines, flipped_done
                    else:
                        score0 = self._probe_mean_score(done)
                        score180 = self._probe_mean_score(flipped_done)
                        if (
                            score0 >= ORIENTATION_CONF_MIN
                            and score0 - score180 >= ORIENTATION_CONF_GAP
                        ):
                            pass  # clear upright table without leading field labels
                        elif (
                            score180 >= ORIENTATION_CONF_MIN
                            and score180 - score0 >= ORIENTATION_CONF_GAP
                        ):
                            page, bgr = flipped, flipped_bgr
                            lines, done = flipped_lines, flipped_done
                        else:
                            # Neither probe is conclusive: read both in full.
                            done = self._read_rows(bgr, lines, hints, done)
                            flipped_done = self._read_rows(
                                flipped_bgr, flipped_lines, hints, flipped_done
                            )
                            if not hints.is_upright(joined(done)) and hints.is_upright(
                                joined(flipped_done)
                            ):
                                page, bgr = flipped, flipped_bgr
                                lines, done = flipped_lines, flipped_done
            read = self._read_rows(bgr, lines, hints, done)
            if hints.is_complete and not hints.is_complete(joined(read)):
                remaining = [i for i in range(len(lines)) if i not in read]
                if remaining:
                    read.update(self._recognise_lines(bgr, lines, remaining))
        rows = tuple(
            Row(read[i][0], read[i][1], line_box(lines[i])) for i in sorted(read)
        )
        scores = tuple(r.score for r in rows)
        return PageOcr(
            "\n".join(r.text for r in rows),
            sum(scores) / len(scores) if scores else 0.0,
            scores,
            rows,
            page,
        )

    def reread(self, image: Image.Image, box: Box) -> list[tuple[str, float]]:
        """Recognise one line again after different pre-processing."""
        x0, y0, x1, y1 = box
        crop = image.crop(
            (max(x0 - PAD, 0), max(y0 - PAD, 0), x1 + PAD, y1 + PAD)
        ).convert("RGB")
        variants = [
            np.ascontiguousarray(np.asarray(variant)[:, :, ::-1])
            for variant in second_pass_variants(crop)
        ]
        if not variants:
            return []
        with self._lock:
            return [self._recognise_strip(v) for v in variants]
