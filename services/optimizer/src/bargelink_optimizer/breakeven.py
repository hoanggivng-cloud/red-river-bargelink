"""F4 – single-lot break-even: direct road vs multimodal (truck + ICD + barge).

Domain calculation only: no HTTP, no I/O, no tariffs. Specification:
docs/model/f4-breakeven-spec.md (TV1 draft; the HTTP contract is pending TV5).

Exact arithmetic uses Fraction. Rounding happens only in ``BreakevenResult.to_dict``:
VND half-up to whole VND, ratios as exact "a/b" strings. Decisions compare exact
values, never rounded ones.
"""

from __future__ import annotations

import math
from collections.abc import Mapping, Sequence
from dataclasses import dataclass, field
from decimal import ROUND_HALF_UP, Decimal, InvalidOperation
from enum import StrEnum
from fractions import Fraction
from functools import partial
from typing import Any

from bargelink_optimizer.units import TEU_20FT, TEU_40FT


class ContainerType(StrEnum):
    FT20 = "20FT"
    FT40 = "40FT"


TEU_PER_CONTAINER: dict[ContainerType, int] = {
    ContainerType.FT20: TEU_20FT,
    ContainerType.FT40: TEU_40FT,
}


class Alternative(StrEnum):
    ROAD = "ROAD"  # direct truck KCN -> port
    MULTIMODAL = "MULTIMODAL"  # truck KCN -> ICD, handling, barge -> port
    COMMON = "COMMON"  # paid identically by both, counted once in each total


class CostBasis(StrEnum):
    PER_CONTAINER = "PER_CONTAINER"
    PER_TEU = "PER_TEU"
    PER_TRIP = "PER_TRIP"  # barge trips only
    PER_LOT = "PER_LOT"


CANONICAL_UNIT: dict[CostBasis, str] = {
    CostBasis.PER_CONTAINER: "VND/container",
    CostBasis.PER_TEU: "VND/TEU",
    CostBasis.PER_TRIP: "VND/trip",
    CostBasis.PER_LOT: "VND/lot",
}


class DataStatus(StrEnum):
    REAL = "real"
    ESTIMATED = "estimated"
    SYNTHETIC = "synthetic"


_STATUS_RANK = {DataStatus.REAL: 0, DataStatus.ESTIMATED: 1, DataStatus.SYNTHETIC: 2}


class Status(StrEnum):
    OK = "OK"
    NO_BREAKEVEN = "NO_BREAKEVEN"
    BARGE_RISK_INFEASIBLE = "BARGE_RISK_INFEASIBLE"
    BARGE_CAPACITY_INFEASIBLE = "BARGE_CAPACITY_INFEASIBLE"
    INSUFFICIENT_DATA = "INSUFFICIENT_DATA"


class Recommendation(StrEnum):
    ROAD = "ROAD"
    MULTIMODAL = "MULTIMODAL"
    INDIFFERENT = "INDIFFERENT"


class BreakevenInputError(ValueError):
    """Rejected input. ``code`` is INVALID_INPUT, COST_UNIT_MISMATCH,
    DUPLICATE_COST_ITEM or SYNTHETIC_NOT_ALLOWED."""

    def __init__(self, code: str, message: str) -> None:
        super().__init__(f"{code}: {message}")
        self.code = code


def _invalid(message: str) -> BreakevenInputError:
    return BreakevenInputError("INVALID_INPUT", message)


def _exact(value: object, name: str) -> Fraction:
    """Convert int/str/Decimal/float to an exact Fraction; floats via their repr."""
    if isinstance(value, bool) or value is None:
        raise _invalid(f"{name} must be a number")
    if isinstance(value, Fraction | int):
        return Fraction(value)
    if isinstance(value, float | str | Decimal):
        try:
            d = Decimal(str(value).strip())
        except InvalidOperation as exc:
            raise _invalid(f"{name} is not a number: {value!r}") from exc
        if not d.is_finite():
            raise _invalid(f"{name} must be finite")
        return Fraction(d)
    raise _invalid(f"{name} has unsupported type {type(value).__name__}")


def _count(value: object, name: str) -> int:
    if isinstance(value, bool) or not isinstance(value, int):
        raise _invalid(f"{name} must be an integer")
    if value < 0:
        raise _invalid(f"{name} must be >= 0")
    return value


@dataclass(frozen=True)
class CostItem:
    item_id: str
    applies_to: Alternative
    basis: CostBasis
    unit: str
    amount_vnd: object | None  # None = unknown -> INSUFFICIENT_DATA
    status: DataStatus
    container_type: ContainerType | None = None  # PER_CONTAINER only
    source_id: str | None = None


@dataclass(frozen=True)
class RiskInput:
    miss_probability: object | None
    penalty_vnd_per_container: object | None
    risk_beta: object | None
    status: DataStatus


@dataclass(frozen=True)
class BreakevenInput:
    lot_id: str
    containers: Mapping[ContainerType, int]
    cost_items: Sequence[CostItem]
    barge_capacity_teu: int | None
    capacity_status: DataStatus
    risk: RiskInput
    scan_max_containers: int | None = None


@dataclass(frozen=True)
class BreakevenResult:
    lot_id: str
    status: Status
    recommendation: Recommendation | None
    data_status: DataStatus
    containers: dict[ContainerType, int]
    total_teu: int
    barge_trips: int | None = None
    road_cost_vnd: Fraction | None = None
    multimodal_cost_vnd: Fraction | None = None
    common_cost_vnd: Fraction | None = None
    delta_vnd: Fraction | None = None  # road - multimodal; > 0 favours MULTIMODAL
    unit_margin_vnd_per_container: Fraction | None = None
    fixed_difference_vnd: Fraction | None = None
    trip_fixed_cost_vnd: Fraction | None = None
    breakeven_containers_continuous: Fraction | None = None
    breakeven_min_containers: int | None = None
    max_miss_probability_for_breakeven: Fraction | None = None
    multimodal_win_ranges: list[tuple[int, int]] | None = None
    missing_inputs: list[str] = field(default_factory=list)
    notes: list[str] = field(default_factory=list)

    def to_dict(self) -> dict[str, Any]:
        def vnd(x: Fraction | None) -> int | None:
            if x is None:
                return None
            q = Decimal(x.numerator) / Decimal(x.denominator)
            return int(q.quantize(Decimal(1), rounding=ROUND_HALF_UP))

        def ratio(x: Fraction | None) -> str | None:
            if x is None:
                return None
            return str(x.numerator) if x.denominator == 1 else str(x)

        return {
            "lot_id": self.lot_id,
            "status": self.status.value,
            "recommendation": self.recommendation and self.recommendation.value,
            "data_status": self.data_status.value,
            "containers": {k.value: v for k, v in self.containers.items()},
            "total_teu": self.total_teu,
            "barge_trips": self.barge_trips,
            "road_cost_vnd": vnd(self.road_cost_vnd),
            "multimodal_cost_vnd": vnd(self.multimodal_cost_vnd),
            "common_cost_vnd": vnd(self.common_cost_vnd),
            "delta_vnd": vnd(self.delta_vnd),
            "unit_margin_vnd_per_container": vnd(self.unit_margin_vnd_per_container),
            "fixed_difference_vnd": vnd(self.fixed_difference_vnd),
            "trip_fixed_cost_vnd": vnd(self.trip_fixed_cost_vnd),
            "breakeven_containers_continuous": ratio(
                self.breakeven_containers_continuous
            ),
            "breakeven_min_containers": self.breakeven_min_containers,
            "max_miss_probability_for_breakeven": ratio(
                self.max_miss_probability_for_breakeven
            ),
            "multimodal_win_ranges": (
                None
                if self.multimodal_win_ranges is None
                else [list(r) for r in self.multimodal_win_ranges]
            ),
            "missing_inputs": list(self.missing_inputs),
            "notes": list(self.notes),
        }


# ---------------------------------------------------------------- discrete steps


def barge_trips_required(n20: int, n40: int, capacity_teu: int) -> int | None:
    """Minimum dedicated barge trips; None if one container cannot fit.

    TEU-only division under-counts when capacity is odd: a 40ft box cannot use the
    last free TEU. With k = floor(Q/2) boxes of 40ft per trip, the minimum is
    max(ceil(T/Q), ceil(n40/k)); 20ft boxes always fill the remaining slots.
    """
    if n20 < 0 or n40 < 0:
        raise _invalid("container counts must be >= 0")
    if n20 + n40 == 0:
        return 0
    if capacity_teu < TEU_20FT or (n40 > 0 and capacity_teu < TEU_40FT):
        return None
    total = n20 * TEU_20FT + n40 * TEU_40FT
    trips = math.ceil(total / capacity_teu)
    if n40:
        trips = max(trips, math.ceil(n40 / (capacity_teu // TEU_40FT)))
    return trips


def _ceil(x: Fraction) -> int:
    return -((-x.numerator) // x.denominator)


def min_breakeven_containers(
    margin: Fraction, fixed_difference: Fraction, trip_cost: Fraction, per_trip: int
) -> int | None:
    """Smallest n >= 1 with b + a*n - f*ceil(n/c) >= 0 (a margin, b fixed diff,
    f trip cost, c containers per trip).

    Closed form per trip regime k (n in ((k-1)c, kc]); never scans unboundedly.
    """
    if per_trip < 1:
        return None
    a, b, f, c = margin, fixed_difference, trip_cost, per_trip
    if a <= 0:
        # Non-increasing in n (a <= 0, trips non-decreasing): best case is n = 1.
        return 1 if b + a - f >= 0 else None
    g = c * a - f  # change of the best (full-load) value from one regime to the next
    if g > 0:
        k = max(1, _ceil(-b / g))
    elif g + b >= 0:  # only regime 1 can be feasible when g <= 0
        k = 1
    else:
        return None
    return max((k - 1) * c + 1, _ceil((k * f - b) / a), 1)


# ---------------------------------------------------------------- calculation


def _worst(statuses: Sequence[DataStatus]) -> DataStatus:
    return max(statuses, key=_STATUS_RANK.__getitem__)


def _validate(inp: BreakevenInput) -> tuple[int, int]:
    unknown_types = set(inp.containers) - set(ContainerType)
    if unknown_types:
        raise _invalid(
            f"unsupported container type(s): {sorted(map(str, unknown_types))}"
        )
    n20 = _count(inp.containers.get(ContainerType.FT20, 0), "containers[20FT]")
    n40 = _count(inp.containers.get(ContainerType.FT40, 0), "containers[40FT]")
    if n20 + n40 == 0:
        raise _invalid("lot has zero containers; F4 needs at least one container")
    if inp.barge_capacity_teu is not None:
        _count(inp.barge_capacity_teu, "barge_capacity_teu")
    if (
        inp.scan_max_containers is not None
        and _count(inp.scan_max_containers, "scan_max_containers") < 1
    ):
        raise _invalid("scan_max_containers must be >= 1")
    seen: set[str] = set()
    for item in inp.cost_items:
        if not item.item_id:
            raise _invalid("cost item without item_id")
        if item.item_id in seen:
            raise BreakevenInputError(
                "DUPLICATE_COST_ITEM",
                f"{item.item_id} declared twice (double counting)",
            )
        seen.add(item.item_id)
        if item.unit != CANONICAL_UNIT[item.basis]:
            raise BreakevenInputError(
                "COST_UNIT_MISMATCH",
                f"{item.item_id}: basis {item.basis} requires unit "
                f"{CANONICAL_UNIT[item.basis]!r}, got {item.unit!r}",
            )
        if (
            item.basis is CostBasis.PER_TRIP
            and item.applies_to is not Alternative.MULTIMODAL
        ):
            raise _invalid(f"{item.item_id}: PER_TRIP is only defined for barge trips")
        if (
            item.container_type is not None
            and item.basis is not CostBasis.PER_CONTAINER
        ):
            raise _invalid(
                f"{item.item_id}: container_type only applies to PER_CONTAINER"
            )
        if item.amount_vnd is not None and _exact(item.amount_vnd, item.item_id) < 0:
            raise _invalid(f"{item.item_id}: amount_vnd must be >= 0")
    r = inp.risk
    for name, value in (
        ("miss_probability", r.miss_probability),
        ("risk_beta", r.risk_beta),
    ):
        if value is not None and not 0 <= _exact(value, name) <= 1:
            raise _invalid(f"{name} must be within [0, 1]")
    if (
        r.penalty_vnd_per_container is not None
        and _exact(r.penalty_vnd_per_container, "penalty_vnd_per_container") < 0
    ):
        raise _invalid("penalty_vnd_per_container must be >= 0")
    return n20, n40


def calculate_breakeven(
    inp: BreakevenInput, *, allow_synthetic: bool = False
) -> BreakevenResult:
    """Compare direct road vs multimodal for one lot. See module docstring."""
    n20, n40 = _validate(inp)
    containers = {ContainerType.FT20: n20, ContainerType.FT40: n40}
    n_total, teu = n20 + n40, n20 * TEU_20FT + n40 * TEU_40FT
    data_status = _worst(
        [i.status for i in inp.cost_items] + [inp.risk.status, inp.capacity_status]
    )
    if data_status is DataStatus.SYNTHETIC and not allow_synthetic:
        raise BreakevenInputError(
            "SYNTHETIC_NOT_ALLOWED", "synthetic inputs require allow_synthetic=True"
        )
    result = partial(
        BreakevenResult,
        lot_id=inp.lot_id,
        data_status=data_status,
        containers=containers,
        total_teu=teu,
    )

    missing = [
        f"cost_items[{i.item_id}].amount_vnd"
        for i in inp.cost_items
        if i.amount_vnd is None
    ]
    missing += [
        f"risk.{k}"
        for k in ("miss_probability", "penalty_vnd_per_container", "risk_beta")
        if getattr(inp.risk, k) is None
    ]
    if inp.barge_capacity_teu is None:
        missing.append("barge_capacity_teu")
    for alt in (Alternative.ROAD, Alternative.MULTIMODAL):
        if not any(i.applies_to is alt for i in inp.cost_items):
            missing.append(f"cost_items for {alt.value}")
    if missing:
        return result(
            status=Status.INSUFFICIENT_DATA,
            recommendation=None,
            missing_inputs=missing,
        )
    assert inp.barge_capacity_teu is not None  # narrowed by the missing check

    p = _exact(inp.risk.miss_probability, "miss_probability")
    penalty = _exact(inp.risk.penalty_vnd_per_container, "penalty_vnd_per_container")
    beta = _exact(inp.risk.risk_beta, "risk_beta")

    # Per-alternative pieces: per_lot, per-container unit cost by type, per_trip.
    lot = {a: Fraction(0) for a in Alternative}
    unit = {a: {t: Fraction(0) for t in ContainerType} for a in Alternative}
    trip_cost = Fraction(0)
    for item in inp.cost_items:
        amount = _exact(item.amount_vnd, item.item_id)
        if item.basis is CostBasis.PER_LOT:
            lot[item.applies_to] += amount
        elif item.basis is CostBasis.PER_TRIP:
            trip_cost += amount
        else:
            for t in ContainerType:
                if item.basis is CostBasis.PER_TEU:
                    unit[item.applies_to][t] += amount * TEU_PER_CONTAINER[t]
                elif item.container_type in (None, t):
                    unit[item.applies_to][t] += amount
    risk_per_container = penalty * p  # expected penalty, multimodal only (as MILP)

    def variable(alt: Alternative) -> Fraction:
        return sum((unit[alt][t] * containers[t] for t in ContainerType), Fraction(0))

    common = lot[Alternative.COMMON] + variable(Alternative.COMMON)
    road = lot[Alternative.ROAD] + variable(Alternative.ROAD) + common
    trips = barge_trips_required(n20, n40, inp.barge_capacity_teu)
    if trips is None:
        return result(
            status=Status.BARGE_CAPACITY_INFEASIBLE,
            recommendation=Recommendation.ROAD,
            road_cost_vnd=road,
            common_cost_vnd=common,
            notes=["barge capacity cannot carry one container of this lot"],
        )
    multimodal = (
        lot[Alternative.MULTIMODAL]
        + variable(Alternative.MULTIMODAL)
        + risk_per_container * n_total
        + trip_cost * trips
        + common
    )
    delta = road - multimodal
    notes: list[str] = []
    p_star = None
    if penalty > 0:
        # Delta is linear in p with slope -penalty*n_total.
        p_star = p + delta / (penalty * n_total)
    fixed_difference = lot[Alternative.ROAD] - lot[Alternative.MULTIMODAL]

    single = [t for t in ContainerType if containers[t]]
    margin: Fraction | None = None
    n_star: Fraction | None = None
    n_min: int | None = None
    ranges: list[tuple[int, int]] | None = None
    if len(single) == 1:
        t = single[0]
        margin = (
            unit[Alternative.ROAD][t]
            - unit[Alternative.MULTIMODAL][t]
            - risk_per_container
        )
        per_trip = inp.barge_capacity_teu // TEU_PER_CONTAINER[t]
        if margin > 0:
            n_star = (trip_cost - fixed_difference) / margin
        n_min = min_breakeven_containers(margin, fixed_difference, trip_cost, per_trip)
        if inp.scan_max_containers is not None:
            ranges = []
            for k in range(1, inp.scan_max_containers + 1):
                if (
                    fixed_difference
                    + margin * k
                    - trip_cost * _ceil(Fraction(k, per_trip))
                    >= 0
                ):
                    if ranges and ranges[-1][1] == k - 1:
                        ranges[-1] = (ranges[-1][0], k)
                    else:
                        ranges.append((k, k))
    else:
        notes.append(
            "mixed 20FT/40FT lot: break-even quantity is defined per single type only"
        )

    if p > beta:
        status, rec = Status.BARGE_RISK_INFEASIBLE, Recommendation.ROAD
        notes.append("miss_probability > risk_beta (R4): multimodal excluded")
    else:
        status = (
            Status.NO_BREAKEVEN if len(single) == 1 and n_min is None else Status.OK
        )
        rec = (
            Recommendation.MULTIMODAL
            if delta > 0
            else Recommendation.ROAD
            if delta < 0
            else Recommendation.INDIFFERENT
        )
    return result(
        status=status,
        recommendation=rec,
        barge_trips=trips,
        road_cost_vnd=road,
        multimodal_cost_vnd=multimodal,
        common_cost_vnd=common,
        delta_vnd=delta,
        unit_margin_vnd_per_container=margin,
        fixed_difference_vnd=fixed_difference,
        trip_fixed_cost_vnd=trip_cost,
        breakeven_containers_continuous=n_star,
        breakeven_min_containers=n_min,
        max_miss_probability_for_breakeven=p_star,
        multimodal_win_ranges=ranges,
        notes=notes,
    )


# ---------------------------------------------------------------- dict parsing

_INPUT_KEYS = {
    "lot_id",
    "containers",
    "cost_items",
    "barge_capacity_teu",
    "capacity_status",
    "risk",
    "scan_max_containers",
}
_ITEM_KEYS = {
    "item_id",
    "applies_to",
    "basis",
    "unit",
    "amount_vnd",
    "status",
    "container_type",
    "source_id",
}
_RISK_KEYS = {"miss_probability", "penalty_vnd_per_container", "risk_beta", "status"}


def _enum(cls: type[StrEnum], value: object, name: str) -> Any:
    try:
        return cls(str(value))
    except ValueError as exc:
        raise _invalid(f"{name}: unsupported value {value!r}") from exc


def _keys(
    obj: object, allowed: set[str], required: set[str], name: str
) -> dict[str, Any]:
    if not isinstance(obj, dict):
        raise _invalid(f"{name} must be an object")
    extra, absent = set(obj) - allowed, required - set(obj)
    if extra:
        raise _invalid(f"{name}: unknown field(s) {sorted(extra)}")
    if absent:
        raise _invalid(f"{name}: missing field(s) {sorted(absent)}")
    return obj


def parse_input(raw: object) -> BreakevenInput:
    """Build a BreakevenInput from plain JSON-like data, rejecting unknown fields."""
    d = _keys(raw, _INPUT_KEYS, _INPUT_KEYS - {"scan_max_containers"}, "input")
    containers = _keys(
        d["containers"], {t.value for t in ContainerType}, set(), "containers"
    )
    items = []
    for i, it in enumerate(
        d["cost_items"] if isinstance(d["cost_items"], list) else [None]
    ):
        it = _keys(
            it,
            _ITEM_KEYS,
            _ITEM_KEYS - {"container_type", "source_id"},
            f"cost_items[{i}]",
        )
        items.append(
            CostItem(
                item_id=str(it["item_id"]),
                applies_to=_enum(Alternative, it["applies_to"], "applies_to"),
                basis=_enum(CostBasis, it["basis"], "basis"),
                unit=str(it["unit"]),
                amount_vnd=it["amount_vnd"],
                status=_enum(DataStatus, it["status"], "status"),
                container_type=(
                    None
                    if it.get("container_type") is None
                    else _enum(ContainerType, it["container_type"], "container_type")
                ),
                source_id=it.get("source_id"),
            )
        )
    r = _keys(d["risk"], _RISK_KEYS, _RISK_KEYS, "risk")
    return BreakevenInput(
        lot_id=str(d["lot_id"]),
        containers={ContainerType(k): v for k, v in containers.items()},
        cost_items=items,
        barge_capacity_teu=d["barge_capacity_teu"],
        capacity_status=_enum(DataStatus, d["capacity_status"], "capacity_status"),
        risk=RiskInput(
            miss_probability=r["miss_probability"],
            penalty_vnd_per_container=r["penalty_vnd_per_container"],
            risk_beta=r["risk_beta"],
            status=_enum(DataStatus, r["status"], "risk.status"),
        ),
        scan_max_containers=d.get("scan_max_containers"),
    )
