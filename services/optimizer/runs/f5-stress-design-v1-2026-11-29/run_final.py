"""Frozen FINAL multi-seed stress benchmark: 30 seeds x 4 regimes x 4 sizes = 480.

  python run_final.py freeze     # write final/config.frozen.json (refuses to overwrite)
  python run_final.py run        # run every case ONCE; resumes only unfinished cases
  python run_final.py analyze    # summaries, charts, manifest (reads results only)

``run`` aborts unless the code hashes and configuration equal the frozen file, so
the generator, seeds, regimes, sizes and solver limit cannot drift after freezing.
Everything is synthetic; no result supports a real operating-cost conclusion.
"""

import argparse
import gzip
import json
import platform
import sys
from datetime import UTC, datetime
from fractions import Fraction
from hashlib import sha256
from pathlib import Path
from time import perf_counter

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[3]
F5_WORKTREE = ROOT / ".cache/worktrees/f5-offline"
SRC = F5_WORKTREE / "services/optimizer/src"
sys.path.insert(0, str(SRC))
sys.path.insert(0, str(HERE))
import run_stress  # noqa: E402
import stress_suite as suite  # noqa: E402

FINAL = HERE / "final"
SIZES = (10, 30, 60, 120)
REGIMES = tuple(suite.REGIMES)
SEEDS = tuple(range(20261201, 20261231))
TIME_LIMIT_MS = 60000
CODE = ("run_stress.py", "run_final.py", "stress_lib.py", "stress_suite.py")


def digest(path: Path) -> str:
    return sha256(path.read_bytes()).hexdigest()


def code_hashes() -> dict[str, str]:
    out = {f"stress/{n}": digest(HERE / n) for n in CODE}
    for p in sorted((SRC / "bargelink_optimizer").glob("*.py")):
        out[f"f5src/{p.name}"] = digest(p)
    return out


def git(*args: str, cwd: Path = ROOT) -> str:
    import subprocess

    return subprocess.run(
        ["git", *args], cwd=cwd, capture_output=True, text=True, check=False
    ).stdout.strip()


def environment() -> dict[str, str]:
    import ortools
    import pydantic
    from ortools.linear_solver import pywraplp

    solver = pywraplp.Solver.CreateSolver("SCIP")
    return {
        "python": sys.version.split()[0],
        "platform": platform.platform(),
        "ortools": ortools.__version__,
        "scip": solver.SolverVersion() if solver else "UNAVAILABLE",
        "pydantic": pydantic.__version__,
    }


def config() -> dict:
    return {
        "name": "F5_STRESS_FINAL_MULTISEED_v1",
        "sizes": list(SIZES),
        "regimes": list(REGIMES),
        "regime_definitions": suite.REGIMES,
        "seeds": list(SEEDS),
        "cases_expected": len(SIZES) * len(REGIMES) * len(SEEDS),
        "time_limit_ms": TIME_LIMIT_MS,
        "execution": "sequential, one process, SCIP 1 thread, F5 solver_seed",
        "case_id": "STRESS_RANDOM_{regime}_N{n}_S{seed}",
        "data_status": "synthetic",
    }


def cases():
    for n in SIZES:
        for regime in REGIMES:
            for seed in SEEDS:
                yield n, regime, seed


def freeze() -> None:
    target = FINAL / "config.frozen.json"
    if target.exists():
        raise SystemExit("already frozen; refusing to overwrite")
    FINAL.mkdir(exist_ok=True)
    body = {
        "config": config(),
        "environment": environment(),
        "code_sha256": code_hashes(),
        "git": {
            "repo_branch": git("branch", "--show-current"),
            "repo_head": git("rev-parse", "HEAD"),
            "repo_status_short": git("status", "--short").splitlines(),
            "f5_worktree_head": git("rev-parse", "HEAD", cwd=F5_WORKTREE),
            "f5_worktree_branch": git("branch", "--show-current", cwd=F5_WORKTREE),
        },
        "frozen_at_utc": datetime.now(UTC).isoformat(),
    }
    text = json.dumps(body, indent=2, ensure_ascii=False) + "\n"
    target.write_text(text, encoding="utf-8", newline="\n")
    cfg_hash = sha256(
        json.dumps(body["config"], sort_keys=True).encode("utf-8")
    ).hexdigest()
    (FINAL / "config.sha256").write_text(
        f"{cfg_hash}  config (sorted-json)\n{digest(target)}  config.frozen.json\n",
        encoding="utf-8",
        newline="\n",
    )
    print("frozen", cfg_hash, "cases", body["config"]["cases_expected"])


def load_frozen() -> dict:
    return json.loads((FINAL / "config.frozen.json").read_text(encoding="utf-8"))


def verify_frozen() -> None:
    frozen = load_frozen()
    problems = []
    if frozen["config"] != json.loads(json.dumps(config())):
        problems.append("configuration differs from frozen")
    if frozen["code_sha256"] != code_hashes():
        problems.append("code hashes differ from frozen")
    if frozen["environment"] != environment():
        problems.append("environment differs from frozen")
    if problems:
        raise SystemExit("ABORT: " + "; ".join(problems))


def run() -> None:
    verify_frozen()
    results = FINAL / "results.jsonl"
    done = set()
    if results.exists():
        done = {
            json.loads(line)["id"]
            for line in results.read_text(encoding="utf-8").splitlines()
            if line.strip()
        }
    (FINAL / "inputs").mkdir(exist_ok=True)
    total = len(list(cases()))
    started = perf_counter()
    for k, (n, regime, seed) in enumerate(cases(), 1):
        cid = f"STRESS_RANDOM_{regime}_N{n}_S{seed}"
        if cid in done:
            continue
        raw = suite.random_instance(n, seed, regime)
        blob = (json.dumps(raw, sort_keys=True) + "\n").encode("utf-8")
        with gzip.GzipFile(FINAL / "inputs" / f"{cid}.json.gz", "wb", mtime=0) as f:
            f.write(blob)
        case = {"id": cid, "family": regime, "param": seed, "raw": raw, "expect": {}}
        r = run_stress.run_case(case, time_limit_ms=TIME_LIMIT_MS, brute=False)
        r.update(n=n, regime=regime, seed=seed, input_sha256=sha256(blob).hexdigest())
        r.pop("expectations", None)
        # always-on cross-check outcome, recomputed here for the record
        r["cross_check_failures"] = [
            x["name"]
            for x in run_stress.evaluate_expectations(case, r)
            if not x["pass"]
        ]
        with results.open("a", encoding="utf-8", newline="\n") as out:
            out.write(json.dumps(r, ensure_ascii=False, default=str) + "\n")
        print(
            f"[{k}/{total}] {cid} {r['milp']['status']} "
            f"{r['milp']['runtime_s']:.2f}s elapsed {perf_counter() - started:.0f}s",
            flush=True,
        )


def gap_pct(m: dict) -> float | None:
    """Relative MIP gap from SCIP bound, scaled objective = cost * 10000."""
    bound, cost = m.get("best_bound_scaled"), m.get("cost_vnd")
    if bound is None or cost is None:
        return None
    obj = Fraction(cost) * 10000
    return float((obj - Fraction(bound)) / obj * 100) if obj else 0.0


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("command", choices=["freeze", "run", "analyze"])
    a = p.parse_args()
    if a.command == "freeze":
        freeze()
    elif a.command == "run":
        run()
    else:
        import analyze_final

        analyze_final.main()


if __name__ == "__main__":
    main()
