"""Run the F7 synthetic benchmark and export CSV/JSON/SVG plus provenance.

Two seed sets run on the frozen generator: calibration (used while tuning) and
validation (first run after freezing). Every comparison is audited; any audit
issue makes the exit code non-zero.

Example (from services/optimizer, with PYTHONPATH=src):
  python scripts/run_f7.py --out-dir benchmarks/f7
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
    run_fixtures,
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
    parser.add_argument("--time-limit-ms", type=int, default=60000)
    parser.add_argument("--out-dir", type=Path, default=SERVICE / "benchmarks" / "f7")
    parser.add_argument("--skip-fixtures", action="store_true")
    args = parser.parse_args(argv)
    limit, sizes = args.time_limit_ms, tuple(args.sizes)
    results = {
        "calibration": run_benchmark(
            sizes, tuple(args.calibration_seeds), time_limit_ms=limit
        ),
        "validation": run_benchmark(
            sizes, tuple(args.validation_seeds), time_limit_ms=limit
        ),
    }
    if not args.skip_fixtures:
        results["fixtures"] = run_fixtures(
            SERVICE / "tests" / "fixtures" / "f5", time_limit_ms=limit
        )
    results = {k: v for k, v in results.items() if v}
    paths = export(results, args.out_dir, time_limit_ms=limit)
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
