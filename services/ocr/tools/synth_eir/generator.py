"""Deterministic synthetic EIR generator (plan T03).

Everything produced here is SYNTHETIC:
- every printed page carries a "SYNTHETIC" banner;
- every ground-truth record has ``data_status = "SYNTHETIC"``;
- vehicle names use a ``SYN-`` prefix that cannot be mistaken for a real plate;
- facility names are generic and end with "(MAU)"; no company or customer names;
- time gaps between paired records are PLACEHOLDERS, not measured transit times.

The layout is the team's own design, not a copy of any real EIR.
"""

from __future__ import annotations

import io
import random
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from typing import Any

import pdfplumber
from fpdf import FPDF
from PIL import Image, ImageChops, ImageFilter

from bargelink_ocr import settings
from bargelink_ocr.iso6346 import calculate_check_digit

BANNER = "*** SYNTHETIC - MAU MO PHONG - KHONG PHAI CHUNG TU THAT ***"
LOCAL_UTC_OFFSET = timedelta(hours=7)  # Asia/Ho_Chi_Minh
SIZE_TYPES: dict[str, int] = {"22G1": 1, "20GP": 1, "42G1": 2, "40GP": 2, "40HC": 2}
ISSUERS: dict[str, dict[str, str]] = {
    "ICD001": {
        "line": "ICD001 - ICD QUE VO (MAU)",
        "transaction": "XUAT ICD (GATE-OUT)",
        "transaction_type": "GATE_OUT",
    },
    "PORT001": {
        "line": "PORT001 - CANG HAI PHONG (MAU)",
        "transaction": "HA BAI (GATE-IN)",
        "transaction_type": "GATE_IN",
    },
}
VEHICLE_TEXT = {"barge": "SA LAN (BARGE)", "truck": "XE TAI (TRUCK)"}
SOURCE_KINDS = ("pdf_text", "pdf_scan", "image")
DEFECTS = ("none", "bad_check_digit", "missing_time")


@dataclass
class Sample:
    sample_id: str
    source_kind: str
    ext: str
    content: bytes
    ground_truth: dict[str, Any]
    lines: list[str] = field(default_factory=list)


def _kind_for_index(index: int) -> str:
    slot = index % 10
    if slot < 4:
        return "pdf_text"
    if slot < 7:
        return "pdf_scan"
    return "image"


def make_container_number(rng: random.Random) -> str:
    owner = "".join(rng.choice("ABCDEFGHIJKLMNOPQRSTUVWXYZ") for _ in range(3))
    serial = "".join(rng.choice("0123456789") for _ in range(6))
    prefix = f"{owner}U{serial}"
    return prefix + str(calculate_check_digit(prefix))


def break_check_digit(number: str, rng: random.Random) -> str:
    good = int(number[-1])
    bad = rng.choice([d for d in range(10) if d != good])
    return number[:-1] + str(bad)


def _local_to_utc(local: datetime) -> str:
    return (local - LOCAL_UTC_OFFSET).replace(tzinfo=UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


def build_lines(gt: dict[str, Any]) -> list[str]:
    info = ISSUERS[gt["issuer_code"]]
    lines = [
        "PHIEU GIAO NHAN CONTAINER / EQUIPMENT INTERCHANGE RECEIPT",
        BANNER,
        f"So phieu / Receipt No: {gt['receipt_no']}",
        f"Noi phat / Issuer: {info['line']}",
        f"Loai giao dich / Transaction: {info['transaction']}",
        f"So container / Container No: {gt['container_number']}",
        f"Kich co/loai / Size-Type: {gt['size_type_code']}",
    ]
    if gt["event_time_local"] is not None:
        lines.append(f"Ngay gio / Date-Time: {gt['event_time_local']}")
    lines.append(f"Phuong tien / Vehicle: {VEHICLE_TEXT[gt['vehicle_mode']]}")
    lines.append(f"Ten PT/bien so / Name-Plate: {gt['vehicle_name']}")
    return lines


def render_pdf_text(lines: list[str], font_size: int) -> bytes:
    pdf = FPDF(unit="mm", format=(148, 210))
    pdf.set_creation_date(datetime(2026, 1, 1, tzinfo=UTC))
    pdf.set_auto_page_break(False)
    pdf.add_page()
    pdf.set_margins(12, 12, 12)
    y = 14.0
    for i, text in enumerate(lines):
        pdf.set_font("Helvetica", "B" if i < 2 else "", font_size - (2 if i < 2 else 0))
        pdf.set_xy(12, y)
        pdf.cell(0, 6, text)
        y += 9.0 if i >= 2 else 8.0
    return bytes(pdf.output())


def _page_image(pdf_bytes: bytes, dpi: int) -> Image.Image:
    with pdfplumber.open(io.BytesIO(pdf_bytes)) as doc:
        return doc.pages[0].to_image(resolution=dpi).original.convert("RGB")


def degrade(img: Image.Image, rng: random.Random) -> tuple[Image.Image, int]:
    """Deterministic scan/photo degradation. Returns image and rot90 degrees."""
    angle = rng.uniform(-3.0, 3.0)
    img = img.rotate(
        angle, resample=Image.Resampling.BICUBIC, expand=True, fillcolor=(235, 235, 232)
    )
    orientation = 0
    if rng.random() < 0.1:
        orientation = rng.choice((90, 180, 270))
        img = img.rotate(orientation, expand=True, fillcolor=(235, 235, 232))
    img = img.filter(ImageFilter.GaussianBlur(rng.uniform(0.0, 1.0)))
    noise = Image.frombytes("L", img.size, rng.randbytes(img.size[0] * img.size[1]))
    noise = noise.point(lambda v: 118 + (v - 128) // 6).convert("RGB")
    img = ImageChops.multiply(img, noise).point(lambda v: min(255, int(v * 1.12)))
    return img, orientation


def _jpeg_bytes(img: Image.Image, quality: int) -> bytes:
    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=quality)
    return buf.getvalue()


def pdf_from_image(jpeg: bytes, size: tuple[int, int]) -> bytes:
    pdf = FPDF(unit="mm", format=(148, 210))
    pdf.set_creation_date(datetime(2026, 1, 1, tzinfo=UTC))
    pdf.add_page()
    w, h = size
    pdf.image(io.BytesIO(jpeg), x=0, y=0, w=148, h=min(210, 148 * h / w))
    return bytes(pdf.output())


def generate_sample(
    seed: int,
    index: int,
    *,
    container: str | None = None,
    issuer_code: str = "ICD001",
    local_time: datetime | None = None,
    vehicle_mode: str | None = None,
    pair_group: str | None = None,
    pair_hours: float | None = None,
    defect: str = "none",
    source_kind: str | None = None,
    image_format: str | None = None,
) -> Sample:
    if defect not in DEFECTS:
        raise ValueError(f"unknown defect {defect}")
    rng = random.Random(seed * 1_000_003 + index)
    kind = source_kind or _kind_for_index(index)
    number = container or make_container_number(rng)
    if defect == "bad_check_digit":
        number = break_check_digit(number, rng)
    size_type = rng.choice(sorted(SIZE_TYPES))
    mode = vehicle_mode or rng.choice(("barge", "barge", "barge", "truck"))
    when = local_time or datetime(2026, 9, 1) + timedelta(
        days=rng.randrange(0, 90), hours=rng.randrange(6, 22), minutes=rng.randrange(60)
    )
    sample_id = f"SYN-{seed}-{index:04d}"
    local_text = when.strftime("%d/%m/%Y %H:%M") if defect != "missing_time" else None
    gt: dict[str, Any] = {
        "sample_id": sample_id,
        "data_status": "SYNTHETIC",
        "source_kind": kind,
        "generator_seed": seed,
        "receipt_no": f"SYN-{index:06d}",
        "container_number": number,
        "iso6346_valid": defect != "bad_check_digit",
        "size_type_code": size_type,
        "teu": SIZE_TYPES[size_type],
        "issuer_code": issuer_code,
        "transaction_type": ISSUERS[issuer_code]["transaction_type"],
        "event_time_local": local_text,
        "event_time_utc": _local_to_utc(when) if local_text else None,
        "vehicle_mode": mode,
        "vehicle_name": f"SYN-{rng.randrange(10000):04d}",
        "pair_group": pair_group,
        "placeholder_travel_hours": pair_hours,
        "defect": defect,
        "expected_can_confirm": defect == "none",
        "orientation_deg": 0,
        "note": "synthetic; placeholder times are not measured transit times",
    }
    lines = build_lines(gt)
    pdf = render_pdf_text(lines, font_size=rng.choice((11, 12, 13)))
    if kind == "pdf_text":
        return Sample(sample_id, kind, "pdf", pdf, gt, lines)
    img, orientation = degrade(_page_image(pdf, dpi=rng.choice((110, 130, 150))), rng)
    gt["orientation_deg"] = orientation
    jpeg = _jpeg_bytes(img, rng.randrange(45, 86))
    if kind == "pdf_scan":
        return Sample(sample_id, kind, "pdf", pdf_from_image(jpeg, img.size), gt, lines)
    use_png = rng.random() < 0.5 if image_format is None else image_format == "png"
    if use_png:
        buf = io.BytesIO()
        img.save(buf, format="PNG")
        return Sample(sample_id, kind, "png", buf.getvalue(), gt, lines)
    return Sample(sample_id, kind, "jpg", jpeg, gt, lines)


def generate_batch(
    seed: int,
    count: int,
    *,
    bad_check_rate: float = 0.08,
    missing_time_rate: float = 0.05,
) -> list[Sample]:
    """Build ``count`` samples from consecutive (ICD, port) pairs."""
    plan = random.Random(seed)
    samples: list[Sample] = []
    index = 0
    while index < count:
        container = make_container_number(plan)
        group = f"PG-{seed}-{index // 2:04d}"
        mode = plan.choice(("barge", "barge", "barge", "truck"))
        out_time = datetime(2026, 9, 1) + timedelta(
            days=plan.randrange(0, 90),
            hours=plan.randrange(6, 20),
            minutes=plan.randrange(60),
        )
        bounds = settings.transit_bounds()  # PLACEHOLDER, not measured
        hours = round(plan.uniform(bounds.min_hours, bounds.max_hours), 1)
        in_time = (out_time + timedelta(hours=hours)).replace(second=0, microsecond=0)
        for issuer, when in (("ICD001", out_time), ("PORT001", in_time)):
            if index >= count:
                break
            roll = plan.random()
            defect = "none"
            if roll < bad_check_rate:
                defect = "bad_check_digit"
            elif roll < bad_check_rate + missing_time_rate:
                defect = "missing_time"
            samples.append(
                generate_sample(
                    seed,
                    index,
                    container=container,
                    issuer_code=issuer,
                    local_time=when,
                    vehicle_mode=mode,
                    pair_group=group,
                    pair_hours=hours,
                    defect=defect,
                )
            )
            index += 1
    return samples
