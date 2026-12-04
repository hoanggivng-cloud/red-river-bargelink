"""Hints for OCR look-alike mistakes in container numbers.

A hint is only returned when EXACTLY ONE candidate (at most MAX_SUBSTITUTIONS
look-alike swaps) is a valid ISO 6346 number. Hints are never applied
automatically: they are proposals for the user to accept by hand.
"""

from __future__ import annotations

import re
from itertools import combinations

from bargelink_ocr import settings
from bargelink_ocr.iso6346 import validate_container_number
from bargelink_ocr.schemas import Suggestion

# Look-alike pairs (both directions): O/0, I/1, S/5, B/8.
LOOKALIKES: dict[str, str] = {
    "O": "0",
    "0": "O",
    "I": "1",
    "1": "I",
    "S": "5",
    "5": "S",
    "B": "8",
    "8": "B",
}
MAX_SUBSTITUTIONS = 2


def container_candidates(value: str) -> list[str]:
    """All distinct valid ISO 6346 numbers reachable by look-alike swaps."""
    positions = [i for i, ch in enumerate(value) if ch in LOOKALIKES]
    found: set[str] = set()
    for k in range(1, MAX_SUBSTITUTIONS + 1):
        for chosen in combinations(positions, k):
            chars = list(value)
            for i in chosen:
                chars[i] = LOOKALIKES[chars[i]]
            candidate = "".join(chars)
            if validate_container_number(candidate):
                found.add(candidate)
    return sorted(found)


def suggest_container(value: str | None) -> Suggestion | None:
    if not value or validate_container_number(value):
        return None
    candidates = container_candidates(value.strip().upper())
    if len(candidates) != 1:
        return None
    return Suggestion(
        field="container_number",
        value=candidates[0],
        reason=(
            "Thay ký tự dễ nhầm (O/0, I/1, S/5, B/8) cho đúng một số hợp lệ "
            "ISO 6346; cần người dùng tự kiểm tra và xác nhận."
        ),
    )


def _fold(value: str) -> str:
    """Map look-alike characters to a canonical form for catalogue comparison."""
    table = str.maketrans({"O": "0", "I": "1", "L": "1", "S": "5", "B": "8"})
    return re.sub(r"[^A-Z0-9]", "", value.upper()).translate(table)


def suggest_issuer(value: str | None) -> Suggestion | None:
    """Hint a catalogue issuer code when OCR swapped look-alikes (e.g. PORTOO1).

    Only when exactly ONE catalogue code matches after folding look-alikes, and
    never applied automatically.
    """
    known = settings.nodes().facilities
    if not value or value in known:
        return None
    matches = [code for code in known if _fold(code) == _fold(value)]
    if len(matches) != 1:
        return None
    return Suggestion(
        field="issuer_code",
        value=matches[0],
        reason=(
            "Nơi phát giống mã trong danh mục sau khi đổi ký tự dễ nhầm "
            "(O/0, I/1, S/5, B/8); cần người dùng tự kiểm tra và xác nhận."
        ),
    )
