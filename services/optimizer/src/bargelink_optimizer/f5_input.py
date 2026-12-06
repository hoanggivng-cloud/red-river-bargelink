"""Strict offline input and producer prechecks; no source approval is inferred."""

import json
from copy import deepcopy
from dataclasses import dataclass
from datetime import datetime, timedelta
from fractions import Fraction
from importlib.resources import files

from jsonschema import Draft202012Validator, FormatChecker


def require(condition, message):
    if not condition:
        raise ValueError(message)


def utc(value):
    date = datetime.fromisoformat(value.replace("Z", "+00:00"))
    require(date.utcoffset() == timedelta(0), "timestamps must use UTC")
    return date


def integer(value):
    return type(value) is int and 0 <= value <= 2**53 - 1


def exact_numbers(value):
    if isinstance(value, dict):
        for item in value.values():
            exact_numbers(item)
    elif isinstance(value, list):
        for item in value:
            exact_numbers(item)
    elif isinstance(value, float):
        raise ValueError("floating point input is unsupported; exact integers required")
    elif type(value) is int:
        require(integer(value), "integer outside safe nonnegative JSON range")


def unique(rows, keys):
    result = {}
    for row in rows:
        key = tuple(row[k] for k in keys)
        require(all(isinstance(k, str) and k.strip() for k in key), "blank identifier")
        require(key not in result, f"duplicate identifier: {key}")
        result[key] = row
    return result


def cost(row):
    unique(row["components"], ["code"])
    return sum(c["amount_vnd"] for c in row["components"])


@dataclass(frozen=True)
class F5Problem:
    payload: dict
    external: dict
    loading: dict

    @property
    def model(self):
        return self.payload["model"]

    def eligible(self, shipment, trip, pair):
        return (
            shipment["terminal"] == trip["terminal"]
            and trip["icd"] == self.model["icd"]
            and utc(shipment["ready_at"]) + timedelta(hours=pair["drayage_h"])
            <= utc(trip["departure_at"])
            and utc(trip["arrival_at"]) + timedelta(hours=pair["terminal_buffer_h"])
            <= utc(shipment["cutoff_at"])
            and pair["p_bps"] <= self.model["beta_bps"]
        )


def _validated(payload, *, allow_synthetic):
    """Canonical payload-only validation shared by the solver path and offline tools."""
    require(allow_synthetic is True, "explicit research-only synthetic opt-in required")
    schema = json.loads(files(__package__).joinpath("f5-input.schema.json").read_text())
    errors = list(
        Draft202012Validator(schema, format_checker=FormatChecker()).iter_errors(
            payload
        )
    )
    require(
        not errors,
        "invalid f5-offline.1 input: " + (errors[0].message if errors else ""),
    )
    exact_numbers(payload)
    payload = deepcopy(payload)
    m = payload["model"]
    shipments = {k[0]: v for k, v in unique(m["shipments"], ["id"]).items()}
    trips = {k[0]: v for k, v in unique(m["trips"], ["id"]).items()}
    require(shipments, "at least one shipment required")
    require("ROAD" not in trips, "trip ID ROAD is reserved for locks")
    require(
        m["reason"].strip() and payload["generation_method"].strip(),
        "synthetic reason required",
    )
    require(m["icd"].strip(), "model.icd must be non-blank")
    require(
        len(set(m["industrial_parks"])) == len(m["industrial_parks"]), "duplicate parks"
    )
    for s in shipments.values():
        require(s["park"] in m["industrial_parks"], "unknown park")
        require(s["terminal"] == m["terminal"], "unsupported shipment terminal")
        require(s["n20"] + s["n40"] > 0, "empty shipment")
        require(not (s["n20"] and s["n40"]), "mixed-size cost semantics unsupported")
        require(utc(s["ready_at"]) < utc(s["cutoff_at"]), "invalid shipment window")
    for t in trips.values():
        require(t["icd"] == m["icd"], "trip icd must match model.icd")
        require(utc(t["departure_at"]) < utc(t["arrival_at"]), "invalid trip window")
    pairs = unique(m["pairs"], ["shipment", "trip"])
    require(
        set(pairs) == {(s, t) for s in shipments for t in trips},
        "incomplete pair matrix",
    )
    road = unique(payload["road_costs"], ["shipment"])
    multi = unique(payload["multimodal_costs"], ["shipment", "trip"])
    fixed = unique(payload["trip_costs"], ["trip"])
    require(set(road) == {(s,) for s in shipments}, "road cost coverage")
    require(set(multi) == set(pairs), "multimodal cost coverage")
    require(set(fixed) == {(t,) for t in trips}, "trip cost coverage")
    for s, row in road.items():
        require(
            cost(row) == shipments[s[0]]["truck_vnd_per_container"],
            "road cost mismatch",
        )
    for key, row in multi.items():
        require(
            cost(row) == pairs[key]["multimodal_vnd_per_container"],
            "multimodal cost mismatch",
        )
    for t, row in fixed.items():
        require(cost(row) == trips[t[0]]["fixed_vnd"], "fixed cost mismatch")
    # Multiple conflicting locks intentionally reach R6 and produce INFEASIBLE.
    for lock in m.get("locks", []):
        require(lock["shipment"] in shipments, "unknown locked shipment")
        require(
            lock["option"] == "ROAD" or lock["option"] in trips, "unknown locked option"
        )
    return payload, shipments, trips, pairs


def validate_payload(payload, *, allow_synthetic):
    """Public payload-only validation.

    Schema, exact numbers, coverage, cost reconciliation and locks: the same checks, in
    the same order, as the first half of prepare_problem, without external prechecks.
    Returns a validated deep copy (plain dict).
    """
    return _validated(payload, allow_synthetic=allow_synthetic)[0]


def prepare_problem(payload, external_checks, icd_loading_checks, *, allow_synthetic):
    payload, shipments, trips, pairs = _validated(
        payload, allow_synthetic=allow_synthetic
    )
    external, loading_rows = deepcopy((external_checks, icd_loading_checks))
    require(isinstance(external, dict), "external prechecks required")
    groups = {"road_times", "shipment_gross", "trip_weight_budgets"}
    require(set(external) == groups, "external precheck groups mismatch")
    for group, ids, field in [
        ("road_times", shipments, "planned_elapsed_h"),
        ("shipment_gross", shipments, "kg_per_lot"),
        ("trip_weight_budgets", trips, "available_container_gross_kg"),
    ]:
        require(
            isinstance(external[group], dict) and set(external[group]) == set(ids),
            "precheck ID coverage",
        )
        for row in external[group].values():
            require(
                isinstance(row, dict) and integer(row.get(field)),
                "invalid precheck numeric value",
            )
            require(
                all(
                    isinstance(row.get(k), str) and row[k].strip()
                    for k in ["reason", "source_ref"]
                ),
                "precheck lineage required",
            )
    for s in shipments.values():
        hours = external["road_times"][s["id"]]["planned_elapsed_h"]
        require(
            utc(s["ready_at"]) + timedelta(hours=hours) <= utc(s["cutoff_at"]),
            "ROAD deadline precheck failed",
        )
    require(isinstance(loading_rows, list), "ICD loading evidence required")
    loading = unique(loading_rows, ["shipment", "trip"])
    require(set(loading) == set(pairs), "ICD evidence pair coverage")
    for (s, t), row in loading.items():
        require(
            row.get("status") == "PASS"
            and isinstance(row.get("basis"), str)
            and row["basis"].strip(),
            "ICD precheck failed",
        )
        required = [
            "accept_complete_utc",
            "icd_cutoff_utc",
            "earliest_loading_complete_utc",
            "departure_utc",
        ]
        require(
            all(isinstance(row.get(k), str) for k in required),
            "ICD timestamps required",
        )
        accept, cutoff, complete, departure = [utc(row[k]) for k in required]
        require(
            utc(shipments[s]["ready_at"]) <= accept <= cutoff
            and accept <= complete <= departure
            and departure == utc(trips[t]["departure_at"]),
            "ICD timestamp evidence inconsistent",
        )
    problem = F5Problem(payload, external, loading)
    # Preserve the producer's conservative all-eligible-lots weight admission rule.
    for t in trips.values():
        gross = sum(
            external["shipment_gross"][s["id"]]["kg_per_lot"]
            for s in shipments.values()
            if problem.eligible(s, t, pairs[s["id"], t["id"]])
        )
        require(
            gross
            <= external["trip_weight_budgets"][t["id"]]["available_container_gross_kg"],
            "conservative gross precheck failed",
        )
    return problem


def assignment_values(shipment, pair=None):
    count = shipment["n20"] + shipment["n40"]
    if pair is None:
        return Fraction(count * shipment["truck_vnd_per_container"]), shipment[
            "truck_kgco2e"
        ]
    return (
        count
        * (
            Fraction(pair["multimodal_vnd_per_container"])
            + Fraction(shipment["penalty_vnd_per_container"] * pair["p_bps"], 10000)
        ),
        pair["kgco2e"],
    )
