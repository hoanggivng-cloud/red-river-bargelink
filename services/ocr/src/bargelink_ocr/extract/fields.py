"""Template/regex extraction of the 6 EIR fields from (redacted) page text.

Tolerant of what real OCR does to a clean template: dropped colons ("Size-Type
22G1"), look-alike letters ("HA BAl", "GATE-(N)") and lightly garbled labels.
Tolerance only affects *finding* a field; the value is kept as read and is then
validated (ISO 6346 etc.), never silently corrected.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from difflib import SequenceMatcher

from bargelink_ocr import settings
from bargelink_ocr.catalog import (
    ISSUER_TOKEN,
    SIZE_TYPE_TOKEN,
    classify_size_type,
)
from bargelink_ocr.extract.normalize import find_event_time, norm
from bargelink_ocr.redaction import redact_text
from bargelink_ocr.schemas import (
    ExtractedFields,
    FieldError,
    TransactionType,
    VehicleMode,
)

LABELS: dict[str, tuple[str, ...]] = {
    "container_number": ("SO CONTAINER", "CONTAINER NO", "CONTAINER NUMBER", "SO CONT"),
    "size_type_code": ("KICH CO", "SIZE-TYPE", "SIZE/TYPE", "SIZE TYPE"),
    "issuer_code": ("NOI PHAT", "ISSUER", "NOI CAP"),
    "transaction": (
        "LOAI GIAO DICH",
        "TRANSACTION",
        "TAC NGHIEP",
        "PHUONG AN GIAO NHAN",
    ),
    "event_time": ("NGAY GIO", "DATE-TIME", "DATE/TIME", "DATE TIME", "THOI GIAN"),
    "vehicle": ("PHUONG TIEN", "VEHICLE", "SO XE", "TRUCK NO", "TRUCK NUMBER"),
}
# Real EIRs are tables: OCR often puts several cells on one line ("... Hang Cont
# COS"/"So xe ... Thoi gian xe vao 06/05/2023 01:36:11 ..."). A label not found at
# a line start is looked for inside lines, as exact whole words only (no fuzzy
# match: a fuzzy hit in the middle of a line is too easy to get by accident).
INLINE_LABELS: dict[str, tuple[str, ...]] = {
    "container_number": ("SO CONTAINER", "SO CONT", "CONTAINER NO", "CONTAINER:"),
    "size_type_code": ("KICH CO", "SIZE/TYPE", "SIZE-TYPE", "SIZE TYPE"),
    "transaction": ("LOAI GIAO DICH", "TAC NGHIEP", "PHUONG AN GIAO NHAN"),
    "event_time": ("NGAY GIO", "THOI GIAN", "DATE-TIME", "DATE/TIME"),
    "vehicle": ("PHUONG TIEN", "SO XE", "TRUCK NO", "TRUCK NUMBER"),
}
# Labels that name a plate field: they prove a truck only when a value follows.
PLATE_LABELS = ("SO XE", "TRUCK NO", "TRUCK NUMBER")
# A value found inside a line must start right after its label, or it may belong
# to the next cell of the table.
INLINE_VALUE_WINDOW = 24
FUZZY_LABEL_RATIO = 0.85
# Three owner letters + U/J/Z + 7 alphanumerics (look-alikes allowed, checked later).
CONTAINER_TOKEN = re.compile(r"[A-Z]{3}[UJZ][ \-]?[A-Z0-9]{6}[ \-]?[A-Z0-9]")
# Look-alike letters are tolerated in the 7-character serial, but a real (mis)read
# serial is still mostly digits: "INDUSTRIAL Z(one)" must not pass as a container.
MIN_SERIAL_DIGITS = 4
# Cargo direction ("hang xuat" = export cargo) is not a gate move: the direction
# word is dropped before matching so "Ha hang xuat" (drop an export box at the
# port, a GATE_IN) does not also read as XUAT (GATE_OUT).
CARGO_DIRECTION = re.compile(r"\bHANG (XUAT|NHAP)\b")
# Gate times printed as a pair on real EIRs: in = arrival, out = departure.
TIME_ANCHOR = re.compile(
    r"(?<![A-Z0-9])"
    r"(THOI GIAN|NGAY GIO|DATE IN|DATE OUT|DATE-TIME|DATE/TIME)"
    r"(?![A-Z0-9])"
)
VN_TIME_LABEL = re.compile(r"(?<![A-Z0-9])(THOI GIAN|NGAY GIO)(?![A-Z0-9])")
TIME_IN = re.compile(r"\bVAO\b|\bIN\b")
TIME_OUT = re.compile(r"\bR[AE]\b|\bOUT\b")


# The container field only ever holds this shape; anything else stays raw_container.
CONTAINER_STRICT = re.compile(r"[A-Z]{3}[UJZ][0-9]{7}")


@dataclass
class ExtractionResult:
    fields: ExtractedFields
    confidence: dict[str, float] = field(default_factory=dict)
    errors: list[FieldError] = field(default_factory=list)  # known only at extraction
    synthetic_marker: bool = False
    raw_container: str | None = None  # what was read, even if not container-shaped
    # More than one distinct container-shaped number on the page: the chosen one may
    # be the wrong one (valid check digit does not prove it is THE container).
    multiple_containers: bool = False


def _matches_label(line_n: str, synonym: str) -> bool:
    head = line_n[: len(synonym)]
    if head == synonym:
        return True
    return SequenceMatcher(None, head, synonym).ratio() >= FUZZY_LABEL_RATIO


def _label_lines(text: str) -> dict[str, str]:
    """Map logical label -> original text of the first line carrying that label."""
    found: dict[str, str] = {}
    for line in text.splitlines():
        line_n = norm(line)
        for key, synonyms in LABELS.items():
            if key not in found and any(_matches_label(line_n, s) for s in synonyms):
                found[key] = line
    return found


def _inline_label(text: str, key: str) -> tuple[str, str, str] | None:
    """First exact label of `key` inside a line.

    Returns (original line, normalised text from the label on, synonym).
    """
    for line in text.splitlines():
        line_n = norm(line)
        hits = []
        for synonym in INLINE_LABELS.get(key, ()):
            m = re.search(rf"(?<![A-Z0-9]){re.escape(synonym)}(?![A-Z0-9])", line_n)
            if m:
                hits.append((m.start(), synonym))
        if hits:
            start, synonym = min(hits)
            return line, line_n[start:], synonym
    return None


def _after_label(line: str) -> str:
    """Text after the first colon, or the whole line when OCR dropped the colon."""
    head, sep, value = line.partition(":")
    return value.strip() if sep else line.strip()


def _serial_ok(token: str) -> bool:
    return sum(c.isdigit() for c in token[4:]) >= MIN_SERIAL_DIGITS


def _container_matches(source: str) -> list[str]:
    """Container-shaped tokens in one (normalised) string, words filtered out."""
    out = []
    for m in CONTAINER_TOKEN.finditer(source):
        token = re.sub(r"[^A-Z0-9]", "", m.group(0))
        if _serial_ok(token):
            out.append(token)
    return out


def _container_tokens(text: str) -> list[str]:
    """Distinct container-shaped numbers in the text, in order of appearance."""
    found: dict[str, None] = {}
    for line in text.splitlines():
        for token in _container_matches(norm(line)):
            found[token] = None
    return list(found)


def _value_below(text: str, label_line: str) -> str | None:
    """The line right under a label, when the value was printed on its own line.

    Only accepted when that line is essentially one container-shaped token (it
    carries no label of its own), so a remark or booking line is never borrowed.
    """
    lines = text.splitlines()
    try:
        below = lines[lines.index(label_line) + 1]
    except (ValueError, IndexError):
        return None
    flat = re.sub(r"[^A-Z0-9]", "", norm(below))
    tokens = _container_matches(norm(below))
    if not tokens or ":" in below:
        return None
    token = tokens[0]
    if any(
        _matches_label(norm(below), s) for synonyms in LABELS.values() for s in synonyms
    ):
        return None
    return below if len(token) >= 0.8 * len(flat) else None


def _container(line: str | None, text: str) -> str | None:
    # A labelled line that holds no container-shaped value is NOT a licence to take
    # a number from some other line (remark, booking, previous container): report
    # it as unreadable instead and let a person look at the page.
    source = norm(line) if line else norm(text)
    tokens = _container_matches(source)
    if tokens:
        return tokens[0]
    if line:  # labelled but unreadable: keep what is there so validation reports it
        tail = re.sub(r"[^A-Z0-9]", "", norm(_after_label(line)))
        return tail[-12:] or None
    return None


def _transaction(raw: str | None) -> TransactionType | None:
    if not raw:
        return None
    value = CARGO_DIRECTION.sub("HANG", norm(raw))
    hits = {
        TransactionType(name)
        for name, event in settings.nodes().events.items()
        if event.pattern.search(value)
    }
    return hits.pop() if len(hits) == 1 else None


def _vehicle(raw: str | None) -> VehicleMode:
    value = norm(raw or "")
    plate_label = next((p for p in PLATE_LABELS if value.startswith(p)), None)
    if plate_label is not None:
        # "So xe"/"Truck No" proves a truck only when a plate follows it; an empty
        # plate box on a form says nothing about how the container moved.
        filled = value[len(plate_label) :].lstrip(" :.")[:INLINE_VALUE_WINDOW]
        has_plate = bool(re.match(r"\[REDACTED\]|[A-Z0-9]*\d", filled))
        return VehicleMode.TRUCK if has_plate else VehicleMode.UNKNOWN
    if "SA LAN" in value or "BARGE" in value:
        return VehicleMode.BARGE
    if re.search(r"\bXE\b|TRUCK|DAU KEO|TRACTOR", value):
        return VehicleMode.TRUCK
    return VehicleMode.UNKNOWN


def _transaction_from_page(text: str) -> TransactionType | None:
    """Gate move printed without a label (e.g. "Ha bai" as the receipt's title).

    Accepted only when exactly one kind of move appears on the whole page.
    """
    return _transaction(text)


def _pick_event_time(
    text: str, transaction: TransactionType | None
) -> tuple[str | None, str | None, bool]:
    """Event time from inline labels. Returns (raw, utc, ambiguous).

    Real receipts print a gate-in and a gate-out time. GATE_IN/BARGE_DISCHARGE
    use the arrival ("vao"/"in"), GATE_OUT/BARGE_LOAD the departure ("ra"/"out").
    Both printed and the move unknown: ambiguous, nothing is chosen.
    """
    candidates: list[tuple[str, str | None, str | None]] = []  # (side, raw, utc)
    for line in text.splitlines():
        line_n = norm(line)
        # Only gate-time labels: "Issued date"/"Ngay phat hanh" is when the paper
        # was printed, not when the truck passed the gate.
        for m in TIME_ANCHOR.finditer(line_n):
            segment = line_n[m.start() :]
            raw, utc = find_event_time(segment)
            if raw is not None and segment.find(raw) > INLINE_VALUE_WINDOW:
                raw, utc = None, None  # that date belongs to a later cell
            words = segment[: segment.find(raw)] if raw else segment[:20]
            if TIME_IN.search(words):
                side = "in"
            elif TIME_OUT.search(words):
                side = "out"
            else:
                side = ""
            candidates.append((side, raw, utc))
    if not candidates:
        return None, None, False
    sides = {side for side, _, _ in candidates if side}
    if len(sides) > 1:
        if transaction in (TransactionType.GATE_IN, TransactionType.BARGE_DISCHARGE):
            want = "in"
        elif transaction in (TransactionType.GATE_OUT, TransactionType.BARGE_LOAD):
            want = "out"
        else:
            return None, None, True
        candidates = [c for c in candidates if c[0] == want]
    _, raw, utc = candidates[0]
    return raw, utc, False


def extract_fields(
    text: str,
    *,
    base_confidence: float = 1.0,
    line_confidences: tuple[float, ...] = (),
) -> ExtractionResult:
    """Extract fields from page text. Plates/customers are redacted first."""
    clean = redact_text(text)
    head = _label_lines(clean)
    lines = dict(head)  # key -> original OCR line (also the confidence lookup key)
    values = dict(head)  # key -> text the value is read from
    for key in INLINE_LABELS:
        if key not in values and (hit := _inline_label(clean, key)) is not None:
            line, segment, synonym = hit
            lines[key] = line
            values[key] = segment[: len(synonym) + INLINE_VALUE_WINDOW]
    errors: list[FieldError] = []

    label_line = values.get("container_number")
    if label_line and not CONTAINER_TOKEN.search(norm(label_line)):
        # Label and number on two lines ("So container:" / "CSQU3054383").
        label_line = _value_below(clean, label_line) or label_line
    raw_container = _container(label_line, clean)
    container = (
        raw_container
        if raw_container and CONTAINER_STRICT.fullmatch(raw_container)
        else None
    )

    size = None
    if "size_type_code" in values:
        m = SIZE_TYPE_TOKEN.search(norm(values["size_type_code"]))
        size = m.group(1) if m else None
    teu = classify_size_type(size).teu if size else None

    issuer = None
    if "issuer_code" in lines:
        issuer_text = norm(_after_label(lines["issuer_code"]))
        m = ISSUER_TOKEN.search(issuer_text)
        issuer = m.group(1) if m else issuer_text[:30] or None

    transaction = _transaction(values.get("transaction"))
    if "transaction" in values and transaction is None:
        errors.append(
            FieldError(
                field="transaction_type",
                code="UNKNOWN_TRANSACTION",
                message="Không nhận diện được loại giao dịch.",
                blocking=True,
            )
        )
    elif "transaction" not in values:
        transaction = _transaction_from_page(clean)
        if transaction is not None:
            errors.append(
                FieldError(
                    field="transaction_type",
                    code="TRANSACTION_WITHOUT_LABEL",
                    message="Loại giao dịch lấy từ chữ trên phiếu (không có nhãn); "
                    "cần kiểm tra.",
                    blocking=False,
                )
            )

    time_raw, time_utc = None, None
    head_time = head.get("event_time")
    if head_time is not None and len(VN_TIME_LABEL.findall(norm(head_time))) <= 1:
        time_raw, time_utc = find_event_time(head_time)
        if time_utc is None:
            time_raw = _after_label(head_time) or None
            errors.append(
                FieldError(
                    field="event_time_utc",
                    code="INVALID_TIME",
                    message="Ngày giờ không hợp lệ hoặc thiếu giờ.",
                    blocking=True,
                )
            )
    else:
        # Table layout: several gate times, maybe on one line with other cells.
        time_raw, time_utc, ambiguous = _pick_event_time(clean, transaction)
        if ambiguous:
            errors.append(
                FieldError(
                    field="event_time_utc",
                    code="AMBIGUOUS_EVENT_TIME",
                    message="Phiếu có cả giờ vào và giờ ra nhưng chưa rõ loại giao "
                    "dịch; không tự chọn giờ.",
                    blocking=True,
                )
            )
        elif time_utc is None and TIME_ANCHOR.search(norm(clean)):
            errors.append(
                FieldError(
                    field="event_time_utc",
                    code="INVALID_TIME",
                    message="Ngày giờ không hợp lệ hoặc thiếu giờ.",
                    blocking=True,
                )
            )

    extracted = ExtractedFields(
        container_number=container,
        size_type_code=size,
        teu=teu,  # type: ignore[arg-type]  # classify_size_type yields 1, 2 or None
        issuer_code=issuer,
        transaction_type=transaction,
        node_id=settings.nodes().node_id(
            issuer, transaction.value if transaction else None
        ),
        event_time_utc=time_utc,
        event_time_raw=time_raw,
        vehicle_mode=_vehicle(values.get("vehicle")),
    )
    field_labels = {
        "container_number": "container_number",
        "size_type_code": "size_type_code",
        "issuer_code": "issuer_code",
        "transaction_type": "transaction",
        "event_time_utc": "event_time",
        "event_time_raw": "event_time",
        "vehicle_mode": "vehicle",
    }
    # Redaction preserves line count. Scores belong to the supporting OCR row,
    # not to the average of unrelated rows on the document. They are engine
    # scores, not calibrated probabilities of semantic correctness.
    scores = dict(zip(clean.splitlines(), line_confidences, strict=False))
    confidence = {
        name: scores.get(lines.get(field_labels[name], ""), base_confidence)
        for name, value in extracted.model_dump().items()
        if name not in ("teu", "node_id") and value not in (None, "")
    }
    if container is not None and "container_number" not in lines and scores:
        supporting = [
            score for line, score in scores.items() if _container(line, "") == container
        ]
        if supporting:
            confidence["container_number"] = min(supporting)
    return ExtractionResult(
        fields=extracted,
        confidence=confidence,
        errors=errors,
        synthetic_marker="SYNTHETIC" in norm(text),
        raw_container=raw_container,
        multiple_containers=len(_container_tokens(clean)) > 1,
    )
