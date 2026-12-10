"""CO2e of an F5 plan, recomputed exactly from the payload's own coefficients.

Scope is exactly what ``f5-offline.1`` carries, nothing added:

* ROAD lot l:        ``shipments[l].truck_kgco2e``         (kgCO2e for the whole lot)
* MULTIMODAL l on j: ``pairs[l, j].kgco2e``                (kgCO2e for the whole lot)
* E = sum over lots of the chosen option's coefficient -- the same E that R7 and the
  validator use, linear in the MILP variables (one term per lot, exactly one chosen).

The schema has no trip-level barge term (fuel per sailing), no separate handling term
and no emission factors or distances: the producer pre-allocates them into the two
per-lot coefficients. This module does not invent factors, does not split a sailing
by TEU actually carried and never substitutes 0 for a missing value (a missing or
invalid coefficient is rejected by the schema; see ``emission_data_audit``).
Allocating a sailing's emissions by carried TEU needs a schema change and data (see
``MULTIOBJECTIVE_V1.md``).
"""

from fractions import Fraction
from typing import Any

SCOPE = (
    "f5-offline.1 pre-allocated per-lot coefficients: truck_kgco2e (ROAD) and "
    "pairs[].kgco2e (MULTIMODAL); no trip-level, handling or factor-based term"
)


ZERO_RULE_STATUS = (
    "PENDING_APPROVAL: a supplied 0 is accepted as the producer's value and listed; "
    "DATA-20A proposes 'a rounded 0 is BLOCKED_BY_DATA', not yet decided"
)


def emission_data_audit(payload: dict[str, Any]) -> dict[str, Any]:
    """What the payload says about its CO2e coefficients; never alters or rejects them.

    MISSING vs 0: in ``f5-offline.1`` every coefficient is a required integer >= 0, so
    an absent, null, negative or non-integer coefficient is rejected by the canonical
    schema validation before any solve -- it can never become 0 here. A 0 that passes
    the schema is data supplied by the producer and is used as is; it is listed so a
    reviewer sees it. The schema carries provenance only per payload (``data_status``,
    ``model.status``, ``model.reason``), not per coefficient, so this audit cannot tell
    a measured 0 from a 0 produced by rounding: that needs a contract change.
    """
    m = payload["model"]
    zero_road = [s["id"] for s in m["shipments"] if s["truck_kgco2e"] == 0]
    zero_pairs = [
        f"{p['shipment']}/{p['trip']}" for p in m["pairs"] if p["kgco2e"] == 0
    ]
    return {
        "coefficient_schema": (
            "f5-offline.1: required int >= 0 per lot, no MISSING form"
        ),
        "provenance": {
            "level": "payload only (no per-coefficient source or status field)",
            "data_status": payload["data_status"],
            "model_status": m["status"],
            "reason": m["reason"],
        },
        "zero_truck_kgco2e_shipments": zero_road,
        "zero_pair_kgco2e": zero_pairs,
        "zero_rule_status": ZERO_RULE_STATUS,
    }


def plan_emissions(payload: dict[str, Any], result: dict[str, Any]) -> dict[str, Any]:
    """Exact CO2e/TEU breakdown of a solved plan, from payload coefficients only.

    Independent of the solver's reported ``co2e_kg`` values; the caller can compare.

    ``barge_trips[j].kgco2e`` is the SUM of the pre-allocated per-lot coefficients
    ``pairs[l, j].kgco2e`` of the lots on trip ``j`` -- not a measured or modelled
    emission of the sailing. F5 has no trip-level emission field, so a sailing's own
    emissions are never split by the TEU it carries here (that needs a schema change).
    """
    m = payload["model"]
    shipments = {s["id"]: s for s in m["shipments"]}
    pairs = {(p["shipment"], p["trip"]): p for p in m["pairs"]}
    road_kg = barge_kg = 0
    road_teu = barge_teu = road_lots = barge_lots = 0
    per_trip: dict[str, dict[str, int]] = {}
    for row in result["assignments"]:
        s = shipments[row["shipment_id"]]
        teu = s["n20"] + 2 * s["n40"]
        if row["option"] == "ROAD":
            road_kg += s["truck_kgco2e"]
            road_teu += teu
            road_lots += 1
        else:
            kg = pairs[s["id"], row["trip_id"]]["kgco2e"]
            barge_kg += kg
            barge_teu += teu
            barge_lots += 1
            trip = per_trip.setdefault(row["trip_id"], {"kgco2e": 0, "teu": 0})
            trip["kgco2e"] += kg
            trip["teu"] += teu
    total_teu = road_teu + barge_teu

    def per_teu(kg: int, teu: int) -> str | None:
        return str(Fraction(kg, teu)) if teu else None

    return {
        "unit": "kgCO2e",
        "scope": SCOPE,
        "data_status": payload.get("data_status"),
        "road_kgco2e": road_kg,
        "barge_kgco2e": barge_kg,
        "total_kgco2e": road_kg + barge_kg,
        "road_teu": road_teu,
        "barge_teu": barge_teu,
        "road_lots": road_lots,
        "barge_lots": barge_lots,
        "kgco2e_per_teu": per_teu(road_kg + barge_kg, total_teu),
        "road_kgco2e_per_teu": per_teu(road_kg, road_teu),
        "barge_kgco2e_per_teu": per_teu(barge_kg, barge_teu),
        "barge_trips": {
            tid: {**v, "kgco2e_per_teu": per_teu(v["kgco2e"], v["teu"])}
            for tid, v in sorted(per_trip.items())
        },
    }
