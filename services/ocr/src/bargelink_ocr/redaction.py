"""Remove licence plates, drivers and customer names from text.

Applied BEFORE extraction, so plates/customers can never reach a response or log.
The service has no field for them. Redaction is best-effort pattern matching and
is complemented by tests; it is not a legal anonymisation guarantee.
"""

from __future__ import annotations

import re
import unicodedata

REDACTED = "[REDACTED]"

# Vietnamese plate shapes, e.g. 29C-123.45, 30A12345, 15H 012.34, 99Z-000.00
VN_PLATE = re.compile(
    r"(?<![A-Za-z0-9])\d{2}[A-Z]{1,2}[- ]?\d{3,5}(?:[.\-]\d{2})?(?![A-Za-z0-9])"
)
# Synthetic vehicle names used by our generator.
SYN_NAME = re.compile(r"(?<![A-Za-z0-9])SYN-\d{3,6}(?![A-Za-z0-9])")
# Lines whose value is personal/customer data (labels compared accent-stripped).
SENSITIVE_LABELS = (
    "BIEN SO",
    "PLATE",
    "TAI XE",
    "DRIVER",
    "KHACH HANG",
    "CUSTOMER",
    "CONSIGNEE",
    "SHIPPER",
    "TEN PT",
    "CHU HANG",
    "NGUOI NHAN",
    "NGUOI GUI",
)


def strip_accents(value: str) -> str:
    value = unicodedata.normalize("NFD", value.replace("đ", "d").replace("Đ", "D"))
    return unicodedata.normalize(
        "NFC", "".join(c for c in value if unicodedata.category(c) != "Mn")
    )


def redact_text(text: str) -> str:
    out: list[str] = []
    for line in text.splitlines():
        label, sep, _value = line.partition(":")
        if sep and any(k in strip_accents(label).upper() for k in SENSITIVE_LABELS):
            out.append(f"{label}: {REDACTED}")
            continue
        line = VN_PLATE.sub(REDACTED, line)
        out.append(SYN_NAME.sub(REDACTED, line))
    return "\n".join(out)
