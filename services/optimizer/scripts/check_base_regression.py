"""Write the TV1-08 BASE regression evidence; never touches the locked BASE evidence.

Usage (from services/optimizer):
    python scripts/check_base_regression.py
    (optional: --out evidence/base-control-regression-tv1-08.json)
"""

import argparse
import json
from pathlib import Path

from bargelink_optimizer.base_regression import compare
from bargelink_optimizer.evidence_provenance import provenance

ROOT = Path(__file__).resolve().parents[3]


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", default="evidence/base-control-regression-tv1-08.json")
    args = parser.parse_args()
    comparison = compare(ROOT)
    report = {
        "artifact": "TV1-08 BASE CONTROL regression (separate from locked evidence)",
        "note": (
            "Historical base-control-milp-v1.json is unchanged. Result equivalence and "
            "implementation-hash change are reported separately."
        ),
        **comparison,
        "provenance": provenance(
            ROOT,
            script=Path(__file__),
            solver_version=comparison["solver_version"]["current"],
            base_input_sha256=comparison["input"]["artifact_sha256"],
        ),
    }
    out = Path(args.out)
    out.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8", newline="\n")
    print(
        f"wrote {out}: {report['result']['status']}, "
        f"{report['implementation']['status']} "
        f"{report['implementation']['changed_files']}"
    )


if __name__ == "__main__":
    main()
