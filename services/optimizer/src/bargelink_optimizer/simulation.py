"""Monte Carlo miss-risk for F5 (research-only, offline; no HTTP, DB, or solver).

Two phases around the single F5 MILP core (``milp.solve_plan``):

* ``estimate_pair_risk``   -- BEFORE optimisation: ``p_bps`` for every shipment x trip
  pair, from 1,000 samples. ``apply_pair_risk`` writes it into a COPY of the F5 input,
  after proving the estimate was made from the same schedule, cut-offs, season and
  time model (stale estimates are refused).
* ``evaluate_plan``        -- AFTER optimisation: 10,000 NEW, independent samples on the
  plan F5 returned: late probability per lot, expected cost and P95 cost.

Late-event model (one joint scenario per sample):

    lot misses the barge   ready + road_transit[park] + icd_processing[icd] > icd_cutoff
    lot misses the vessel  departure + barge_departure_delay + barge_transit
                           + terminal_wait > shipment cutoff
    late = misses the barge OR misses the vessel cut-off

Units: durations are given in hours and converted to float64 seconds; timestamps are
float64 POSIX seconds (UTC, microseconds kept). Whole-second timestamps and whole-hour
constants are exact in float64, so equality at a boundary is exact and NOT late.
Continuous draws are ordinary floats (equality has probability zero).

Policy (conservative, stated rather than hidden; PENDING_APPROVAL by the model owner):
a lot that misses its barge is counted late; recovery on a later trip is not modelled.
ROAD lots carry no modelled risk, exactly as in the F5 objective. ``arrival_at`` of the
F5 input is a planning value used by F5's R3 only; here ``barge_transit_h`` replaces it.

Draws that belong to a trip (departure delay, transit, terminal wait) are shared by
every lot on that trip in a sample; lot draws (road, ICD processing) are per lot. Each
entity has its own seeded stream keyed by (seed, phase, component, entity id), so
results do not depend on list order and PRE and POST never share a stream.

No distribution is invented here: every one comes from the caller's time model, with a
status and ``source_ref``; missing data raises ``InsufficientDataError``, never p = 0.
"""

import hashlib
import json
import math
from fractions import Fraction
from typing import Any

import numpy as np
import rfc8785

from .f5_input import utc, validate_payload

CONTRACT = "mc-risk.v1"
TIME_MODEL_SCHEMA = "mc-time-model.v1"
PRE_SAMPLES = 1000
POST_SAMPLES = 10000
MAX_SAMPLES = 1_000_000
MAX_DURATION_H = 24 * 30
EMPIRICAL_MIN_SAMPLES = 30  # PROPOSED guard against a degenerate bootstrap, not a claim
Z95 = 1.959963984540054
# Season labels = Prisma enum ``Season`` (dry, wet, all_year). No aliases: a label such
# as "flood" is rejected, not silently mapped (the mapping is PENDING_TV5_APPROVAL).
SEASONS = ("dry", "wet", "all_year")
# Seed domain of the accepted Backend contract (f5-http-integration-contract-v1 §5.4).
SEED_MAX = 2_147_483_647
STATUS_RANK = {"real": 0, "estimated": 1, "synthetic": 2}  # higher = worse
PRE, POST = 1, 2
COMPONENTS = {
    "road_transit_h": (1, "park"),
    "icd_processing_h": (2, "icd"),
    "barge_departure_delay_h": (3, "trip"),
    "barge_transit_h": (4, "trip"),
    "terminal_wait_h": (5, "terminal"),
}
FAMILIES = {
    "constant": {"value_h"},
    "uniform": {"low_h", "high_h"},
    "triangular": {"low_h", "mode_h", "high_h"},
    "lognormal": {"median_h", "sigma", "shift_h"},
    "empirical": {"samples_h"},
}
PROVENANCE = {"status", "source_ref", "reason"}
RISK_POLICY = {
    "r4_input": "p_bps = ceil(10000 * late_count / n_samples): point estimate, "
    "rounded up; this value goes to F5 and R4 (p_bps <= beta_bps)",
    "ci95": "Wilson 95% interval in bps; informational, NOT used by R4",
    "zero_observed": "late_count = 0 gives p_bps = 0 although the Wilson upper bound "
    "is > 0; using the upper bound for R4 is PENDING_APPROVAL",
}

Json = dict[str, Any]
Seconds = np.ndarray


class InsufficientDataError(ValueError):
    """Required time-model data is absent; ``missing_items`` lists every gap."""

    def __init__(self, missing_items: list[str]) -> None:
        self.missing_items = sorted(set(missing_items))
        super().__init__("INSUFFICIENT_DATA: " + "; ".join(self.missing_items))


def _require(condition: object, message: str) -> None:
    if not condition:
        raise ValueError(message)


def _sha256(value: Any) -> str:
    return hashlib.sha256(rfc8785.dumps(value)).hexdigest()


def _number(
    value: Any,
    name: str,
    *,
    low: float = 0.0,
    high: float = MAX_DURATION_H,
    strict_low: bool = False,
) -> float:
    ok = type(value) in (int, float) and math.isfinite(value)
    _require(ok, f"{name} must be a finite number")
    _require(
        value > low if strict_low else value >= low, f"{name} below its lower bound"
    )
    _require(value <= high, f"{name} above {high}")
    return float(value)


def _validate_distribution(spec: Any, where: str) -> None:
    _require(isinstance(spec, dict), f"{where}: distribution must be an object")
    family = spec.get("family")
    _require(family in FAMILIES, f"{where}: unsupported family {family!r}")
    keys = FAMILIES[family] | PROVENANCE | {"family"}
    _require(set(spec) <= keys, f"{where}: unknown keys {sorted(set(spec) - keys)}")
    _require(
        spec.get("status") in STATUS_RANK,
        f"{where}: status must be real/estimated/synthetic",
    )
    for key in (
        ("source_ref", "reason") if spec["status"] == "synthetic" else ("source_ref",)
    ):
        _require(
            isinstance(spec.get(key), str) and spec[key].strip(),
            f"{where}: {key} required",
        )
    if family == "constant":
        _number(spec.get("value_h"), f"{where}.value_h")
    elif family == "uniform":
        low = _number(spec.get("low_h"), f"{where}.low_h")
        high = _number(spec.get("high_h"), f"{where}.high_h")
        _require(low < high, f"{where}: need low_h < high_h")
    elif family == "triangular":
        low = _number(spec.get("low_h"), f"{where}.low_h")
        mode = _number(spec.get("mode_h"), f"{where}.mode_h")
        high = _number(spec.get("high_h"), f"{where}.high_h")
        _require(low <= mode <= high and low < high, f"{where}: need low<=mode<=high")
    elif family == "lognormal":
        median = _number(spec.get("median_h"), f"{where}.median_h", strict_low=True)
        sigma = _number(spec.get("sigma"), f"{where}.sigma", high=5)
        shift = _number(spec.get("shift_h", 0), f"{where}.shift_h")
        _require(
            shift + median * math.exp(4 * sigma) <= MAX_DURATION_H * 4,
            f"{where}: lognormal tail beyond sane bound",
        )
    else:
        values = spec.get("samples_h")
        _require(
            isinstance(values, list) and len(values) >= EMPIRICAL_MIN_SAMPLES,
            f"{where}: empirical needs >= {EMPIRICAL_MIN_SAMPLES} samples_h",
        )
        for v in values:
            _number(v, f"{where}.samples_h[]")


def validate_time_model(
    model: Any, *, allow_synthetic: bool = False
) -> tuple[Json, str]:
    """Strict validation of ``mc-time-model.v1``; returns (deep copy, sha256)."""
    _require(isinstance(model, dict), "time model must be an object")
    _require(model.get("schema") == TIME_MODEL_SCHEMA, "unsupported time model schema")
    allowed = {"schema", "data_status", "label", "origin", "reason", "run", "seasons"}
    _require(
        set(model) <= allowed, f"unknown time model keys {sorted(set(model) - allowed)}"
    )
    for key in ("origin", "reason"):
        _require(
            isinstance(model.get(key), str) and model[key].strip(),
            f"time model {key} required",
        )
    seasons = model.get("seasons")
    _require(isinstance(seasons, dict) and seasons, "time model needs seasons")
    worst = "real"
    for season, groups in seasons.items():
        _require(
            season in SEASONS,
            f"season {season!r} is not one of {SEASONS} (no aliases are mapped)",
        )
        _require(isinstance(groups, dict), f"season {season}: object required")
        _require(
            set(groups) <= set(COMPONENTS),
            f"season {season}: unknown components "
            f"{sorted(set(groups) - set(COMPONENTS))}",
        )
        for component, by_key in groups.items():
            _require(
                isinstance(by_key, dict) and by_key, f"{season}/{component}: empty"
            )
            for key, spec in by_key.items():
                _validate_distribution(spec, f"{season}/{component}/{key}")
                if STATUS_RANK[spec["status"]] > STATUS_RANK[worst]:
                    worst = spec["status"]
    _require(
        model.get("data_status") == worst,
        f"data_status must be the worst distribution status ({worst})",
    )
    _require(
        worst != "synthetic" or allow_synthetic is True,
        "explicit research-only synthetic opt-in required",
    )
    copy: Json = json.loads(rfc8785.dumps(model))
    return copy, _sha256(model)


def _stream(seed: int, phase: int, component: str, entity: str) -> np.random.Generator:
    """Independent generator per (seed, phase, component, entity); order-free."""
    digest = hashlib.sha256(entity.encode()).digest()
    key = (
        phase,
        COMPONENTS[component][0],
        int.from_bytes(digest[:4], "big"),
        int.from_bytes(digest[4:8], "big"),
    )
    return np.random.Generator(
        np.random.PCG64(np.random.SeedSequence(seed, spawn_key=key))
    )


def _draw(spec: Json, rng: np.random.Generator, n: int) -> Seconds:
    """``n`` durations in SECONDS (float64) from one validated distribution."""
    family = spec["family"]
    if family == "constant":
        hours = np.full(n, float(spec["value_h"]))
    elif family == "uniform":
        hours = rng.uniform(spec["low_h"], spec["high_h"], n)
    elif family == "triangular":
        hours = rng.triangular(spec["low_h"], spec["mode_h"], spec["high_h"], n)
    elif family == "lognormal":
        z = rng.standard_normal(n)
        hours = spec.get("shift_h", 0) + spec["median_h"] * np.exp(spec["sigma"] * z)
    else:
        hours = rng.choice(np.asarray(spec["samples_h"], dtype=float), n, replace=True)
    return np.asarray(hours, dtype=np.float64) * 3600.0


def _lookup(
    model: Json, season: str, component: str, key: str, missing: list[str]
) -> Json | None:
    by_key = model["seasons"].get(season, {}).get(component, {})
    spec: Json | None = by_key.get(key, by_key.get("*"))
    if spec is None:
        missing.append(f"{season}/{component}/{key}")
    return spec


def _seconds(value: str) -> float:
    """UTC timestamp -> float POSIX seconds (no truncation of sub-seconds)."""
    return float(utc(value).timestamp())


def _check_seed(seed: Any) -> int:
    _require(
        type(seed) is int and 0 <= seed <= SEED_MAX,
        f"seed must be an int in 0..{SEED_MAX} (Backend contract domain)",
    )
    return int(seed)


def _gate_closes(
    rows: Any, pairs: dict[tuple[str, str], Json], missing: list[str]
) -> dict[tuple[str, str], float]:
    """ICD cut-off per pair from ``icd_loading_checks``: strict, no last-row-wins."""
    _require(isinstance(rows, list), "icd_loading_checks must be a list")
    seen: dict[tuple[str, str], Json] = {}
    for row in rows:
        _require(isinstance(row, dict), "icd_loading_checks rows must be objects")
        key = (row.get("shipment"), row.get("trip"))
        _require(
            all(isinstance(k, str) and k.strip() for k in key),
            "icd_loading_checks row needs shipment and trip IDs",
        )
        _require(key not in seen, f"duplicate icd_loading_checks row {key}")
        _require(key in pairs, f"icd_loading_checks row for unknown pair {key}")
        seen[key] = row
    closes: dict[tuple[str, str], float] = {}
    for key in pairs:
        row = seen.get(key)
        if row is None or "icd_cutoff_utc" not in row:
            missing.append(f"icd_loading_checks/{key[0]}/{key[1]}.icd_cutoff_utc")
            continue
        value = row["icd_cutoff_utc"]
        _require(isinstance(value, str), f"icd_cutoff_utc of {key} must be a string")
        try:
            closes[key] = _seconds(value)
        except ValueError as error:
            raise ValueError(f"icd_cutoff_utc of {key} is not a UTC time") from error
    return closes


class _Context:
    """Schedule, cut-offs and resolved distributions of one MC run (validated)."""

    def __init__(
        self,
        payload: Json,
        time_model: Json,
        season: str,
        icd_loading_checks: Any,
        allow_synthetic: bool,
        seed: Any,
    ) -> None:
        self.seed = _check_seed(seed)
        _require(
            season in SEASONS,
            f"season must be one of {SEASONS}, got {season!r} (no aliases)",
        )
        self.payload = validate_payload(payload, allow_synthetic=allow_synthetic)
        self.model, self.model_sha256 = validate_time_model(
            time_model, allow_synthetic=allow_synthetic
        )
        self.season = season
        m = self.payload["model"]
        self.shipments: dict[str, Json] = {s["id"]: s for s in m["shipments"]}
        self.trips: dict[str, Json] = {t["id"]: t for t in m["trips"]}
        self.pairs: dict[tuple[str, str], Json] = {
            (p["shipment"], p["trip"]): p for p in m["pairs"]
        }
        self.cutoff = {
            sid: _seconds(s["cutoff_at"]) for sid, s in self.shipments.items()
        }
        missing: list[str] = []
        if season not in self.model["seasons"]:
            missing.append(f"season {season}")
        if icd_loading_checks is None:
            self.gate_source = "trip.departure_at"
            self.gate_close = {
                (sid, tid): _seconds(self.trips[tid]["departure_at"])
                for sid, tid in self.pairs
            }
        else:
            self.gate_source = "icd_loading_checks.icd_cutoff_utc"
            self.gate_close = _gate_closes(icd_loading_checks, self.pairs, missing)
        spec: dict[tuple[str, str], Json | None] = {}
        if season in self.model["seasons"]:
            for sid, s in self.shipments.items():
                spec["road", sid] = _lookup(
                    self.model, season, "road_transit_h", s["park"], missing
                )
                spec["icd", sid] = _lookup(
                    self.model, season, "icd_processing_h", m["icd"], missing
                )
            for tid, t in self.trips.items():
                spec["delay", tid] = _lookup(
                    self.model, season, "barge_departure_delay_h", tid, missing
                )
                spec["transit", tid] = _lookup(
                    self.model, season, "barge_transit_h", tid, missing
                )
                spec["wait", tid] = _lookup(
                    self.model, season, "terminal_wait_h", t["terminal"], missing
                )
        if missing:
            raise InsufficientDataError(missing)
        self.spec: dict[tuple[str, str], Json] = {
            k: v for k, v in spec.items() if v is not None
        }
        statuses = {v["status"] for v in self.spec.values()}
        self.data_status = max(statuses, key=STATUS_RANK.__getitem__)
        self.schedule_sha256 = _sha256(self.fingerprint())

    def fingerprint(self) -> Json:
        """Every input the late events depend on (not p_bps, costs or arrival_at)."""
        m = self.payload["model"]
        return {
            "scenario_id": self.payload["scenario_id"],
            "icd": m["icd"],
            "shipments": [
                [s["id"], s["park"], s["terminal"], s["ready_at"], s["cutoff_at"]]
                for s in sorted(self.shipments.values(), key=lambda r: r["id"])
            ],
            "trips": [
                [t["id"], t["icd"], t["terminal"], t["departure_at"]]
                for t in sorted(self.trips.values(), key=lambda r: r["id"])
            ],
            "gate_source": self.gate_source,
            "gate_close": sorted(
                [k[0], k[1], repr(v)] for k, v in self.gate_close.items()
            ),
            "season": self.season,
            "time_model_sha256": self.model_sha256,
        }

    def draws(
        self, phase: int, n: int, shipment_ids: list[str], trip_ids: list[str]
    ) -> tuple[dict[str, Seconds], dict[str, Seconds]]:
        """Seconds arrays: per-lot ICD arrival, per-trip arrival at the terminal."""
        lot: dict[str, Seconds] = {}
        for sid in shipment_ids:
            road = _draw(
                self.spec["road", sid],
                _stream(self.seed, phase, "road_transit_h", sid),
                n,
            )
            icd = _draw(
                self.spec["icd", sid],
                _stream(self.seed, phase, "icd_processing_h", sid),
                n,
            )
            lot[sid] = _seconds(self.shipments[sid]["ready_at"]) + road + icd
        trip: dict[str, Seconds] = {}
        for tid in trip_ids:
            parts = [
                _draw(self.spec[k, tid], _stream(self.seed, phase, c, tid), n)
                for k, c in (
                    ("delay", "barge_departure_delay_h"),
                    ("transit", "barge_transit_h"),
                    ("wait", "terminal_wait_h"),
                )
            ]
            trip[tid] = (
                _seconds(self.trips[tid]["departure_at"])
                + parts[0]
                + parts[1]
                + parts[2]
            )
        return lot, trip

    def late(
        self,
        sid: str,
        tid: str,
        lot: dict[str, Seconds],
        trip: dict[str, Seconds],
    ) -> tuple[Seconds, Seconds, Seconds]:
        """(late, missed_barge, missed_vessel) boolean arrays for one pair."""
        miss_barge = lot[sid] > self.gate_close[sid, tid]
        miss_vessel = trip[tid] > self.cutoff[sid]
        return miss_barge | miss_vessel, miss_barge, miss_vessel


def _p_bps(late_count: int, n: int) -> int:
    """Probability in bps: point estimate rounded UP exactly (R4 input)."""
    return math.ceil(Fraction(late_count * 10000, n))


def _wilson_bps(k: int, n: int) -> list[int]:
    p = k / n
    centre = p + Z95**2 / (2 * n)
    spread = Z95 * math.sqrt(p * (1 - p) / n + Z95**2 / (4 * n * n))
    denom = 1 + Z95**2 / n
    return [
        max(0, math.floor((centre - spread) / denom * 10000)),
        min(10000, math.ceil((centre + spread) / denom * 10000)),
    ]


def _risk_row(k: int, n: int) -> Json:
    return {
        "late_count": k,
        "p_point": str(Fraction(k, n)),
        "p_bps": _p_bps(k, n),
        "p_bps_ci95": _wilson_bps(k, n),
    }


def _check_samples(n_samples: Any) -> int:
    _require(
        type(n_samples) is int and 1 <= n_samples <= MAX_SAMPLES,
        f"n_samples must be an int in 1..{MAX_SAMPLES}",
    )
    return int(n_samples)


def _header(ctx: _Context, phase: str, n: int) -> Json:
    return {
        "contract_version": CONTRACT,
        "phase": phase,
        "data_status": ctx.data_status,
        "scenario_id": ctx.payload["scenario_id"],
        "season": ctx.season,
        "seed": ctx.seed,
        "n_samples": n,
        "rng": {
            "bit_generator": "PCG64",
            "stream": "pre" if phase == "PRE_OPTIMIZATION" else "post",
            "numpy_version": np.__version__,
        },
        "time_model_sha256": ctx.model_sha256,
        "schedule_sha256": ctx.schedule_sha256,
        "gate_close_source": ctx.gate_source,
        "risk_policy": dict(RISK_POLICY),
        "units": {
            "duration_input": "h",
            "time_internal": "float64 seconds",
            "p_bps": "probability x 10000, rounded up",
            "money": "VND",
            "penalty_basis": "VND/container",
        },
    }


def _pairs_sha256(rows: list[Json]) -> str:
    return _sha256(rows)


def estimate_pair_risk(
    payload: Json,
    time_model: Json,
    *,
    season: str,
    seed: int,
    n_samples: int = PRE_SAMPLES,
    icd_loading_checks: list[Json] | None = None,
    allow_synthetic: bool = False,
) -> Json:
    """PRE-optimisation: P(late) for every shipment x trip pair of the F5 input."""
    n = _check_samples(n_samples)
    ctx = _Context(
        payload, time_model, season, icd_loading_checks, allow_synthetic, seed
    )
    lot, trip = ctx.draws(PRE, n, sorted(ctx.shipments), sorted(ctx.trips))
    rows = []
    for sid, tid in sorted(ctx.pairs):
        late, barge, vessel = ctx.late(sid, tid, lot, trip)
        rows.append(
            {
                "shipment": sid,
                "trip": tid,
                **_risk_row(int(late.sum()), n),
                "missed_barge_count": int(barge.sum()),
                "missed_vessel_cutoff_count": int(vessel.sum()),
            }
        )
    result = _header(ctx, "PRE_OPTIMIZATION", n)
    result["pairs"] = rows
    result["pairs_sha256"] = _pairs_sha256(rows)
    return result


def apply_pair_risk(
    payload: Json,
    risk: Json,
    *,
    time_model: Json,
    season: str,
    icd_loading_checks: list[Json] | None = None,
    allow_synthetic: bool = False,
) -> Json:
    """Copy of the F5 input with ``pairs[].p_bps`` replaced by the MC estimate.

    Nothing else changes. The estimate is accepted only if it was computed from the
    SAME data: the input fingerprint (scenario, ICD, shipments' park/terminal/ready/
    cut-off, trips' ICD/terminal/departure, ICD cut-offs and their source, season and
    time-model hash) is recomputed here and must equal the estimate's
    ``schedule_sha256``; the rows must be unedited (``pairs_sha256``) and cover exactly
    the input's pair matrix. ``allow_synthetic`` is never switched on implicitly.
    """
    _require(
        isinstance(risk, dict) and risk.get("contract_version") == CONTRACT,
        "not an mc-risk.v1 result",
    )
    _require(risk.get("phase") == "PRE_OPTIMIZATION", "need a PRE_OPTIMIZATION result")
    ctx = _Context(
        payload,
        time_model,
        season,
        icd_loading_checks,
        allow_synthetic,
        risk.get("seed"),
    )
    _require(risk.get("scenario_id") == ctx.payload["scenario_id"], "scenario mismatch")
    _require(risk.get("season") == season, "stale risk: season differs")
    _require(
        risk.get("time_model_sha256") == ctx.model_sha256,
        "stale risk: time model differs",
    )
    _require(
        risk.get("schedule_sha256") == ctx.schedule_sha256,
        "stale risk: schedule, cut-offs or ICD evidence differ",
    )
    rows = risk.get("pairs")
    if not isinstance(rows, list):
        raise ValueError("risk pairs missing")
    _require(risk.get("pairs_sha256") == _pairs_sha256(rows), "risk rows were modified")
    by_pair = {(r["shipment"], r["trip"]): r for r in rows}
    _require(len(by_pair) == len(rows), "duplicate risk rows")
    _require(
        set(by_pair) == set(ctx.pairs),
        "risk rows do not cover the pair matrix exactly",
    )
    for row in rows:
        _require(
            type(row["p_bps"]) is int and 0 <= row["p_bps"] <= 10000,
            "p_bps out of range",
        )
    clean: Json = ctx.payload  # validated deep copy owned by this call
    for pair in clean["model"]["pairs"]:
        pair["p_bps"] = by_pair[pair["shipment"], pair["trip"]]["p_bps"]
    return clean


def _p95_index(n: int) -> int:
    """0-based index of the smallest x with F(x) >= 0.95 (exact integer arithmetic)."""
    return (95 * n + 99) // 100 - 1


def evaluate_plan(
    payload: Json,
    f5_result: Json,
    time_model: Json,
    *,
    season: str,
    seed: int,
    n_samples: int = POST_SAMPLES,
    icd_loading_checks: list[Json] | None = None,
    allow_synthetic: bool = False,
) -> Json:
    """POST-optimisation: re-simulate the plan F5 returned with NEW independent samples.

    ``payload`` must be the exact F5 input the plan was solved on (its ``p_bps`` are the
    PRE estimates); the result is cross-checked against it coefficient by coefficient.
    """
    n = _check_samples(n_samples)
    ctx = _Context(
        payload, time_model, season, icd_loading_checks, allow_synthetic, seed
    )
    _require(isinstance(f5_result, dict), "F5 result must be an object")
    _require(f5_result.get("contract_version") == "f5-offline.1", "not an F5 result")
    _require(
        f5_result.get("scenario_id") == ctx.payload["scenario_id"], "scenario mismatch"
    )
    _require(
        f5_result.get("solve_status") in ("OPTIMAL", "FEASIBLE"),
        f"no plan to evaluate: solve_status={f5_result.get('solve_status')}",
    )
    rows = {r["shipment_id"]: r for r in f5_result["assignments"]}
    _require(
        len(rows) == len(f5_result["assignments"]) and set(rows) == set(ctx.shipments),
        "F5 result does not cover each shipment exactly once",
    )
    lots: list[Json] = []
    base, f5_expected, used = 0, Fraction(0), set()
    for sid in sorted(ctx.shipments):
        s, row = ctx.shipments[sid], rows[sid]
        count = s["n20"] + s["n40"]
        if row["option"] == "ROAD":
            _require(row["trip_id"] is None, "ROAD row with a trip")
            amount = Fraction(count * s["truck_vnd_per_container"])
            base += count * s["truck_vnd_per_container"]
            lots.append(
                {
                    "shipment_id": sid,
                    "option": "ROAD",
                    "trip_id": None,
                    "containers": count,
                    "risk_modelled": False,
                }
            )
        else:
            tid = row["trip_id"]
            _require(
                row["option"] == "MULTIMODAL" and (sid, tid) in ctx.pairs,
                "invalid MULTIMODAL row",
            )
            pair = ctx.pairs[sid, tid]
            amount = count * (
                Fraction(pair["multimodal_vnd_per_container"])
                + Fraction(s["penalty_vnd_per_container"] * pair["p_bps"], 10000)
            )
            base += count * pair["multimodal_vnd_per_container"]
            used.add(tid)
            lots.append(
                {
                    "shipment_id": sid,
                    "option": "MULTIMODAL",
                    "trip_id": tid,
                    "containers": count,
                    "penalty_vnd_per_container": s["penalty_vnd_per_container"],
                    "pre_p_bps": pair["p_bps"],
                }
            )
        _require(
            Fraction(row["assignment_cost_vnd"]) == amount,
            f"F5 result cost for {sid} does not match the payload (wrong p_bps/input?)",
        )
        f5_expected += amount
    opened = {
        r["trip_id"]: Fraction(r["cost_vnd"]) for r in f5_result["opened_trip_costs"]
    }
    _require(set(opened) == used, "opened trips do not match used trips")
    fixed = 0
    for tid, cost in opened.items():
        _require(cost == ctx.trips[tid]["fixed_vnd"], "fixed trip cost mismatch")
        fixed += ctx.trips[tid]["fixed_vnd"]
    f5_expected += fixed
    _require(
        Fraction(f5_result["metrics"]["total_cost_vnd"]) == f5_expected,
        "F5 total cost does not match its rows",
    )
    barge = [r for r in lots if r["option"] == "MULTIMODAL"]
    lot, trip = ctx.draws(POST, n, [r["shipment_id"] for r in barge], sorted(used))
    beta = ctx.payload["model"]["beta_bps"]
    penalty = np.zeros(n, dtype=np.int64)
    any_late = np.zeros(n, dtype=bool)
    late_containers = np.zeros(n, dtype=np.int64)
    for r in barge:
        late, barge_miss, vessel_miss = ctx.late(
            r["shipment_id"], r["trip_id"], lot, trip
        )
        stats = _risk_row(int(late.sum()), n)
        r.update(
            late_count=stats["late_count"],
            p_point=stats["p_point"],
            missed_barge_count=int(barge_miss.sum()),
            missed_vessel_cutoff_count=int(vessel_miss.sum()),
            post_p_bps=stats["p_bps"],
            post_p_bps_ci95=stats["p_bps_ci95"],
            exceeds_beta=stats["p_bps"] > beta,
        )
        penalty += late.astype(np.int64) * (
            r["containers"] * r["penalty_vnd_per_container"]
        )
        late_containers += late.astype(np.int64) * r["containers"]
        any_late |= late
    sampled = np.sort(penalty + (base + fixed))
    total_penalty = int(penalty.sum())
    result = _header(ctx, "POST_OPTIMIZATION", n)
    result.update(
        f5_solve_status=f5_result["solve_status"],
        beta_bps=beta,
        lots=lots,
        plan={
            "base_cost_vnd": str(base + fixed),
            "f5_objective_cost_vnd": str(f5_expected),
            "expected_penalty_vnd": str(Fraction(total_penalty, n)),
            "expected_cost_vnd": str(base + fixed + Fraction(total_penalty, n)),
            "p95_cost_vnd": str(int(sampled[_p95_index(n)])),
            "max_sampled_cost_vnd": str(int(sampled[-1])),
            "p_any_lot_late_bps": _p_bps(int(any_late.sum()), n),
            "expected_late_containers": str(Fraction(int(late_containers.sum()), n)),
            "quantile_definition": "smallest sampled x with F(x) >= 0.95; "
            "may be below the mean when P(any lot late) < 5%",
        },
        r4_post_check={
            "beta_bps": beta,
            "lots_exceeding_beta": [
                r["shipment_id"] for r in barge if r["exceeds_beta"]
            ],
            "note": "informational: sampling noise can move a pre-estimate across "
            "beta; the plan is not changed or re-solved here",
        },
        limitations=[
            "ROAD lots have no modelled lateness (same as the F5 objective)",
            "a lot that misses its barge is counted late; no later-trip recovery",
            "lots on one trip share the trip's draws; lots are otherwise independent",
        ],
    )
    return result
