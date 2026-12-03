"""Generate and run F5 stress fixtures. Reads F5 code, never modifies it.

  python run_stress.py generate   # write fixtures/ + fixture_index.json
  python run_stress.py check      # fixtures on disk match the suite definition
  python run_stress.py core       # run core fixtures, check expectations
  python run_stress.py random --n 10 --seeds smoke --limit 3
      # ONE size per call; --limit caps seeds (default 3): code smoke only.
The frozen 480-case final benchmark is NOT run from here; use run_final.py.

Each fixture is solved by F5 MILP and the three F7 baselines, then every plan is
re-checked by stress_lib.check_plan (independent of F5's validator). Small
fixtures are also solved exhaustively as an exact reference.
"""

import argparse
import csv
import json
import sys
from fractions import Fraction
from hashlib import sha256
from pathlib import Path
from time import perf_counter

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[3]
SRC = ROOT / ".cache/worktrees/f5-offline/services/optimizer/src"
sys.path.insert(0, str(SRC))
sys.path.insert(0, str(HERE))
from bargelink_optimizer.f5_models import F5Input  # noqa: E402
from bargelink_optimizer.f7_baselines import BASELINES, evaluate_baseline  # noqa: E402
from bargelink_optimizer.milp import solve_plan  # noqa: E402

import stress_lib as lib  # noqa: E402
import stress_suite as suite  # noqa: E402


def dump(path: Path, value) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(
        json.dumps(value, indent=2, ensure_ascii=False, default=str) + "\n",
        encoding="utf-8",
        newline="\n",
    )


def choice_of(plan) -> dict[str, str | None]:
    return {a.shipment_id: a.trip_id for a in plan.assignments}


def run_case(c, time_limit_ms=60000, brute=True):
    raw = c["raw"]
    inp = F5Input.model_validate(raw)
    out = {"id": c["id"], "family": c["family"], "param": c["param"]}
    t0 = perf_counter()
    sol = solve_plan(inp, time_limit_ms=time_limit_ms)
    out["milp"] = {
        "status": str(sol["solve_status"]),
        "runtime_s": perf_counter() - t0,
        "solver": sol["solver"]["version"],
        "solver_elapsed_s": sol["solver"]["elapsed_s"],
        "best_bound_scaled": sol["solver"].get("best_bound_scaled"),
        "cost_vnd": None,
        "independent_violations": None,
    }
    if sol["plan"] is not None:
        from bargelink_optimizer.f5_models import OfflinePlan

        plan = OfflinePlan.model_validate(sol["plan"])
        chk = lib.check_plan(raw, choice_of(plan))
        out["milp"].update(
            cost_vnd=str(chk["cost_vnd"]),
            f5_claimed_cost=sol["plan"]["expected_cost_vnd"],
            independent_violations=chk["violations"],
            kgco2e=chk["kgco2e"],
            opened=chk["opened"],
            road=[a.shipment_id for a in plan.assignments if a.option == "ROAD"],
            trip_of=choice_of(plan),
        )
    out["baselines"] = {}
    for name in BASELINES:
        tb = perf_counter()
        row = evaluate_baseline(inp, name)
        entry = {
            "runtime_s": perf_counter() - tb,
            "feasible": row["feasible"],
            "reason": row["reason"],
            "violations": row["violations"],
            "cost_vnd": None,
            "independent_violations": None,
        }
        if row["plan"] is not None:
            chk = lib.check_plan(raw, choice_of(row["plan"]))
            entry.update(
                cost_vnd=str(chk["cost_vnd"]),
                independent_violations=chk["violations"],
                f5_claimed_cost=str(row["cost"]),
                kgco2e=chk["kgco2e"],
            )
        out["baselines"][name] = entry
    if brute:
        bf = lib.brute_force(raw)
        out["brute_force"] = {k: str(v) for k, v in bf.items()}
    out["expectations"] = evaluate_expectations(c, out)
    return out


def evaluate_expectations(c, out):
    e, res, milp = c["expect"], [], out["milp"]

    def add(name, ok, detail=""):
        res.append({"name": name, "pass": bool(ok), "detail": str(detail)})

    if "milp_status" in e:
        add("milp_status", milp["status"] == e["milp_status"], milp["status"])
    if "milp_cost" in e:
        add(
            "milp_cost",
            milp["cost_vnd"] is not None
            and Fraction(milp["cost_vnd"]) == e["milp_cost"],
            f"got {milp['cost_vnd']} want {e['milp_cost']}",
        )
    if "opened_trips" in e:
        add(
            "opened_trips",
            len(milp.get("opened", [])) == e["opened_trips"],
            milp.get("opened"),
        )
    if "forced_road" in e:
        add("forced_road", all(s in milp.get("road", []) for s in e["forced_road"]))
    if "forced_trip" in e:
        add(
            "forced_trip",
            all(
                milp.get("trip_of", {}).get(k) == v for k, v in e["forced_trip"].items()
            ),
        )
    if "forbidden_pairs" in e:
        used = {(k, v) for k, v in milp.get("trip_of", {}).items() if v}
        add("forbidden_pairs", not (used & {tuple(p) for p in e["forbidden_pairs"]}))
    base = out["baselines"]
    if "greedy_cost" in e:
        g = base["GREEDY"]["cost_vnd"]
        add(
            "greedy_cost",
            g is not None and Fraction(g) == e["greedy_cost"],
            f"got {g} want {e['greedy_cost']}",
        )
    if "greedy_vs_milp" in e and milp["cost_vnd"] and base["GREEDY"]["cost_vnd"]:
        m, g = Fraction(milp["cost_vnd"]), Fraction(base["GREEDY"]["cost_vnd"])
        add(
            "greedy_vs_milp",
            (g == m) if e["greedy_vs_milp"] == "equal" else g > m,
            f"greedy {g} milp {m}",
        )
    if "all_road_cost" in e:
        a = base["ALL_ROAD"]["cost_vnd"]
        add("all_road_cost", a is not None and Fraction(a) == e["all_road_cost"], a)
    if e.get("all_baselines_infeasible"):
        add(
            "all_baselines_infeasible",
            not any(b["feasible"] for b in base.values()),
            {k: v["feasible"] for k, v in base.items()},
        )
    # Always-on cross checks: no method may return a plan the independent checker
    # rejects, and F5's claimed cost must equal the independent recomputation.
    claims = [("MILP", milp)] + [(k, v) for k, v in base.items()]
    for name, v in claims:
        if v.get("independent_violations") is not None:
            add(
                f"{name}_independent_valid",
                not v["independent_violations"],
                v["independent_violations"],
            )
        if v.get("f5_claimed_cost") is not None and v.get("cost_vnd") is not None:
            add(
                f"{name}_cost_matches_independent",
                Fraction(v["f5_claimed_cost"]) == Fraction(v["cost_vnd"]),
            )
    bf = out.get("brute_force")
    if bf and bf["status"] in {"OPTIMAL", "INFEASIBLE"}:
        add(
            "brute_force_status_agrees",
            bf["status"] == milp["status"],
            f"bf {bf['status']} milp {milp['status']}",
        )
        if bf["status"] == "OPTIMAL" and milp["cost_vnd"]:
            add(
                "brute_force_cost_agrees",
                Fraction(bf["cost_vnd"]) == Fraction(milp["cost_vnd"]),
                f"bf {bf['cost_vnd']} milp {milp['cost_vnd']}",
            )
    return res


def family_invariants(results):
    """Monotonic properties across sweep members (cost vs parameter)."""
    inv = []
    by = {}
    for r in results:
        by.setdefault(r["family"], []).append(r)

    def cost(r):
        c = r["milp"]["cost_vnd"]
        return None if c is None else Fraction(c)

    def chain(label, rows, direction):
        vals = [cost(r) for r in rows]
        ok_vals = [v for v in vals if v is not None]
        if direction == "nondecreasing":
            ok = all(a <= b for a, b in zip(ok_vals, ok_vals[1:], strict=False))
        else:
            ok = all(a >= b for a, b in zip(ok_vals, ok_vals[1:], strict=False))
        inv.append({"name": label, "pass": ok, "costs": [str(v) for v in vals]})

    if "epsilon" in by:  # tighter epsilon => cost cannot fall
        rows = sorted(by["epsilon"], key=lambda r: -r["param"])
        chain("cost nondecreasing as epsilon tightens", rows, "nondecreasing")
        feas = [r["milp"]["status"] for r in rows]
        inv.append(
            {
                "name": "infeasible only at the tightest epsilon",
                "pass": feas[:-1] == ["OPTIMAL"] * (len(feas) - 1),
                "status": feas,
            }
        )
    if "beta" in by:  # larger beta => feasible set grows => cost cannot rise
        chain(
            "cost nonincreasing as beta grows",
            sorted(by["beta"], key=lambda r: r["param"]),
            "nonincreasing",
        )
    if "k" in by:
        chain(
            "cost nonincreasing as K grows",
            sorted(by["k"], key=lambda r: r["param"]),
            "nonincreasing",
        )
    if "price_penalty" in by:
        grid = {tuple(r["param"]): r for r in by["price_penalty"]}
        ratios = sorted({a for a, _ in grid})
        pis = sorted({b for _, b in grid})
        for pi in pis:
            chain(
                f"cost nondecreasing in barge price ratio (pi={pi})",
                [grid[a, pi] for a in ratios],
                "nondecreasing",
            )
        for ratio in ratios:
            chain(
                f"cost nondecreasing in penalty (ratio={ratio})",
                [grid[ratio, b] for b in pis],
                "nondecreasing",
            )
    return inv


def command_generate():
    index = []
    for c in suite.core_cases():
        path = HERE / "fixtures" / f"{c['id']}.json"
        dump(path, c["raw"])
        index.append(
            {
                "id": c["id"],
                "family": c["family"],
                "param": c["param"],
                "seed": c["seed"],
                "purpose": c["purpose"],
                "assumptions": c["assumptions"],
                "expect": c["expect"],
                "fixture": path.name,
                "sha256": sha256(path.read_bytes()).hexdigest(),
            }
        )
    dump(HERE / "fixture_index.json", index)
    print(f"{len(index)} fixtures written")


def command_check():
    """Fixtures on disk must equal the suite definition and the recorded hashes."""
    index = {i["id"]: i for i in json.loads((HERE / "fixture_index.json").read_text())}
    bad = []
    for c in suite.core_cases():
        path = HERE / "fixtures" / f"{c['id']}.json"
        F5Input.model_validate(c["raw"])
        if json.loads(path.read_text()) != json.loads(json.dumps(c["raw"])):
            bad.append(c["id"] + ": differs from suite")
        if sha256(path.read_bytes()).hexdigest() != index[c["id"]]["sha256"]:
            bad.append(c["id"] + ": hash")
    print("FAIL " + "; ".join(bad) if bad else f"PASS {len(index)} fixtures")
    return 1 if bad else 0


def command_core():
    results = []
    for c in suite.core_cases():
        results.append(run_case(c))
        bad = [x["name"] for x in results[-1]["expectations"] if not x["pass"]]
        print(c["id"], "PASS" if not bad else f"FAIL {bad}")
    inv = family_invariants(results)
    for i in inv:
        print("invariant", i["name"], "PASS" if i["pass"] else "FAIL")
    failed = [r["id"] for r in results if any(not x["pass"] for x in r["expectations"])]
    failed += [i["name"] for i in inv if not i["pass"]]
    dump(
        HERE / "results" / "core_results.json",
        {"cases": results, "invariants": inv, "failed": failed},
    )
    with (HERE / "results" / "core_summary.csv").open(
        "w", encoding="utf-8", newline=""
    ) as f:
        w = csv.writer(f, lineterminator="\n")
        w.writerow(
            [
                "id",
                "milp_status",
                "milp_cost",
                "greedy_cost",
                "all_road_cost",
                "all_multimodal_cost",
                "expectations_failed",
            ]
        )
        for r in results:
            b = r["baselines"]
            w.writerow(
                [
                    r["id"],
                    r["milp"]["status"],
                    r["milp"]["cost_vnd"],
                    b["GREEDY"]["cost_vnd"],
                    b["ALL_ROAD"]["cost_vnd"],
                    b["ALL_MULTIMODAL"]["cost_vnd"],
                    ";".join(x["name"] for x in r["expectations"] if not x["pass"]),
                ]
            )
    print("FAILED:", failed or "none")
    return 1 if failed else 0


def command_random(n, which, regimes, limit):
    seeds = suite.SEEDS_SMOKE if which == "smoke" else suite.SEEDS_FINAL
    rows = []
    for regime in regimes:
        for seed in seeds[:limit]:
            raw = suite.random_instance(n, seed, regime)
            c = {
                "id": raw["scenario_id"],
                "family": regime,
                "param": seed,
                "raw": raw,
                "expect": {},
            }
            r = run_case(c, brute=False)
            g, m = r["baselines"]["GREEDY"], r["milp"]
            gap = None
            if g["cost_vnd"] and m["cost_vnd"]:
                gap = float(
                    (Fraction(g["cost_vnd"]) - Fraction(m["cost_vnd"]))
                    / Fraction(g["cost_vnd"])
                    * 100
                )
            rows.append(
                {
                    "regime": regime,
                    "n": n,
                    "seed": seed,
                    "milp_status": m["status"],
                    "milp_cost": m["cost_vnd"],
                    "milp_runtime_s": round(m["runtime_s"], 3),
                    "greedy_feasible": g["feasible"],
                    "greedy_cost": g["cost_vnd"],
                    "greedy_gap_pct": gap,
                    "all_road_feasible": r["baselines"]["ALL_ROAD"]["feasible"],
                    "cross_check_failures": [
                        x["name"] for x in r["expectations"] if not x["pass"]
                    ],
                }
            )
            print(regime, n, seed, m["status"], gap)
    dump(HERE / "results" / f"random_{which}_n{n}.json", rows)


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("command", choices=["generate", "check", "core", "random"])
    p.add_argument("--n", type=int, default=10)
    p.add_argument("--seeds", choices=["smoke", "final"], default="smoke")
    p.add_argument("--limit", type=int, default=3)
    p.add_argument("--regimes", nargs="*", default=list(suite.REGIMES))
    a = p.parse_args()
    if a.command == "generate":
        command_generate()
    elif a.command == "check":
        sys.exit(command_check())
    elif a.command == "core":
        sys.exit(command_core())
    else:
        command_random(a.n, a.seeds, a.regimes, a.limit)


if __name__ == "__main__":
    main()
