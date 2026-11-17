"""Offline synthetic-only F5 envelope, not the public/NestJS F5 contract."""

from datetime import timedelta
from typing import Annotated, Literal

from pydantic import Field, model_validator

from bargelink_optimizer.toy_milp import ToyInput, ToyModel

NonNegative = Annotated[int, Field(strict=True, ge=0)]
Identifier = Annotated[str, Field(strict=True, min_length=1, pattern=r".*\S.*")]


class CostComponent(ToyModel):
    code: Identifier
    amount_vnd: NonNegative


Components = Annotated[tuple[CostComponent, ...], Field(min_length=1)]


class RoadCosts(ToyModel):
    shipment: Identifier
    basis: Literal["VND/container"]
    components: Components


class MultimodalCosts(RoadCosts):
    trip: Identifier


class TripCosts(ToyModel):
    trip: Identifier
    basis: Literal["VND/trip"]
    components: Components


class F5Input(ToyModel):
    contract_version: Literal["f5-offline.1"]
    scenario_id: Identifier
    data_status: Literal["synthetic"]
    generation_method: Identifier
    seed: Annotated[int, Field(strict=True, ge=0, le=2147483647)]
    model: ToyInput
    road_costs: tuple[RoadCosts, ...]
    multimodal_costs: tuple[MultimodalCosts, ...]
    trip_costs: tuple[TripCosts, ...]

    @model_validator(mode="after")
    def reconcile_costs(self) -> "F5Input":
        """Accept explicit complete accounting, not guessed missing prices."""
        model = self.model
        if (
            not model.reason.strip()
            or not model.icd.strip()
            or not model.terminal.strip()
        ):
            raise ValueError("explicit synthetic reason, ICD and terminal required")
        identities = [
            *model.industrial_parks,
            *(s.id for s in model.shipments),
            *(j.id for j in model.trips),
        ]
        if any(not value.strip() for value in identities):
            raise ValueError("blank identity")
        if len(set(model.industrial_parks)) != len(model.industrial_parks):
            raise ValueError("duplicate industrial park")
        if len(self.road_costs) != len(model.shipments) or {
            r.shipment for r in self.road_costs
        } != {s.id for s in model.shipments}:
            raise ValueError("exactly one ROAD cost record per shipment required")
        if len(self.multimodal_costs) != len(model.pairs) or {
            (r.shipment, r.trip) for r in self.multimodal_costs
        } != {(p.shipment, p.trip) for p in model.pairs}:
            raise ValueError("exactly one MULTIMODAL cost record per pair required")
        if len(self.trip_costs) != len(model.trips) or {
            r.trip for r in self.trip_costs
        } != {j.id for j in model.trips}:
            raise ValueError("exactly one fixed cost record per trip required")
        ss = {s.id: s for s in model.shipments}
        js = {j.id: j for j in model.trips}
        pairs = {(p.shipment, p.trip): p for p in model.pairs}
        records: list[RoadCosts | MultimodalCosts | TripCosts] = [
            *self.road_costs,
            *self.multimodal_costs,
            *self.trip_costs,
        ]
        for record in records:
            if len({c.code for c in record.components}) != len(record.components):
                raise ValueError("duplicate cost component code within one alternative")
            if isinstance(record, MultimodalCosts):
                expected = pairs[
                    record.shipment, record.trip
                ].multimodal_vnd_per_container
            elif isinstance(record, RoadCosts):
                expected = ss[record.shipment].truck_vnd_per_container
            else:
                expected = js[record.trip].fixed_vnd
            if sum(c.amount_vnd for c in record.components) != expected:
                raise ValueError(
                    "cost components do not reconcile with MILP coefficient"
                )
        # OR-Tools MPSolver represents coefficients as doubles. Keep every possible
        # scaled objective sum inside the exact integer representation range.
        upper = sum(
            s.count * s.truck_vnd_per_container * 10000 for s in model.shipments
        )
        upper += sum(j.fixed_vnd * 10000 for j in model.trips)
        upper += sum(
            ss[p.shipment].count
            * (
                p.multimodal_vnd_per_container * 10000
                + ss[p.shipment].penalty_vnd_per_container * p.p_bps
            )
            for p in model.pairs
        )
        if upper > 2**53 - 1:
            raise ValueError("scaled objective exceeds safe exact integer range")
        if (
            sum(s.truck_kgco2e for s in model.shipments)
            + sum(p.kgco2e for p in model.pairs)
            + model.emission_cap_kgco2e
            > 2**53 - 1
        ):
            raise ValueError("R7 input coefficients exceed safe integer range")
        if (
            sum(s.teu for s in model.shipments)
            + sum(j.capacity_teu for j in model.trips)
            > 2**53 - 1
        ):
            raise ValueError("capacity coefficients exceed safe integer range")
        for pair in model.pairs:
            try:
                ss[pair.shipment].ready_at + timedelta(hours=pair.drayage_h)
                js[pair.trip].arrival_at + timedelta(hours=pair.terminal_buffer_h)
            except OverflowError as exc:
                raise ValueError("time duration exceeds datetime bounds") from exc
        return self


class Assignment(ToyModel):
    shipment_id: Identifier
    option: Literal["ROAD", "MULTIMODAL"]
    trip_id: str | None

    @model_validator(mode="after")
    def check_trip(self) -> "Assignment":
        if (self.option == "ROAD") != (self.trip_id is None):
            raise ValueError("ROAD has no trip; MULTIMODAL requires a trip")
        if self.trip_id is not None and not self.trip_id.strip():
            raise ValueError("blank trip ID")
        return self


class OfflinePlan(ToyModel):
    assignments: tuple[Assignment, ...]
    opened_trips: tuple[Identifier, ...]
    # Exact rational VND: fractional expected penalties are never silently rounded.
    expected_cost_vnd: Identifier
