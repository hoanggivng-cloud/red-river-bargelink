"""Field validation: blocking errors, review reasons, suggestions, can_confirm.

``can_confirm`` is never true on its own: a person must first confirm the event
time (``event_time_confirmed``). A correct check digit does not prove a correct
reading, so a container that is not in the planned list is flagged for review.
"""

from __future__ import annotations

from collections.abc import Iterable
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta

from bargelink_ocr import settings
from bargelink_ocr.catalog import classify_size_type, issuer_known
from bargelink_ocr.iso6346 import PREFIX, validate_container_number
from bargelink_ocr.schemas import (
    ExtractedFields,
    FieldError,
    Suggestion,
    VehicleMode,
)
from bargelink_ocr.suggestions import suggest_container, suggest_issuer

FIELD_NAMES = (
    "container_number",
    "size_type_code",
    "issuer_code",
    "transaction_type",
    "event_time_utc",
)

# Review reasons that describe the data itself (they set review_required).
NOT_IN_PLAN = "NOT_IN_PLAN"
PLAN_UNAVAILABLE = "PLAN_UNAVAILABLE"
SECOND_PASS_READ = "SECOND_PASS_READ"
# PROPOSED addition to the v0.3 review reasons (TV3-OCR-01): not yet agreed with TV5.
MULTIPLE_CONTAINER_NUMBERS = "MULTIPLE_CONTAINER_NUMBERS"
# Always present until a person confirms the time.
EVENT_TIME_UNCONFIRMED = "EVENT_TIME_UNCONFIRMED"


@dataclass(frozen=True)
class ReviewConfig:
    confidence_threshold: float = 0.80
    min_time: datetime = datetime(2020, 1, 1, tzinfo=UTC)
    future_tolerance: timedelta = timedelta(days=30)


_DEFAULT_REVIEW_CONFIG = ReviewConfig()


@dataclass
class ValidationResult:
    errors: list[FieldError] = field(default_factory=list)
    suggestions: list[Suggestion] = field(default_factory=list)
    needs_review: list[str] = field(default_factory=list)
    review_reasons: list[str] = field(default_factory=list)
    event_time_confirmed: bool = False

    @property
    def fields_ok(self) -> bool:
        """No blocking field error (says nothing about human confirmation)."""
        return not any(e.blocking for e in self.errors)

    @property
    def review_required(self) -> bool:
        return any(r != EVENT_TIME_UNCONFIRMED for r in self.review_reasons)

    @property
    def can_confirm(self) -> bool:
        return self.fields_ok and self.event_time_confirmed


def _err(name: str, code: str, message: str, blocking: bool = True) -> FieldError:
    return FieldError(field=name, code=code, message=message, blocking=blocking)


def _container_error(value: str) -> FieldError | None:
    if validate_container_number(value):
        return None
    if len(value) == 11 and PREFIX.fullmatch(value[:10]) and value[-1].isdigit():
        return _err(
            "container_number",
            "ISO6346_CHECK_DIGIT",
            "Chữ số kiểm tra ISO 6346 không khớp.",
        )
    return _err(
        "container_number",
        "ISO6346_SYNTAX",
        "Số container sai cú pháp ISO 6346 (3 chữ + U/J/Z + 7 số).",
    )


def validate_fields(
    fields: ExtractedFields,
    *,
    extraction_errors: Iterable[FieldError] = (),
    confidence: dict[str, float] | None = None,
    now: datetime | None = None,
    config: ReviewConfig = _DEFAULT_REVIEW_CONFIG,
    event_time_confirmed: bool = False,
    raw_container: str | None = None,
    second_pass: bool = False,
    multiple_containers: bool = False,
) -> ValidationResult:
    result = ValidationResult(event_time_confirmed=event_time_confirmed)
    already = {e.field for e in extraction_errors}
    result.errors.extend(extraction_errors)

    def missing(name: str) -> None:
        if name not in already:
            result.errors.append(
                _err(name, "MISSING_FIELD", f"Không tìm thấy trường {name} trên phiếu.")
            )

    if fields.container_number is None:
        if raw_container:  # something was read but it is not container-shaped
            result.errors.append(
                _err(
                    "container_number",
                    "ISO6346_SYNTAX",
                    "Ô số container không đọc ra đúng mẫu 3 chữ + U/J/Z + 7 số.",
                )
            )
            hint = suggest_container(raw_container)
            if hint is not None:
                result.suggestions.append(hint)
        else:
            missing("container_number")
    elif (e := _container_error(fields.container_number)) is not None:
        result.errors.append(e)
        hint = suggest_container(fields.container_number)
        if hint is not None:
            result.suggestions.append(hint)
    else:
        plan = settings.planned_containers()
        if plan is None:
            result.review_reasons.append(PLAN_UNAVAILABLE)
        elif fields.container_number not in plan:
            result.review_reasons.append(NOT_IN_PLAN)

    if second_pass:
        result.review_reasons.append(SECOND_PASS_READ)
    if multiple_containers:
        result.review_reasons.append(MULTIPLE_CONTAINER_NUMBERS)
    if not event_time_confirmed:
        result.review_reasons.append(EVENT_TIME_UNCONFIRMED)

    if fields.size_type_code is None:
        missing("size_type_code")
    else:
        info = classify_size_type(fields.size_type_code)
        if not info.known:
            result.errors.append(
                _err(
                    "size_type_code",
                    "UNKNOWN_SIZE_TYPE",
                    "Mã kích cỡ/loại không hợp lệ.",
                )
            )
        elif not info.dry or info.teu is None:
            result.errors.append(
                _err(
                    "size_type_code",
                    "OUT_OF_SCOPE_EQUIPMENT",
                    "Chỉ hỗ trợ container khô 20/40 ft.",
                )
            )
        elif fields.teu != info.teu:
            result.errors.append(
                _err("size_type_code", "TEU_MISMATCH", "TEU không khớp mã kích cỡ.")
            )

    if fields.issuer_code is None:
        missing("issuer_code")
    elif not issuer_known(fields.issuer_code):
        result.errors.append(
            _err("issuer_code", "UNKNOWN_ISSUER", "Nơi phát không có trong danh mục.")
        )
        issuer_hint = suggest_issuer(fields.issuer_code)
        if issuer_hint is not None:
            result.suggestions.append(issuer_hint)

    if fields.transaction_type is None:
        missing("transaction_type")

    if fields.event_time_utc is None:
        missing("event_time_utc")
    else:
        when = datetime.strptime(fields.event_time_utc, "%Y-%m-%dT%H:%M:%SZ").replace(
            tzinfo=UTC
        )
        reference = now or datetime.now(UTC)
        if reference.tzinfo is None:  # a naive reference time is taken as UTC
            reference = reference.replace(tzinfo=UTC)
        limit = reference + config.future_tolerance
        if when < config.min_time or when > limit:
            result.errors.append(
                _err(
                    "event_time_utc",
                    "TIME_OUT_OF_RANGE",
                    "Ngày giờ nằm ngoài khoảng hợp lý.",
                )
            )

    if fields.vehicle_mode in (None, VehicleMode.UNKNOWN):
        result.errors.append(
            _err(
                "vehicle_mode",
                "VEHICLE_UNKNOWN",
                "Chưa phân loại được xe hay sà lan.",
                blocking=False,
            )
        )

    flagged = {e.field for e in result.errors}
    low = {
        name
        for name, score in (confidence or {}).items()
        if score < config.confidence_threshold
    }
    if not event_time_confirmed:
        flagged.add("event_time_utc")
    if NOT_IN_PLAN in result.review_reasons or second_pass or multiple_containers:
        flagged.add("container_number")
    result.needs_review = [
        n for n in (*FIELD_NAMES, "vehicle_mode") if n in flagged | low
    ]
    return result
