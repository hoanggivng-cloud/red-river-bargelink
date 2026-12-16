"""F7 FINAL EVALUATION over the locked F5 stress final results (480 cases).

  python f7_final_eval.py verify    # manifest/hash/count integrity of the locked run
  python f7_final_eval.py diag      # per-case diagnostics (recomputes GREEDY plan only)
  python f7_final_eval.py analyze   # statistics, tables, charts, manifest

Nothing here re-solves a MILP, changes a generator or touches the locked results:
final/ is opened read-only. All data are synthetic; no real saving is claimed.
"""

import csv
import gzip
import json
import sys
from fractions import Fraction
from hashlib import sha256
from pathlib import Path

import numpy as np
import pandas as pd

HERE = Path(__file__).resolve().parent
RUNS = HERE.parent
STRESS = RUNS / "f5-stress-design-v1-2026-11-29"
FINAL = STRESS / "final"
ROOT = HERE.parents[3]
SRC = ROOT / ".cache/worktrees/f5-offline/services/optimizer/src"
F7_OLD = ROOT / ".cache/worktrees/f5-offline/services/optimizer/benchmarks/f7"
sys.path.insert(0, str(SRC))
sys.path.insert(0, str(STRESS))
import stress_lib as lib  # noqa: E402
from bargelink_optimizer.f5_models import F5Input  # noqa: E402
from bargelink_optimizer.f7_baselines import evaluate_baseline  # noqa: E402

SIZES = (10, 30, 60, 120)
REGIMES = ("A_loose", "B_capacity", "C_fixed_cost", "D_emission")
METHODS = ("MILP", "GREEDY", "ALL_ROAD", "ALL_MULTIMODAL")
# Reference-palette categorical slots 1-4 (light), validated earlier (all PASS; the
# contrast WARN is relieved by value labels and markers/hatching).
COL = {
    "MILP": "#257de0",
    "GREEDY": "#f47230",
    "ALL_ROAD": "#00b894",
    "ALL_MULTIMODAL": "#f2a600",
}
RCOL = {
    "A_loose": "#257de0",
    "B_capacity": "#f47230",
    "C_fixed_cost": "#00b894",
    "D_emission": "#f2a600",
}
RMARK = {"A_loose": "o", "B_capacity": "s", "C_fixed_cost": "^", "D_emission": "D"}
BOOT = 5000
OUT_NAMES = ("integrity.json", "diagnostics.jsonl", "eval.json")


def sha(path: Path) -> str:
    return sha256(path.read_bytes()).hexdigest()


def load_results() -> list[dict]:
    text = (FINAL / "results.jsonl").read_text(encoding="utf-8")
    return [json.loads(x) for x in text.splitlines() if x.strip()]


def dump(path: Path, value) -> None:
    path.write_text(
        json.dumps(value, indent=2, ensure_ascii=False, default=str) + "\n",
        encoding="utf-8",
        newline="\n",
    )


# ------------------------------------------------------------------ verify
def verify() -> dict:
    res = load_results()
    problems, checks = [], {}
    manifest = json.loads((FINAL / "manifest.json").read_text())["sha256"]
    bad = [k for k, v in manifest.items() if sha(FINAL / k) != v]
    checks["manifest_files"] = len(manifest)
    checks["manifest_mismatches"] = bad
    present = {
        p.relative_to(FINAL).as_posix()
        for p in FINAL.rglob("*")
        if p.is_file() and p.name not in ("manifest.json", "run.log")
    }
    checks["files_not_in_manifest"] = sorted(present - set(manifest))
    ids = [r["id"] for r in res]
    checks["cases"] = len(res)
    checks["unique_ids"] = len(set(ids))
    inp_bad = 0
    for r in res:
        blob = gzip.open(FINAL / "inputs" / f"{r['id']}.json.gz").read()
        inp_bad += sha256(blob).hexdigest() != r["input_sha256"]
    checks["input_hash_mismatches"] = inp_bad
    frozen = json.loads((FINAL / "config.frozen.json").read_text())
    cfg = frozen["config"]
    want = {
        (n, g, s) for n in cfg["sizes"] for g in cfg["regimes"] for s in cfg["seeds"]
    }
    got = {(r["n"], r["regime"], r["seed"]) for r in res}
    checks["grid_complete"] = want == got and len(want) == cfg["cases_expected"]
    first = (FINAL / "config.sha256").read_text().split()[0]
    checks["config_hash_matches"] = (
        first == sha256(json.dumps(cfg, sort_keys=True).encode()).hexdigest()
    )
    checks["time_limit_ms"] = cfg["time_limit_ms"]
    checks["solver_versions"] = sorted({r["milp"]["solver"] for r in res})
    checks["environment"] = frozen["environment"]
    table = pd.read_csv(FINAL / "case_table.csv")
    checks["case_table_rows"] = len(table)
    checks["case_table_agrees_with_results"] = bool(
        sorted(table["id"]) == sorted(ids)
        and (
            table.set_index("id")["milp_cost"].astype(str).to_dict()
            == {r["id"]: r["milp"]["cost_vnd"] for r in res}
        )
    )
    for k in ("manifest_mismatches", "files_not_in_manifest"):
        if checks[k]:
            problems.append(k)
    for k in ("input_hash_mismatches",):
        if checks[k]:
            problems.append(k)
    for k in ("grid_complete", "config_hash_matches", "case_table_agrees_with_results"):
        if not checks[k]:
            problems.append(k)
    out = {"checks": checks, "problems": problems, "ok": not problems}
    dump(HERE / "integrity.json", out)
    print("INTEGRITY", "OK" if out["ok"] else f"PROBLEMS {problems}")
    return out


# ------------------------------------------------------------------ diagnostics
def features(raw: dict, choice: dict, opened: list[str]) -> dict:
    m = raw["model"]
    ss = {s["id"]: s for s in m["shipments"]}
    js = {j["id"]: j for j in m["trips"]}
    load = dict.fromkeys(opened, 0)
    for sid, tid in choice.items():
        if tid:
            load[tid] = load.get(tid, 0) + ss[sid]["n20"] + 2 * ss[sid]["n40"]
    cap = sum(js[t]["capacity_teu"] for t in opened)
    total_teu = sum(s["n20"] + 2 * s["n40"] for s in ss.values())
    barge = sum(load.values())
    return {
        "opened": len(opened),
        "fixed_vnd": sum(js[t]["fixed_vnd"] for t in opened),
        "util": (barge / cap) if cap else None,
        "full_trips": sum(1 for t in opened if load[t] == js[t]["capacity_teu"]),
        "barge_teu_share": barge / total_teu,
        "barge_lots": sum(1 for t in choice.values() if t),
    }


def diag() -> None:
    res = load_results()
    rows = []
    for k, r in enumerate(res, 1):
        raw = json.load(gzip.open(FINAL / "inputs" / f"{r['id']}.json.gz", "rt"))
        m = raw["model"]
        inp = F5Input.model_validate(raw)
        ok = lib.eligible_pairs(raw)
        ss = {s["id"]: s for s in m["shipments"]}
        stranded = sum(1 for s in ss if not any(a == s for a, _ in ok))
        excluded_p = sum(1 for p in m["pairs"] if p["p_bps"] > m["beta_bps"])
        demand = sum(s["n20"] + 2 * s["n40"] for s in ss.values())
        total_cap = sum(j["capacity_teu"] for j in m["trips"])
        road_kg = sum(s["truck_kgco2e"] for s in ss.values())
        d = {
            "id": r["id"],
            "regime": r["regime"],
            "n": r["n"],
            "seed": r["seed"],
            "n_trips": len(m["trips"]),
            "demand_teu": demand,
            "cap_to_demand": total_cap / demand,
            "lots_without_eligible_trip": stranded,
            "pairs_excluded_by_beta_share": excluded_p / len(m["pairs"]),
            "eps_kg": m["emission_cap_kgco2e"],
            "all_road_kg": road_kg,
            "all_road_over_eps": road_kg > m["emission_cap_kgco2e"],
            "min_possible_kg": lib.min_possible_kg(raw),
        }
        milp = r["milp"]
        mchoice = milp["trip_of"]
        fm = features(raw, mchoice, milp["opened"])
        d.update({f"milp_{a}": b for a, b in fm.items()})
        d["milp_kg"] = milp["kgco2e"]
        d["milp_eps_headroom_pct"] = (
            (m["emission_cap_kgco2e"] - milp["kgco2e"]) / m["emission_cap_kgco2e"] * 100
        )
        d["milp_cost"] = milp["cost_vnd"]
        g = evaluate_baseline(inp, "GREEDY")
        d["greedy_cost"] = r["baselines"]["GREEDY"]["cost_vnd"]
        if g["plan"] is not None:
            gchoice = {a.shipment_id: a.trip_id for a in g["plan"].assignments}
            chk = lib.check_plan(raw, gchoice)
            d["greedy_plan_reproduced_cost_ok"] = (
                str(chk["cost_vnd"]) == r["baselines"]["GREEDY"]["cost_vnd"]
            )
            fg = features(raw, gchoice, list(g["plan"].opened_trips))
            d.update({f"greedy_{a}": b for a, b in fg.items()})
            d["same_mode_vector"] = {s: t is None for s, t in gchoice.items()} == {
                s: t is None for s, t in mchoice.items()
            }
            d["same_plan"] = gchoice == mchoice
        else:
            d["greedy_plan_reproduced_cost_ok"] = d["greedy_cost"] is None
        if d["greedy_cost"] is not None and d["milp_cost"] is not None:
            delta = Fraction(d["greedy_cost"]) - Fraction(d["milp_cost"])
            d["delta_vnd"] = str(delta)
            d["delta_pct"] = float(delta / Fraction(d["greedy_cost"]) * 100)
            d["delta_fixed_vnd"] = fg["fixed_vnd"] - fm["fixed_vnd"]
            d["delta_variable_vnd"] = float(delta) - d["delta_fixed_vnd"]
        rows.append(d)
        if k % 40 == 0:
            print(k, "/", len(res), flush=True)
    with (HERE / "diagnostics.jsonl").open("w", encoding="utf-8", newline="\n") as f:
        for d in rows:
            f.write(json.dumps(d, default=str) + "\n")
    print("diagnostics", len(rows))


# ------------------------------------------------------------------ statistics
def boot_ci(x, rng):
    x = np.asarray(x, dtype=float)
    if len(x) < 2:
        return [None, None]
    means = rng.choice(x, (BOOT, len(x)), replace=True).mean(axis=1)
    return [float(np.percentile(means, 2.5)), float(np.percentile(means, 97.5))]


def cluster_boot_ci(df, col, rng):
    """Resample whole seeds (all cells of a seed together), recompute the mean."""
    seeds = sorted(df["seed"].unique())
    groups = {s: df.loc[df["seed"] == s, col].dropna().to_numpy() for s in seeds}
    sums = np.array([groups[s].sum() for s in seeds])
    cnt = np.array([len(groups[s]) for s in seeds])
    idx = rng.integers(0, len(seeds), (BOOT, len(seeds)))
    m = sums[idx].sum(axis=1) / cnt[idx].sum(axis=1)
    return [float(np.percentile(m, 2.5)), float(np.percentile(m, 97.5))]


def sign_p_one_sided(wins: int, losses: int) -> float:
    """Exact one-sided sign test p-value (ties dropped): P(X >= wins), X~Bin(w+l,.5)."""
    from math import comb

    n = wins + losses
    return sum(comb(n, k) for k in range(wins, n + 1)) / 2**n if n else 1.0


def cell_stats(x, rng):
    x = np.asarray(x, dtype=float)
    if len(x) < 4:  # too few pairs for jackknife/split-half/percentiles
        return {
            "pairs": len(x),
            "win": int((x > 0).sum()),
            "tie": int((x == 0).sum()),
            "loss": int((x < 0).sum()),
            "mean_pct": float(x.mean()) if len(x) else None,
            "note": "fewer than 4 valid pairs; no interval reported",
        }
    wins, ties, losses = int((x > 0).sum()), int((x == 0).sum()), int((x < 0).sum())
    return {
        "pairs": len(x),
        "win": wins,
        "tie": ties,
        "loss": losses,
        "mean_pct": float(x.mean()),
        "median_pct": float(np.median(x)),
        "p10": float(np.percentile(x, 10)),
        "p90": float(np.percentile(x, 90)),
        "max_pct": float(x.max()),
        "ci95_iid": boot_ci(x, rng),
        "sign_test_p_one_sided": sign_p_one_sided(wins, losses),
        "share_ge_1pct": float((x >= 1).mean()),
        "jackknife_mean_range": [
            float(min((x.sum() - v) / (len(x) - 1) for v in x)),
            float(max((x.sum() - v) / (len(x) - 1) for v in x)),
        ],
        "split_half_means": [float(x[::2].mean()), float(x[1::2].mean())],
    }


def spearman(a, b):
    """Rank correlation; None when undefined (a constant column)."""
    r = float(pd.Series(a).rank().corr(pd.Series(b).rank()))
    return None if r != r else r


def old_f7() -> dict:
    rows = [
        r
        for r in csv.DictReader((F7_OLD / "f7_results.csv").open(encoding="utf-8"))
        if r["suite"] == "validation"
    ]
    by = {}
    for r in rows:
        by.setdefault((int(r["n_lots"]), int(r["seed"])), {})[r["method"]] = r
    rng = np.random.default_rng(11)
    out = {}
    for n in SIZES:
        imp = []
        for (nn, _), d in by.items():
            if nn != n:
                continue
            m, g = d["F5_MILP"], d["GREEDY"]
            if m["feasible"] == "True" and g["feasible"] == "True":
                a, b = float(g["cost_vnd"]), float(m["cost_vnd"])
                imp.append((a - b) / a * 100)
        out[str(n)] = {
            "pairs": len(imp),
            "mean_pct": float(np.mean(imp)),
            "median_pct": float(np.median(imp)),
            "min_pct": float(min(imp)),
            "max_pct": float(max(imp)),
            "ci95_iid": boot_ci(imp, rng),
        }
    return {
        "suite": "validation (seeds 20270101-20270110), old generator f7-gen.1",
        "by_size": out,
    }


def analyze() -> None:
    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    case = pd.read_csv(FINAL / "case_table.csv")
    dg = pd.DataFrame(
        [json.loads(x) for x in (HERE / "diagnostics.jsonl").read_text().splitlines()]
    )
    rng = np.random.default_rng(20261229)
    ev: dict = {"n_cases": len(case)}

    # --- solution quality / taxonomy ---------------------------------------
    ev["milp_status"] = case["milp_class"].value_counts().to_dict()
    ev["milp_gap_pct"] = {
        "max": float(case["milp_gap_pct"].max()),
        "share_nonzero": float((case["milp_gap_pct"] > 0).mean()),
        "median": float(case["milp_gap_pct"].median()),
    }
    names = {
        "MILP": "milp",
        "GREEDY": "GREEDY",
        "ALL_ROAD": "ALL_ROAD",
        "ALL_MULTIMODAL": "ALL_MULTIMODAL",
    }
    valid = {}
    for meth, key in names.items():
        col = "milp_valid" if meth == "MILP" else f"{key}_valid"
        valid[meth] = {
            "overall": int(case[col].sum()),
            **{g: int(case.loc[case["regime"] == g, col].sum()) for g in REGIMES},
        }
    ev["valid_counts"] = valid
    ev["baseline_failure_classes"] = {
        m: case[f"{m}_failure"].fillna("").replace("", "VALID").value_counts().to_dict()
        for m in ("GREEDY", "ALL_ROAD", "ALL_MULTIMODAL")
    }

    # --- paired improvement per baseline, per cell / regime / size -----------
    ev["improvement"] = {}
    for base in ("GREEDY", "ALL_ROAD", "ALL_MULTIMODAL"):
        col = f"{base}_improve_pct"
        d = case.dropna(subset=[col])
        block = {"overall": cell_stats(d[col], rng)}
        block["overall"]["ci95_cluster_by_seed"] = cluster_boot_ci(d, col, rng)
        for g in REGIMES:
            s = d[d["regime"] == g]
            if len(s):
                block[g] = cell_stats(s[col], rng)
                block[g]["ci95_cluster_by_seed"] = cluster_boot_ci(s, col, rng)
        for n in SIZES:
            s = d[d["n"] == n]
            block[f"n{n}"] = cell_stats(s[col], rng)
            block[f"n{n}"]["ci95_cluster_by_seed"] = cluster_boot_ci(s, col, rng)
        for g in REGIMES:
            for n in SIZES:
                s = d[(d["regime"] == g) & (d["n"] == n)]
                if len(s):
                    block[f"{g}|{n}"] = cell_stats(s[col], rng)
        ev["improvement"][base] = block
    ev["greedy_valid_pairs_missing"] = case.loc[
        case["GREEDY_improve_pct"].isna(), "id"
    ].tolist()

    # --- seed dependence ------------------------------------------------------
    piv = case.dropna(subset=["GREEDY_improve_pct"]).pivot_table(
        index="seed", columns=["regime", "n"], values="GREEDY_improve_pct"
    )
    cols = list(piv.columns)
    rho_all = [
        spearman(piv[a], piv[b])
        for i, a in enumerate(cols)
        for b in cols[i + 1 :]
        if piv[[a, b]].dropna().shape[0] >= 20
    ]
    undefined = int(sum(1 for r in rho_all if r is None))  # constant column (all ties)
    rho = [r for r in rho_all if r is not None]
    ev["seed_dependence"] = {
        "design_note": "random_instance seeds random.Random(f'{regime}:{n}:{seed}'), "
        "so instances in different cells share no random stream; the "
        "same integer seed is only a label.",
        "cross_cell_spearman_pairs_defined": len(rho),
        "cross_cell_spearman_pairs_undefined_constant": undefined,
        "median_rho": float(np.median(rho)),
        "mean_abs_rho": float(np.mean(np.abs(rho))),
        "share_abs_rho_gt_0_36": float(np.mean(np.abs(rho) > 0.36)),
        "note_0_36": "|rho|>0.36 is roughly p<0.05 for 30 pairs (uncorrected)",
    }
    wide = {}
    for sc in (case,):
        for g in REGIMES:
            s = sc[sc["regime"] == g].dropna(subset=["GREEDY_improve_pct"])
            wide[g] = {
                "iid": boot_ci(s["GREEDY_improve_pct"], rng),
                "cluster_by_seed": cluster_boot_ci(s, "GREEDY_improve_pct", rng),
            }
    ev["pooled_ci_iid_vs_cluster"] = wide
    ev["pairing"] = (
        "MILP and GREEDY are evaluated on the identical instance, so the "
        "analysis unit is the per-instance paired difference."
    )

    # --- runtime / scaling ------------------------------------------------------
    rt = {}
    for n in SIZES:
        v = case.loc[case["n"] == n, "milp_runtime_s"]
        rt[str(n)] = {
            "median": float(v.median()),
            "p95": float(np.percentile(v, 95)),
            "max": float(v.max()),
            "mean": float(v.mean()),
        }
    xs = np.log(np.array(SIZES, dtype=float))
    ev["runtime_by_size"] = rt
    ev["runtime_loglog_slope_median"] = float(
        np.polyfit(xs, np.log([rt[str(n)]["median"] for n in SIZES]), 1)[0]
    )
    ev["runtime_loglog_slope_p95"] = float(
        np.polyfit(xs, np.log([rt[str(n)]["p95"] for n in SIZES]), 1)[0]
    )
    ev["runtime_by_regime_n120"] = {
        g: {
            "median": float(
                case[(case.regime == g) & (case.n == 120)].milp_runtime_s.median()
            ),
            "max": float(
                case[(case.regime == g) & (case.n == 120)].milp_runtime_s.max()
            ),
        }
        for g in REGIMES
    }
    ev["time_limit_s"] = 60
    ev["max_runtime_share_of_limit"] = float(case["milp_runtime_s"].max() / 60)

    # --- mechanism diagnostics ---------------------------------------------------
    mech = {}
    d2 = dg[dg["delta_pct"].notna()]
    for g in REGIMES:
        s = d2[d2["regime"] == g]
        s120 = s[s["n"] >= 30]
        mech[g] = {
            "cap_to_demand_mean": float(s["cap_to_demand"].mean()),
            "milp_util_mean": float(s["milp_util"].mean()),
            "milp_any_full_trip_share": float((s["milp_full_trips"] > 0).mean()),
            "greedy_any_full_trip_share": float((s["greedy_full_trips"] > 0).mean()),
            "milp_opened_mean": float(s["milp_opened"].mean()),
            "greedy_opened_mean": float(s["greedy_opened"].mean()),
            "milp_fixed_mean_vnd": float(s["milp_fixed_vnd"].mean()),
            "greedy_fixed_mean_vnd": float(s["greedy_fixed_vnd"].mean()),
            "barge_teu_share_milp": float(s["milp_barge_teu_share"].mean()),
            "barge_teu_share_greedy": float(s["greedy_barge_teu_share"].mean()),
            "milp_eps_headroom_pct_mean": float(s["milp_eps_headroom_pct"].mean()),
            "milp_eps_binding_share_lt1pct": float(
                (s["milp_eps_headroom_pct"] < 1).mean()
            ),
            "all_road_over_eps_share": float(s["all_road_over_eps"].mean()),
            "lots_without_eligible_trip_mean": float(
                s["lots_without_eligible_trip"].mean()
            ),
            "pairs_excluded_by_beta_share_mean": float(
                s["pairs_excluded_by_beta_share"].mean()
            ),
            "same_mode_vector_share": float(s["same_mode_vector"].mean()),
            "same_plan_share": float(s["same_plan"].mean()),
            "mean_delta_vnd": float(s["delta_vnd"].astype(float).mean()),
            "mean_delta_fixed_vnd": float(s["delta_fixed_vnd"].mean()),
            "mean_delta_variable_vnd": float(s["delta_variable_vnd"].mean()),
            "mean_delta_variable_vnd_n_ge_30": float(s120["delta_variable_vnd"].mean()),
            "mean_delta_fixed_vnd_n_ge_30": float(s120["delta_fixed_vnd"].mean()),
        }
    ev["mechanism"] = mech
    ev["greedy_plan_reproduction_cost_ok"] = bool(
        dg["greedy_plan_reproduced_cost_ok"].all()
    )
    tie = d2[d2["delta_pct"] == 0]
    ev["ties"] = {
        "count": int(len(tie)),
        "same_mode_vector_share": float(tie["same_mode_vector"].mean()),
        "same_plan_share": float(tie["same_plan"].mean()),
    }
    # exact tie bookkeeping: a tie with different plans is a degenerate alternative
    # optimum (e.g. F_j=0 splits across trips); same_mode_vector shows lot-level
    # decisions agree.
    ev["spearman_improvement_vs"] = {}
    for g in ("B_capacity", "C_fixed_cost", "D_emission", "A_loose"):
        s = d2[(d2["regime"] == g) & (d2["n"] >= 30)]
        ev["spearman_improvement_vs"][g] = {
            "cap_to_demand": spearman(s["delta_pct"], s["cap_to_demand"]),
            "greedy_minus_milp_opened": spearman(
                s["delta_pct"], s["greedy_opened"] - s["milp_opened"]
            ),
            "milp_eps_headroom_pct": spearman(
                s["delta_pct"], s["milp_eps_headroom_pct"]
            ),
            "delta_fixed_vnd": spearman(s["delta_pct"], s["delta_fixed_vnd"]),
        }
    ev["old_f7_validation"] = old_f7()
    ev["environment"] = json.loads((FINAL / "config.frozen.json").read_text())[
        "environment"
    ]

    # --- stability: jackknife/split-half already in cell stats ----------------
    dump(HERE / "eval.json", ev)

    # ============================================================ charts =======
    ch = HERE / "charts"
    ch.mkdir(exist_ok=True)
    ink, grid, note = "#191919", "#dcdcdc", "#666666"

    def style(ax, title=None):
        for side in ("top", "right"):
            ax.spines[side].set_visible(False)
        ax.grid(True, axis="y", color=grid, linewidth=0.6)
        ax.set_axisbelow(True)
        if title:
            ax.set_title(title, fontsize=10, color=ink, loc="left")

    def foot(fig):
        fig.text(
            0.01,
            0.01,
            "Dữ liệu synthetic; không phải kết luận chi phí vận hành thực.",
            fontsize=7,
            color=note,
        )

    # 1 validity
    fig, ax = plt.subplots(figsize=(9, 4.8), dpi=140)
    w = 0.2
    hatch = {"MILP": "", "GREEDY": "//", "ALL_ROAD": "..", "ALL_MULTIMODAL": "xx"}
    for i, meth in enumerate(METHODS):
        vals = [valid[meth][g] / 120 * 100 for g in REGIMES]
        pos = np.arange(4) + (i - 1.5) * w
        bars = ax.bar(
            pos,
            vals,
            w * 0.9,
            color=COL[meth],
            label=meth,
            hatch=hatch[meth],
            edgecolor="white",
            linewidth=1,
        )
        for b, v in zip(bars, vals, strict=True):
            ax.text(
                b.get_x() + b.get_width() / 2,
                v + 1.5,
                f"{v:.0f}",
                ha="center",
                fontsize=7,
                color=ink,
            )
    ax.set_xticks(range(4), REGIMES)
    ax.set_ylabel("Tỉ lệ kế hoạch hợp lệ (%)")
    ax.set_ylim(0, 112)
    style(ax, "Tỉ lệ nghiệm hợp lệ theo phương pháp và regime (120 trường hợp/regime)")
    ax.legend(
        frameon=False,
        ncol=4,
        fontsize=8,
        loc="upper center",
        bbox_to_anchor=(0.5, -0.1),
    )
    foot(fig)
    fig.tight_layout(rect=(0, 0.03, 1, 1))
    fig.savefig(ch / "01_valid_rate.png")
    plt.close(fig)

    # 2 W/T/L
    fig, ax = plt.subplots(figsize=(9, 5.6), dpi=140)
    labels, wins, ties = [], [], []
    for g in REGIMES:
        for n in SIZES:
            c = ev["improvement"]["GREEDY"][f"{g}|{n}"]
            labels.append(f"{g[:1]}-{n}")
            wins.append(c["win"])
            ties.append(c["tie"])
    y = np.arange(len(labels))[::-1]
    ax.barh(y, wins, color="#257de0", label="MILP thắng", edgecolor="white")
    ax.barh(
        y, ties, left=wins, color="#b9b9b9", label="hòa", hatch="//", edgecolor="white"
    )
    for yi, wv, tv in zip(y, wins, ties, strict=True):
        ax.text(31, yi, f"{wv}/{tv}/0", va="center", fontsize=7, color=ink)
    ax.set_yticks(y, labels)
    ax.set_xlim(0, 36)
    ax.set_xlabel("Số seed (30/ô); ký hiệu: regime-n; chữ: thắng/hòa/thua")
    style(ax, "MILP so với GREEDY: thắng / hòa / thua theo ô (thua = 0 ở mọi ô)")
    ax.legend(
        frameon=False,
        fontsize=8,
        ncol=2,
        loc="lower center",
        bbox_to_anchor=(0.5, -0.2),
    )
    foot(fig)
    fig.tight_layout(rect=(0, 0.03, 1, 1))
    fig.savefig(ch / "02_win_tie_loss.png")
    plt.close(fig)

    # 3 improvement distributions
    fig, axes = plt.subplots(1, 4, figsize=(11, 4.6), dpi=140, sharey=True)
    jr = np.random.default_rng(3)
    for ax, n in zip(axes, SIZES, strict=True):
        for k, g in enumerate(REGIMES):
            v = case[(case.regime == g) & (case.n == n)]["GREEDY_improve_pct"].dropna()
            ax.scatter(
                k + jr.uniform(-0.18, 0.18, len(v)),
                v,
                s=14,
                color=RCOL[g],
                marker=RMARK[g],
                alpha=0.75,
                edgecolor="white",
                linewidth=0.4,
            )
            ax.hlines(v.median(), k - 0.3, k + 0.3, color=ink, linewidth=1.6)
        ax.set_xticks(range(4), ["A", "B", "C", "D"])
        ax.set_title(f"n = {n}", fontsize=9, color=ink, loc="left")
        style(ax)
    axes[0].set_ylabel("GREEDY − MILP (% chi phí GREEDY)")
    fig.suptitle(
        "Phân bố chênh chi phí theo seed (chấm = 1 instance, gạch đen = trung vị)",
        fontsize=10,
        x=0.01,
        ha="left",
        color=ink,
    )
    foot(fig)
    fig.tight_layout(rect=(0, 0.03, 1, 0.95))
    fig.savefig(ch / "03_improvement_distribution.png")
    plt.close(fig)

    # 4 runtime scaling
    fig, ax = plt.subplots(figsize=(7.5, 4.8), dpi=140)
    for key, lab, mk, ls in (
        ("median", "trung vị", "o", "-"),
        ("p95", "P95", "s", "--"),
        ("max", "lớn nhất", "^", ":"),
    ):
        ax.plot(
            SIZES,
            [rt[str(n)][key] for n in SIZES],
            color="#257de0",
            marker=mk,
            linestyle=ls,
            linewidth=2,
            markersize=7,
            markeredgecolor="white",
            label=lab,
        )
    ax.axhline(60, color="#ec4647", linewidth=1, linestyle="-.")
    ax.text(10.5, 70, "giới hạn 60 s", fontsize=8, color="#ec4647")
    ax.set_xscale("log")
    ax.set_yscale("log")
    ax.set_xticks(SIZES, [str(n) for n in SIZES])
    ax.minorticks_off()
    ax.set_xlabel("Số lô (n)")
    ax.set_ylabel("Thời gian MILP (s)")
    style(ax, "Runtime MILP theo quy mô (480 trường hợp, thang log-log)")
    ax.legend(frameon=False, fontsize=8, loc="center right")
    foot(fig)
    fig.tight_layout(rect=(0, 0.03, 1, 1))
    fig.savefig(ch / "04_runtime_scaling.png")
    plt.close(fig)

    # 5 mechanism
    fig, axes = plt.subplots(1, 2, figsize=(11, 4.8), dpi=140)
    ax = axes[0]
    x = np.arange(4)
    fx = [mech[g]["mean_delta_fixed_vnd_n_ge_30"] / 1e6 for g in REGIMES]
    vr = [mech[g]["mean_delta_variable_vnd_n_ge_30"] / 1e6 for g in REGIMES]
    ax.bar(x, vr, 0.55, color="#257de0", label="chênh phần biến đổi", edgecolor="white")
    ax.bar(
        x,
        fx,
        0.55,
        bottom=np.where(np.array(fx) >= 0, vr, 0),
        color="#f47230",
        hatch="//",
        label="chênh phí thuê chuyến cố định",
        edgecolor="white",
    )
    ax.set_xticks(x, REGIMES, fontsize=8)
    ax.set_ylabel("GREEDY − MILP (triệu VND/instance, n ≥ 30)")
    style(ax, "Nguồn chênh chi phí (trung bình)")
    ax.legend(frameon=False, fontsize=8, loc="upper left")
    ax = axes[1]
    ind = [
        ("milp_any_full_trip_share", "chuyến đầy (R2 chặt)"),
        ("same_mode_vector_share", "cùng chọn xe/sà lan với GREEDY"),
        ("same_plan_share", "cùng kế hoạch hoàn toàn"),
    ]
    w = 0.26
    for i, (k, lab) in enumerate(ind):
        vals = [mech[g][k] * 100 for g in REGIMES]
        ax.bar(
            x + (i - 1) * w,
            vals,
            w * 0.92,
            label=lab,
            edgecolor="white",
            color=["#257de0", "#f47230", "#00b894"][i],
            hatch=["", "//", ".."][i],
        )
    ax.set_xticks(x, REGIMES, fontsize=8)
    ax.set_ylabel("% instance (n ≥ 30)")
    style(ax, "Chỉ báo ràng buộc chặt / trùng nghiệm")
    ax.legend(
        frameon=False,
        fontsize=7,
        ncol=1,
        loc="upper center",
        bbox_to_anchor=(0.5, -0.12),
    )
    foot(fig)
    fig.tight_layout(rect=(0, 0.03, 1, 1))
    fig.savefig(ch / "05_mechanism.png")
    plt.close(fig)

    # 6 stability: split-half
    fig, ax = plt.subplots(figsize=(5.8, 5.4), dpi=140)
    for g in REGIMES:
        a = [
            ev["improvement"]["GREEDY"][f"{g}|{n}"]["split_half_means"][0]
            for n in SIZES
        ]
        b = [
            ev["improvement"]["GREEDY"][f"{g}|{n}"]["split_half_means"][1]
            for n in SIZES
        ]
        ax.scatter(
            a,
            b,
            s=60,
            color=RCOL[g],
            marker=RMARK[g],
            edgecolor="white",
            label=g,
            linewidth=1,
        )
    top = 6.5
    ax.plot([0, top], [0, top], color="#999999", linewidth=1, linestyle="--")
    ax.set_xlim(0, top)
    ax.set_ylim(0, top)
    ax.set_xlabel("Trung bình nửa 1 (seed lẻ) %")
    ax.set_ylabel("Trung bình nửa 2 (seed chẵn) %")
    style(ax, "Ổn định: hai nửa seed (mỗi chấm = một ô regime×n)")
    ax.legend(frameon=False, fontsize=8, loc="upper left")
    foot(fig)
    fig.tight_layout(rect=(0, 0.03, 1, 1))
    fig.savefig(ch / "06_stability_split_half.png")
    plt.close(fig)

    # tables
    rows = []
    for g in REGIMES:
        for n in SIZES:
            c = ev["improvement"]["GREEDY"][f"{g}|{n}"]
            sub = case[(case.regime == g) & (case.n == n)]
            rows.append(
                {
                    "regime": g,
                    "n": n,
                    "pairs": c["pairs"],
                    "win": c["win"],
                    "tie": c["tie"],
                    "loss": c["loss"],
                    "mean_pct": c["mean_pct"],
                    "ci95_lo": c["ci95_iid"][0],
                    "ci95_hi": c["ci95_iid"][1],
                    "median_pct": c["median_pct"],
                    "p10": c["p10"],
                    "p90": c["p90"],
                    "max_pct": c["max_pct"],
                    "share_ge_1pct": c["share_ge_1pct"],
                    "sign_p_one_sided": c["sign_test_p_one_sided"],
                    "split_half_1": c["split_half_means"][0],
                    "split_half_2": c["split_half_means"][1],
                    "milp_median_s": float(sub.milp_runtime_s.median()),
                    "milp_max_s": float(sub.milp_runtime_s.max()),
                }
            )
    pd.DataFrame(rows).to_csv(
        HERE / "table_greedy_by_cell.csv", index=False, lineterminator="\n"
    )
    print("analysis done")


def manifest() -> None:
    files = sorted(
        p
        for p in HERE.rglob("*")
        if p.is_file()
        and p.name not in ("manifest.json",)
        and "__pycache__" not in p.parts
    )
    dump(
        HERE / "manifest.json",
        {
            "note": "SHA256 of f7-final-evaluation artifacts (excluding this file).",
            "sha256": {p.relative_to(HERE).as_posix(): sha(p) for p in files},
        },
    )


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else ""
    if cmd == "verify":
        sys.exit(0 if verify()["ok"] else 1)
    elif cmd == "diag":
        diag()
    elif cmd == "analyze":
        analyze()
    elif cmd == "manifest":
        manifest()
    else:
        raise SystemExit(__doc__)
