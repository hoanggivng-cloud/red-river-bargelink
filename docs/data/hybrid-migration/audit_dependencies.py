"""Read-only BASE dependency inventory. Findings never authorize deletion.

Run with --runtime-root and --hybrid-root pointing at the reviewed checkouts.
Only --output is written. No solver, imports, lock regeneration or Git mutation.
"""

import argparse
import csv
import hashlib
import io
import json
from pathlib import Path
import re
import subprocess


PATTERN = re.compile(
    r"\bBASE\b|base[-_]control|TV1_BASE_CONTROL|USER_TV1_TV2_BASE|"
    r"fc3e23a7981204816446db86a5fdba9edbfab9cc157a3c24616e2ccaa5a8f15a|"
    r"090ff43bc98f7feb8903035f46f37ed62e48d37d41c53414bb1350c25721c036|"
    r"151[,_]?915[,_]?200|152[,_]?556[,_]?800|152[,_]?236[,_]?000",
    re.IGNORECASE,
)
PACKAGE = "data/research/hybrid-scenarios-v1-2026-12-11"


def git(root, *args):
    return subprocess.check_output(
        ["git", "-C", str(root), *args], encoding="utf-8"
    ).strip()


def categories(path):
    groups = []
    if path.startswith(("apps/backend/", "services/optimizer/")):
        groups.append("E")
    if any(s in path.lower() for s in ("test", ".spec.", "fixture")):
        groups.append("C")
    if any(s in path.lower() for s in ("manifest", "source_lock", "source-lock", "contract")):
        groups.append("D")
    if path.startswith("data/"):
        groups.append("F")
    if path.startswith(("apps/", "services/optimizer/src/")) and "C" not in groups:
        groups.append("B")
    # No evidence of obsolescence is inferred from a filename or a regex match.
    return groups or ["RETAIN_DOCUMENTATION_OR_UNCLASSIFIED"]


def inventory(root):
    findings = []
    for path in git(root, "ls-files").splitlines():
        target = root / path
        if not target.is_file():
            continue
        body = target.read_bytes()
        if b"\0" in body:
            continue
        try:
            lines = body.decode("utf-8-sig").splitlines()
        except UnicodeDecodeError:
            continue
        matches = [
            {"line": number, "tokens": sorted(set(PATTERN.findall(line)))}
            for number, line in enumerate(lines, 1)
            if PATTERN.search(line)
        ]
        if matches:
            findings.append({
                "path": path,
                "categories": categories(path),
                "sha256": hashlib.sha256(body).hexdigest(),
                "matches": matches,
                "delete_candidate": False,
            })
    return {
        "head": git(root, "rev-parse", "HEAD"),
        "branch": git(root, "branch", "--show-current"),
        "status": git(root, "status", "--short"),
        "files": findings,
    }


def verify_hybrid(root):
    package = root / PACKAGE
    manifest = json.loads((package / "manifest.json").read_text(encoding="utf-8"))
    problems = []
    for path, expected in manifest["inputs"].items():
        target = root / path
        if not target.is_file() or hashlib.sha256(target.read_bytes()).hexdigest() != expected:
            problems.append(path)
    for name, key in (("hybrid_config.json", "config_sha256"), ("build_hybrid.py", "builder_sha256")):
        if hashlib.sha256((package / name).read_bytes()).hexdigest() != manifest[key]:
            problems.append(name)
    parameters = list(csv.DictReader(io.StringIO((package / "parameters.csv").read_text(encoding="utf-8-sig"))))
    return {
        "package": PACKAGE,
        "manifest_sha256": hashlib.sha256((package / "manifest.json").read_bytes()).hexdigest(),
        "scenario_count": manifest["scenario_count"],
        "input_hash_problems": problems,
        "base_protected_inputs": {p: h for p, h in manifest["inputs"].items() if "base-control" in p},
        "missing_parameters": [r for r in parameters if r["label"] == "MISSING"],
        "note": "Input integrity only; output reproducibility is checked separately by build_hybrid.py --check.",
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--runtime-root", required=True, type=Path)
    parser.add_argument("--hybrid-root", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    args = parser.parse_args()
    result = {
        "verdict": "HYBRID_MIGRATION_BLOCKED",
        "scope": "Tracked UTF-8 files in the two explicit checkouts; regex hits are an inventory, not proof of a call edge. BASE seasonal levels may also match. No file is authorized for deletion.",
        "runtime": inventory(args.runtime_root.resolve()),
        "hybrid": inventory(args.hybrid_root.resolve()),
        "hybrid_integrity": verify_hybrid(args.hybrid_root.resolve()),
        "deleted_files": [],
        "dependency_changes": [],
    }
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")
    print(json.dumps({
        "runtime_reference_files": len(result["runtime"]["files"]),
        "hybrid_reference_files": len(result["hybrid"]["files"]),
        "hybrid_input_hash_problems": result["hybrid_integrity"]["input_hash_problems"],
        "missing_parameters": len(result["hybrid_integrity"]["missing_parameters"]),
        "base_protected_inputs": len(result["hybrid_integrity"]["base_protected_inputs"]),
        "delete_candidates": 0,
    }))


if __name__ == "__main__":
    main()
