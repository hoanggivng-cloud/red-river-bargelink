"""SYNTHETIC P0.4 sandbox only. No HTTP/production contract or tariff adapter."""

from datetime import datetime, timedelta
from enum import StrEnum
from math import fsum, ulp
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator


class ToyModel(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)


class Shipment(ToyModel):
    id: str
    park: str
    terminal: str
    n20: int = Field(ge=0, strict=True)
    n40: int = Field(ge=0, strict=True)
    ready_at: datetime
    cutoff_at: datetime
    truck_vnd_per_container: int = Field(ge=0, strict=True)
    penalty_vnd_per_container: int = Field(ge=0, strict=True)
    truck_kgco2e: int = Field(ge=0, strict=True)  # whole lot

    @property
    def count(self) -> int:
        return self.n20 + self.n40

    @property
    def teu(self) -> int:
        return self.n20 + 2 * self.n40


class Trip(ToyModel):
    id: str
    icd: str
    terminal: str
    departure_at: datetime
    arrival_at: datetime
    capacity_teu: int = Field(ge=0, strict=True)
    fixed_vnd: int = Field(ge=0, strict=True)
    chartered: bool


class Pair(ToyModel):
    shipment: str
    trip: str
    multimodal_vnd_per_container: int = Field(ge=0, strict=True)
    p_bps: int = Field(ge=0, le=10000, strict=True)
    drayage_h: int = Field(ge=0, strict=True)
    terminal_buffer_h: int = Field(ge=0, strict=True)
    kgco2e: int = Field(ge=0, strict=True)  # whole lot, no trip-level emissions


class Lock(ToyModel):
    shipment: str
    option: str  # ROAD or trip ID; tuple permits conflicting locks to be infeasible


class ToyInput(ToyModel):
    status: Literal["synthetic"]
    reason: str
    industrial_parks: tuple[str, ...]
    icd: str
    terminal: str
    beta_bps: int = Field(ge=0, le=10000, strict=True)
    max_chartered_trips: int = Field(ge=0, strict=True)
    emission_cap_kgco2e: int = Field(ge=0, strict=True)
    shipments: tuple[Shipment, ...]
    trips: tuple[Trip, ...]
    pairs: tuple[Pair, ...]
    locks: tuple[Lock, ...] = ()

    @model_validator(mode="after")
    def check_sandbox(self) -> "ToyInput":
        ss = {s.id for s in self.shipments}
        js = {j.id for j in self.trips}
        if (
            not ss
            or len(ss) != len(self.shipments)
            or len(js) != len(self.trips)
            or "ROAD" in js
        ):
            raise ValueError("empty shipments, duplicate IDs or reserved ROAD ID")
        if {(p.shipment, p.trip) for p in self.pairs} != {
            (s, j) for s in ss for j in js
        } or len(self.pairs) != len(ss) * len(js):
            raise ValueError(
                "exactly one coefficient record per shipment/trip required"
            )
        for s in self.shipments:
            if s.count == 0 or s.park not in self.industrial_parks:
                raise ValueError("empty lot or unknown park")
            if s.terminal != self.terminal:
                raise ValueError("sandbox supports one shipment destination")
            self.utc(s.ready_at, s.cutoff_at)
            if s.ready_at >= s.cutoff_at:
                raise ValueError("ready must precede cutoff")
        for j in self.trips:
            if j.capacity_teu % 2:
                raise ValueError("D12 pending: odd capacity outside sandbox")
            if j.icd != self.icd:
                raise ValueError("unknown ICD")
            self.utc(j.departure_at, j.arrival_at)
            if j.departure_at >= j.arrival_at:
                raise ValueError("departure must precede arrival")
        for lock in self.locks:
            if lock.shipment not in ss or lock.option not in js | {"ROAD"}:
                raise ValueError("unknown lock reference")
        return self

    @staticmethod
    def utc(*values: datetime) -> None:
        if any(v.utcoffset() != timedelta(0) for v in values):
            raise ValueError("UTC aware timestamps required")


class ToyPlan(ToyModel):
    road: tuple[int, ...]
    barge: tuple[int, ...]  # order of input.pairs
    opened: tuple[int, ...]


class SolveStatus(StrEnum):
    OPTIMAL = "OPTIMAL"
    FEASIBLE = "FEASIBLE"
    INFEASIBLE = "INFEASIBLE"
    TIMEOUT = "TIMEOUT"
    ERROR = "ERROR"


class ToyResult(ToyModel):
    status: SolveStatus
    plan: ToyPlan | None = None
    expected_cost_vnd: float | None = None
    solver_version: str
    objective_scaled: float | None = None
    objective_rounding_bound_scaled: float = 0.0
    # Additive, read-only solver diagnostic (F7 optimality gap); no model change.
    best_bound_scaled: float | None = None


def solve_toy(
    inp: ToyInput, *, time_limit_ms: int = 10000, solver_seed: int | None = None
) -> ToyResult:
    """Minimize expected cost; sandbox policy requires explicit K and epsilon."""
    from ortools.linear_solver import pywraplp  # type: ignore[import-untyped]

    if type(time_limit_ms) is not int or not 0 < time_limit_ms <= 2**63 - 1:
        raise ValueError("positive time limit required")
    if solver_seed is not None and (
        type(solver_seed) is not int or not 0 <= solver_seed <= 2147483647
    ):
        raise ValueError("solver seed must be an integer in [0, 2147483647]")
    solver = pywraplp.Solver.CreateSolver("SCIP")
    if solver is None:
        raise RuntimeError("SCIP unavailable")
    if solver_seed is not None:
        if not solver.SetNumThreads(
            1
        ) or not solver.SetSolverSpecificParametersAsString(
            f"randomization/randomseedshift = {solver_seed}\nmisc/scaleobj = FALSE"
        ):
            raise RuntimeError("SCIP reproducibility configuration failed")
    solver.SetTimeLimit(time_limit_ms)
    y = [solver.BoolVar(f"y_{i}") for i in range(len(inp.shipments))]
    x = [solver.BoolVar(f"x_{i}") for i in range(len(inp.pairs))]
    z = [solver.BoolVar(f"z_{i}") for i in range(len(inp.trips))]
    ss = {s.id: s for s in inp.shipments}
    js = {j.id: j for j in inp.trips}
    for i, s in enumerate(inp.shipments):
        solver.Add(
            y[i] + sum(x[k] for k, p in enumerate(inp.pairs) if p.shipment == s.id) == 1
        )
    for i, j in enumerate(inp.trips):
        solver.Add(
            sum(
                ss[p.shipment].teu * x[k]
                for k, p in enumerate(inp.pairs)
                if p.trip == j.id
            )
            <= j.capacity_teu * z[i]
        )
        for k, p in enumerate(inp.pairs):
            if p.trip == j.id:
                solver.Add(x[k] <= z[i])
    for k, p in enumerate(inp.pairs):
        s, j = ss[p.shipment], js[p.trip]
        if (
            s.terminal != j.terminal
            or s.ready_at + timedelta(hours=p.drayage_h) > j.departure_at
            or j.arrival_at + timedelta(hours=p.terminal_buffer_h) > s.cutoff_at
            or p.p_bps > inp.beta_bps
        ):
            solver.Add(x[k] == 0)
    solver.Add(
        sum(z[i] for i, j in enumerate(inp.trips) if j.chartered)
        <= inp.max_chartered_trips
    )
    for lock in inp.locks:
        if lock.option == "ROAD":
            solver.Add(
                y[next(i for i, s in enumerate(inp.shipments) if s.id == lock.shipment)]
                == 1
            )
        else:
            solver.Add(
                x[
                    next(
                        k
                        for k, p in enumerate(inp.pairs)
                        if (p.shipment, p.trip) == (lock.shipment, lock.option)
                    )
                ]
                == 1
            )
    solver.Add(
        sum(s.truck_kgco2e * y[i] for i, s in enumerate(inp.shipments))
        + sum(p.kgco2e * x[k] for k, p in enumerate(inp.pairs))
        <= inp.emission_cap_kgco2e
    )
    # Scale by 10000: exact integer coefficients for basis-point probabilities.
    coefficients = (
        [s.count * s.truck_vnd_per_container * 10000 for s in inp.shipments]
        + [j.fixed_vnd * 10000 for j in inp.trips]
        + [
            ss[p.shipment].count
            * (
                p.multimodal_vnd_per_container * 10000
                + ss[p.shipment].penalty_vnd_per_container * p.p_bps
            )
            for p in inp.pairs
        ]
    )
    variables = [*y, *z, *x]
    solver.Minimize(sum(c * v for c, v in zip(coefficients, variables, strict=True)))
    code = solver.Solve()
    status = {
        pywraplp.Solver.OPTIMAL: SolveStatus.OPTIMAL,
        pywraplp.Solver.FEASIBLE: SolveStatus.FEASIBLE,
        pywraplp.Solver.INFEASIBLE: SolveStatus.INFEASIBLE,
        pywraplp.Solver.NOT_SOLVED: SolveStatus.TIMEOUT,
    }.get(code, SolveStatus.ERROR)
    if status not in {"OPTIMAL", "FEASIBLE"}:
        return ToyResult(status=status, solver_version=solver.SolverVersion())
    if any(
        abs(v.solution_value() - round(v.solution_value())) > 1e-6 for v in (*y, *x, *z)
    ):
        return ToyResult(
            status=SolveStatus.ERROR, solver_version=solver.SolverVersion()
        )
    plan = ToyPlan(
        road=tuple(round(v.solution_value()) for v in y),
        barge=tuple(round(v.solution_value()) for v in x),
        opened=tuple(round(v.solution_value()) for v in z),
    )
    from bargelink_optimizer.toy_validator import validate_toy

    if validate_toy(inp, plan):
        return ToyResult(
            status=SolveStatus.ERROR, solver_version=solver.SolverVersion()
        )
    return ToyResult(
        status=status,
        plan=plan,
        expected_cost_vnd=solver.Objective().Value() / 10000,
        solver_version=solver.SolverVersion(),
        objective_scaled=solver.Objective().Value(),
        best_bound_scaled=solver.Objective().BestBound(),
        # Bound raw-incumbent versus rounded-binary objective differences from
        # actual variable residuals, not an arbitrary relative cost tolerance.
        objective_rounding_bound_scaled=fsum(
            abs(c) * abs(v.solution_value() - round(v.solution_value()))
            for c, v in zip(coefficients, variables, strict=True)
        )
        + (len(variables) + 1) * ulp(max(1.0, abs(solver.Objective().Value()))),
    )
