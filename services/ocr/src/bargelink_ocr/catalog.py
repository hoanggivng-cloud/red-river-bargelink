"""Static catalogues used by extraction/validation.

TEMPORARY ISSUER LIST (waiting for TV2): ``ICD001`` and ``PORT001`` mirror the
node ids in data/collection/manual_logistics_nodes.csv (still PENDING there).
An issuer that is not listed is reported as UNKNOWN_ISSUER; it is never guessed.
"""

from __future__ import annotations

import re
from dataclasses import dataclass

from bargelink_ocr.schemas import TransactionType

ISSUERS: dict[str, str] = {"ICD001": "ICD", "PORT001": "PORT"}
ISSUER_TOKEN = re.compile(r"\b([A-Z]{2,6}\d{3})\b")

# Patterns on accent-stripped upper-case text. Tolerant of OCR look-alikes
# (I/L/1/"(", O/0) so that "HA BAl" or "GATE-(N" still map to a transaction type.
TRANSACTION_PATTERNS: dict[TransactionType, re.Pattern[str]] = {
    TransactionType.GATE_OUT: re.compile(r"GATE[ \-]?[O0]UT|\bXUAT\b"),
    TransactionType.GATE_IN: re.compile(
        r"GATE[ \-]?[IL1(]N\b|\bHA BA[IL1]\b|\bNHAP BA[IL1]\b"
    ),
}

TEXTUAL_DRY = {
    "20GP": 1,
    "20DC": 1,
    "20DV": 1,
    "20ST": 1,
    "40GP": 2,
    "40DC": 2,
    "40DV": 2,
    "40HC": 2,
    "40HQ": 2,
    "40ST": 2,
}
ISO_SIZE_TYPE = re.compile(r"^([0-9A-Z])([0-9A-Z])([A-Z])([0-9])$")
SIZE_TYPE_TOKEN = re.compile(r"\b(\d{2}[A-Z]\d|\d{2}[A-Z]{2})\b")


@dataclass(frozen=True)
class SizeInfo:
    known: bool  # recognisable size/type code
    teu: int | None  # 1 for 20 ft, 2 for 40 ft, None if not 20/40 ft
    dry: bool  # general-purpose (dry) container


def classify_size_type(code: str) -> SizeInfo:
    code = code.strip().upper()
    if code in TEXTUAL_DRY:
        return SizeInfo(True, TEXTUAL_DRY[code], True)
    m = ISO_SIZE_TYPE.match(code)
    if m is None:
        return SizeInfo(False, None, False)
    length, _height, group, _detail = m.groups()
    teu = {"2": 1, "4": 2}.get(length)  # L/M/N... (45 ft+) are out of scope
    return SizeInfo(True, teu, group == "G")


def issuer_known(code: str | None) -> bool:
    return code in ISSUERS
