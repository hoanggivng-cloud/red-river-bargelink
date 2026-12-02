"""Pair ICD GATE_OUT with port GATE_IN receipts per container (pure function).

Hard rules:
- only records with status ``confirmed`` can enter a pair; everything else is
  excluded with NOT_CONFIRMED and never used as a counterpart;
- the thresholds come from the caller (``TravelRules``), nothing is hardcoded;
- no DB access: the caller sends the records and stores the result.
"""

from __future__ import annotations

from datetime import datetime

from bargelink_ocr.catalog import ISSUERS
from bargelink_ocr.errors import ErrorCode, OcrServiceError
from bargelink_ocr.iso6346 import validate_container_number
from bargelink_ocr.schemas import (
    CONTRACT_VERSION,
    DataLabel,
    ExcludedRecord,
    ExcludeReason,
    RecordStatus,
    TransactionType,
    TravelCounts,
    TravelPair,
    TravelRecord,
    TravelRules,
    TravelTimeRequest,
    TravelTimeResponse,
)
from bargelink_ocr.stats import summarize_pairs

TIME_FORMAT = "%Y-%m-%dT%H:%M:%SZ"


def _when(record: TravelRecord) -> datetime:
    return datetime.strptime(record.event_time_utc, TIME_FORMAT)


def _eligible(
    records: list[TravelRecord], reasons: dict[str, ExcludeReason]
) -> list[TravelRecord]:
    """Apply per-record rules; fill ``reasons`` for rejected records."""
    keep: list[TravelRecord] = []
    seen: set[tuple[str, str, str, str]] = set()
    for r in records:
        if r.record_id in reasons:
            continue
        if r.status is not RecordStatus.CONFIRMED:
            reasons[r.record_id] = ExcludeReason.NOT_CONFIRMED
        elif not validate_container_number(r.container_number):
            reasons[r.record_id] = ExcludeReason.INVALID_CONTAINER
        elif r.issuer_code not in ISSUERS:
            reasons[r.record_id] = ExcludeReason.UNKNOWN_ISSUER
        elif not (
            (
                r.transaction_type is TransactionType.GATE_OUT
                and ISSUERS[r.issuer_code] == "ICD"
            )
            or (
                r.transaction_type is TransactionType.GATE_IN
                and ISSUERS[r.issuer_code] == "PORT"
            )
        ):
            reasons[r.record_id] = ExcludeReason.NOT_APPLICABLE
        else:
            key = (
                r.container_number,
                r.issuer_code,
                r.transaction_type.value,
                r.event_time_utc,
            )
            if key in seen:
                reasons[r.record_id] = ExcludeReason.DUPLICATE
            else:
                seen.add(key)
                keep.append(r)
    return keep


def _label(a: TravelRecord, b: TravelRecord) -> DataLabel:
    synthetic = DataLabel.SYNTHETIC in (a.data_label, b.data_label)
    return DataLabel.SYNTHETIC if synthetic else DataLabel.REAL


def match_travel_times(
    records: list[TravelRecord], rules: TravelRules
) -> TravelTimeResponse:
    reasons: dict[str, ExcludeReason] = {}
    # Reject ambiguous identity, including for direct Python callers. Distinct
    # ids describing the same receipt are handled below as DUPLICATE instead.
    if len({r.record_id for r in records}) != len(records):
        raise OcrServiceError(
            ErrorCode.INVALID_REQUEST, "record_id phải duy nhất trong yêu cầu."
        )
    deduped = records
    eligible = _eligible(deduped, reasons)

    by_container: dict[str, list[TravelRecord]] = {}
    for r in eligible:
        by_container.setdefault(r.container_number, []).append(r)

    pairs: list[TravelPair] = []
    for container, group in by_container.items():
        events = sorted(group, key=lambda r: (_when(r), r.record_id))
        open_origin: TravelRecord | None = None
        leftovers: list[TravelRecord] = []
        for e in events:
            if e.transaction_type is TransactionType.GATE_OUT:
                if open_origin is not None:  # previous origin never got a port receipt
                    leftovers.append(open_origin)
                open_origin = e
                continue
            if open_origin is None:
                leftovers.append(e)
                continue
            hours = round((_when(e) - _when(open_origin)).total_seconds() / 3600, 4)
            if hours < rules.min_hours or hours > rules.max_hours:
                reasons[open_origin.record_id] = ExcludeReason.OUT_OF_RANGE
                reasons[e.record_id] = ExcludeReason.OUT_OF_RANGE
            else:
                pairs.append(
                    TravelPair(
                        container_number=container,
                        origin_record_id=open_origin.record_id,
                        dest_record_id=e.record_id,
                        origin_issuer=open_origin.issuer_code,
                        dest_issuer=e.issuer_code,
                        depart_utc=open_origin.event_time_utc,
                        arrive_utc=e.event_time_utc,
                        travel_hours=hours,
                        season=e.season or open_origin.season,
                        data_label=_label(open_origin, e),
                    )
                )
            open_origin = None
        if open_origin is not None:
            leftovers.append(open_origin)
        # A leftover port receipt dated BEFORE a leftover ICD receipt means the
        # times contradict each other (NEGATIVE_TIME); otherwise it is just missing.
        origins = [
            r for r in leftovers if r.transaction_type is TransactionType.GATE_OUT
        ]
        dests = [r for r in leftovers if r.transaction_type is TransactionType.GATE_IN]
        negative: set[str] = set()
        # Both lists ascend in time, so one forward pointer is enough (O(n log n)):
        # an origin not later than this receipt is not later than any following one.
        later_origins = sorted(origins, key=_when)
        i = 0
        for d in sorted(dests, key=_when):
            arrived = _when(d)
            while i < len(later_origins) and _when(later_origins[i]) <= arrived:
                i += 1
            if i == len(later_origins):
                break
            negative.update({d.record_id, later_origins[i].record_id})
            i += 1
        for r in leftovers:
            reasons[r.record_id] = (
                ExcludeReason.NEGATIVE_TIME
                if r.record_id in negative
                else ExcludeReason.MISSING_COUNTERPART
            )

    excluded = [
        ExcludedRecord(record_id=r.record_id, reason=reasons[r.record_id])
        for r in deduped
        if r.record_id in reasons
    ]
    confirmed = sum(1 for r in deduped if r.status is RecordStatus.CONFIRMED)
    counts = TravelCounts(
        received=len(records),
        confirmed=confirmed,
        not_confirmed=len(deduped) - confirmed,
        paired=len(pairs),
        excluded=len(excluded),
    )
    return TravelTimeResponse(
        contract_version=CONTRACT_VERSION,
        counts=counts,
        pairs=pairs,
        excluded=excluded,
        summary=summarize_pairs(pairs, rules.min_samples),
    )


def match_request(body: TravelTimeRequest) -> TravelTimeResponse:
    return match_travel_times(body.records, body.rules)
