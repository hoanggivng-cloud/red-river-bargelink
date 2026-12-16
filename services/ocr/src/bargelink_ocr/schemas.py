"""Request/response models for the OCR service (contract v0.3-proposed).

Design rules (see docs/api/ocr-contract.md):
- OCR only ever proposes records: ``status`` is always ``pending``.
- There is deliberately no field for licence plates or customer names.
- Times are ISO-8601 UTC strings ending in ``Z``.
"""

from datetime import datetime
from enum import StrEnum
from typing import Annotated, Literal, Self

from pydantic import AfterValidator, BaseModel, ConfigDict, Field, model_validator

from bargelink_ocr import settings
from bargelink_ocr.limits import MAX_TRAVEL_RECORDS

CONTRACT_VERSION = "0.3-proposed"
UTC_PATTERN = r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$"


def _calendar_time(value: str) -> str:
    datetime.strptime(value, "%Y-%m-%dT%H:%M:%SZ")
    return value


UtcTimestamp = Annotated[
    str, Field(pattern=UTC_PATTERN), AfterValidator(_calendar_time)
]


def _season(value: str) -> str:
    if value not in settings.seasons():
        raise ValueError("unknown season")
    return value


def _data_status(value: str) -> str:
    if value not in settings.data_statuses():
        raise ValueError("unknown data_status")
    return value


# Allowed values come from config/enums.json, so they change without code edits.
Season = Annotated[
    str,
    AfterValidator(_season),
    Field(json_schema_extra={"enum": list(settings.seasons())}),
]
DataStatus = Annotated[
    str,
    AfterValidator(_data_status),
    Field(json_schema_extra={"enum": list(settings.data_statuses())}),
]


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class SourceKind(StrEnum):
    PDF_TEXT = "pdf_text"
    PDF_SCAN = "pdf_scan"
    IMAGE = "image"


class RecordStatus(StrEnum):
    PENDING = "pending"
    CONFIRMED = "confirmed"
    REJECTED = "rejected"


class TransactionType(StrEnum):
    GATE_OUT = "GATE_OUT"  # xuất khỏi cổng ICD
    GATE_IN = "GATE_IN"  # vào cổng/hạ bãi cảng
    BARGE_LOAD = "BARGE_LOAD"  # xếp lên sà lan tại bến
    BARGE_DISCHARGE = "BARGE_DISCHARGE"  # dỡ khỏi sà lan tại bến


class VehicleMode(StrEnum):
    TRUCK = "truck"
    BARGE = "barge"
    UNKNOWN = "unknown"


class ExtractedFields(Strict):
    """All fields nullable: a missing field is reported, never guessed."""

    container_number: str | None = None
    size_type_code: str | None = None
    teu: Literal[1, 2] | None = None
    issuer_code: str | None = None
    transaction_type: TransactionType | None = None
    node_id: str | None = None  # derived from issuer_code + event, see nodes.json
    event_time_utc: UtcTimestamp | None = None
    event_time_raw: str | None = None
    vehicle_mode: VehicleMode | None = None


class FieldError(Strict):
    field: str
    code: str
    message: str
    blocking: bool


class Suggestion(Strict):
    """A hint the user may accept by hand; never applied automatically."""

    field: str
    value: str
    reason: str


class EngineInfo(Strict):
    name: str
    version: str


class EirRecord(Strict):
    page: int = Field(ge=1)
    status: Literal[RecordStatus.PENDING] = RecordStatus.PENDING
    extracted_fields: ExtractedFields
    confidence_by_field: dict[str, float]
    validation_errors: list[FieldError]
    suggestions: list[Suggestion]
    needs_review_fields: list[str]
    review_required: bool
    review_reasons: list[str]
    can_confirm: bool
    masked_image: str | None = None  # file name in the storage dir, if stored


class ExtractResponse(Strict):
    contract_version: str
    file_id: str
    content_sha256: str = Field(pattern=r"^[0-9a-f]{64}$")
    source_kind: SourceKind
    page_count: int = Field(ge=1)
    engine: EngineInfo
    timings_ms: dict[str, float]
    synthetic_marker_detected: bool
    records: list[EirRecord]


class ValidateRequest(Strict):
    extracted_fields: ExtractedFields
    event_time_confirmed: bool = False  # the user has checked the event time


class ValidateResponse(Strict):
    contract_version: str
    validation_errors: list[FieldError]
    suggestions: list[Suggestion]
    review_required: bool
    review_reasons: list[str]
    can_confirm: bool


# ---- travel times -----------------------------------------------------------


class TravelRules(Strict):
    """Omitted values come from config/transit_bounds.json (PLACEHOLDER)."""

    min_hours: float = Field(
        default_factory=lambda: settings.transit_bounds().min_hours,
        ge=0,
        allow_inf_nan=False,
    )
    max_hours: float = Field(
        default_factory=lambda: settings.transit_bounds().max_hours,
        gt=0,
        allow_inf_nan=False,
    )
    min_samples: int = Field(
        default_factory=lambda: settings.transit_bounds().min_samples, ge=1
    )

    @model_validator(mode="after")
    def ordered_bounds(self) -> Self:
        if self.min_hours > self.max_hours:
            raise ValueError("min_hours must not exceed max_hours")
        return self


class TravelRecord(Strict):
    record_id: str = Field(min_length=1, max_length=128)
    status: RecordStatus
    container_number: str
    issuer_code: str
    transaction_type: TransactionType
    event_time_utc: UtcTimestamp
    vehicle_mode: VehicleMode = VehicleMode.UNKNOWN
    data_status: DataStatus
    season: Season | None = None


class TravelTimeRequest(Strict):
    records: list[TravelRecord] = Field(max_length=MAX_TRAVEL_RECORDS)
    rules: TravelRules = Field(default_factory=TravelRules)

    @model_validator(mode="after")
    def unique_record_ids(self) -> Self:
        if len({r.record_id for r in self.records}) != len(self.records):
            raise ValueError("record_id must be unique within the request")
        return self


class ExcludeReason(StrEnum):
    NOT_CONFIRMED = "NOT_CONFIRMED"
    INVALID_CONTAINER = "INVALID_CONTAINER"
    DUPLICATE = "DUPLICATE"
    UNKNOWN_ISSUER = "UNKNOWN_ISSUER"
    NOT_APPLICABLE = "NOT_APPLICABLE"  # not an ICD GATE_OUT or port GATE_IN
    MISSING_COUNTERPART = "MISSING_COUNTERPART"
    NEGATIVE_TIME = "NEGATIVE_TIME"
    OUT_OF_RANGE = "OUT_OF_RANGE"


class ExcludedRecord(Strict):
    record_id: str
    reason: ExcludeReason


class LegMode(StrEnum):
    BARGE = "BARGE"
    TRUCK = "TRUCK"
    UNKNOWN = "UNKNOWN"


class TravelPair(Strict):
    container_number: str
    origin_record_id: str
    dest_record_id: str
    origin_node: str
    dest_node: str
    mode: LegMode
    depart_utc: UtcTimestamp
    arrive_utc: UtcTimestamp
    travel_hours: float
    season: Season | None = None
    data_status: DataStatus


class TravelCounts(Strict):
    received: int
    confirmed: int
    not_confirmed: int
    paired: int
    excluded: int


class SummaryRow(Strict):
    """F10 (P1): distribution per (leg, season, data status)."""

    origin_node: str
    dest_node: str
    mode: LegMode
    season: Season | None
    data_status: DataStatus
    n: int
    insufficient_data: bool
    min_hours: float | None = None
    mode_hours: float | None = None
    max_hours: float | None = None
    median_hours: float | None = None
    p95_hours: float | None = None
    histogram: list[int] | None = None
    histogram_edges: list[float] | None = None


class TravelTimeResponse(Strict):
    contract_version: str
    counts: TravelCounts
    pairs: list[TravelPair]
    excluded: list[ExcludedRecord]
    summary: list[SummaryRow]
