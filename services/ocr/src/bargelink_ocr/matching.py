"""Pair origin and destination receipts per container (pure function).

Hard rules:
- only records with status ``confirmed`` can enter a pair; everything else is
  excluded with NOT_CONFIRMED and never used as a counterpart;
- nodes and events come from config/nodes.json, thresholds from the request (or
  config/transit_bounds.json when omitted);
- gate events pair with gate events, barge load with barge discharge;
- no DB access: the caller sends the records and stores the result.
"""

from __future__ import annotations

from datetime import datetime

from bargelink_ocr import settings
from bargelink_ocr.errors import ErrorCode, OcrServiceError
from bargelink_ocr.iso6346 import validate_container_number
from bargelink_ocr.schemas import (
    CONTRACT_VERSION,
    ExcludedRecord,
    ExcludeReason,
    LegMode,
    RecordStatus,
    TravelCounts,
    TravelPair,
    TravelRecord,
    TravelRules,
    TravelTimeRequest,
    TravelTimeResponse,
    VehicleMode,
)
from bargelink_ocr.stats import summarize_pairs

TIME_FORMAT = "%Y-%m-%dT%H:%M:%SZ"


def _when(record: TravelRecord) -> datetime:
    return datetime.strptime(record.event_time_utc, TIME_FORMAT)


def _is_origin(record: TravelRecord) -> bool:
    return settings.nodes().events[record.transaction_type.value].role == "origin"


def _node(record: TravelRecord) -> str:
    node = settings.nodes().node_id(record.issuer_code, record.transaction_type.value)
    assert node is not None  # _eligible guarantees it
    return node


def _eligible(
    records: list[TravelRecord], reasons: dict[str, ExcludeReason]
) -> list[TravelRecord]:
    """Apply per-record rules; fill ``reasons`` for rejected records."""
    cfg = settings.nodes()
    keep: list[TravelRecord] = []
    seen: set[tuple[str, str, str, str]] = set()
    for r in records:
        event = cfg.events.get(r.transaction_type.value)
        if r.status is not RecordStatus.CONFIRMED:
            reasons[r.record_id] = ExcludeReason.NOT_CONFIRMED
        elif not validate_container_number(r.container_number):
            reasons[r.record_id] = ExcludeReason.INVALID_CONTAINER
        elif r.issuer_code not in cfg.facilities:
            reasons[r.record_id] = ExcludeReason.UNKNOWN_ISSUER
        elif (
            event is None
            or cfg.facilities[r.issuer_code] != event.facility_type
            or cfg.node_id(r.issuer_code, r.transaction_type.value) is None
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


def _status(a: TravelRecord, b: TravelRecord) -> str:
    order = settings.data_statuses()
    return min((a.data_status, b.data_status), key=order.index)


def _mode(origin: TravelRecord) -> LegMode:
    kind = settings.nodes().events[origin.transaction_type.value].node_kind
    if kind == "BERTH":
        return LegMode.BARGE
    return {
        VehicleMode.BARGE: LegMode.BARGE,
        VehicleMode.TRUCK: LegMode.TRUCK,
    }.get(origin.vehicle_mode, LegMode.UNKNOWN)


def _leftover_reasons(
    leftovers: list[TravelRecord], reasons: dict[str, ExcludeReason]
) -> None:
    """A leftover destination dated BEFORE a leftover origin means the times
    contradict each other (NEGATIVE_TIME); otherwise it is just missing."""
    origins = sorted((r for r in leftovers if _is_origin(r)), key=_when)
    dests = sorted((r for r in leftovers if not _is_origin(r)), key=_when)
    negative: set[str] = set()
    # Both lists ascend in time, so one forward pointer is enough (O(n log n)):
    # an origin not later than this receipt is not later than any following one.
    i = 0
    for d in dests:
        arrived = _when(d)
        while i < len(origins) and _when(origins[i]) <= arrived:
            i += 1
        if i == len(origins):
            break
        negative.update({d.record_id, origins[i].record_id})
        i += 1
    for r in leftovers:
        reasons[r.record_id] = (
            ExcludeReason.NEGATIVE_TIME
            if r.record_id in negative
            else ExcludeReason.MISSING_COUNTERPART
        )


def match_travel_times(
    records: list[TravelRecord], rules: TravelRules
) -> TravelTimeResponse:
    # Reject ambiguous identity, including for direct Python callers. Distinct
    # ids describing the same receipt are handled below as DUPLICATE instead.
    if len({r.record_id for r in records}) != len(records):
        raise OcrServiceError(
            ErrorCode.INVALID_REQUEST, "record_id phải duy nhất trong yêu cầu."
        )
    reasons: dict[str, ExcludeReason] = {}
    eligible = _eligible(records, reasons)

    groups: dict[tuple[str, str], list[TravelRecord]] = {}
    for r in eligible:
        kind = settings.nodes().events[r.transaction_type.value].node_kind
        groups.setdefault((r.container_number, kind), []).append(r)

    pairs: list[TravelPair] = []
    for (container, _kind), group in groups.items():
        events = sorted(group, key=lambda r: (_when(r), r.record_id))
        open_origin: TravelRecord | None = None
        leftovers: list[TravelRecord] = []
        for e in events:
            if _is_origin(e):
                if open_origin is not None:  # previous origin never got a partner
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
                        origin_node=_node(open_origin),
                        dest_node=_node(e),
                        mode=_mode(open_origin),
                        depart_utc=open_origin.event_time_utc,
                        arrive_utc=e.event_time_utc,
                        travel_hours=hours,
                        season=e.season or open_origin.season,
                        data_status=_status(open_origin, e),
                    )
                )
            open_origin = None
        if open_origin is not None:
            leftovers.append(open_origin)
        _leftover_reasons(leftovers, reasons)

    excluded = [
        ExcludedRecord(record_id=r.record_id, reason=reasons[r.record_id])
        for r in records
        if r.record_id in reasons
    ]
    confirmed = sum(1 for r in records if r.status is RecordStatus.CONFIRMED)
    counts = TravelCounts(
        received=len(records),
        confirmed=confirmed,
        not_confirmed=len(records) - confirmed,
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
