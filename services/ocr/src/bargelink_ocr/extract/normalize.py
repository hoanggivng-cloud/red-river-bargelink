"""Text normalisation and date-time parsing for EIR extraction."""

from __future__ import annotations

import re
from datetime import UTC, datetime, timedelta, timezone

from bargelink_ocr.redaction import strip_accents

VN_TZ = timezone(timedelta(hours=7))  # Asia/Ho_Chi_Minh, no DST
_DMY = re.compile(
    r"(?P<d>\d{1,2})[/\-.](?P<m>\d{1,2})[/\-.](?P<y>\d{4})"
    # OCR often reads the colon as "." or a space ("08.59", "09 44").
    r"[ T,]+(?P<H>\d{1,2})(?:[:h.]| )(?P<M>\d{2})(?::(?P<S>\d{2}))?"
    r"\s*(?P<tz>Z|[+-]\d{2}:?\d{2})?"
)
_YMD = re.compile(
    r"(?P<y>\d{4})-(?P<m>\d{2})-(?P<d>\d{2})[ T]+"
    r"(?P<H>\d{1,2}):(?P<M>\d{2})(?::(?P<S>\d{2}))?\s*(?P<tz>Z|[+-]\d{2}:?\d{2})?"
)


def norm(text: str) -> str:
    """Accent-stripped, upper-case, single-spaced text for keyword matching."""
    return re.sub(r"[ \t]+", " ", strip_accents(text).upper()).strip()


def find_event_time(line: str) -> tuple[str | None, str | None]:
    """Locate a date-time inside a line. Returns (raw text, ISO UTC) or (None, None).

    The raw text is exactly the substring found, for the user to compare.
    """
    m = _YMD.search(line) or _DMY.search(line)
    if m is None:
        return None, None
    utc = parse_event_time(m.group(0))
    return (m.group(0).strip(), utc) if utc else (None, None)


def parse_event_time(value: str) -> str | None:
    """Return ISO-8601 UTC ('...Z') or None. Day-first (dd/mm/yyyy).

    No timezone on the receipt means Asia/Ho_Chi_Minh (UTC+7).
    """
    m = _YMD.search(value) or _DMY.search(value)
    if m is None:
        return None
    p = m.groupdict()
    try:
        local = datetime(
            int(p["y"]),
            int(p["m"]),
            int(p["d"]),
            int(p["H"]),
            int(p["M"]),
            int(p["S"] or 0),
        )
    except ValueError:
        return None
    tz = p["tz"]
    if tz is None:
        zone = VN_TZ
    elif tz == "Z":
        zone = UTC
    else:
        sign = 1 if tz[0] == "+" else -1
        digits = tz[1:].replace(":", "")
        offset = timedelta(hours=int(digits[:2]), minutes=int(digits[2:]))
        if int(digits[2:]) >= 60 or int(digits[:2]) >= 24:
            return None
        zone = timezone(sign * offset)
    try:
        return (
            local.replace(tzinfo=zone)
            .astimezone(UTC)
            .isoformat(timespec="seconds")
            .replace("+00:00", "Z")
        )
    except (ValueError, OverflowError):
        return None
