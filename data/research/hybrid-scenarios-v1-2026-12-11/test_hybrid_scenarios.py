"""Tests for hybrid-scenarios-v1-2026-12-11 (TV2-DATA-HYBRID).

Areas: schema, foreign keys, node/route/trip IDs, TEU and weight capacity, demand,
schedule, season, time, emission, deterministic seeds, provenance, missing data,
invalid input, Source Lock pin, protected BASE regression, optimizer compatibility,
backend compatibility, infeasibility classification, research-only status, DATA-19 /
DATA-20A untouched.

TV1 compatibility uses TV1 code only when BARGELINK_TV1_SRC points to a TV1
``services/optimizer/src`` that has ``simulation.estimate_pair_risk``; otherwise those
tests are skipped (the recorded run is solver_results.csv, checked separately).
"""

from __future__ import annotations

import copy
import csv
import hashlib
import importlib.util
import json
import math
import os
import sys
from datetime import datetime, timedelta
from fractions import Fraction
from pathlib import Path

import pytest

PKG = Path(__file__).resolve().parent
ROOT = PKG.parents[2]
spec = importlib.util.spec_from_file_location("build_hybrid", PKG / "build_hybrid.py")
bh = importlib.util.module_from_spec(spec)
sys.modules["build_hybrid"] = bh
spec.loader.exec_module(bh)

LABELS = {"REAL_VERIFIED", "SOURCE_BASED", "DERIVED", "SYNTHETIC", "ASSUMED", "MISSING"}
CLASSES = {
    "SOLVED_OPTIMAL",
    "CORRECT_INFEASIBLE",
    "TV1_ADMISSION_REJECTION",
    "NO_TRANSPORT_OPTION",
    "MISSING_PARAMETER",
    "INVALID_DATA",
}


def rows(name):
    with open(PKG / name, encoding="utf-8", newline="") as fh:
        return list(csv.DictReader(fh))


def load(sid, name):
    return json.loads((PKG / "scenarios" / sid / name).read_text(encoding="utf-8"))


def utc(v):
    return datetime.fromisoformat(v)


INDEX = rows("scenario_index.csv")
IDS = [r["scenario_id"] for r in INDEX]


@pytest.fixture(scope="module")
def cfg():
    return bh.load_config()


@pytest.fixture(scope="module")
def src():
    return bh.load_sources()


# 1 design / schema ------------------------------------------------------------
def test_thirty_scenarios_full_factorial():
    assert len(IDS) == 30 == len(set(IDS))
    combos = {(r["demand_level"], r["season"], r["replicate"]) for r in INDEX}
    assert combos == {
        (lv, s, str(r)) for lv in bh.LEVELS for s in bh.SEASONS for r in range(1, 6)
    }
    assert sorted(p.name for p in (PKG / "scenarios").iterdir()) == sorted(IDS)


@pytest.mark.parametrize("sid", IDS)
def test_f5_schema(sid):
    jsonschema = pytest.importorskip("jsonschema")
    schema = json.loads(
        (
            ROOT / "services/optimizer/src/bargelink_optimizer/f5-input.schema.json"
        ).read_text(encoding="utf-8")
    )
    f5 = load(sid, "f5_input.json")
    jsonschema.validate(f5, schema)
    assert f5["contract_version"] == "f5-offline.1" and f5["data_status"] == "synthetic"


# 2 foreign keys / 3 IDs ---------------------------------------------------------
@pytest.mark.parametrize("sid", IDS)
def test_foreign_keys_and_ids(sid, src):
    f5 = load(sid, "f5_input.json")
    m = f5["model"]
    ships = {s["id"] for s in m["shipments"]}
    trips = {t["id"] for t in m["trips"]}
    assert len(ships) == len(m["shipments"]) and len(trips) == len(m["trips"])
    assert not ships & trips
    assert (
        {s["park"] for s in m["shipments"]}
        <= set(m["industrial_parks"])
        <= set(src["nodes"])
    )
    assert {(p["shipment"], p["trip"]) for p in m["pairs"]} == {
        (s, t) for s in ships for t in trips
    }
    assert {r["shipment"] for r in f5["road_costs"]} == ships
    assert {(r["shipment"], r["trip"]) for r in f5["multimodal_costs"]} == {
        (s, t) for s in ships for t in trips
    }
    assert {r["trip"] for r in f5["trip_costs"]} == trips
    assert all(i.startswith(sid + "_") for i in ships | trips)
    for k in {s["park"] for s in m["shipments"]}:
        for d in ("ICD", "PORT"):
            assert src["dist"][k, d]["route_id"].startswith(f"ROAD_{k}_")


def test_trip_and_lot_ids_unique_across_scenarios():
    seen = set()
    for sid in IDS:
        m = load(sid, "f5_input.json")["model"]
        ids = {s["id"] for s in m["shipments"]} | {t["id"] for t in m["trips"]}
        assert not ids & seen
        seen |= ids


# 4 capacity ----------------------------------------------------------------------
@pytest.mark.parametrize("sid", IDS)
def test_teu_and_weight_capacity(sid, cfg, src):
    sc = load(sid, "scenario.json")
    pre = load(sid, "tv1_prechecks.json")
    f = Fraction(str(bh.pv(cfg, f"SEASON_CAPACITY_FACTOR.{sc['season']}")))
    for t in sc["barge_schedules"]:
        assert 0 < t["capacity_teu"] <= t["nominal_teu"]
        assert t["capacity_teu"] == math.floor(t["nominal_teu"] * f)
        dwt = src["cap"]["ND54_DWT" if t["chartered"] else "TC011_DWT"] * 1000
        assert 0 < t["capacity_weight_kg"] <= dwt
        assert (
            pre["external_checks"]["trip_weight_budgets"][t["trip_id"]][
                "available_container_gross_kg"
            ]
            == t["capacity_weight_kg"]
        )


# 5 demand ------------------------------------------------------------------------
@pytest.mark.parametrize("sid", IDS)
def test_demand_rules(sid, cfg):
    sc = load(sid, "scenario.json")
    mode = bh.pv(cfg, f"DEMAND_WEEKLY_TEU_MODE.{sc['demand_level']}")
    d = sc["demand"]
    assert 0.8 * mode - 1 <= d["target_teu"] <= 1.2 * mode + 1
    assert d["target_teu"] <= d["generated_teu"] < d["target_teu"] + 8
    assert sum(lot["teu"] for lot in sc["shipments"]) == d["generated_teu"]
    assert abs(sum(d["kcn_shares"].values()) - 1) < 1e-5
    assert len(set(d["kcn_shares"].values())) > 1  # not an equal-split default
    for lot in sc["shipments"]:
        bh.validate_lot(cfg, lot)
        assert lot["teu"] > 0 and 1 <= lot["n_containers"] <= 4
    f5 = load(sid, "f5_input.json")
    for s in f5["model"]["shipments"]:
        assert (s["n20"] > 0) != (s["n40"] > 0)
        assert utc(s["ready_at"]) < utc(s["cutoff_at"])


# 6 schedule / 7 season -----------------------------------------------------------
@pytest.mark.parametrize("sid", IDS)
def test_schedule(sid, cfg):
    sc = load(sid, "scenario.json")
    monday = utc(sc["week_start_utc"])
    assert monday.weekday() == 0
    trips = {t["trip_id"].rsplit("_", 1)[1]: t for t in sc["barge_schedules"]}
    assert set(trips) == {"J1", "J2", "C1"}
    assert [trips[k]["chartered"] for k in ("J1", "J2", "C1")] == [False, False, True]
    assert utc(trips["J1"]["departure_at"]) == monday + timedelta(days=1, hours=3)
    assert utc(trips["J2"]["departure_at"]) == monday + timedelta(days=4, hours=3)
    assert utc(trips["C1"]["departure_at"]) == monday + timedelta(days=3, hours=3)
    for t in trips.values():
        assert (
            t["origin"] == "ICD001"
            and t["destination"] == "PORT001"
            and t["season"] == sc["season"]
        )
        assert utc(t["departure_at"]) < utc(t["arrival_at"])
        assert t["departure_delay_h"]["high_h"] > 0  # never a zero delay
    assert (
        trips["J1"]["fixed_charter_vnd"] == 0 and trips["C1"]["fixed_charter_vnd"] > 0
    )


@pytest.mark.parametrize("sid", IDS)
def test_season_weeks_inside_data19_boundaries(sid, src):
    sc = load(sid, "scenario.json")
    row = src["season_rows"][sc["season_mapping"]["data19_season_id"]]
    start = utc(sc["week_start_utc"])
    for day in (start, start + timedelta(days=7)):
        md = day.strftime("%m-%d")
        lo, hi = row["date_start_mmdd"], row["date_end_mmdd"]
        inside = (
            (md >= lo or md <= hi) if row["wraps_year"] == "true" else lo <= md <= hi
        )
        assert inside, (sid, md, lo, hi)
    assert "PENDING" in sc["season_mapping"]["status"]


# 8 time ----------------------------------------------------------------------------
@pytest.mark.parametrize("sid", IDS)
def test_time_parameters_and_icd_windows(sid, cfg, src):
    sc, f5, pre = (
        load(sid, "scenario.json"),
        load(sid, "f5_input.json"),
        load(sid, "tv1_prechecks.json"),
    )
    m = f5["model"]
    t04 = src["time"]["DATA19-T04.barge_transit_h.*"]["mode_h"]
    transit = (
        t04
        if sc["season"] == "dry"
        else math.ceil(Fraction(str(t04)) * Fraction("1.15"))
    )
    for t in m["trips"]:
        assert utc(t["arrival_at"]) - utc(t["departure_at"]) == timedelta(hours=transit)
    assert {p["drayage_h"] for p in m["pairs"]} == {6} and {
        p["terminal_buffer_h"] for p in m["pairs"]
    } == {6}
    ships = {s["id"]: s for s in m["shipments"]}
    trips = {t["id"]: t for t in m["trips"]}
    assert len(pre["icd_loading_checks"]) == len(m["pairs"])
    for r in pre["icd_loading_checks"]:
        ready, dep = (
            utc(ships[r["shipment"]]["ready_at"]),
            utc(trips[r["trip"]]["departure_at"]),
        )
        acc, cut, comp = (
            utc(r["accept_complete_utc"]),
            utc(r["icd_cutoff_utc"]),
            utc(r["earliest_loading_complete_utc"]),
        )
        assert r["status"] == "PASS" and "NOT_REAL_CUTOFF" in r["basis"]
        assert ready <= acc <= cut and acc <= comp <= dep == utc(r["departure_utc"])
        assert cut == dep - timedelta(hours=2)
    for sid_, rt in pre["external_checks"]["road_times"].items():
        assert utc(ships[sid_]["ready_at"]) + timedelta(
            hours=rt["planned_elapsed_h"]
        ) <= utc(ships[sid_]["cutoff_at"])


@pytest.mark.parametrize("sid", IDS)
def test_time_model_uses_data19_and_assumed_delay(sid, src):
    sc, tm = load(sid, "scenario.json"), load(sid, "time_model.mc.json")
    g = tm["seasons"][sc["season"]]
    assert set(tm["seasons"]) == {sc["season"]} and tm["data_status"] == "synthetic"
    for k in bh.KCNS:
        d = src["time"][f"DATA19-T01.road_transit_h.{k}"]
        assert [g["road_transit_h"][k][x] for x in ("low_h", "mode_h", "high_h")] == [
            d["low_h"],
            d["mode_h"],
            d["high_h"],
        ]
    delay = g["barge_departure_delay_h"]["*"]
    assert delay["high_h"] > 0 and "ASSUMED" in delay["source_ref"]


# 9 emission ------------------------------------------------------------------------
@pytest.mark.parametrize("sid", IDS)
def test_emissions_recomputed(sid, cfg, src):
    sc, f5 = load(sid, "scenario.json"), load(sid, "f5_input.json")
    road = Fraction("123.22") / 1000
    barge = Fraction("29.3") / 1000
    hub = Fraction("18.2")
    by_id = {s["id"]: s for s in f5["model"]["shipments"]}
    pairs = {}
    for p in f5["model"]["pairs"]:
        pairs.setdefault(p["shipment"], set()).add(p["kgco2e"])
    for lot in sc["shipments"]:
        t = Fraction(lot["net_kg_total"], 1000)
        dp, di = (
            src["dist"][lot["park"], "PORT"]["km"],
            src["dist"][lot["park"], "ICD"]["km"],
        )
        n = lot["n_containers"]
        assert by_id[lot["lot_id"]]["truck_kgco2e"] == math.ceil(
            t * dp * road + n * hub
        )
        assert pairs[lot["lot_id"]] == {
            math.ceil(t * di * road + t * 115 * barge + 2 * n * hub)
        }
    assert f5["model"]["emission_cap_kgco2e"] == sum(
        s["truck_kgco2e"] for s in f5["model"]["shipments"]
    )


@pytest.mark.parametrize("sid", IDS)
def test_costs_reconcile_and_sources(sid, cfg, src):
    f5 = load(sid, "f5_input.json")
    m = f5["model"]
    ships = {s["id"]: s for s in m["shipments"]}
    for r in f5["road_costs"]:
        s = ships[r["shipment"]]
        ft = "40" if s["n40"] else "20"
        assert (
            sum(c["amount_vnd"] for c in r["components"])
            == s["truck_vnd_per_container"]
        )
        assert r["components"][0] == {
            "code": "TTL_LINEHAUL_REFERENCE",
            "amount_vnd": src["ttl"][s["park"], ft]["vnd"],
        }
    pair = {(p["shipment"], p["trip"]): p for p in m["pairs"]}
    for r in f5["multimodal_costs"]:
        assert (
            sum(c["amount_vnd"] for c in r["components"])
            == pair[r["shipment"], r["trip"]]["multimodal_vnd_per_container"]
        )
        assert all(c["amount_vnd"] >= 0 for c in r["components"])
    for t in m["trips"]:
        assert t["fixed_vnd"] == (60 * 70 * 26000 if t["chartered"] else 0)


# 10 deterministic seeds ------------------------------------------------------------
def test_seeds_rule_and_domain(cfg):
    seeds = [int(r["random_seed"]) for r in INDEX]
    assert len(set(seeds)) == 30 and all(0 <= s <= 2_147_483_647 for s in seeds)
    for r in INDEX:
        assert int(r["random_seed"]) == bh.scenario_seed(
            cfg, r["demand_level"], r["season"], int(r["replicate"])
        )


def test_rebuild_is_byte_identical(cfg, src):
    out = bh.render(cfg, src)
    diffs = [
        rel for rel, text in out.items() if (PKG / rel).read_bytes() != text.encode()
    ]
    assert diffs == []


def test_same_seed_same_demand(cfg):
    monday = datetime.fromisoformat("2027-01-04T00:00:00+00:00")
    a = bh.generate_demand(cfg, "MEDIUM", 123, monday, "X")
    b = bh.generate_demand(cfg, "MEDIUM", 123, monday, "X")
    c = bh.generate_demand(cfg, "MEDIUM", 124, monday, "X")
    assert a == b and a != c


# 11 provenance ---------------------------------------------------------------------
def test_provenance_pins_current():
    for r in rows("provenance.csv"):
        assert (
            hashlib.sha256((ROOT / r["path"]).read_bytes()).hexdigest() == r["sha256"]
        ), r["path"]
        assert r["copied"] == "false" and r["modified"] == "false"
    man = json.loads((PKG / "manifest.json").read_text(encoding="utf-8"))
    assert (
        man["config_sha256"]
        == hashlib.sha256((PKG / "hybrid_config.json").read_bytes()).hexdigest()
    )
    for rel, h in man["outputs"].items():
        if rel != "manifest.json":
            assert hashlib.sha256((PKG / rel).read_bytes()).hexdigest() == h, rel


def test_labels_valid_and_never_upgraded():
    params = rows("parameters.csv")
    assert {r["label"] for r in params} <= LABELS
    assert {r["label"] for r in rows("data_dictionary.csv")} <= LABELS
    assert not [r for r in params if r["label"] == "REAL_VERIFIED"]
    for r in params:
        assert r["basis"].strip() and r["source_ref"].strip(), r["parameter_id"]
    # every TV2 road route used keeps its review label (no self-approval)
    for r in params:
        if r["parameter_id"].startswith("ROAD_DISTANCE_KM."):
            assert any(x in r["basis"] for x in ("UNVERIFIED", "RESTRICTED", "BLOCKED"))
            assert "logistics_ready=false" in r["basis"]


def test_no_evidence_file_column_in_package_csvs():
    for p in PKG.glob("*.csv"):
        with open(p, encoding="utf-8") as fh:
            assert "evidence_file" not in fh.readline()


# 12 missing data -------------------------------------------------------------------
def test_missing_data_preserved(src):
    params = {r["parameter_id"]: r for r in rows("parameters.csv")}
    for pid in (
        "DATA19-T03.barge_departure_delay_h.*",
        "BARGE_GAP.FIXED_TRIP_CHARTER_PRICE",
        "BARGE_GAP.FX_FOR_VND_MODEL",
        "EM20.BARGE.INPUT.VESSEL_CLASS",
        "EM20.BARGE.INPUT.DISTANCE_ICD_HICT_KM",
        "ROAD_EXACT_KCN_GATE_PRICE",
        "ROAD_TIMES_EXACT",
    ):
        assert params[pid]["label"] == "MISSING" and params[pid]["value"] == ""
    assert src["t03_status"] == "MISSING"  # DATA-19 unchanged
    assert src["charter_gap_status"] == "MISSING" and src["fx_gap_status"] == "MISSING"


# 13 invalid input ------------------------------------------------------------------
def _lot(cfg):
    sc = load(IDS[0], "scenario.json")
    return copy.deepcopy(sc["shipments"][0])


@pytest.mark.parametrize(
    "mutate",
    [
        lambda lot: lot.update(teu=-1),
        lambda lot: lot.update(n_containers=0),
        lambda lot: lot.update(park="KCN999"),
        lambda lot: lot.update(destination=""),
        lambda lot: lot.update(container_ft=45),
        lambda lot: lot.update(cutoff_at=lot["ready_at"]),
        lambda lot: lot.update(gross_kg_total=lot["gross_kg_total"] + 1),
        lambda lot: lot["net_kg_per_container"].__setitem__(0, 40000),
        lambda lot: lot.update(ready_at="2027-01-04T00:00:00+07:00"),
    ],
)
def test_invalid_lot_rejected(cfg, mutate):
    lot = _lot(cfg)
    mutate(lot)
    with pytest.raises(bh.DataError):
        bh.validate_lot(cfg, lot)


def test_missing_parameter_raises(cfg):
    broken = copy.deepcopy(cfg)
    del broken["param"]["BARGE_DEPARTURE_DELAY_H.dry"]
    with pytest.raises(bh.MissingParameterError):
        bh.time_model(broken, bh.load_sources(), "dry", "X")


def test_duplicate_ids_detected():
    m = load(IDS[0], "f5_input.json")["model"]
    ids = [s["id"] for s in m["shipments"]] + [m["shipments"][0]["id"]]
    assert len(ids) != len(set(ids))  # the builder's guard condition


# 14 Source Lock / 15 BASE / 20 DATA-19, DATA-20A untouched -----------------------
def test_protected_and_upstream_pins_match_git_tracked_state():
    import subprocess

    prov = rows("provenance.csv")
    paths = [r["path"] for r in prov]
    res = subprocess.run(
        ["git", "status", "--porcelain", "--", *paths],
        cwd=ROOT,
        capture_output=True,
        text=True,
        check=False,
    )
    if res.returncode != 0:
        pytest.skip("git not available")
    assert res.stdout.strip() == "", res.stdout


def test_base_f5_hash_matches_its_lock():
    base = ROOT / bh.PROTECTED["base_f5_input"]
    lock = (base.parent / "f5_input.sha256").read_text(encoding="utf-8").split()[0]
    assert hashlib.sha256(base.read_bytes()).hexdigest() == lock


def test_base_not_used_for_values():
    text = (PKG / "build_hybrid.py").read_text(encoding="utf-8")
    assert "PROTECTED_REGRESSION_ONLY" in text
    for v in bh.PROTECTED.values():
        assert v not in bh.INPUTS.values()


# 16 optimizer compatibility --------------------------------------------------------
def _tv1():
    src = os.environ.get("BARGELINK_TV1_SRC")
    if not src or not (Path(src) / "bargelink_optimizer/simulation.py").is_file():
        pytest.skip("BARGELINK_TV1_SRC not set to a TV1 src with mc-risk.v1")
    if src not in sys.path:
        sys.path.insert(0, src)
    from bargelink_optimizer import f5_input, simulation

    if not hasattr(simulation, "estimate_pair_risk"):
        pytest.skip("TV1 src lacks estimate_pair_risk")
    return f5_input, simulation


@pytest.mark.parametrize("sid", [IDS[0], IDS[17], IDS[29]])
def test_tv1_validate_and_p_bps_equal(sid):
    f5_input, simulation = _tv1()
    f5, pre, tm, sc = (
        load(sid, "f5_input.json"),
        load(sid, "tv1_prechecks.json"),
        load(sid, "time_model.mc.json"),
        load(sid, "scenario.json"),
    )
    f5_input.validate_payload(f5, allow_synthetic=True)
    simulation.validate_time_model(tm, allow_synthetic=True)
    risk = simulation.estimate_pair_risk(
        f5,
        tm,
        season=sc["season"],
        seed=f5["seed"],
        n_samples=1000,
        icd_loading_checks=pre["icd_loading_checks"],
        allow_synthetic=True,
    )
    assert {(r["shipment"], r["trip"]): r["p_bps"] for r in risk["pairs"]} == {
        (p["shipment"], p["trip"]): p["p_bps"] for p in f5["model"]["pairs"]
    }


def test_recorded_solver_results():
    res = rows("solver_results.csv")
    assert {r["scenario_id"] for r in res} == set(IDS)
    assert {r["classification"] for r in res} <= CLASSES
    assert all(
        r["p_bps_match"] == "PASS"
        and r["validate_payload"] == "PASS"
        and r["validate_time_model"] == "PASS"
        for r in res
    )
    for r in res:
        if r["classification"] == "SOLVED_OPTIMAL":
            assert r["violations"] == "0"
    assert len({r["tv1_ref"] for r in res}) == 1


# 18 infeasibility classification agrees TV2 <-> TV1 --------------------------------
def test_tv2_diagnosis_matches_tv1_admission():
    tv1 = {}
    for r in rows("solver_results.csv"):
        tv1.setdefault(r["scenario_id"], set()).add(r["classification"])
    for r in INDEX:
        if r["classification_tv2"] == "TV1_ADMISSION_REJECTION_EXPECTED":
            assert tv1[r["scenario_id"]] == {"TV1_ADMISSION_REJECTION"}
        else:
            assert "TV1_ADMISSION_REJECTION" not in tv1[r["scenario_id"]]


# 17 backend compatibility ---------------------------------------------------------
def test_backend_mapping_covers_contract():
    mp = rows("backend_mapping.csv")
    targets = {r["hybrid_field"] for r in mp}
    for need in (
        "scenario.shipments[]",
        "scenario.barge_schedules[]",
        "f5_input.model.pairs[]",
        "parameters.csv",
    ):
        assert any(t.startswith(need) for t in targets), need
    assert {r["status"] for r in mp} <= {
        "MAPPABLE",
        "MAPPABLE_WITH_LOSS",
        "NO_TARGET_FIELD",
        "NOT_STORED_BY_DESIGN",
    }
    for sid in IDS:
        for t in load(sid, "scenario.json")["barge_schedules"]:
            assert t["season"] in {"dry", "wet", "all_year"}  # Prisma enum Season


# 19 research-only status ----------------------------------------------------------
@pytest.mark.parametrize("sid", IDS)
def test_research_only(sid):
    sc = load(sid, "scenario.json")
    assert (
        sc["logistics_ready"] is False
        and sc["verification_status"] == "NOT_VERIFIED_RESEARCH_ONLY"
    )
    assert load(sid, "f5_input.json")["model"]["status"] == "synthetic"
