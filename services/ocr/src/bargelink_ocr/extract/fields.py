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
    "transaction": ("LOAI GIAO DICH", "TRANSACTION"),
    "event_time": ("NGAY GIO", "DATE-TIME", "DATE/TIME", "DATE TIME", "THOI GIAN"),
    "vehicle": ("PHUONG TIEN", "VEHICLE"),
}
FUZZY_LABEL_RATIO = 0.85
# Three owner letters + U/J/Z + 7 alphanumerics (look-alikes allowed, checked later).
CONTAINER_TOKEN = re.compile(r"[A-Z]{3}[UJZ][ \-]?[A-Z0-9]{6}[ \-]?[A-Z0-9]")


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


def _after_label(line: str) -> str:
    """Text after the first colon, or the whole line when OCR dropped the colon."""
    head, sep, value = line.partition(":")
    return value.strip() if sep else line.strip()


def _container_tokens(text: str) -> list[str]:
    """Distinct container-shaped numbers in the text, in order of appearance."""
    found: dict[str, None] = {}
    for line in text.splitlines():
        for m in CONTAINER_TOKEN.finditer(norm(line)):
            found[re.sub(r"[^A-Z0-9]", "", m.group(0))] = None
    return list(found)


def _container(line: str | None, text: str) -> str | None:
    # A labelled line that holds no container-shaped value is NOT a licence to take
    # a number from some other line (remark, booking, previous container): report
    # it as unreadable instead and let a person look at the page.
    sources = (norm(line),) if line else (norm(text),)
    for source in sources:
        m = CONTAINER_TOKEN.search(source)
        if m:
            return re.sub(r"[^A-Z0-9]", "", m.group(0))
    if line:  # labelled but unreadable: keep what is there so validation reports it
        tail = re.sub(r"[^A-Z0-9]", "", norm(_after_label(line)))
        return tail[-12:] or None
    return None


def _transaction(raw: str | None) -> TransactionType | None:
    if not raw:
        return None
    value = norm(raw)
    hits = {
        TransactionType(name)
        for name, event in settings.nodes().events.items()
        if event.pattern.search(value)
    }
    return hits.pop() if len(hits) == 1 else None


def _vehicle(raw: str | None) -> VehicleMode:
    value = norm(raw or "")
    if "SA LAN" in value or "BARGE" in value:
        return VehicleMode.BARGE
    if re.search(r"\bXE\b|TRUCK|DAU KEO|TRACTOR", value):
        return VehicleMode.TRUCK
    return VehicleMode.UNKNOWN


def extract_fields(
    text: str,
    *,
    base_confidence: float = 1.0,
    line_confidences: tuple[float, ...] = (),
) -> ExtractionResult:
    """Extract fields from page text. Plates/customers are redacted first."""
    clean = redact_text(text)
    lines = _label_lines(clean)
    errors: list[FieldError] = []

    raw_container = _container(lines.get("container_number"), clean)
    container = (
        raw_container
        if raw_container and CONTAINER_STRICT.fullmatch(raw_container)
        else None
    )

    size = None
    if "size_type_code" in lines:
        m = SIZE_TYPE_TOKEN.search(norm(lines["size_type_code"]))
        size = m.group(1) if m else None
    teu = classify_size_type(size).teu if size else None

    issuer = None
    if "issuer_code" in lines:
        issuer_text = norm(_after_label(lines["issuer_code"]))
        m = ISSUER_TOKEN.search(issuer_text)
        issuer = m.group(1) if m else issuer_text[:30] or None

    transaction = _transaction(lines.get("transaction"))
    if "transaction" in lines and transaction is None:
        errors.append(
            FieldError(
                field="transaction_type",
                code="UNKNOWN_TRANSACTION",
                message="Không nhận diện được loại giao dịch.",
                blocking=True,
            )
        )

    time_raw, time_utc = None, None
    if "event_time" in lines:
        time_raw, time_utc = find_event_time(lines["event_time"])
        if time_utc is None:
            time_raw = _after_label(lines["event_time"]) or None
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
        vehicle_mode=_vehicle(lines.get("vehicle")),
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
