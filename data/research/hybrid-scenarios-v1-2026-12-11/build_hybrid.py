"""TV2-DATA-HYBRID: research-only semi-synthetic weekly scenarios (30 = 3 x 2 x 5).

Reads TV2 research packages by path (pinned by sha256, never modified or copied),
applies the declared assumptions in ``hybrid_config.json`` and writes, per scenario:

    scenarios/<id>/f5_input.json       F5 payload (contract f5-offline.1)
    scenarios/<id>/tv1_prechecks.json  external_checks + icd_loading_checks for TV1
    scenarios/<id>/time_model.mc.json  mc-time-model.v1 used for p_bps
    scenarios/<id>/mc_pair_risk.json   PRE-optimisation risk rows (n = 1000)
    scenarios/<id>/scenario.json       lots, barge schedule, labels, provenance

Package tables: parameters.csv, data_dictionary.csv, assumptions.csv, provenance.csv,
scenario_index.csv, manifest.json.

    python build_hybrid.py          # (re)write all outputs
    python build_hybrid.py --check  # regenerate in memory, compare bytes, verify pins

Nothing here imports TV1 code. The Monte Carlo reproduces TV1 ``mc-risk.v1`` stream
keying and late-event rule; ``run_tv1_compat.py`` cross-checks it against TV1.
Every output is research-only: not real orders, not a real schedule, not approved.
"""

from __future__ import annotations

import csv
import hashlib
import io
import json
import math
import sys
from datetime import UTC, datetime, timedelta
from fractions import Fraction
from pathlib import Path

import numpy as np

PKG = Path(__file__).resolve().parent
ROOT = PKG.parents[2]  # repo root (PKG = <root>/data/research/<pkg>)
RESEARCH = "data/research"

LEVELS = ("LOW", "MEDIUM", "HIGH")
SEASONS = ("dry", "wet")
REPLICATES = 5
KCNS = tuple(f"KCN{i:03d}" for i in range(1, 9))
ICD, PORT = "ICD001", "PORT001"

# TV2 inputs read by this builder (path relative to repo root). Pinned in manifest.json.
INPUTS = {
    "nodes": f"{RESEARCH}/identity-routing-v1-2026-11-22/nodes.csv",
    "routes": f"{RESEARCH}/road-final-review-v1-2026-12-10/route_review.csv",
    "road_prices": f"{RESEARCH}/road-price-v1-2026-11-23/reference_prices.csv",
    "components": f"{RESEARCH}/research-dataset-v1-2026-11-24/runs/"
    "research-semi-synthetic-v1-2026-12-06/provenance_components.csv",
    "barge_candidates": f"{RESEARCH}/barge-price-v1-2026-11-23/scenario_candidates.csv",
    "handling": f"{RESEARCH}/handling-price-v1-2026-11-22/fees.csv",
    "capacity": f"{RESEARCH}/capacity-v1-2026-11-23/source_parameters.csv",
    "schedule": f"{RESEARCH}/schedule-time-v1-2026-11-23/source_parameters.csv",
    "time": f"{RESEARCH}/time-parameters-v1-2026-12-08/time_parameters.csv",
    "seasons": f"{RESEARCH}/time-parameters-v1-2026-12-08/season_boundaries.csv",
    "time_evidence": f"{RESEARCH}/time-parameters-v1-2026-12-08/evidence_register.csv",
    "emission": f"{RESEARCH}/emission-factors-v1-2026-12-08/emission_parameters.csv",
    "barge_gaps": f"{RESEARCH}/barge-price-v1-2026-11-23/data_gaps.csv",
}
# Protected references: hashed for regression only, never read for values.
PROTECTED = {
    "base_f5_input": f"{RESEARCH}/research-dataset-v1-2026-11-24/runs/"
    "base-control-approved-v1-2026-11-24/f5_input.json",
    "base_tv1_input": f"{RESEARCH}/research-dataset-v1-2026-11-24/runs/"
    "base-control-approved-v1-2026-11-24/tv1_input.approved.json",
    "base_manifest": f"{RESEARCH}/research-dataset-v1-2026-11-24/runs/"
    "base-control-approved-v1-2026-11-24/manifest.json",
    "source_lock_v2": f"{RESEARCH}/source-lock-v2-2026-12-10/source_lock_v2.json",
}

MC_PRE, MC_N = 1, 1000
MC_COMPONENTS = {  # TV1 simulation.COMPONENTS index (stream key)
    "road_transit_h": 1,
    "icd_processing_h": 2,
    "barge_departure_delay_h": 3,
    "barge_transit_h": 4,
    "terminal_wait_h": 5,
}
SEED_MAX = 2_147_483_647


class DataError(ValueError):
    """Invalid generated or source data (classified INVALID_DATA)."""


class MissingParameterError(ValueError):
    """Required parameter absent (classified MISSING_PARAMETER)."""


# --------------------------------------------------------------------------- io
def sha256_file(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def read_csv(rel: str) -> list[dict[str, str]]:
    with open(ROOT / rel, encoding="utf-8-sig", newline="") as fh:
        return list(csv.DictReader(fh))


def dump_json(value) -> str:
    return json.dumps(value, ensure_ascii=False, indent=2) + "\n"


def dump_csv(header: list[str], rows: list[dict]) -> str:
    buf = io.StringIO()
    w = csv.DictWriter(buf, fieldnames=header, lineterminator="\n")
    w.writeheader()
    for r in rows:
        w.writerow({k: r.get(k, "") for k in header})
    return buf.getvalue()


def iso(dt: datetime) -> str:
    return dt.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


def parse_utc(value: str) -> datetime:
    dt = datetime.fromisoformat(value)
    if dt.utcoffset() != timedelta(0):
        raise DataError(f"timestamp not UTC: {value}")
    return dt


def load_config() -> dict:
    cfg = json.loads((PKG / "hybrid_config.json").read_text(encoding="utf-8"))
    cfg["param"] = {p["id"]: p for p in cfg["parameters"]}
    for p in cfg["parameters"]:
        if p["label"] not in cfg["labels"]:
            raise DataError(f"unknown label {p['label']} on {p['id']}")
    return cfg


def pv(cfg: dict, pid: str):
    try:
        return cfg["param"][pid]["value"]
    except KeyError as error:
        raise MissingParameterError(pid) from error


# ---------------------------------------------------------------------- sources
def _one(rows, key, value, rel):
    hit = [r for r in rows if r.get(key) == value]
    if len(hit) != 1:
        raise MissingParameterError(
            f"{rel}: expected one row {key}={value}, got {len(hit)}"
        )
    return hit[0]


def load_sources() -> dict:
    """Values read unchanged from TV2 packages, each with source file + row id."""
    s: dict = {"refs": {}}

    nodes = read_csv(INPUTS["nodes"])
    s["nodes"] = {}
    for nid in (*KCNS, "ICD001_GATE", "ICD001_BERTH", "PORT001_GATE", "PORT001_BERTH"):
        r = _one(nodes, "node_id", nid, INPUTS["nodes"])
        s["nodes"][nid] = {
            "name": r["name"],
            "lat": r["latitude"],
            "lon": r["longitude"],
            "verification_status": r["verification_status"],
            "logistics_ready": r["logistics_ready"],
        }

    routes = read_csv(INPUTS["routes"])
    s["dist"] = {}
    for k in KCNS:
        for dest, gate in (("ICD", "ICD001_GATE"), ("PORT", "PORT001_GATE")):
            rid = f"ROAD_{k}_{gate}"
            r = _one(routes, "route_id", rid, INPUTS["routes"])
            if r["candidate_routing_status"] != "CANDIDATE_FOUND":
                raise MissingParameterError(f"{rid}: no candidate distance")
            s["dist"][k, dest] = {
                "km": Fraction(r["candidate_distance_km"]),
                "km_text": r["candidate_distance_km"],
                "route_id": rid,
                "review_label": r["review_label"],
                "logistics_ready": r["logistics_ready"],
            }

    prices = read_csv(INPUTS["road_prices"])
    s["ttl"] = {}
    for k in KCNS:
        for ft in ("20", "40"):
            r = _one(prices, "ref_id", f"TTL_{k}_{ft}", INPUTS["road_prices"])
            s["ttl"][k, ft] = {
                "vnd": int(r["price_vnd"]),
                "ref_id": r["ref_id"],
                "published_at": r["published_at"],
                "auto_include": r["auto_include"],
                "origin_match": r["origin_match"],
            }
    hl = _one(prices, "ref_id", "HL_SHORT_40", INPUTS["road_prices"])
    s["hl_short_40"] = int(hl["price_vnd"] or hl["price_min_vnd"])

    comps = read_csv(INPUTS["components"])
    s["comp"] = {}
    for code in ("HICT_TRUCK_RECEIPT", "HICT_YARD_TRUCK_FUEL", "ICD_TRUCK_RECEIPT"):
        r = _one(comps, "component_code", code, INPUTS["components"])
        s["comp"][code] = {
            "20": int(r["value_20ft_vnd"]),
            "40": int(r["value_40ft_vnd"]),
            "origin_class": r["origin_class"],
            "source_ids": r["source_ids"],
        }

    barge = read_csv(INPUTS["barge_candidates"])
    s["msc_usd"] = {
        ft: int(
            _one(
                barge,
                "scenario_param_id",
                f"BARGE_MSC_{ft}",
                INPUTS["barge_candidates"],
            )["candidate_value_usd"]
        )
        for ft in ("20", "40")
    }

    fees = read_csv(INPUTS["handling"])
    s["qv_barge"] = {
        ft: int(
            _one(fees, "fee_id", f"QV_BARGE.{ft}.UNVERIFIED", INPUTS["handling"])[
                "price_vnd"
            ]
        )
        for ft in ("20", "40")
    }
    s["h_barge"] = {
        ft: int(
            _one(fees, "fee_id", f"H_BARGE.{ft}.8", INPUTS["handling"])["price_vnd"]
        )
        for ft in ("20", "40")
    }

    cap = read_csv(INPUTS["capacity"])
    s["cap"] = {
        fid: Fraction(_one(cap, "fact_id", fid, INPUTS["capacity"])["value"])
        for fid in ("TC011_NOMINAL_TEU", "TC011_DWT", "ND54_NOMINAL_TEU", "ND54_DWT")
    }

    sched = read_csv(INPUTS["schedule"])
    s["cma_freq"] = int(
        _one(sched, "param_id", "CMA_ADVERTISED_FREQUENCY", INPUTS["schedule"])["value"]
    )

    tp = read_csv(INPUTS["time"])
    s["time"] = {}
    for pid in [f"DATA19-T01.road_transit_h.{k}" for k in KCNS] + [
        "DATA19-T02.icd_processing_h.ICD001",
        "DATA19-T04.barge_transit_h.*",
        "DATA19-T05.terminal_wait_h.PORT001",
    ]:
        r = _one(tp, "parameter_id", pid, INPUTS["time"])
        if r["distribution_family"] != "triangular":
            raise MissingParameterError(f"{pid}: expected triangular")
        s["time"][pid] = {
            **json.loads(r["parameter_value"]),
            "data_status": r["data_status"],
            "ready_for_mc": r["ready_for_mc"],
        }
    t03 = _one(
        tp, "parameter_id", "DATA19-T03.barge_departure_delay_h.*", INPUTS["time"]
    )
    s["t03_status"] = t03["data_status"]

    seasons = read_csv(INPUTS["seasons"])
    s["season_rows"] = {r["season_id"]: r for r in seasons}

    ev = _one(
        read_csv(INPUTS["time_evidence"]),
        "evidence_id",
        "EV19B_DDDN_ROUTE_115KM",
        INPUTS["time_evidence"],
    )
    s["ev_115"] = {
        "value": ev["original_value"],
        "use_decision": ev["use_decision"],
        "data_status": ev["data_status"],
    }

    em = read_csv(INPUTS["emission"])
    s["em"] = {}
    for pid in (
        "EM20.ROAD.ASIA_DERIVED.ARTIC_34_40T_CONTAINER.WTW",
        "EM20.BARGE.GLEC33.CONTAINER_VESSEL_110M.WTW",
        "EM20.HANDLING.GLEC33.INTERMODAL_TERMINAL.AMBIENT",
    ):
        r = _one(em, "parameter_id", pid, INPUTS["emission"])
        s["em"][pid] = {
            "value": Fraction(r["emission_factor"]),
            "unit": r["unit"],
            "data_status": r["data_status"],
            "approval_status": r["approval_status"],
        }

    gaps = read_csv(INPUTS["barge_gaps"])
    s["charter_gap_status"] = _one(
        gaps, "gap_id", "FIXED_TRIP_CHARTER_PRICE", INPUTS["barge_gaps"]
    )["status"]
    s["fx_gap_status"] = _one(gaps, "gap_id", "FX_FOR_VND_MODEL", INPUTS["barge_gaps"])[
        "status"
    ]
    return s


# ------------------------------------------------------------------ derivations
def round_half_up(value: Fraction, step: int) -> int:
    return math.floor(value / step + Fraction(1, 2)) * step


def ceil_frac(value: Fraction) -> int:
    return math.ceil(value)


def feeder_vnd(cfg, src, kcn, ft) -> int:
    d_icd = src["dist"][kcn, "ICD"]["km"]
    d_port = src["dist"][kcn, "PORT"]["km"]
    factor = Fraction(str(pv(cfg, "FEEDER_SHORT_HAUL_FACTOR")))
    raw = src["ttl"][kcn, ft]["vnd"] * d_icd / d_port * factor
    floor = pv(cfg, "FEEDER_MIN_CHARGE_VND")[ft]
    return max(floor, round_half_up(raw, 1000))


def msc_vnd(cfg, src, ft) -> int:
    return src["msc_usd"][ft] * pv(cfg, "FX_USD_VND")


def road_components(cfg, src, kcn, ft):
    return [
        {"code": "TTL_LINEHAUL_REFERENCE", "amount_vnd": src["ttl"][kcn, ft]["vnd"]},
        {
            "code": "HICT_TRUCK_RECEIPT",
            "amount_vnd": src["comp"]["HICT_TRUCK_RECEIPT"][ft],
        },
        {
            "code": "HICT_YARD_TRUCK_FUEL",
            "amount_vnd": src["comp"]["HICT_YARD_TRUCK_FUEL"][ft],
        },
    ]


def multimodal_components(cfg, src, kcn, ft, chartered: bool):
    base = [
        {"code": "FEEDER_DERIVED", "amount_vnd": feeder_vnd(cfg, src, kcn, ft)},
        {
            "code": "ICD_TRUCK_RECEIPT",
            "amount_vnd": src["comp"]["ICD_TRUCK_RECEIPT"][ft],
        },
    ]
    if chartered:
        return base + [
            {"code": "ICD_BARGE_LIFT_QV", "amount_vnd": src["qv_barge"][ft]},
            {"code": "HICT_BARGE_LIFT", "amount_vnd": src["h_barge"][ft]},
        ]
    return base + [{"code": "MSC_BARGE_SLOT", "amount_vnd": msc_vnd(cfg, src, ft)}]


def charter_fixed_vnd(cfg, src) -> int:
    formula = pv(cfg, "CHARTER_FIXED_VND_PER_TRIP")["formula"]
    if formula != "60 * MSC_BARGE_20FT_VND":
        raise MissingParameterError("unsupported charter formula")
    return 60 * msc_vnd(cfg, src, "20")


def lot_emissions(cfg, src, lot) -> tuple[int, int]:
    """(truck_kgco2e, multimodal_kgco2e) per lot, DERIVED, rounded up."""
    net_t = Fraction(lot["net_kg_total"], 1000)
    boxes = lot["n_containers"]
    road_f = src["em"][pv(cfg, "ROAD_EMISSION_FACTOR_ID")]["value"] / 1000  # kg/t-km
    barge_f = src["em"][pv(cfg, "BARGE_EMISSION_VESSEL_CLASS")]["value"] / 1000
    hub = src["em"]["EM20.HANDLING.GLEC33.INTERMODAL_TERMINAL.AMBIENT"]["value"]
    d_port = src["dist"][lot["park"], "PORT"]["km"]
    d_icd = src["dist"][lot["park"], "ICD"]["km"]
    d_barge = Fraction(pv(cfg, "BARGE_DISTANCE_KM"))
    truck = net_t * d_port * road_f + boxes * hub
    multi = net_t * d_icd * road_f + net_t * d_barge * barge_f + 2 * boxes * hub
    return ceil_frac(truck), ceil_frac(multi)


# --------------------------------------------------------------------- generators
def scenario_index(level: str, season: str, rep: int) -> int:
    return LEVELS.index(level) * 10 + SEASONS.index(season) * 5 + (rep - 1)


def scenario_seed(cfg, level, season, rep) -> int:
    seed = cfg["design"]["seed_base"] + 1 + scenario_index(level, season, rep)
    if not 0 <= seed <= SEED_MAX:
        raise DataError("seed outside TV1/Backend domain")
    return seed


def scenario_id(level, season, rep) -> str:
    return f"HYB_{level}_{season.upper()}_R{rep}"


def rng_for(seed: int, purpose: int) -> np.random.Generator:
    return np.random.Generator(
        np.random.PCG64(np.random.SeedSequence(seed, spawn_key=(purpose,)))
    )


def generate_demand(cfg, level: str, seed: int, monday: datetime, sid: str) -> dict:
    """Seeded weekly lots for one scenario. Raises DataError on any invalid lot."""
    mode = pv(cfg, f"DEMAND_WEEKLY_TEU_MODE.{level}")
    spread = pv(cfg, "DEMAND_TOTAL_SPREAD")
    r_total, r_share, r_lot = rng_for(seed, 1), rng_for(seed, 2), rng_for(seed, 3)
    target = round(
        r_total.triangular(
            spread["low_factor"] * mode, mode, spread["high_factor"] * mode
        )
    )
    alpha = pv(cfg, "DEMAND_KCN_SHARE_DIRICHLET_ALPHA")
    shares = r_share.dirichlet([alpha] * len(KCNS))
    p40 = pv(cfg, "DEMAND_SHARE_40FT_BOXES")
    bpl = pv(cfg, "DEMAND_BOXES_PER_LOT")
    win = pv(cfg, "DEMAND_READY_WINDOW")
    co = pv(cfg, "DEMAND_CUTOFF_OFFSET_H")
    tare = pv(cfg, "CONTAINER_TARE_KG")
    lots, teu = [], 0
    while teu < target:
        park = KCNS[int(r_lot.choice(len(KCNS), p=shares))]
        ft = "40" if r_lot.random() < p40 else "20"
        boxes = int(r_lot.integers(bpl["min"], bpl["max"] + 1))
        steps = int(win["max_offset_h"] * 60 // win["step_min"])
        ready = monday + timedelta(
            minutes=win["step_min"] * int(r_lot.integers(0, steps + 1))
        )
        cutoff = ready + timedelta(
            hours=round(r_lot.triangular(co["low_h"], co["mode_h"], co["high_h"]))
        )
        net = pv(cfg, f"DEMAND_NET_CARGO_T.{ft}")
        nets = [
            round(r_lot.triangular(net["low"], net["mode"], net["high"]) * 10) * 100
            for _ in range(boxes)
        ]
        lot = {
            "lot_id": f"{sid}_L{len(lots) + 1:03d}",
            "park": park,
            "destination": PORT,
            "container_ft": int(ft),
            "n_containers": boxes,
            "teu": boxes * (2 if ft == "40" else 1),
            "net_kg_per_container": nets,
            "net_kg_total": sum(nets),
            "gross_kg_total": sum(nets) + boxes * tare[ft],
            "ready_at": iso(ready),
            "cutoff_at": iso(cutoff),
        }
        validate_lot(cfg, lot)
        lots.append(lot)
        teu += lot["teu"]
    return {
        "target_teu": target,
        "generated_teu": teu,
        "kcn_shares": {k: round(float(v), 6) for k, v in zip(KCNS, shares)},
        "lots": lots,
    }


def validate_lot(cfg, lot: dict) -> None:
    """Data-validity rules for one lot (raises DataError)."""
    tare = pv(cfg, "CONTAINER_TARE_KG")
    ft = str(lot.get("container_ft"))
    if lot.get("park") not in KCNS:
        raise DataError(f"{lot.get('lot_id')}: unknown origin {lot.get('park')}")
    if lot.get("destination") != PORT:
        raise DataError(f"{lot.get('lot_id')}: destination must be {PORT}")
    if ft not in ("20", "40"):
        raise DataError(f"{lot.get('lot_id')}: container size must be 20 or 40")
    n = lot.get("n_containers")
    if type(n) is not int or n <= 0:
        raise DataError(f"{lot.get('lot_id')}: container count must be a positive int")
    if lot.get("teu") != n * (2 if ft == "40" else 1) or lot["teu"] <= 0:
        raise DataError(f"{lot.get('lot_id')}: TEU inconsistent or non-positive")
    nets = lot.get("net_kg_per_container", [])
    if len(nets) != n or any(type(x) is not int or x <= 0 for x in nets):
        raise DataError(f"{lot.get('lot_id')}: invalid net weights")
    if (
        lot.get("net_kg_total") != sum(nets)
        or lot.get("gross_kg_total") != sum(nets) + n * tare[ft]
    ):
        raise DataError(f"{lot.get('lot_id')}: weight totals inconsistent")
    if any(x + tare[ft] > pv(cfg, "CONTAINER_MAX_GROSS_KG") for x in nets):
        raise DataError(f"{lot.get('lot_id')}: box gross above max")
    if not parse_utc(lot["ready_at"]) < parse_utc(lot["cutoff_at"]):
        raise DataError(f"{lot.get('lot_id')}: ready_at must precede cutoff_at")


def generate_schedule(cfg, src, season: str, monday: datetime, sid: str) -> list[dict]:
    """Scheduled slot trips + one optional charter for the week (research-only)."""
    capf = Fraction(str(pv(cfg, f"SEASON_CAPACITY_FACTOR.{season}")))
    t04 = src["time"]["DATA19-T04.barge_transit_h.*"]
    transit = (
        t04["mode_h"]
        if season == "dry"
        else math.ceil(
            Fraction(str(t04["mode_h"]))
            * Fraction(str(pv(cfg, "SEASON_TRANSIT_FACTOR.wet")))
        )
    )
    weekday = {"Monday": 0, "Tuesday": 1, "Wednesday": 2, "Thursday": 3, "Friday": 4}
    delay = pv(cfg, f"BARGE_DEPARTURE_DELAY_H.{season}")

    def at(text):
        day, hm = text.replace("Z", "").split()
        h, m = (int(x) for x in hm.split(":"))
        return monday + timedelta(days=weekday[day], hours=h, minutes=m)

    sched_teu = pv(cfg, "SCHEDULE_BOOKABLE_TEU_SCHEDULED")
    share = Fraction(sched_teu) / src["cap"]["TC011_NOMINAL_TEU"]
    trips = []
    for i, text in enumerate(pv(cfg, "SCHEDULE_SCHEDULED_DEPARTURES"), start=1):
        dep = at(text)
        trips.append(
            {
                "trip_id": f"{sid}_J{i}",
                "trip_type": "SCHEDULED_SLOT_PURCHASE",
                "chartered": False,
                "origin": ICD,
                "destination": PORT,
                "departure_at": iso(dep),
                "arrival_at": iso(dep + timedelta(hours=transit)),
                "season": season,
                "nominal_teu": sched_teu,
                "capacity_teu": math.floor(sched_teu * capf),
                "capacity_weight_kg": math.floor(
                    src["cap"]["TC011_DWT"] * 1000 * share * capf
                ),
                "available_slots_teu": math.floor(sched_teu * capf),
                "cost_basis": "per container (MSC slot fee, USD x assumed FX)",
                "slot_cost_vnd_per_container": {
                    "20": msc_vnd(cfg, src, "20"),
                    "40": msc_vnd(cfg, src, "40"),
                },
                "fixed_charter_vnd": 0,
                "departure_delay_h": dict(delay),
            }
        )
    dep = at(pv(cfg, "SCHEDULE_CHARTER_DEPARTURE"))
    nominal = int(src["cap"]["ND54_NOMINAL_TEU"])
    trips.append(
        {
            "trip_id": f"{sid}_C1",
            "trip_type": "FULL_CHARTER_OPTIONAL",
            "chartered": True,
            "origin": ICD,
            "destination": PORT,
            "departure_at": iso(dep),
            "arrival_at": iso(dep + timedelta(hours=transit)),
            "season": season,
            "nominal_teu": nominal,
            "capacity_teu": math.floor(nominal * capf),
            "capacity_weight_kg": math.floor(src["cap"]["ND54_DWT"] * 1000 * capf),
            "available_slots_teu": math.floor(nominal * capf),
            "cost_basis": "fixed per trip (ASSUMED placeholder) + ICD/HICT barge lifts per container",
            "slot_cost_vnd_per_container": {
                "20": src["qv_barge"]["20"] + src["h_barge"]["20"],
                "40": src["qv_barge"]["40"] + src["h_barge"]["40"],
            },
            "fixed_charter_vnd": charter_fixed_vnd(cfg, src),
            "departure_delay_h": dict(delay),
        }
    )
    for t in trips:
        if t["capacity_teu"] <= 0 or t["capacity_weight_kg"] <= 0:
            raise DataError(f"{t['trip_id']}: non-positive capacity")
        if not parse_utc(t["departure_at"]) < parse_utc(t["arrival_at"]):
            raise DataError(f"{t['trip_id']}: departure must precede arrival")
    return trips


# -------------------------------------------------------------------- time model
def time_model(cfg, src, season: str, sid: str) -> dict:
    def tri(spec, status, ref, reason):
        return {
            "family": "triangular",
            "low_h": spec["low_h"],
            "mode_h": spec["mode_h"],
            "high_h": spec["high_h"],
            "status": status,
            "source_ref": ref,
            "reason": reason,
        }

    syn = "DATA-19 synthetic distribution (SYNTHETIC_ONLY); research-only."
    road = {
        k: tri(
            src["time"][f"DATA19-T01.road_transit_h.{k}"],
            "synthetic",
            f"DATA19-T01.road_transit_h.{k}",
            syn,
        )
        for k in KCNS
    }
    t04 = src["time"]["DATA19-T04.barge_transit_h.*"]
    if season == "wet":
        f = Fraction(str(pv(cfg, "SEASON_TRANSIT_FACTOR.wet")))
        t04 = {
            k: float(Fraction(str(t04[k])) * f) for k in ("low_h", "mode_h", "high_h")
        }
        transit_reason = "DATA-19 T04 x 1.15 ASSUMED wet-season factor (hybrid only; effect NOT_ESTABLISHED)."
    else:
        transit_reason = syn
    delay = pv(cfg, f"BARGE_DEPARTURE_DELAY_H.{season}")
    return {
        "schema": "mc-time-model.v1",
        "data_status": "synthetic",
        "label": f"{sid} hybrid time model",
        "origin": f"TV2 hybrid-scenarios-v1-2026-12-11 from DATA-19 time-parameters-v1-2026-12-08 + hybrid_config ({season})",
        "reason": "Research-only. DATA-19 rows are SYNTHETIC_ONLY; barge_departure_delay_h is a hybrid ASSUMED value (DATA-19 T03 stays MISSING); season mapping PENDING TV5.",
        "seasons": {
            season: {
                "road_transit_h": road,
                "icd_processing_h": {
                    ICD: tri(
                        src["time"]["DATA19-T02.icd_processing_h.ICD001"],
                        "synthetic",
                        "DATA19-T02.icd_processing_h.ICD001",
                        syn,
                    )
                },
                "barge_departure_delay_h": {
                    "*": tri(
                        delay,
                        "synthetic",
                        f"hybrid_config BARGE_DEPARTURE_DELAY_H.{season} (ASSUMED)",
                        "Hybrid ASSUMED; no source. DATA-19 T03 MISSING and unchanged.",
                    )
                },
                "barge_transit_h": {
                    "*": tri(
                        t04, "synthetic", "DATA19-T04.barge_transit_h.*", transit_reason
                    )
                },
                "terminal_wait_h": {
                    PORT: tri(
                        src["time"]["DATA19-T05.terminal_wait_h.PORT001"],
                        "synthetic",
                        "DATA19-T05.terminal_wait_h.PORT001",
                        syn,
                    )
                },
            }
        },
    }


def _stream(seed: int, component: str, entity: str) -> np.random.Generator:
    digest = hashlib.sha256(entity.encode()).digest()
    key = (
        MC_PRE,
        MC_COMPONENTS[component],
        int.from_bytes(digest[:4], "big"),
        int.from_bytes(digest[4:8], "big"),
    )
    return np.random.Generator(
        np.random.PCG64(np.random.SeedSequence(seed, spawn_key=key))
    )


def _draw(spec: dict, rng: np.random.Generator, n: int) -> np.ndarray:
    if spec["family"] != "triangular":
        raise MissingParameterError("only triangular is produced by this package")
    return (
        np.asarray(
            rng.triangular(spec["low_h"], spec["mode_h"], spec["high_h"], n),
            dtype=np.float64,
        )
        * 3600.0
    )


def mc_pair_risk(
    model: dict, season: str, seed: int, lots, trips, gate_close
) -> list[dict]:
    """TV1 mc-risk.v1 PRE phase reproduced: late = miss ICD gate OR miss vessel cut-off."""
    g = model["seasons"][season]
    sec = lambda v: float(parse_utc(v).timestamp())
    lot_arr = {}
    for lot in sorted(lots, key=lambda x: x["lot_id"]):
        sid = lot["lot_id"]
        road = _draw(
            g["road_transit_h"][lot["park"]], _stream(seed, "road_transit_h", sid), MC_N
        )
        icd = _draw(
            g["icd_processing_h"][ICD], _stream(seed, "icd_processing_h", sid), MC_N
        )
        lot_arr[sid] = sec(lot["ready_at"]) + road + icd
    trip_arr = {}
    for t in sorted(trips, key=lambda x: x["trip_id"]):
        tid = t["trip_id"]
        parts = [
            _draw(
                g[c]["*"] if c != "terminal_wait_h" else g[c][PORT],
                _stream(seed, c, tid),
                MC_N,
            )
            for c in ("barge_departure_delay_h", "barge_transit_h", "terminal_wait_h")
        ]
        trip_arr[tid] = sec(t["departure_at"]) + parts[0] + parts[1] + parts[2]
    cut = {lot["lot_id"]: sec(lot["cutoff_at"]) for lot in lots}
    rows = []
    for sid in sorted(lot_arr):
        for tid in sorted(trip_arr):
            barge = lot_arr[sid] > gate_close[sid, tid]
            vessel = trip_arr[tid] > cut[sid]
            k = int((barge | vessel).sum())
            rows.append(
                {
                    "shipment": sid,
                    "trip": tid,
                    "late_count": k,
                    "p_bps": math.ceil(Fraction(k * 10000, MC_N)),
                    "missed_barge_count": int(barge.sum()),
                    "missed_vessel_cutoff_count": int(vessel.sum()),
                }
            )
    return rows


# ------------------------------------------------------------------ F5 exporter
def build_scenario(cfg, src, level: str, season: str, rep: int) -> dict:
    sid = scenario_id(level, season, rep)
    seed = scenario_seed(cfg, level, season, rep)
    monday = datetime.fromisoformat(
        cfg["season_weeks"][season]["mondays"][rep - 1]
    ).replace(tzinfo=UTC)
    if monday.weekday() != 0:
        raise DataError(f"{sid}: week start is not a Monday")
    demand = generate_demand(cfg, level, seed, monday, sid)
    trips = generate_schedule(cfg, src, season, monday, sid)
    lots = demand["lots"]
    ids = [x["lot_id"] for x in lots] + [t["trip_id"] for t in trips]
    if len(ids) != len(set(ids)):
        raise DataError(f"{sid}: duplicate IDs")

    drayage = pv(cfg, "PAIR_DRAYAGE_H")
    buffer_h = pv(cfg, "PAIR_TERMINAL_BUFFER_H")
    lead = pv(cfg, "ICD_CUTOFF_LEAD_H")
    accept_lead = timedelta(hours=pv(cfg, "ICD_ACCEPT_LEAD_H"))
    loading = timedelta(hours=pv(cfg, "ICD_LOADING_H"))
    penalty = pv(cfg, "PENALTY_VND_PER_CONTAINER")
    beta = pv(cfg, "BETA_BPS")

    gate_close, icd_rows = {}, []
    for lot in lots:
        ready = parse_utc(lot["ready_at"])
        for t in trips:
            dep = parse_utc(t["departure_at"])
            close = dep - timedelta(hours=lead)
            accept, complete = ready + accept_lead, ready + accept_lead + loading
            if not (ready <= accept <= close and accept <= complete <= dep):
                raise DataError(
                    f"{lot['lot_id']}/{t['trip_id']}: ICD window impossible"
                )
            gate_close[lot["lot_id"], t["trip_id"]] = float(close.timestamp())
            icd_rows.append(
                {
                    "shipment": lot["lot_id"],
                    "trip": t["trip_id"],
                    "accept_complete_utc": iso(accept),
                    "icd_cutoff_utc": iso(close),
                    "earliest_loading_complete_utc": iso(complete),
                    "departure_utc": iso(dep),
                    "status": "PASS",
                    "basis": "HYBRID_ASSUMED_ICD_WINDOW_NOT_REAL_CUTOFF (accept=ready+T01 mode; load=+T02 mode; ICD cut-off=departure-2h ASSUMED)",
                }
            )

    tm = time_model(cfg, src, season, sid)
    risk = mc_pair_risk(tm, season, seed, lots, trips, gate_close)
    p_of = {(r["shipment"], r["trip"]): r["p_bps"] for r in risk}

    shipments, road_costs, multi_costs, pairs = [], [], [], []
    road_times, gross = {}, {}
    for lot in lots:
        ft = str(lot["container_ft"])
        rc = road_components(cfg, src, lot["park"], ft)
        truck_e, multi_e = lot_emissions(cfg, src, lot)
        lot["truck_kgco2e"], lot["multimodal_kgco2e"] = truck_e, multi_e
        shipments.append(
            {
                "id": lot["lot_id"],
                "park": lot["park"],
                "terminal": PORT,
                "n20": lot["n_containers"] if ft == "20" else 0,
                "n40": lot["n_containers"] if ft == "40" else 0,
                "ready_at": lot["ready_at"],
                "cutoff_at": lot["cutoff_at"],
                "truck_vnd_per_container": sum(c["amount_vnd"] for c in rc),
                "penalty_vnd_per_container": penalty,
                "truck_kgco2e": truck_e,
            }
        )
        road_costs.append(
            {"shipment": lot["lot_id"], "basis": "VND/container", "components": rc}
        )
        road_times[lot["lot_id"]] = {
            "planned_elapsed_h": pv(cfg, "ROAD_PLANNED_ELAPSED_H"),
            "reason": "Hybrid ASSUMED full ROAD elapsed (same 8 h convention as BASE); exact road times MISSING",
            "source_ref": "hybrid_config ROAD_PLANNED_ELAPSED_H",
        }
        gross[lot["lot_id"]] = {
            "kg_per_lot": lot["gross_kg_total"],
            "reason": "SYNTHETIC net cargo (triangular, seeded) + ASSUMED tare",
            "source_ref": f"scenario.json lots[{lot['lot_id']}]",
        }
        for t in trips:
            mc = multimodal_components(cfg, src, lot["park"], ft, t["chartered"])
            multi_costs.append(
                {
                    "shipment": lot["lot_id"],
                    "trip": t["trip_id"],
                    "basis": "VND/container",
                    "components": mc,
                }
            )
            pairs.append(
                {
                    "shipment": lot["lot_id"],
                    "trip": t["trip_id"],
                    "multimodal_vnd_per_container": sum(c["amount_vnd"] for c in mc),
                    "p_bps": p_of[lot["lot_id"], t["trip_id"]],
                    "drayage_h": drayage,
                    "terminal_buffer_h": buffer_h,
                    "kgco2e": multi_e,
                }
            )
    f5_trips, trip_costs, budgets = [], [], {}
    for t in trips:
        f5_trips.append(
            {
                "id": t["trip_id"],
                "icd": ICD,
                "terminal": PORT,
                "departure_at": t["departure_at"],
                "arrival_at": t["arrival_at"],
                "capacity_teu": t["capacity_teu"],
                "fixed_vnd": t["fixed_charter_vnd"],
                "chartered": t["chartered"],
            }
        )
        code = "CHARTER_FIXED_ASSUMED" if t["chartered"] else "NO_CHARTER_FIXED"
        trip_costs.append(
            {
                "trip": t["trip_id"],
                "basis": "VND/trip",
                "components": [{"code": code, "amount_vnd": t["fixed_charter_vnd"]}],
            }
        )
        budgets[t["trip_id"]] = {
            "available_container_gross_kg": t["capacity_weight_kg"],
            "reason": "DERIVED published DWT x bookable share x ASSUMED season factor; DWT is not a certified cargo allowance",
            "source_ref": "capacity-v1 TC011_DWT/ND54_DWT + hybrid_config",
        }

    all_road_e = sum(s["truck_kgco2e"] for s in shipments)
    all_road_cost = sum(
        s["truck_vnd_per_container"] * (s["n20"] + s["n40"]) for s in shipments
    )
    f5 = {
        "contract_version": "f5-offline.1",
        "scenario_id": sid,
        "data_status": "synthetic",
        "seed": seed,
        "generation_method": (
            f"TV2 hybrid-scenarios-v1-2026-12-11 build_hybrid.py; seed {seed}; demand {level}; season {season}; "
            "SOURCE_BASED TV2 prices/distances/capacities/factors + SYNTHETIC seeded lots + ASSUMED schedule/policy; research-only"
        ),
        "road_costs": road_costs,
        "multimodal_costs": multi_costs,
        "trip_costs": trip_costs,
        "model": {
            "status": "synthetic",
            "reason": "Research-only hybrid scenario: synthetic weekly lots, assumed barge schedule, source-based but unverified costs/distances; not real orders or bookings.",
            "industrial_parks": list(KCNS),
            "icd": ICD,
            "terminal": PORT,
            "beta_bps": beta,
            "max_chartered_trips": pv(cfg, "MAX_CHARTERED_TRIPS"),
            "emission_cap_kgco2e": all_road_e,
            "shipments": shipments,
            "trips": f5_trips,
            "pairs": pairs,
            "locks": [],
        },
    }
    prechecks = {
        "scenario_id": sid,
        "external_checks": {
            "road_times": road_times,
            "shipment_gross": gross,
            "trip_weight_budgets": budgets,
        },
        "icd_loading_checks": icd_rows,
        "solver_mode_parameters": {
            "epsilon_kgco2e": math.floor(
                Fraction(str(pv(cfg, "EPSILON_RULE"))) * all_road_e
            ),
            "delta_vnd": math.ceil(
                Fraction(str(pv(cfg, "DELTA_RULE"))) * all_road_cost
            ),
            "label": "ASSUMED PENDING_APPROVAL (TV1)",
        },
    }
    diag = diagnose(f5, prechecks)
    scenario = {
        "scenario_id": sid,
        "scenario_version": cfg["scenario_version"],
        "package_id": cfg["package_id"],
        "random_seed": seed,
        "demand_level": level,
        "season": season,
        "season_mapping": {
            "data19_season_id": cfg["season_weeks"][season]["data19_season_id"],
            "status": cfg["season_weeks"][season]["mapping_status"],
        },
        "week_start_utc": iso(monday),
        "data_status": "RESEARCH_SEMI_SYNTHETIC",
        "verification_status": "NOT_VERIFIED_RESEARCH_ONLY",
        "logistics_ready": False,
        "demand": {k: v for k, v in demand.items() if k != "lots"},
        "shipments": lots,
        "barge_schedules": trips,
        "parameters": {
            "cost": "parameters.csv rows FX_USD_VND, FEEDER_*, CHARTER_FIXED_VND_PER_TRIP, PENALTY_VND_PER_CONTAINER + sources in provenance.csv",
            "time": "time_model.mc.json + parameters.csv PAIR_*, ICD_*, PLANNED_TRANSIT_H, SEASON_TRANSIT_FACTOR",
            "emission": "parameters.csv ROAD_EMISSION_FACTOR_ID, BARGE_EMISSION_VESSEL_CLASS, BARGE_DISTANCE_KM",
            "policy": {
                "beta_bps": beta,
                "penalty_vnd_per_container": penalty,
                "max_chartered_trips": pv(cfg, "MAX_CHARTERED_TRIPS"),
                **prechecks["solver_mode_parameters"],
            },
        },
        "provenance": "provenance.csv (input pins) + data_dictionary.csv (label per field)",
        "assumptions": "assumptions.csv",
        "route_status": {
            k: {d: src["dist"][k, d]["review_label"] for d in ("ICD", "PORT")}
            for k in sorted({x["park"] for x in lots})
        },
        "diagnostics": diag,
    }
    return {
        "id": sid,
        "f5": f5,
        "prechecks": prechecks,
        "time_model": tm,
        "risk": risk,
        "scenario": scenario,
    }


def diagnose(f5: dict, pre: dict) -> dict:
    """TV2-side classification before any solver run (TV1 result recorded separately)."""
    m = f5["model"]
    trips = {t["id"]: t for t in m["trips"]}
    ships = {s["id"]: s for s in m["shipments"]}

    def eligible(p):
        s, t = ships[p["shipment"]], trips[p["trip"]]
        return (
            parse_utc(s["ready_at"]) + timedelta(hours=p["drayage_h"])
            <= parse_utc(t["departure_at"])
            and parse_utc(t["arrival_at"]) + timedelta(hours=p["terminal_buffer_h"])
            <= parse_utc(s["cutoff_at"])
            and p["p_bps"] <= m["beta_bps"]
        )

    elig = [p for p in m["pairs"] if eligible(p)]
    by_lot = {sid: 0 for sid in ships}
    load_kg = {tid: 0 for tid in trips}
    for p in elig:
        by_lot[p["shipment"]] += 1
        load_kg[p["trip"]] += pre["external_checks"]["shipment_gross"][p["shipment"]][
            "kg_per_lot"
        ]
    budgets = pre["external_checks"]["trip_weight_budgets"]
    over = sorted(
        t for t in trips if load_kg[t] > budgets[t]["available_container_gross_kg"]
    )
    road_ok = all(
        parse_utc(s["ready_at"])
        + timedelta(
            hours=pre["external_checks"]["road_times"][sid]["planned_elapsed_h"]
        )
        <= parse_utc(s["cutoff_at"])
        for sid, s in ships.items()
    )
    if not road_ok:
        cls = "NO_TRANSPORT_OPTION"
    elif over:
        cls = "TV1_ADMISSION_REJECTION_EXPECTED"
    else:
        cls = "ADMISSIBLE_EXPECTED"
    return {
        "classification_tv2": cls,
        "eligible_pairs": len(elig),
        "total_pairs": len(m["pairs"]),
        "lots_without_barge_option": sorted(sid for sid, n in by_lot.items() if n == 0),
        "conservative_gross_kg_by_trip": load_kg,
        "trips_over_conservative_gross_budget": over,
        "all_lots_road_feasible": road_ok,
        "note": "Conservative gross = all ELIGIBLE lots per trip (TV1 admission rule), not the assigned load.",
    }


# ------------------------------------------------------------------ package tables
DICT_ROWS = [
    # file, field, unit, label, source/basis
    ("f5_input.json", "scenario_id", "", "SYNTHETIC", "HYB_<LEVEL>_<SEASON>_R<n>"),
    ("f5_input.json", "seed", "", "SYNTHETIC", "hybrid_config seed_rule"),
    (
        "f5_input.json",
        "data_status",
        "",
        "SYNTHETIC",
        "contract const 'synthetic'; detailed labels live in this dictionary",
    ),
    ("f5_input.json", "model.shipments[].id", "", "SYNTHETIC", "generator"),
    (
        "f5_input.json",
        "model.shipments[].park",
        "node_id",
        "SYNTHETIC",
        "drawn by Dirichlet shares; node identity SOURCE_BASED identity-routing nodes.csv (PENDING)",
    ),
    (
        "f5_input.json",
        "model.shipments[].terminal",
        "node_id",
        "SOURCE_BASED",
        "PORT001 identity-routing (PENDING)",
    ),
    (
        "f5_input.json",
        "model.shipments[].n20|n40",
        "container",
        "SYNTHETIC",
        "DEMAND_BOXES_PER_LOT, DEMAND_SHARE_40FT_BOXES",
    ),
    (
        "f5_input.json",
        "model.shipments[].ready_at",
        "UTC",
        "SYNTHETIC",
        "DEMAND_READY_WINDOW (ASSUMED window)",
    ),
    (
        "f5_input.json",
        "model.shipments[].cutoff_at",
        "UTC",
        "SYNTHETIC",
        "DEMAND_CUTOFF_OFFSET_H (ASSUMED triangular)",
    ),
    (
        "f5_input.json",
        "model.shipments[].truck_vnd_per_container",
        "VND/container",
        "DERIVED",
        "sum of road_costs components",
    ),
    (
        "f5_input.json",
        "road_costs[].TTL_LINEHAUL_REFERENCE",
        "VND/container",
        "SOURCE_BASED",
        "road-price reference_prices TTL_<KCN>_<ft> (company web 2026-11-13, REFERENCE_ONLY, auto_include=false)",
    ),
    (
        "f5_input.json",
        "road_costs[].HICT_TRUCK_RECEIPT",
        "VND/container",
        "SOURCE_BASED",
        "research-semi-synthetic provenance_components (H_TRUCK.*.8, VAT 8%)",
    ),
    (
        "f5_input.json",
        "road_costs[].HICT_YARD_TRUCK_FUEL",
        "VND/container",
        "DERIVED",
        "research-semi-synthetic provenance_components (HF2 x 1.08)",
    ),
    (
        "f5_input.json",
        "model.shipments[].penalty_vnd_per_container",
        "VND/container",
        "ASSUMED",
        "PENALTY_VND_PER_CONTAINER",
    ),
    (
        "f5_input.json",
        "model.shipments[].truck_kgco2e",
        "kgCO2e/lot",
        "DERIVED",
        "net t x d_PORT x 123.22 g/t-km + boxes x 18.2; ceil",
    ),
    ("f5_input.json", "model.trips[].id", "", "SYNTHETIC", "generator"),
    (
        "f5_input.json",
        "model.trips[].departure_at",
        "UTC",
        "ASSUMED",
        "SCHEDULE_SCHEDULED_DEPARTURES / SCHEDULE_CHARTER_DEPARTURE",
    ),
    (
        "f5_input.json",
        "model.trips[].arrival_at",
        "UTC",
        "DERIVED",
        "departure + PLANNED_TRANSIT_H (DATA-19 T04 mode; wet x1.15 ASSUMED)",
    ),
    (
        "f5_input.json",
        "model.trips[].capacity_teu",
        "TEU",
        "ASSUMED",
        "48 bookable (scheduled) / 72 SOURCE_BASED (charter) x ASSUMED season factor",
    ),
    (
        "f5_input.json",
        "model.trips[].fixed_vnd",
        "VND/trip",
        "ASSUMED",
        "0 for slot purchase; charter = CHARTER_FIXED_VND_PER_TRIP placeholder (real price MISSING)",
    ),
    ("f5_input.json", "model.trips[].chartered", "", "ASSUMED", "J* false, C1 true"),
    (
        "f5_input.json",
        "multimodal_costs[].FEEDER_DERIVED",
        "VND/container",
        "DERIVED",
        "max(min charge, TTL x d_ICD/d_PORT x 1.5); KCN->ICD price MISSING",
    ),
    (
        "f5_input.json",
        "multimodal_costs[].ICD_TRUCK_RECEIPT",
        "VND/container",
        "SOURCE_BASED",
        "research-semi-synthetic provenance_components (QV yard x 1.08)",
    ),
    (
        "f5_input.json",
        "multimodal_costs[].MSC_BARGE_SLOT",
        "VND/container",
        "DERIVED",
        "MSC USD 70/100 (SOURCE_BASED) x FX 26,000 (ASSUMED)",
    ),
    (
        "f5_input.json",
        "multimodal_costs[].ICD_BARGE_LIFT_QV",
        "VND/container",
        "SOURCE_BASED",
        "handling fees QV_BARGE.*.UNVERIFIED (VAT basis unverified)",
    ),
    (
        "f5_input.json",
        "multimodal_costs[].HICT_BARGE_LIFT",
        "VND/container",
        "SOURCE_BASED",
        "handling fees H_BARGE.*.8",
    ),
    (
        "f5_input.json",
        "model.pairs[].multimodal_vnd_per_container",
        "VND/container",
        "DERIVED",
        "sum of multimodal_costs components",
    ),
    (
        "f5_input.json",
        "model.pairs[].p_bps",
        "bps",
        "DERIVED",
        "TV1 mc-risk.v1 PRE (n=1000) over time_model.mc.json (SYNTHETIC/ASSUMED distributions)",
    ),
    ("f5_input.json", "model.pairs[].drayage_h", "h", "DERIVED", "PAIR_DRAYAGE_H"),
    (
        "f5_input.json",
        "model.pairs[].terminal_buffer_h",
        "h",
        "DERIVED",
        "PAIR_TERMINAL_BUFFER_H",
    ),
    (
        "f5_input.json",
        "model.pairs[].kgco2e",
        "kgCO2e/lot",
        "DERIVED",
        "net t x d_ICD x 123.22 + net t x 115 km (ASSUMED) x 29.3 + 2 x boxes x 18.2 g; ceil",
    ),
    ("f5_input.json", "model.beta_bps", "bps", "ASSUMED", "BETA_BPS"),
    (
        "f5_input.json",
        "model.max_chartered_trips",
        "trip",
        "ASSUMED",
        "MAX_CHARTERED_TRIPS",
    ),
    (
        "f5_input.json",
        "model.emission_cap_kgco2e",
        "kgCO2e",
        "ASSUMED",
        "EMISSION_CAP_RULE (all-road, non-binding)",
    ),
    (
        "tv1_prechecks.json",
        "external_checks.road_times[].planned_elapsed_h",
        "h",
        "ASSUMED",
        "ROAD_PLANNED_ELAPSED_H",
    ),
    (
        "tv1_prechecks.json",
        "external_checks.shipment_gross[].kg_per_lot",
        "kg/lot",
        "SYNTHETIC",
        "seeded net + ASSUMED tare",
    ),
    (
        "tv1_prechecks.json",
        "external_checks.trip_weight_budgets[].available_container_gross_kg",
        "kg/trip",
        "DERIVED",
        "DWT (SOURCE_BASED) x bookable share x season factor (ASSUMED)",
    ),
    (
        "tv1_prechecks.json",
        "icd_loading_checks[]",
        "UTC",
        "DERIVED",
        "ICD_ACCEPT_LEAD_H, ICD_LOADING_H, ICD_CUTOFF_LEAD_H; basis says NOT_REAL_CUTOFF",
    ),
    (
        "tv1_prechecks.json",
        "solver_mode_parameters",
        "",
        "ASSUMED",
        "EPSILON_RULE, DELTA_RULE (PENDING_APPROVAL)",
    ),
    (
        "time_model.mc.json",
        "road_transit_h|icd_processing_h|terminal_wait_h",
        "h",
        "SYNTHETIC",
        "DATA-19 T01/T02/T05 (SYNTHETIC_ONLY)",
    ),
    (
        "time_model.mc.json",
        "barge_transit_h",
        "h",
        "SYNTHETIC",
        "DATA-19 T04; wet x1.15 ASSUMED",
    ),
    (
        "time_model.mc.json",
        "barge_departure_delay_h",
        "h",
        "ASSUMED",
        "BARGE_DEPARTURE_DELAY_H.<season>; DATA-19 T03 stays MISSING",
    ),
    (
        "scenario.json",
        "shipments[].net_kg_per_container",
        "kg",
        "SYNTHETIC",
        "DEMAND_NET_CARGO_T.<ft>",
    ),
    (
        "scenario.json",
        "shipments[].gross_kg_total",
        "kg/lot",
        "DERIVED",
        "net + ASSUMED tare",
    ),
    (
        "scenario.json",
        "barge_schedules[].capacity_weight_kg",
        "kg/trip",
        "DERIVED",
        "same as trip_weight_budgets",
    ),
    (
        "scenario.json",
        "barge_schedules[].departure_delay_h",
        "h",
        "ASSUMED",
        "BARGE_DEPARTURE_DELAY_H.<season>",
    ),
    (
        "scenario.json",
        "barge_schedules[].slot_cost_vnd_per_container",
        "VND/container",
        "DERIVED",
        "MSC x FX (scheduled) / QV_BARGE + H_BARGE (charter)",
    ),
    (
        "scenario.json",
        "route_status",
        "",
        "SOURCE_BASED",
        "road-final-review route_review.csv review_label (UNVERIFIED / RESTRICTED / BLOCKED_ORIGIN_CONNECTOR)",
    ),
    ("scenario.json", "diagnostics", "", "DERIVED", "TV2 pre-solver classification"),
]

ASSUMPTION_ROWS = [
    (
        "H01",
        "Weekly demand levels 40/80/140 TEU are design levels, not observed volumes",
        "DEMAND_WEEKLY_TEU_MODE.*",
        "HIGH",
        "Replace with customs/port statistics per KCN if obtained",
    ),
    (
        "H02",
        "KCN shares drawn from Dirichlet(2) per scenario; no ranking of KCN asserted",
        "DEMAND_KCN_SHARE_DIRICHLET_ALPHA",
        "HIGH",
        "Sensitivity: rerun with fixed shares when a source exists",
    ),
    (
        "H03",
        "All lots ready Mon 00:00-20:00Z (F5 ICD-PASS-for-every-pair contract)",
        "DEMAND_READY_WINDOW",
        "MEDIUM",
        "TV1 could relax by allowing per-pair ICD status other than PASS",
    ),
    (
        "H04",
        "Vessel cut-off = ready + triangular(48,96,168) h; not ETA-24h DATA-19 sample",
        "DEMAND_CUTOFF_OFFSET_H",
        "HIGH",
        "Replace with carrier cut-off schedule",
    ),
    (
        "H05",
        "Net cargo triangular per box; tare 2,200/3,750 kg",
        "DEMAND_NET_CARGO_T.*, CONTAINER_TARE_KG",
        "MEDIUM",
        "DATA-20A LOT_NET_CARGO_MASS is MISSING",
    ),
    (
        "H06",
        "Two scheduled sailings Tue/Fri 03:00Z + optional Thu charter",
        "SCHEDULE_*",
        "HIGH",
        "Not a real ICD Que Vo timetable",
    ),
    (
        "H07",
        "48 TEU bookable per scheduled sailing; charter 72 TEU",
        "SCHEDULE_BOOKABLE_TEU_SCHEDULED, SCHEDULE_CHARTER_NOMINAL_TEU",
        "HIGH",
        "No booking capacity source",
    ),
    (
        "H08",
        "Dry season capacity x0.75; wet transit x1.15 and wider delay",
        "SEASON_*",
        "HIGH",
        "DATA-19 navigation effect NOT_ESTABLISHED",
    ),
    (
        "H09",
        "Barge departure delay triangular dry (0,1,6) / wet (0,2,8) h; never 0",
        "BARGE_DEPARTURE_DELAY_H.*",
        "HIGH",
        "DATA-19 T03 remains MISSING; not written back",
    ),
    (
        "H10",
        "Charter fixed cost = 60 x MSC 20ft slot fee (109,200,000 VND)",
        "CHARTER_FIXED_VND_PER_TRIP",
        "HIGH",
        "FIXED_TRIP_CHARTER_PRICE MISSING",
    ),
    ("H11", "FX 26,000 VND/USD", "FX_USD_VND", "MEDIUM", "FX_FOR_VND_MODEL MISSING"),
    (
        "H12",
        "Feeder = max(floor, TTL x d_ICD/d_PORT x 1.5)",
        "FEEDER_*",
        "HIGH",
        "KCN->ICD prices MISSING",
    ),
    (
        "H13",
        "TTL linehaul used as road price although REFERENCE_ONLY/auto_include=false",
        "TTL_<KCN>_<ft>",
        "HIGH",
        "Direction, VAT, tolls, terminal unverified",
    ),
    (
        "H14",
        "Scheduled barge cost = MSC slot fee only (no ICD/HICT barge lifts), as in research-semi-synthetic run",
        "MSC_BARGE_SLOT",
        "MEDIUM",
        "HANDLING_THC_BOUNDARY UNVERIFIED",
    ),
    (
        "H15",
        "ROAD planned elapsed 8 h for the deadline precheck",
        "ROAD_PLANNED_ELAPSED_H",
        "LOW",
        "road_times MISSING",
    ),
    (
        "H16",
        "ICD cut-off = departure - 2 h; accept/load windows from DATA-19 modes",
        "ICD_*",
        "MEDIUM",
        "No published ICD cut-off",
    ),
    (
        "H17",
        "Barge distance 115 km (CONTEXT_ONLY news) and 110 m vessel class factor",
        "BARGE_DISTANCE_KM, BARGE_EMISSION_VESSEL_CLASS",
        "MEDIUM",
        "DATA-20A barge distance/class MISSING",
    ),
    (
        "H18",
        "Penalty 1,500,000 VND/container and beta 1000 bps copied from BASE policy",
        "PENALTY_VND_PER_CONTAINER, BETA_BPS",
        "MEDIUM",
        "Policy, not a source",
    ),
    (
        "H19",
        "Season mapping dry=S2_DRY_OPERATING, wet=S1_FLOOD_OPERATING",
        "season_weeks",
        "MEDIUM",
        "PENDING TV5 approval",
    ),
    (
        "H20",
        "KCN006 uses BLOCKED_ORIGIN_CONNECTOR candidate distances (not the unapproved trial connector)",
        "route_review ROAD_KCN006_*",
        "MEDIUM",
        "Approval of KCN006 connector pending",
    ),
    (
        "H21",
        "Road routes UNVERIFIED (ICD) / RESTRICTED (PORT) used for distance and CO2e only; legality NOT_DEMONSTRATED",
        "route_review",
        "HIGH",
        "ROAD-FINAL/ROAD-LEGAL not self-approved here",
    ),
    (
        "H22",
        "DWT used as an upper weight budget, not certified cargo allowance",
        "TC011_DWT, ND54_DWT",
        "MEDIUM",
        "Conservative admission may reject HIGH scenarios",
    ),
]


def parameters_table(cfg, src) -> list[dict]:
    rows = []
    for p in cfg["parameters"]:
        rows.append(
            {
                "parameter_id": p["id"],
                "value": json.dumps(p["value"], ensure_ascii=False)
                if not isinstance(p["value"], (int, float, str))
                else p["value"],
                "unit": p["unit"],
                "label": p["label"],
                "basis": p["basis"],
                "source_ref": p["source_ref"],
                "impact": p["impact"],
                "origin": "hybrid_config.json",
            }
        )
    for k in KCNS:
        for d in ("ICD", "PORT"):
            r = src["dist"][k, d]
            rows.append(
                {
                    "parameter_id": f"ROAD_DISTANCE_KM.{k}.{d}",
                    "value": r["km_text"],
                    "unit": "km",
                    "label": "SOURCE_BASED",
                    "basis": f"candidate OSM route; review_label={r['review_label']}; logistics_ready={r['logistics_ready']}",
                    "source_ref": r["route_id"],
                    "impact": "feeder cost, CO2e",
                    "origin": INPUTS["routes"],
                }
            )
        for ft in ("20", "40"):
            r = src["ttl"][k, ft]
            rows.append(
                {
                    "parameter_id": f"ROAD_LINEHAUL_VND.{k}.{ft}",
                    "value": r["vnd"],
                    "unit": "VND/container",
                    "label": "SOURCE_BASED",
                    "basis": f"published {r['published_at']}; origin_match={r['origin_match']}; auto_include={r['auto_include']}",
                    "source_ref": r["ref_id"],
                    "impact": "truck cost, feeder cost",
                    "origin": INPUTS["road_prices"],
                }
            )
            rows.append(
                {
                    "parameter_id": f"FEEDER_VND.{k}.{ft}",
                    "value": feeder_vnd(cfg, src, k, ft),
                    "unit": "VND/container",
                    "label": "DERIVED",
                    "basis": "max(FEEDER_MIN_CHARGE_VND, TTL x d_ICD/d_PORT x FEEDER_SHORT_HAUL_FACTOR), rounded half-up to 1,000",
                    "source_ref": f"TTL_{k}_{ft}; ROAD_{k}_ICD001_GATE; ROAD_{k}_PORT001_GATE",
                    "impact": "multimodal cost",
                    "origin": "build_hybrid.py",
                }
            )
    for code, v in src["comp"].items():
        for ft in ("20", "40"):
            rows.append(
                {
                    "parameter_id": f"{code}.{ft}",
                    "value": v[ft],
                    "unit": "VND/container",
                    "label": "DERIVED"
                    if code == "HICT_YARD_TRUCK_FUEL"
                    else "SOURCE_BASED",
                    "basis": f"origin_class={v['origin_class']}",
                    "source_ref": v["source_ids"],
                    "impact": "cost",
                    "origin": INPUTS["components"],
                }
            )
    for ft in ("20", "40"):
        rows.append(
            {
                "parameter_id": f"MSC_BARGE_USD.{ft}",
                "value": src["msc_usd"][ft],
                "unit": "USD/container",
                "label": "SOURCE_BASED",
                "basis": "MSC export barge fee (carrier web PDF); booking applicability UNVERIFIED",
                "source_ref": f"BARGE_MSC_{ft}",
                "impact": "scheduled barge cost",
                "origin": INPUTS["barge_candidates"],
            }
        )
        rows.append(
            {
                "parameter_id": f"MSC_BARGE_VND.{ft}",
                "value": msc_vnd(cfg, src, ft),
                "unit": "VND/container",
                "label": "DERIVED",
                "basis": "USD x FX_USD_VND (ASSUMED)",
                "source_ref": f"BARGE_MSC_{ft}; FX_USD_VND",
                "impact": "scheduled barge cost",
                "origin": "build_hybrid.py",
            }
        )
        rows.append(
            {
                "parameter_id": f"QV_BARGE_LIFT.{ft}",
                "value": src["qv_barge"][ft],
                "unit": "VND/container",
                "label": "SOURCE_BASED",
                "basis": "published label only; VAT and direction UNVERIFIED",
                "source_ref": f"QV_BARGE.{ft}.UNVERIFIED",
                "impact": "charter cost",
                "origin": INPUTS["handling"],
            }
        )
        rows.append(
            {
                "parameter_id": f"HICT_BARGE_LIFT.{ft}",
                "value": src["h_barge"][ft],
                "unit": "VND/container",
                "label": "SOURCE_BASED",
                "basis": "HICT 8% VAT column; payer/scope CONDITIONAL",
                "source_ref": f"H_BARGE.{ft}.8",
                "impact": "charter cost",
                "origin": INPUTS["handling"],
            }
        )
    for fid, v in src["cap"].items():
        rows.append(
            {
                "parameter_id": f"CAPACITY.{fid}",
                "value": str(v),
                "unit": "t" if "DWT" in fid else "TEU",
                "label": "SOURCE_BASED",
                "basis": "published vessel specification; not booking capacity",
                "source_ref": fid,
                "impact": "trip capacity/weight budget",
                "origin": INPUTS["capacity"],
            }
        )
    rows.append(
        {
            "parameter_id": "CHARTER_FIXED_VND",
            "value": charter_fixed_vnd(cfg, src),
            "unit": "VND/trip",
            "label": "ASSUMED",
            "basis": f"60 x MSC 20ft VND; FIXED_TRIP_CHARTER_PRICE status={src['charter_gap_status']}",
            "source_ref": "CHARTER_FIXED_VND_PER_TRIP",
            "impact": "charter opening",
            "origin": "build_hybrid.py",
        }
    )
    for pid, v in src["time"].items():
        rows.append(
            {
                "parameter_id": pid,
                "value": json.dumps({k: v[k] for k in ("low_h", "mode_h", "high_h")}),
                "unit": "h",
                "label": "SYNTHETIC",
                "basis": f"DATA-19 {v['data_status']} {v['ready_for_mc']}",
                "source_ref": pid,
                "impact": "MC p_bps",
                "origin": INPUTS["time"],
            }
        )
    rows.append(
        {
            "parameter_id": "DATA19-T03.barge_departure_delay_h.*",
            "value": "",
            "unit": "h",
            "label": "MISSING",
            "basis": f"DATA-19 status={src['t03_status']}; hybrid uses BARGE_DEPARTURE_DELAY_H.<season> (ASSUMED) instead; DATA-19 unchanged",
            "source_ref": "DATA19-T03",
            "impact": "MC p_bps",
            "origin": INPUTS["time"],
        }
    )
    for pid, v in src["em"].items():
        rows.append(
            {
                "parameter_id": pid,
                "value": str(v["value"]),
                "unit": v["unit"],
                "label": "SOURCE_BASED",
                "basis": f"DATA-20A {v['data_status']} {v['approval_status']}",
                "source_ref": pid,
                "impact": "CO2e",
                "origin": INPUTS["emission"],
            }
        )
    for pid in (
        "EM20.BARGE.INPUT.VESSEL_CLASS",
        "EM20.BARGE.INPUT.DISTANCE_ICD_HICT_KM",
        "EM20.MASS.INPUT.LOT_NET_CARGO_MASS",
        "EM20.SEASON.DRY_WET_EFFECT",
    ):
        rows.append(
            {
                "parameter_id": pid,
                "value": "",
                "unit": "",
                "label": "MISSING",
                "basis": "DATA-20A MISSING; hybrid substitutes an ASSUMED value (see parameters with this source_ref) or ignores the effect",
                "source_ref": pid,
                "impact": "CO2e",
                "origin": INPUTS["emission"],
            }
        )
    for gid, status in (
        ("FIXED_TRIP_CHARTER_PRICE", src["charter_gap_status"]),
        ("FX_FOR_VND_MODEL", src["fx_gap_status"]),
    ):
        rows.append(
            {
                "parameter_id": f"BARGE_GAP.{gid}",
                "value": "",
                "unit": "",
                "label": "MISSING",
                "basis": f"barge-price data_gaps status={status}",
                "source_ref": gid,
                "impact": "cost",
                "origin": INPUTS["barge_gaps"],
            }
        )
    rows.append(
        {
            "parameter_id": "ROAD_EXACT_KCN_GATE_PRICE",
            "value": "",
            "unit": "VND/container",
            "label": "MISSING",
            "basis": "road-price prices.csv: all KCN->gate exact prices MISSING",
            "source_ref": "road-price-v1 prices.csv",
            "impact": "cost",
            "origin": "road-price-v1-2026-11-23",
        }
    )
    rows.append(
        {
            "parameter_id": "ROAD_TIMES_EXACT",
            "value": "",
            "unit": "h",
            "label": "MISSING",
            "basis": "schedule-time road_times.csv all MISSING",
            "source_ref": "schedule-time-v1 road_times.csv",
            "impact": "ROAD precheck",
            "origin": "schedule-time-v1-2026-11-23",
        }
    )
    return rows


PARAM_HEADER = [
    "parameter_id",
    "value",
    "unit",
    "label",
    "basis",
    "source_ref",
    "impact",
    "origin",
]
INDEX_HEADER = [
    "scenario_id",
    "scenario_version",
    "random_seed",
    "demand_level",
    "season",
    "replicate",
    "week_start_utc",
    "target_teu",
    "generated_teu",
    "lots",
    "containers",
    "trips",
    "pairs",
    "eligible_pairs",
    "lots_without_barge_option",
    "classification_tv2",
    "trips_over_conservative_gross_budget",
    "f5_input_sha256",
    "prechecks_sha256",
    "time_model_sha256",
    "scenario_sha256",
]


def render(cfg, src) -> dict[str, str]:
    """All package outputs as {relative path: text}."""
    out: dict[str, str] = {}
    index = []
    for level in LEVELS:
        for season in SEASONS:
            for rep in range(1, REPLICATES + 1):
                sc = build_scenario(cfg, src, level, season, rep)
                d = f"scenarios/{sc['id']}"
                files = {
                    f"{d}/f5_input.json": dump_json(sc["f5"]),
                    f"{d}/tv1_prechecks.json": dump_json(sc["prechecks"]),
                    f"{d}/time_model.mc.json": dump_json(sc["time_model"]),
                    f"{d}/mc_pair_risk.json": dump_json(
                        {
                            "contract_version": "mc-risk.v1 (reproduced by TV2)",
                            "phase": "PRE_OPTIMIZATION",
                            "seed": sc["f5"]["seed"],
                            "n_samples": MC_N,
                            "season": season,
                            "pairs": sc["risk"],
                        }
                    ),
                    f"{d}/scenario.json": dump_json(sc["scenario"]),
                }
                out.update(files)
                h = {
                    k.rsplit("/", 1)[1]: hashlib.sha256(v.encode()).hexdigest()
                    for k, v in files.items()
                }
                s, m = sc["scenario"], sc["f5"]["model"]
                index.append(
                    {
                        "scenario_id": sc["id"],
                        "scenario_version": cfg["scenario_version"],
                        "random_seed": sc["f5"]["seed"],
                        "demand_level": level,
                        "season": season,
                        "replicate": rep,
                        "week_start_utc": s["week_start_utc"],
                        "target_teu": s["demand"]["target_teu"],
                        "generated_teu": s["demand"]["generated_teu"],
                        "lots": len(m["shipments"]),
                        "containers": sum(x["n20"] + x["n40"] for x in m["shipments"]),
                        "trips": len(m["trips"]),
                        "pairs": len(m["pairs"]),
                        "eligible_pairs": s["diagnostics"]["eligible_pairs"],
                        "lots_without_barge_option": len(
                            s["diagnostics"]["lots_without_barge_option"]
                        ),
                        "classification_tv2": s["diagnostics"]["classification_tv2"],
                        "trips_over_conservative_gross_budget": ";".join(
                            s["diagnostics"]["trips_over_conservative_gross_budget"]
                        ),
                        "f5_input_sha256": h["f5_input.json"],
                        "prechecks_sha256": h["tv1_prechecks.json"],
                        "time_model_sha256": h["time_model.mc.json"],
                        "scenario_sha256": h["scenario.json"],
                    }
                )
    out["scenario_index.csv"] = dump_csv(INDEX_HEADER, index)
    out["parameters.csv"] = dump_csv(PARAM_HEADER, parameters_table(cfg, src))
    out["data_dictionary.csv"] = dump_csv(
        ["file", "field", "unit", "label", "basis"],
        [dict(zip(["file", "field", "unit", "label", "basis"], r)) for r in DICT_ROWS],
    )
    out["assumptions.csv"] = dump_csv(
        ["assumption_id", "statement", "parameters", "sensitivity", "to_replace"],
        [
            dict(
                zip(
                    [
                        "assumption_id",
                        "statement",
                        "parameters",
                        "sensitivity",
                        "to_replace",
                    ],
                    r,
                )
            )
            for r in ASSUMPTION_ROWS
        ],
    )
    prov = []
    for key, rel in INPUTS.items():
        prov.append(
            {
                "input_key": key,
                "path": rel,
                "role": "READ_FOR_VALUES",
                "sha256": sha256_file(ROOT / rel),
                "copied": "false",
                "modified": "false",
            }
        )
    for key, rel in PROTECTED.items():
        prov.append(
            {
                "input_key": key,
                "path": rel,
                "role": "PROTECTED_REGRESSION_ONLY",
                "sha256": sha256_file(ROOT / rel),
                "copied": "false",
                "modified": "false",
            }
        )
    out["provenance.csv"] = dump_csv(
        ["input_key", "path", "role", "sha256", "copied", "modified"], prov
    )
    out["manifest.json"] = dump_json(
        {
            "package_id": cfg["package_id"],
            "scenario_version": cfg["scenario_version"],
            "builder": "build_hybrid.py",
            "config_sha256": sha256_file(PKG / "hybrid_config.json"),
            "builder_sha256": sha256_file(Path(__file__)),
            "scenario_count": len(index),
            "inputs": {r["path"]: r["sha256"] for r in prov},
            "outputs": {
                k: hashlib.sha256(v.encode()).hexdigest()
                for k, v in sorted(out.items())
            },
            "status": "RESEARCH_ONLY_NOT_VERIFIED",
        }
    )
    return out


def main(argv: list[str]) -> int:
    cfg, src = load_config(), load_sources()
    out = render(cfg, src)
    if "--check" in argv:
        bad = []
        for rel, text in sorted(out.items()):
            p = PKG / rel
            if not p.exists() or p.read_bytes() != text.encode():
                bad.append(rel)
        stray = {
            str(p.relative_to(PKG)).replace("\\", "/")
            for p in (PKG / "scenarios").rglob("*")
            if p.is_file()
        } - set(out)
        bad += sorted(f"UNEXPECTED {x}" for x in stray)
        print(f"hybrid check: {len(out)} outputs, {len(bad)} mismatches")
        for b in bad[:20]:
            print("  MISMATCH", b)
        return 1 if bad else 0
    for rel, text in out.items():
        p = PKG / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        with open(p, "w", encoding="utf-8", newline="\n") as fh:
            fh.write(text)
    print(f"wrote {len(out)} files")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
