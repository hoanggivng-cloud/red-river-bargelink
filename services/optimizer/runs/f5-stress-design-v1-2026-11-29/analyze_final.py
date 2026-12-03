"""Analyse final/results.jsonl. Reads results only; never re-solves.

Written after the frozen run started, but the metrics were fixed in advance in
design.md and the task brief (win/tie/loss, valid-pair improvement, validity rates,
runtime median/P95/max by size, per-regime breakdown).
"""

import csv
import gzip
import json
import sys
from collections import Counter
from fractions import Fraction
from hashlib import sha256
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import stress_lib  # noqa: E402

HERE = Path(__file__).resolve().parent
FINAL = HERE / "final"
F7 = (
    HERE.parents[3]
    / ".cache/worktrees/f5-offline/services/optimizer/benchmarks/f7/f7_summary.csv"
)
SIZES = (10, 30, 60, 120)
REGIMES = ("A_loose", "B_capacity", "C_fixed_cost", "D_emission")
BASELINES = ("ALL_ROAD", "ALL_MULTIMODAL", "GREEDY")
# categorical slots 1-4 from the validated reference palette (light mode)
COLORS = {
    "A_loose": "#257de0",
    "B_capacity": "#f47230",
    "C_fixed_cost": "#00b894",
    "D_emission": "#f2a600",
}
MARKERS = {"A_loose": "o", "B_capacity": "s", "C_fixed_cost": "^", "D_emission": "D"}


def status_class(m: dict) -> str:
    s = m["status"]
    if s == "OPTIMAL":
        return "OPTIMAL"
    if s == "INFEASIBLE":
        return "INFEASIBLE_PROVEN"
    if s == "FEASIBLE":
        return "FEASIBLE_NOT_PROVEN_AT_LIMIT"
    if s == "TIMEOUT":
        return "TIMEOUT_NO_SOLUTION"
    return "SOLVER_ERROR"


def valid(entry: dict) -> bool:
    return entry.get("cost_vnd") is not None and not entry["independent_violations"]


def gap_pct(m: dict):
    bound, cost = m.get("best_bound_scaled"), m.get("cost_vnd")
    if bound is None or cost is None:
        return None
    obj = Fraction(cost) * 10000
    return float((obj - Fraction(bound)) / obj * 100) if obj else 0.0


def pct(values, q):
    return float(np.percentile(values, q)) if values else None


def boot_ci(values, seed=1):
    """95% percentile bootstrap CI of the mean over seeds (analysis-only RNG)."""
    if len(values) < 2:
        return None, None
    rng = np.random.default_rng(seed)
    arr = np.asarray(values)
    means = rng.choice(arr, (5000, len(arr)), replace=True).mean(axis=1)
    return float(np.percentile(means, 2.5)), float(np.percentile(means, 97.5))


def load():
    rows = []
    for line in (FINAL / "results.jsonl").read_text(encoding="utf-8").splitlines():
        if line.strip():
            rows.append(json.loads(line))
    return rows


def lots_without_eligible_trip(case_id: str) -> int:
    """Lots with no R3/R4-eligible trip, recomputed from the stored input."""
    with gzip.open(FINAL / "inputs" / f"{case_id}.json.gz", "rt") as f:
        raw = json.load(f)
    ok = {s for s, _ in stress_lib.eligible_pairs(raw)}
    return sum(1 for s in raw["model"]["shipments"] if s["id"] not in ok)


def failure_class(name, entry, milp_class, milp_valid, stranded):
    """Why a baseline has no valid plan. Never calls an unproven case proven."""
    if milp_class == "INFEASIBLE_PROVEN":
        return "PROVEN_INFEASIBLE"
    if name == "ALL_ROAD":  # one fixed plan: the plan itself breaks a constraint
        v = entry["independent_violations"] or entry["violations"]
        return "FIXED_PLAN_VIOLATES:" + ",".join(v)
    if name == "ALL_MULTIMODAL" and stranded:
        return "PROVEN_IMPOSSIBLE_NO_ELIGIBLE_TRIP"
    if name == "ALL_MULTIMODAL":  # all-barge may be capacity/R7 infeasible too
        return "NO_PLAN_FOUND_INFEASIBILITY_NOT_PROVEN"
    if milp_valid:
        return "HEURISTIC_FAILED_WHILE_VALID_PLAN_EXISTS"
    return "UNKNOWN"


def case_row(r):
    m, b = r["milp"], r["baselines"]
    stranded = lots_without_eligible_trip(r["id"])
    mc = m["cost_vnd"]
    out = {
        "id": r["id"],
        "regime": r["regime"],
        "n": r["n"],
        "seed": r["seed"],
        "lots_without_eligible_trip": stranded,
        "milp_class": status_class(m),
        "milp_valid": valid(m),
        "milp_cost": mc,
        "milp_runtime_s": m["runtime_s"],
        "milp_gap_pct": gap_pct(m),
        "cross_check_failures": ";".join(r["cross_check_failures"]),
    }
    for name in BASELINES:
        e = b[name]
        out[f"{name}_valid"] = valid(e)
        out[f"{name}_cost"] = e["cost_vnd"]
        out[f"{name}_runtime_s"] = e["runtime_s"]
        out[f"{name}_failure"] = (
            ""
            if valid(e)
            else failure_class(name, e, out["milp_class"], out["milp_valid"], stranded)
        )
        if mc is not None and valid(e) and out["milp_valid"]:
            x, y = Fraction(e["cost_vnd"]), Fraction(mc)
            out[f"{name}_vs_milp"] = (
                "milp_win" if y < x else "tie" if y == x else "milp_loss"
            )
            out[f"{name}_improve_pct"] = float((x - y) / x * 100)
        else:
            out[f"{name}_vs_milp"] = "no_valid_pair"
            out[f"{name}_improve_pct"] = None
    return out


def summarize(rows):
    s = {"cases": len(rows)}
    s["milp_status"] = dict(Counter(r["milp_class"] for r in rows))
    s["cross_check_failure_cases"] = sum(1 for r in rows if r["cross_check_failures"])
    for name in BASELINES:
        v = Counter(r[f"{name}_vs_milp"] for r in rows)
        s[name] = {
            "valid": sum(r[f"{name}_valid"] for r in rows),
            "valid_rate": sum(r[f"{name}_valid"] for r in rows) / len(rows),
            "failure_classes": dict(
                Counter(r[f"{name}_failure"] for r in rows if r[f"{name}_failure"])
            ),
            "milp_win": v["milp_win"],
            "tie": v["tie"],
            "milp_loss": v["milp_loss"],
            "no_valid_pair": v["no_valid_pair"],
        }
        imp = [
            r[f"{name}_improve_pct"]
            for r in rows
            if r[f"{name}_improve_pct"] is not None
        ]
        lo, hi = boot_ci(imp)
        s[name].update(
            pairs=len(imp),
            improve_mean_pct=float(np.mean(imp)) if imp else None,
            improve_median_pct=pct(imp, 50),
            improve_p90_pct=pct(imp, 90),
            improve_max_pct=max(imp) if imp else None,
            improve_mean_ci95=[lo, hi],
        )
    rt = [r["milp_runtime_s"] for r in rows]
    s["milp_runtime_s"] = {
        "median": pct(rt, 50),
        "p95": pct(rt, 95),
        "max": max(rt) if rt else None,
    }
    gaps = [r["milp_gap_pct"] for r in rows if r["milp_gap_pct"] is not None]
    s["milp_gap_pct"] = {"max": max(gaps) if gaps else None}
    return s


def charts(rows, cells):
    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    (FINAL / "charts").mkdir(exist_ok=True)
    ink, grid = "#191919", "#dcdcdc"
    for key, ylabel, title, fname, log in (
        (
            "runtime",
            "Thời gian giải MILP (s)",
            "Thời gian MILP theo quy mô",
            "runtime_by_size.png",
            True,
        ),
        (
            "improve",
            "GREEDY − MILP (% chi phí GREEDY)",
            "Chênh chi phí MILP so với GREEDY (cặp cùng hợp lệ)",
            "improvement_by_size.png",
            False,
        ),
    ):
        fig, ax = plt.subplots(figsize=(8, 4.8), dpi=140)
        for reg in REGIMES:
            xs, ys, lo, hi = [], [], [], []
            for n in SIZES:
                sub = [r for r in rows if r["regime"] == reg and r["n"] == n]
                if key == "runtime":
                    v = [r["milp_runtime_s"] for r in sub]
                    y = float(np.median(v))
                    lw, hg = y, pct(v, 95)
                else:
                    v = [
                        r["GREEDY_improve_pct"]
                        for r in sub
                        if r["GREEDY_improve_pct"] is not None
                    ]
                    if not v:
                        continue
                    y = float(np.mean(v))
                    lw, hg = boot_ci(v)
                xs.append(n)
                ys.append(y)
                lo.append(lw)
                hi.append(hg)
            ax.errorbar(
                xs,
                ys,
                yerr=[np.array(ys) - np.array(lo), np.array(hi) - np.array(ys)],
                color=COLORS[reg],
                marker=MARKERS[reg],
                markersize=7,
                linewidth=2,
                capsize=3,
                label=reg,
                markeredgecolor="white",
                markeredgewidth=1.5,
            )
        ax.set_xscale("log")
        ax.set_xticks(SIZES, [str(n) for n in SIZES])
        ax.minorticks_off()
        if log:
            ax.set_yscale("log")
        ax.set_xlabel("Số lô (n)")
        ax.set_ylabel(ylabel)
        ax.set_title(
            title
            + (
                " — trung vị, thanh sai số = P95"
                if key == "runtime"
                else " — trung bình, khoảng tin cậy bootstrap 95%"
            ),
            fontsize=10,
            color=ink,
            loc="left",
        )
        ax.grid(True, color=grid, linewidth=0.6)
        for side in ("top", "right"):
            ax.spines[side].set_visible(False)
        ax.legend(frameon=False, fontsize=8, loc="upper left")
        ax.margins(x=0.12)
        fig.text(
            0.01,
            0.01,
            "Dữ liệu synthetic; 30 seed/ô; không phải kết luận chi phí vận hành thực.",
            fontsize=7,
            color="#666666",
        )
        fig.tight_layout(rect=(0, 0.03, 1, 1))
        fig.savefig(FINAL / "charts" / fname)
        plt.close(fig)


def f7_comparison():
    if not F7.exists():
        return None
    out = {}
    for r in csv.DictReader(F7.open(encoding="utf-8")):
        if r["suite"] != "validation" or r["method"] not in ("F5_MILP", "GREEDY"):
            continue
        out.setdefault(int(r["n_lots"]), {})[r["method"]] = float(r["mean_cost_vnd"])
    return {
        str(n): {
            "milp_mean_cost_vnd": v["F5_MILP"],
            "greedy_mean_cost_vnd": v["GREEDY"],
            "gap_of_means_pct": (v["GREEDY"] - v["F5_MILP"]) / v["GREEDY"] * 100,
        }
        for n, v in sorted(out.items())
        if len(v) == 2
    }


def write_csv(path, rows):
    keys = list(rows[0].keys())
    with path.open("w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=keys, lineterminator="\n")
        w.writeheader()
        w.writerows(rows)


def main():
    frozen = json.loads((FINAL / "config.frozen.json").read_text(encoding="utf-8"))
    raw = load()
    expected = frozen["config"]["cases_expected"]
    rows = [case_row(r) for r in raw]
    ids = [r["id"] for r in rows]
    assert len(ids) == len(set(ids)), "duplicate case ids"
    summary = {
        "frozen_config_sha256": (FINAL / "config.sha256").read_text().split()[0],
        "cases_expected": expected,
        "cases_completed": len(rows),
        "complete": len(rows) == expected,
        "overall": summarize(rows),
        "by_regime": {
            g: summarize([r for r in rows if r["regime"] == g]) for g in REGIMES
        },
        "by_size": {str(n): summarize([r for r in rows if r["n"] == n]) for n in SIZES},
        "by_cell": {
            f"{g}|{n}": summarize([r for r in rows if r["regime"] == g and r["n"] == n])
            for g in REGIMES
            for n in SIZES
        },
        "f7_old_validation_comparison": f7_comparison(),
    }
    (FINAL / "summary.json").write_text(
        json.dumps(summary, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
        newline="\n",
    )
    write_csv(FINAL / "case_table.csv", rows)
    cells = []
    for g in REGIMES:
        for n in SIZES:
            s = summary["by_cell"][f"{g}|{n}"]
            gr = s["GREEDY"]
            cells.append(
                {
                    "regime": g,
                    "n": n,
                    "cases": s["cases"],
                    "milp_optimal": s["milp_status"].get("OPTIMAL", 0),
                    "milp_not_optimal": s["cases"] - s["milp_status"].get("OPTIMAL", 0),
                    "greedy_valid": gr["valid"],
                    "greedy_milp_win": gr["milp_win"],
                    "greedy_tie": gr["tie"],
                    "greedy_milp_loss": gr["milp_loss"],
                    "improve_mean_pct": gr["improve_mean_pct"],
                    "improve_ci95_lo": gr["improve_mean_ci95"][0],
                    "improve_ci95_hi": gr["improve_mean_ci95"][1],
                    "improve_max_pct": gr["improve_max_pct"],
                    "all_road_valid": s["ALL_ROAD"]["valid"],
                    "all_mm_valid": s["ALL_MULTIMODAL"]["valid"],
                    "runtime_median_s": s["milp_runtime_s"]["median"],
                    "runtime_p95_s": s["milp_runtime_s"]["p95"],
                    "runtime_max_s": s["milp_runtime_s"]["max"],
                }
            )
    write_csv(FINAL / "summary_by_cell.csv", cells)
    bad = [r for r in rows if r["milp_class"] != "OPTIMAL" or r["cross_check_failures"]]
    if bad:
        write_csv(FINAL / "non_optimal_or_failed.csv", bad)
    charts(rows, cells)
    files = sorted(
        p
        for p in FINAL.rglob("*")
        if p.is_file() and p.name != "manifest.json" and p.name != "run.log"
    )
    manifest = {
        "note": "SHA256 of every final/ artifact except run.log and this manifest.",
        "sha256": {
            p.relative_to(FINAL).as_posix(): sha256(p.read_bytes()).hexdigest()
            for p in files
        },
    }
    (FINAL / "manifest.json").write_text(
        json.dumps(manifest, indent=2) + "\n", encoding="utf-8", newline="\n"
    )
    print(
        json.dumps(
            {k: summary[k] for k in ("cases_completed", "complete")}, ensure_ascii=False
        )
    )
    print(json.dumps(summary["overall"]["milp_status"]))


if __name__ == "__main__":
    main()
