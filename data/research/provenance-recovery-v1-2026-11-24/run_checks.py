"""Run original and recovered-mirror checks without touching protected sources."""

import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
OUT = Path(__file__).resolve().parent


def main():
    group = sys.argv[1]
    target = (
        ROOT
        if group == "original"
        else ROOT / ".cache/provenance-recovery-v1-2026-11-24"
    )
    cases = {
        "regression": ["-m", "unittest", "discover", "-s", "data/tests", "-v"],
        "collection": [
            "-m",
            "unittest",
            "discover",
            "-s",
            "data/collection",
            "-p",
            "test_*.py",
            "-v",
        ],
    }
    cases.update(
        {
            name: ["data/" + name + ".py", "--check"]
            for name in (
                "handling_price",
                "road_price",
                "barge_price",
                "cost_model",
                "schedule_time",
                "capacity",
            )
        }
    )
    records = []
    for name, args in cases.items():
        result = subprocess.run(
            [sys.executable, *args],
            cwd=target,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            check=False,
        )
        (OUT / (group + "-" + name + ".log")).write_bytes(result.stdout)
        lines = result.stdout.decode("utf-8", errors="replace").splitlines()
        records.append(
            {
                "group": group,
                "check": name,
                "exit_code": result.returncode,
                "tail": lines[-4:],
            }
        )
        print(group, name, result.returncode, lines[-1:] if lines else "", flush=True)
    (OUT / (group + "-checks.json")).write_bytes(
        (json.dumps(records, indent=2) + "\n").encode()
    )


if __name__ == "__main__":
    main()
