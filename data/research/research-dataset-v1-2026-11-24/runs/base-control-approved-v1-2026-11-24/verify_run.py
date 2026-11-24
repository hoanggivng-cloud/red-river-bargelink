"""Check immutable BASE run or record new-run tests/manifest; no optimizer call."""

import argparse
import importlib.util
import json
import subprocess
import sys
from pathlib import Path

OUT = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("base_export", OUT / "export_base.py")
e = importlib.util.module_from_spec(spec)
spec.loader.exec_module(e)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--record", action="store_true")
    args = parser.parse_args()
    for name, body in e.build().items():
        e.rd.dc.require(
            (OUT / name).read_bytes() == body, "Run is not reproducible: " + name
        )
    if not args.record:
        manifest = json.loads((OUT / "manifest.json").read_bytes())
        for name, expected in manifest["sha256"].items():
            e.rd.dc.require(
                e.rd.dc.sha((e.ROOT / name).read_bytes()) == expected,
                "Run manifest mismatch: " + name,
            )
        print(
            "PASS new-run manifest, historical anchors, provenance, cost/prechecks and reproducibility; no solver"
        )
        return
    tests = []
    logs = []
    for folder in (
        e.rd.CONTRACT / "tests",
        e.rd.OUT / "tests",
        e.tv1.OUT / "tests",
        e.SIGNOFF / "tests",
        OUT / "tests",
    ):
        cmd = [sys.executable, "-m", "unittest", "discover", "-s", str(folder), "-v"]
        proc = subprocess.run(
            cmd,
            cwd=e.ROOT,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            check=False,
        )
        logs.append(
            folder.relative_to(e.ROOT).as_posix().encode() + b"\n" + proc.stdout + b"\n"
        )
        tests.append(
            {
                "suite": folder.relative_to(e.ROOT).as_posix(),
                "exit_code": proc.returncode,
            }
        )
    cli = subprocess.run(
        [
            sys.executable,
            "data/research_dataset.py",
            "--input",
            str(OUT / "tv1_input.approved.json"),
            "--output",
            str(OUT),
            "--check",
        ],
        cwd=e.ROOT,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        check=False,
    )
    logs.append(b"Original TV2 CLI --check\n" + cli.stdout)
    (OUT / "tests.log").write_bytes(b"".join(logs))
    e.rd.dc.require(
        all(r["exit_code"] == 0 for r in tests) and cli.returncode == 0,
        "Tests/CLI failed; manifest not recorded; see tests.log",
    )
    verification = {
        "status": "PASS_RESEARCH_ONLY",
        "test_suites": tests,
        "tv2_cli_check_exit_code": cli.returncode,
        "reproduction": "PASS_BYTE_IDENTICAL",
        "protected_files": e.check_manifests(),
        "prior_packages": "HASHES_UNCHANGED",
        "milp_executed": False,
        "logistics_ready": False,
        "runtime": sys.version,
    }
    (OUT / "verification.json").write_bytes(e.packed(verification))
    files = [
        p
        for p in OUT.rglob("*")
        if p.is_file() and p.name != "manifest.json" and "__pycache__" not in p.parts
    ]
    files += [
        folder / "manifest.json"
        for folder in (e.rd.OUT, e.rd.CONTRACT, e.tv1.OUT, e.SIGNOFF, e.rd.dc.REC)
    ]
    manifest = {
        "version": OUT.name,
        "scenario_id": e.SID,
        "decision_id": e.DECISION_ID,
        "research_approved": True,
        "logistics_ready": False,
        "milp_executed": False,
        "sha256": {
            p.relative_to(e.ROOT).as_posix(): e.rd.dc.sha(p.read_bytes())
            for p in sorted(files)
        },
    }
    (OUT / "manifest.json").write_bytes(e.packed(manifest))
    print(json.dumps(verification))


if __name__ == "__main__":
    main()
