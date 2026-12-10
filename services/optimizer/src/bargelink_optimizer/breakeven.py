"""F4 – single-lot break-even: direct road vs multimodal (truck + ICD + barge).

Domain calculation only: no HTTP, no I/O, no tariffs. Contract f4.1:
docs/api/optimizer-contract.md (F4 section); HTTP adapter in breakeven_api.py.

Exact arithmetic uses Fraction. Money leaves the domain as whole VND rounded
half-up per breakdown line; totals are sums of rounded lines. Ratios are exact
"a/b" strings with a 6-digit decimal. Decisions compare exact values, never
rounded ones.
"""

from __future__ import annotations

import math
import re
from collections.abc import Mapping, Sequence
from dataclasses import dataclass, field
from enum import StrEnum
from fractions import Fraction
from functools import partial
from typing import Any

from bargelink_optimizer.units import TEU_20FT, TEU_40FT

CONTRACT_VERSION = "f4.1"
MAX_BODY_BYTES = 256 * 1024
MAX_COST_ITEMS = 200
MAX_CONTAINERS = 500
MAX_AMOUNT_VND = 10**12
MAX_TOTAL_VND = 10**15
PROBABILITY_DECIMALS = 6
RISK_LINE_ID = "risk_expected_penalty"  # reserved breakdown row


class ContainerType(StrEnum):
    FT20 = "20FT"
    FT40 = "40FT"


TEU_PER_CONTAINER: dict[ContainerType, int] = {
    ContainerType.FT20: TEU_20FT,
    ContainerType.FT40: TEU_40FT,
}


class Alternative(StrEnum):
    """Cost item ``scope``."""

    ROAD = "ROAD"  # direct truck KCN -> port
    MULTIMODAL = "MULTIMODAL"  # truck KCN -> ICD, handling, barge -> port
    COMMON = "COMMON"  # paid identically by both, counted once in each total


class AppliesTo(StrEnum):
    FT20 = "20"
    FT40 = "40"
    ALL = "ALL"


_APPLIES_TYPE = {AppliesTo.FT20: ContainerType.FT20, AppliesTo.FT40: ContainerType.FT40}
_APPLIES_LABEL = {t: a.value for a, t in _APPLIES_TYPE.items()}


class Applicability(StrEnum):
    APPLIES = "APPLIES"
    NOT_APPLICABLE = "NOT_APPLICABLE"
    INCLUDED_IN = "INCLUDED_IN"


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

# Fixed cost_code catalogue per scope (contract f4.1 section 4).
MANDATORY_COST_CODES: dict[Alternative, tuple[str, ...]] = {
    Alternative.ROAD: ("truck_kcn_port", "expressway_fee", "port_infra_fee"),
    Alternative.MULTIMODAL: (
        "truck_kcn_icd",
        "lift_icd",
        "barge_freight",
        "barge_discharge_port",
        "port_infra_fee",
    ),
    Alternative.COMMON: (),
}
OPTIONAL_COST_CODES: dict[Alternative, tuple[str, ...]] = {
    Alternative.ROAD: (),
    Alternative.MULTIMODAL: (),
    Alternative.COMMON: ("terminal_handling",),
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
    DUPLICATE_COST_ITEM, UNSUPPORTED_VERSION or SYNTHETIC_NOT_ALLOWED;
    ``details`` is the contract error ``details`` object."""

    def __init__(
        self, code: str, message: str, details: dict[str, Any] | None = None
    ) -> None:
        super().__init__(f"{code}: {message}")
        self.code = code
        self.details = details if details is not None else {}


def _invalid(message: str, path: str | None = None) -> BreakevenInputError:
    return BreakevenInputError(
        "INVALID_INPUT", message, {"field": path, "reason": message}
    )


def _duplicate(message: str, path: str) -> BreakevenInputError:
    return BreakevenInputError(
        "DUPLICATE_COST_ITEM", message, {"field": path, "reason": message}
    )


def _name(path: str) -> str:
    return path.rsplit(".", 1)[-1]


def _count(value: object, path: str) -> int:
    if isinstance(value, bool) or not isinstance(value, int):
        raise _invalid(f"{_name(path)} must be an integer", path)
    if value < 0:
        raise _invalid(f"{_name(path)} must be >= 0", path)
    return value


def _money(value: object, path: str) -> int:
    """Whole VND as a JSON integer within [0, 10^12]."""
    if isinstance(value, bool) or not isinstance(value, int):
        raise _invalid(f"{_name(path)} must be a JSON integer", path)
    if not 0 <= value <= MAX_AMOUNT_VND:
        raise _invalid(f"{_name(path)} must be within [0, 10^12]", path)
    return value


_PROBABILITY = re.compile(rf"[0-9]+(\.[0-9]{{1,{PROBABILITY_DECIMALS}}})?")


def _probability(value: object, path: str) -> Fraction:
    """Decimal string in [0, 1] with at most 6 fractional digits."""
    if not isinstance(value, str) or not _PROBABILITY.fullmatch(value):
        raise _invalid(
            f"{_name(path)} must be a decimal string with at most "
            f"{PROBABILITY_DECIMALS} fractional digits",
            path,
        )
    p = Fraction(value)
    if not 0 <= p <= 1:
        raise _invalid(f"{_name(path)} must be within [0, 1]", path)
    return p


def half_up(x: Fraction) -> int:
    """Round half away from zero to an integer, exactly."""
    q = (2 * abs(x.numerator) + x.denominator) // (2 * x.denominator)
    return q if x >= 0 else -q


def _ratio(x: Fraction | None) -> dict[str, str] | None:
    if x is None:
        return None
    scaled = half_up(x * 10**PROBABILITY_DECIMALS)
    whole, frac = divmod(abs(scaled), 10**PROBABILITY_DECIMALS)
    text = str(whole)
    if frac:
        text += "." + str(frac).rjust(PROBABILITY_DECIMALS, "0").rstrip("0")
    return {
        "ratio": str(x.numerator) if x.denominator == 1 else str(x),
        "ratio_decimal": f"-{text}" if scaled < 0 else text,
    }


@dataclass(frozen=True)
class CostItem:
    item_id: str
    cost_code: str
    scope: Alternative
    applies_to: AppliesTo
    basis: CostBasis
    unit: str
    amount_vnd: int | None  # None = unknown -> INSUFFICIENT_DATA (APPLIES only)
    status: DataStatus
    applicability: Applicability
    included_in: str | None = None  # item_id, INCLUDED_IN only
    source_id: str | None = None

    def covers(self, t: ContainerType) -> bool:
        return self.applies_to is AppliesTo.ALL or _APPLIES_TYPE[self.applies_to] is t


@dataclass(frozen=True)
class RiskInput:
    miss_probability: str | None
    penalty_vnd_per_container: int | None
    risk_beta: str | None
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
    request_id: str | None = None
    allow_synthetic: bool = False  # request flag; the server env must agree too


@dataclass(frozen=True)
class BreakdownLine:
    item_id: str
    scope: Alternative
    basis: CostBasis
    quantity: int
    unit_amount_vnd: Fraction | None  # None for NOT_APPLICABLE / INCLUDED_IN
    line_total_vnd: Fraction

    def to_dict(self) -> dict[str, Any]:
        return {
            "item_id": self.item_id,
            "scope": self.scope.value,
            "basis": self.basis.value,
            "quantity": self.quantity,
            "unit_amount_vnd": (
                None if self.unit_amount_vnd is None else half_up(self.unit_amount_vnd)
            ),
            "line_total_vnd": half_up(self.line_total_vnd),
        }


@dataclass(frozen=True)
class BreakevenResult:
    lot_id: str
    status: Status
    recommendation: Recommendation | None
    data_status: DataStatus
    containers: dict[ContainerType, int]
    total_teu: int
    request_id: str | None = None
    barge_trips: int | None = None
    # Output totals: sums of half-up rounded breakdown lines.
    road_cost_vnd: int | None = None
    multimodal_cost_vnd: int | None = None
    common_cost_vnd: int | None = None
    delta_vnd: int | None = None  # road - multimodal; > 0 favours MULTIMODAL
    unit_margin_vnd_per_container: Fraction | None = None
    fixed_difference_vnd: Fraction | None = None
    trip_fixed_cost_vnd: Fraction | None = None
    breakeven_containers_continuous: Fraction | None = None
    breakeven_min_containers: int | None = None
    max_miss_probability_for_breakeven: Fraction | None = None
    multimodal_win_ranges: list[tuple[int, int]] | None = None
    breakdown: list[BreakdownLine] = field(default_factory=list)
    missing_inputs: list[str] = field(default_factory=list)
    notes: list[str] = field(default_factory=list)

    def to_dict(self) -> dict[str, Any]:
        def vnd(x: Fraction | None) -> int | None:
            return None if x is None else half_up(x)

        return {
            "contract_version": CONTRACT_VERSION,
            "request_id": self.request_id,
            "lot_id": self.lot_id,
            "status": self.status.value,
            "recommendation": self.recommendation and self.recommendation.value,
            "data_status": self.data_status.value,
            "containers": {k.value: v for k, v in self.containers.items()},
            "total_teu": self.total_teu,
            "barge_trips": self.barge_trips,
            "road_cost_vnd": self.road_cost_vnd,
            "multimodal_cost_vnd": self.multimodal_cost_vnd,
            "common_cost_vnd": self.common_cost_vnd,
            "delta_vnd": self.delta_vnd,
            "unit_margin_vnd_per_container": vnd(self.unit_margin_vnd_per_container),
            "fixed_difference_vnd": vnd(self.fixed_difference_vnd),
            "trip_fixed_cost_vnd": vnd(self.trip_fixed_cost_vnd),
            "breakeven_containers_continuous": _ratio(
                self.breakeven_containers_continuous
            ),
            "breakeven_min_containers": self.breakeven_min_containers,
            "max_miss_probability_for_breakeven": _ratio(
                self.max_miss_probability_for_breakeven
            ),
            "multimodal_win_ranges": (
                None
                if self.multimodal_win_ranges is None
                else [list(r) for r in self.multimodal_win_ranges]
            ),
            "breakdown": [line.to_dict() for line in self.breakdown],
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


def _validate_items(items: Sequence[CostItem]) -> None:
    if not 1 <= len(items) <= MAX_COST_ITEMS:
        raise _invalid(f"cost_items must hold 1..{MAX_COST_ITEMS} items", "cost_items")
    by_id: dict[str, CostItem] = {}
    for i, item in enumerate(items):
        path = f"cost_items[{i}]"
        if not item.item_id:
            raise _invalid("item_id must be a non-empty string", f"{path}.item_id")
        if item.item_id == RISK_LINE_ID:
            raise _invalid(f"item_id {RISK_LINE_ID!r} is reserved", f"{path}.item_id")
        if item.item_id in by_id:
            raise _duplicate(
                f"{item.item_id} declared twice (double counting)", f"{path}.item_id"
            )
        by_id[item.item_id] = item
        if item.unit != CANONICAL_UNIT[item.basis]:
            raise BreakevenInputError(
                "COST_UNIT_MISMATCH",
                f"{item.item_id}: basis {item.basis} requires unit "
                f"{CANONICAL_UNIT[item.basis]!r}, got {item.unit!r}",
                {
                    "field": f"{path}.unit",
                    "expected": CANONICAL_UNIT[item.basis],
                    "received": item.unit,
                },
            )
        catalogue = MANDATORY_COST_CODES[item.scope] + OPTIONAL_COST_CODES[item.scope]
        if item.cost_code not in catalogue:
            raise _invalid(
                f"cost_code {item.cost_code!r} is not in the {item.scope} catalogue",
                f"{path}.cost_code",
            )
        if (
            item.basis is CostBasis.PER_TRIP
            and item.scope is not Alternative.MULTIMODAL
        ):
            raise _invalid("PER_TRIP is only defined for barge trips", f"{path}.basis")
        if (
            item.applies_to is not AppliesTo.ALL
            and item.basis is not CostBasis.PER_CONTAINER
        ):
            raise _invalid(
                "applies_to 20/40 only applies to PER_CONTAINER", f"{path}.applies_to"
            )
        if item.applicability is Applicability.APPLIES:
            if item.amount_vnd is not None:
                _money(item.amount_vnd, f"{path}.amount_vnd")
        elif item.amount_vnd is not None:
            raise _invalid(
                f"amount_vnd must be null when applicability is {item.applicability}",
                f"{path}.amount_vnd",
            )
        if (item.applicability is Applicability.INCLUDED_IN) != (
            item.included_in is not None
        ):
            raise _invalid(
                "included_in is required exactly when applicability is INCLUDED_IN",
                f"{path}.included_in",
            )
        if item.source_id is not None and (
            not isinstance(item.source_id, str) or not item.source_id
        ):
            raise _invalid("source_id must be a non-empty string or null", path)

    for i, item in enumerate(items):
        path = f"cost_items[{i}]"
        if item.included_in is not None:
            target = by_id.get(item.included_in)
            if (
                target is None
                or target.applicability is not Applicability.APPLIES
                or target.scope is not item.scope
                or target.applies_to not in (AppliesTo.ALL, item.applies_to)
            ):
                raise _invalid(
                    "included_in must name an APPLIES item of the same scope "
                    "covering the same container type",
                    f"{path}.included_in",
                )
        for other in items[:i]:
            if (
                other.scope is item.scope
                and other.cost_code == item.cost_code
                and any(item.covers(t) and other.covers(t) for t in ContainerType)
                and (
                    item.applicability is not Applicability.APPLIES
                    or other.applicability is not Applicability.APPLIES
                    or item.basis is other.basis
                )
            ):
                raise _duplicate(
                    f"{item.item_id} overlaps {other.item_id} "
                    f"({item.scope}.{item.cost_code})",
                    f"{path}.item_id",
                )


def _validate(inp: BreakevenInput) -> tuple[int, int]:
    unknown_types = set(inp.containers) - set(ContainerType)
    if unknown_types:
        raise _invalid(
            f"unsupported container type(s): {sorted(map(str, unknown_types))}",
            "containers",
        )
    n20 = _count(inp.containers.get(ContainerType.FT20, 0), "containers.20FT")
    n40 = _count(inp.containers.get(ContainerType.FT40, 0), "containers.40FT")
    if n20 + n40 == 0:
        raise _invalid(
            "lot has zero containers; F4 needs at least one container", "containers"
        )
    if n20 + n40 > MAX_CONTAINERS:
        raise _invalid(f"lot exceeds {MAX_CONTAINERS} containers", "containers")
    if inp.barge_capacity_teu is not None:
        _count(inp.barge_capacity_teu, "barge_capacity_teu")
    if inp.scan_max_containers is not None and not (
        1 <= _count(inp.scan_max_containers, "scan_max_containers") <= MAX_CONTAINERS
    ):
        raise _invalid(
            f"scan_max_containers must be within [1, {MAX_CONTAINERS}]",
            "scan_max_containers",
        )
    _validate_items(inp.cost_items)
    r = inp.risk
    for name in ("miss_probability", "risk_beta"):
        value = getattr(r, name)
        if value is not None:
            _probability(value, f"risk.{name}")
    if r.penalty_vnd_per_container is not None:
        _money(r.penalty_vnd_per_container, "risk.penalty_vnd_per_container")
    return n20, n40


def _missing(inp: BreakevenInput, types: Sequence[ContainerType]) -> list[str]:
    missing = [
        f"cost_items[{scope}.{code}.{_APPLIES_LABEL[t]}]"
        for scope, codes in MANDATORY_COST_CODES.items()
        for code in codes
        for t in types
        if not any(
            i.scope is scope and i.cost_code == code and i.covers(t)
            for i in inp.cost_items
        )
    ]
    missing += [
        f"cost_items[{i.item_id}].amount_vnd"
        for i in inp.cost_items
        if i.applicability is Applicability.APPLIES and i.amount_vnd is None
    ]
    missing += [
        f"risk.{k}"
        for k in ("miss_probability", "penalty_vnd_per_container", "risk_beta")
        if getattr(inp.risk, k) is None
    ]
    if inp.barge_capacity_teu is None:
        missing.append("barge_capacity_teu")
    return missing


def calculate_breakeven(
    inp: BreakevenInput, *, allow_synthetic: bool = False
) -> BreakevenResult:
    """Compare direct road vs multimodal for one lot. See module docstring.

    ``allow_synthetic`` is the server-side permission (env); synthetic data also
    needs ``inp.allow_synthetic``.
    """
    n20, n40 = _validate(inp)
    containers = {ContainerType.FT20: n20, ContainerType.FT40: n40}
    n_total, teu = n20 + n40, n20 * TEU_20FT + n40 * TEU_40FT
    data_status = _worst(
        [i.status for i in inp.cost_items] + [inp.risk.status, inp.capacity_status]
    )
    if data_status is DataStatus.SYNTHETIC and not (
        inp.allow_synthetic and allow_synthetic
    ):
        raise BreakevenInputError(
            "SYNTHETIC_NOT_ALLOWED",
            "synthetic inputs require allow_synthetic=true and "
            "OPTIMIZER_ALLOW_SYNTHETIC=true",
            {"allow_synthetic": inp.allow_synthetic, "data_status": data_status.value},
        )
    result = partial(
        BreakevenResult,
        lot_id=inp.lot_id,
        request_id=inp.request_id,
        data_status=data_status,
        containers=containers,
        total_teu=teu,
    )

    single = [t for t in ContainerType if containers[t]]
    missing = _missing(inp, single)
    if missing:
        return result(
            status=Status.INSUFFICIENT_DATA,
            recommendation=None,
            missing_inputs=missing,
        )
    assert inp.barge_capacity_teu is not None  # narrowed by the missing check
    assert inp.risk.miss_probability is not None and inp.risk.risk_beta is not None
    assert inp.risk.penalty_vnd_per_container is not None

    p = Fraction(inp.risk.miss_probability)
    penalty = Fraction(inp.risk.penalty_vnd_per_container)
    beta = Fraction(inp.risk.risk_beta)
    applied = [i for i in inp.cost_items if i.applicability is Applicability.APPLIES]

    # Per-alternative pieces: per_lot, per-container unit cost by type, per_trip.
    lot = {a: Fraction(0) for a in Alternative}
    unit = {a: {t: Fraction(0) for t in ContainerType} for a in Alternative}
    trip_cost = Fraction(0)
    for item in applied:
        amount = Fraction(item.amount_vnd or 0)
        if item.basis is CostBasis.PER_LOT:
            lot[item.scope] += amount
        elif item.basis is CostBasis.PER_TRIP:
            trip_cost += amount
        else:
            for t in ContainerType:
                if item.basis is CostBasis.PER_TEU:
                    unit[item.scope][t] += amount * TEU_PER_CONTAINER[t]
                elif item.covers(t):
                    unit[item.scope][t] += amount
    risk_per_container = penalty * p  # expected penalty, multimodal only (as MILP)

    trips = barge_trips_required(n20, n40, inp.barge_capacity_teu)
    lines = _breakdown(inp, containers, teu, trips, risk_per_container)
    total = {
        a: sum((half_up(ln.line_total_vnd) for ln in lines if ln.scope is a), 0)
        for a in Alternative
    }
    common = total[Alternative.COMMON]
    road = total[Alternative.ROAD] + common
    for value in (road, common):
        _check_total(value)

    def variable(alt: Alternative) -> Fraction:
        return sum((unit[alt][t] * containers[t] for t in ContainerType), Fraction(0))

    road_exact = lot[Alternative.ROAD] + variable(Alternative.ROAD)
    if trips is None:
        return result(
            status=Status.BARGE_CAPACITY_INFEASIBLE,
            recommendation=Recommendation.ROAD,
            road_cost_vnd=road,
            common_cost_vnd=common,
            breakdown=lines,
            notes=["barge capacity cannot carry one container of this lot"],
        )
    multimodal = total[Alternative.MULTIMODAL] + common
    _check_total(multimodal)
    # COMMON cancels in the exact delta used for decisions.
    delta_exact = road_exact - (
        lot[Alternative.MULTIMODAL]
        + variable(Alternative.MULTIMODAL)
        + risk_per_container * n_total
        + trip_cost * trips
    )
    notes: list[str] = []
    p_star = None
    if penalty > 0:
        # Delta is linear in p with slope -penalty*n_total.
        p_star = p + delta_exact / (penalty * n_total)
    fixed_difference = lot[Alternative.ROAD] - lot[Alternative.MULTIMODAL]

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
            if delta_exact > 0
            else Recommendation.ROAD
            if delta_exact < 0
            else Recommendation.INDIFFERENT
        )
    return result(
        status=status,
        recommendation=rec,
        barge_trips=trips,
        road_cost_vnd=road,
        multimodal_cost_vnd=multimodal,
        common_cost_vnd=common,
        delta_vnd=road - multimodal,
        unit_margin_vnd_per_container=margin,
        fixed_difference_vnd=fixed_difference,
        trip_fixed_cost_vnd=trip_cost,
        breakeven_containers_continuous=n_star,
        breakeven_min_containers=n_min,
        max_miss_probability_for_breakeven=p_star,
        multimodal_win_ranges=ranges,
        breakdown=lines,
        notes=notes,
    )


def _check_total(value: int, path: str | None = None) -> None:
    if abs(value) > MAX_TOTAL_VND:
        raise _invalid("money total exceeds 10^15 VND", path)


def _breakdown(
    inp: BreakevenInput,
    containers: Mapping[ContainerType, int],
    teu: int,
    trips: int | None,
    risk_per_container: Fraction,
) -> list[BreakdownLine]:
    """One line per cost item (request order) plus the expected-penalty line.

    MULTIMODAL lines are omitted when no barge plan exists (trips is None).
    """
    n_total = sum(containers.values())
    lines: list[BreakdownLine] = []
    for i, item in enumerate(inp.cost_items):
        if item.scope is Alternative.MULTIMODAL and trips is None:
            continue
        if item.basis is CostBasis.PER_CONTAINER:
            qty = sum(n for t, n in containers.items() if item.covers(t))
        elif item.basis is CostBasis.PER_TEU:
            qty = teu
        elif item.basis is CostBasis.PER_TRIP:
            assert trips is not None  # PER_TRIP is MULTIMODAL-only
            qty = trips
        else:
            qty = 1
        applies = item.applicability is Applicability.APPLIES
        unit_amount = Fraction(item.amount_vnd or 0) if applies else None
        line_total = qty * unit_amount if unit_amount is not None else Fraction(0)
        _check_total(half_up(line_total), f"cost_items[{i}].amount_vnd")
        lines.append(
            BreakdownLine(
                item.item_id, item.scope, item.basis, qty, unit_amount, line_total
            )
        )
    if trips is not None:
        line_total = risk_per_container * n_total
        _check_total(half_up(line_total), "risk.penalty_vnd_per_container")
        lines.append(
            BreakdownLine(
                RISK_LINE_ID,
                Alternative.MULTIMODAL,
                CostBasis.PER_CONTAINER,
                n_total,
                risk_per_container,
                line_total,
            )
        )
    return lines


# ---------------------------------------------------------------- dict parsing

_INPUT_KEYS = {
    "contract_version",
    "request_id",
    "lot_id",
    "containers",
    "cost_items",
    "barge_capacity_teu",
    "capacity_status",
    "risk",
    "scan_max_containers",
    "allow_synthetic",
}
_ITEM_KEYS = {
    "item_id",
    "cost_code",
    "scope",
    "applies_to",
    "basis",
    "unit",
    "amount_vnd",
    "status",
    "applicability",
    "included_in",
    "source_id",
}
_RISK_KEYS = {"miss_probability", "penalty_vnd_per_container", "risk_beta", "status"}
_UUID4 = re.compile(
    r"[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}", re.I
)


def _enum(cls: type[StrEnum], value: object, path: str) -> Any:
    try:
        if not isinstance(value, str):
            raise ValueError
        return cls(value)
    except ValueError as exc:
        raise _invalid(f"{_name(path)}: unsupported value {value!r}", path) from exc


def _keys(
    obj: object, allowed: set[str], required: set[str], path: str | None
) -> dict[str, Any]:
    label = path or "input"
    if not isinstance(obj, dict):
        raise _invalid(f"{label} must be an object", path)
    extra, absent = set(obj) - allowed, required - set(obj)
    if extra:
        raise _invalid(f"{label}: unknown field(s) {sorted(extra)}", path)
    if absent:
        raise _invalid(f"{label}: missing field(s) {sorted(absent)}", path)
    return obj


def _string(value: object, path: str) -> str:
    if not isinstance(value, str) or not value:
        raise _invalid(f"{_name(path)} must be a non-empty string", path)
    return value


def _optional_string(value: object, path: str) -> str | None:
    return None if value is None else _string(value, path)


def parse_input(raw: object) -> BreakevenInput:
    """Build a BreakevenInput from a contract f4.1 request body (parsed JSON).

    Checks the version first, then rejects unknown fields and wrong JSON types.
    """
    if not isinstance(raw, dict):
        raise _invalid("input must be an object")
    if raw.get("contract_version") != CONTRACT_VERSION:
        raise BreakevenInputError(
            "UNSUPPORTED_VERSION",
            f"contract_version must be {CONTRACT_VERSION!r}",
            {
                "received_version": raw.get("contract_version"),
                "supported_versions": [CONTRACT_VERSION],
            },
        )
    d = _keys(raw, _INPUT_KEYS, _INPUT_KEYS - {"scan_max_containers"}, None)
    request_id = d["request_id"]
    if not isinstance(request_id, str) or not _UUID4.fullmatch(request_id):
        raise _invalid("request_id must be a UUID v4 string", "request_id")
    if not isinstance(d["allow_synthetic"], bool):
        raise _invalid("allow_synthetic must be a boolean", "allow_synthetic")
    containers = _keys(
        d["containers"], {t.value for t in ContainerType}, set(), "containers"
    )
    if not isinstance(d["cost_items"], list):
        raise _invalid("cost_items must be an array", "cost_items")
    if len(d["cost_items"]) > MAX_COST_ITEMS:
        raise _invalid(f"cost_items must hold 1..{MAX_COST_ITEMS} items", "cost_items")
    items = []
    for i, it in enumerate(d["cost_items"]):
        path = f"cost_items[{i}]"
        it = _keys(it, _ITEM_KEYS, _ITEM_KEYS - {"included_in", "source_id"}, path)
        items.append(
            CostItem(
                item_id=_string(it["item_id"], f"{path}.item_id"),
                cost_code=_string(it["cost_code"], f"{path}.cost_code"),
                scope=_enum(Alternative, it["scope"], f"{path}.scope"),
                applies_to=_enum(AppliesTo, it["applies_to"], f"{path}.applies_to"),
                basis=_enum(CostBasis, it["basis"], f"{path}.basis"),
                unit=_string(it["unit"], f"{path}.unit"),
                amount_vnd=it["amount_vnd"],
                status=_enum(DataStatus, it["status"], f"{path}.status"),
                applicability=_enum(
                    Applicability, it["applicability"], f"{path}.applicability"
                ),
                included_in=_optional_string(
                    it.get("included_in"), f"{path}.included_in"
                ),
                source_id=_optional_string(it.get("source_id"), f"{path}.source_id"),
            )
        )
    r = _keys(d["risk"], _RISK_KEYS, _RISK_KEYS, "risk")
    return BreakevenInput(
        lot_id=_string(d["lot_id"], "lot_id"),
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
        request_id=request_id,
        allow_synthetic=d["allow_synthetic"],
    )
