"""ISO 6346 check digit; validates syntax/checksum, not BIC registration.

Reference: https://www.bic-code.org/check-digit-calculator/
Strict uppercase input: OCR corrections require human confirmation.
"""

import re

PREFIX = re.compile(r"[A-Z]{3}[UJZ][0-9]{6}", re.ASCII)
LETTER_VALUES = dict(
    zip(
        "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
        (
            10,
            12,
            13,
            14,
            15,
            16,
            17,
            18,
            19,
            20,
            21,
            23,
            24,
            25,
            26,
            27,
            28,
            29,
            30,
            31,
            32,
            34,
            35,
            36,
            37,
            38,
        ),
        strict=True,
    )
)


def calculate_check_digit(prefix: str) -> int:
    """Return digit for exactly 4 letters + 6 digits; reject malformed input."""
    if PREFIX.fullmatch(prefix) is None:
        raise ValueError("Expected three owner letters, U/J/Z, six ASCII digits")
    total = sum(
        (int(char) if char.isdigit() else LETTER_VALUES[char]) * 2**i
        for i, char in enumerate(prefix)
    )
    return (total % 11) % 10


def validate_container_number(number: str) -> bool:
    """Return False for bad syntax or checksum; never silently repair OCR."""
    if len(number) != 11 or number[-1] not in "0123456789":
        return False
    try:
        return calculate_check_digit(number[:10]) == int(number[-1])
    except ValueError:
        return False
