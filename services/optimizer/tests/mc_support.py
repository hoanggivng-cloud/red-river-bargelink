"""Shared SYNTHETIC test support for the Monte Carlo tests; no real data."""

import json
from copy import deepcopy
from pathlib import Path

FIXTURES = Path(__file__).resolve().parent / "fixtures" / "mc"
SEED = 20261208  # the fixture's recommended_seed
PRE_N = 1000


def load_fixture():
    """(payload, external, icd_loading, time_model) as fresh deep copies."""
    names = ("f5_input", "external_checks", "icd_loading_checks", "time_model")
    return tuple(
        deepcopy(json.loads((FIXTURES / f"{n}.json").read_text())) for n in names
    )


def dist(family, **params):
    return {
        "family": family,
        **params,
        "status": "synthetic",
        "source_ref": "mc-test://assumed",
        "reason": "SYNTHETIC assumption for TV1-07 tests",
    }


def constant_time_model(**hours):
    """All-constant model on the fixture's keys; hours override road_a/b/c, wait..."""
    values = {
        "road_a": 3,
        "road_b": 3,
        "road_c": 3,
        "icd": 1,
        "delay": 0,
        "transit": 12,
        "wait": 0,
    } | hours
    season = {
        "road_transit_h": {
            "PARK_A": dist("constant", value_h=values["road_a"]),
            "PARK_B": dist("constant", value_h=values["road_b"]),
            "PARK_C": dist("constant", value_h=values["road_c"]),
        },
        "icd_processing_h": {"*": dist("constant", value_h=values["icd"])},
        "barge_departure_delay_h": {"*": dist("constant", value_h=values["delay"])},
        "barge_transit_h": {"*": dist("constant", value_h=values["transit"])},
        "terminal_wait_h": {"*": dist("constant", value_h=values["wait"])},
    }
    return {
        "schema": "mc-time-model.v1",
        "data_status": "synthetic",
        "label": "SYNTHETIC",
        "origin": "ASSUMED: constants for unit tests",
        "reason": "SYNTHETIC test model; no measurement",
        "seasons": {"dry": season},
    }


def uniform_time_model_for(payload):
    """Plausible-looking SYNTHETIC time model for any F5 payload (BASE, F7): one
    uniform road distribution per park, shared trip/terminal/ICD distributions."""
    m = payload["model"]
    season = {
        "road_transit_h": {
            park: dist("uniform", low_h=2, high_h=6) for park in m["industrial_parks"]
        },
        "icd_processing_h": {m["icd"]: dist("uniform", low_h=0.5, high_h=2)},
        "barge_departure_delay_h": {"*": dist("uniform", low_h=0, high_h=2)},
        "barge_transit_h": {"*": dist("triangular", low_h=10, mode_h=12, high_h=18)},
        "terminal_wait_h": {m["terminal"]: dist("uniform", low_h=1, high_h=8)},
    }
    return {
        "schema": "mc-time-model.v1",
        "data_status": "synthetic",
        "label": "SYNTHETIC",
        "origin": "ASSUMED: generic uniform/triangular shapes for tests",
        "reason": "SYNTHETIC test model; no measurement",
        "seasons": {"dry": season},
    }
