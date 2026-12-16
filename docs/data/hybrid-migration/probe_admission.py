"""Validate all hybrid inputs with current TV1 code without running the solver.

Does not modify inputs, TV1 code or expected results. Output is an audit artifact.
"""

import argparse
from collections import Counter
import json
from pathlib import Path
import sys


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--optimizer-src", required=True, type=Path)
    parser.add_argument("--package", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    args = parser.parse_args()
    sys.path.insert(0, str(args.optimizer_src.resolve()))
    from bargelink_optimizer import f5_input

    records = []
    for directory in sorted((args.package / "scenarios").iterdir()):
        payload = json.loads((directory / "f5_input.json").read_text(encoding="utf-8"))
        pre = json.loads((directory / "tv1_prechecks.json").read_text(encoding="utf-8"))
        row = {"scenario_id": directory.name}
        try:
            f5_input.validate_payload(payload, allow_synthetic=True)
            row["schema"] = "PASS"
        except ValueError as exc:
            row.update(schema="FAIL", classification="INVALID_DATA", detail=str(exc))
            records.append(row)
            continue
        try:
            f5_input.prepare_problem(
                payload,
                pre["external_checks"],
                pre["icd_loading_checks"],
                allow_synthetic=True,
            )
            row["classification"] = "ADMITTED_NOT_SOLVED"
        except ValueError as exc:
            row.update(
                classification=("TV1_ADMISSION_REJECTION" if "conservative gross" in str(exc) else "OTHER_REJECTION"),
                detail=str(exc),
            )
        records.append(row)
    result = {
        "python": sys.version,
        "scope": "Schema and prepare_problem only; no Monte Carlo, solver or HTTP call.",
        "summary": dict(Counter(r["classification"] for r in records)),
        "records": records,
    }
    args.output.write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8", newline="\n")
    print(json.dumps(result["summary"]))


if __name__ == "__main__":
    main()
