"""Run the F7 synthetic benchmark on main's F5 core; export CSV/JSON/SVG + provenance.

Two seed sets run on the frozen generator: calibration (used while tuning) and
validation (never used to tune). Every comparison is audited; any audit issue makes
the exit code non-zero. Output is NOT committed by default: write it under an ignored
folder (the default below is ``.cache/f7`` next to this service) and publish
artifacts only on request.

Example (from services/optimizer, package installed with ``pip install -e .``):
  python scripts/run_f7.py --out-dir .cache/f7
  python scripts/run_f7.py --sizes 10 30 --validation-seeds 20270101 --out-dir .cache/f7
"""

import argparse
import sys
from pathlib import Path

SERVICE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(SERVICE / "src"))

from bargelink_optimizer.f7_benchmark import (  # noqa: E402
    CALIBRATION_SEEDS,
    SIZES,
    VALIDATION_SEEDS,
    export,
    flat_rows,
    run_benchmark,
    summarize,
)
from bargelink_optimizer.f7_charts import write_charts  # noqa: E402


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--sizes", type=int, nargs="+", default=list(SIZES))
    parser.add_argument(
        "--calibration-seeds", type=int, nargs="*", default=list(CALIBRATION_SEEDS)
    )
    parser.add_argument(
        "--validation-seeds", type=int, nargs="*", default=list(VALIDATION_SEEDS)
    )
    parser.add_argument(
        "--time-budget-s",
        type=int,
        default=60,
        help="per-solve budget handed to milp.solve_plan (integer, 1..60)",
    )
    parser.add_argument("--out-dir", type=Path, default=SERVICE / ".cache" / "f7")
    args = parser.parse_args(argv)
    budget, sizes = args.time_budget_s, tuple(args.sizes)
    results = {
        "calibration": run_benchmark(
            sizes, tuple(args.calibration_seeds), time_budget_s=budget
        ),
        "validation": run_benchmark(
            sizes, tuple(args.validation_seeds), time_budget_s=budget
        ),
    }
    results = {k: v for k, v in results.items() if v}
    paths = export(results, args.out_dir, time_budget_s=budget)
    written = list(paths.values())
    for suite in ("calibration", "validation"):
        if suite in results:
            summary = summarize(flat_rows(results[suite], suite))
            written += write_charts(summary, args.out_dir / suite, label=suite)
    for path in written:
        print(path)
    issues = [
        i
        for recs in results.values()
        for rec in recs
        for i in rec.get("audit_issues", ["not audited"])
    ]
    for issue in issues:
        print("AUDIT ISSUE:", issue, file=sys.stderr)
    return 1 if issues else 0


if __name__ == "__main__":
    raise SystemExit(main())
