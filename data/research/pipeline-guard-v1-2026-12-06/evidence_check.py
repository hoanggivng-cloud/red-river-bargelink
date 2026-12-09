"""Evidence existence/hash check (/check-data C13) with controlled LOCAL_ONLY support. Read-only, stdlib only.

Scope: every CSV under data/ that has an `evidence_file` column. Each referenced file is classified:

  PASS                  file present; hash matches where the row records one
  FAIL_MISSING          file absent and not a valid LOCAL_ONLY declaration          (C13)
  FAIL_HASH             file present but its SHA-256 differs from the recorded value
  LOCAL_ONLY_ABSENT     absent, but declared LOCAL_ONLY with complete, consistent metadata. Accepted, NOT verified here.
  LOCAL_ONLY_VERIFIED   declared LOCAL_ONLY and present on this machine with the recorded SHA-256
  FAIL_LOCAL_ONLY_HASH  declared LOCAL_ONLY, present, SHA-256 differs
  FAIL_LOCAL_ONLY_META  the LOCAL_ONLY declaration itself is incomplete or inconsistent (it then never excuses anything)

LOCAL_ONLY is declared only in a research package's manifest.json -> "local_only_evidence" -> "files", next to an
evidence_register.csv. Two layouts are accepted (DATA-19 and DATA-20A):
  {"reason": "...", "files": {path: {"sha256_recorded", "evidence_ids": [...], "publisher", "rights_evidence"}}}
  {"files": {path: {"sha256", "evidence_id", "source_url", "accessed_at", "reason", ...}}}
Missing per-file fields (URL, accessed date, publisher) are taken from the cited evidence_register.csv rows.
A declaration is valid only if it has: a path inside the package, a 64-hex SHA-256, a reason, publisher, https URL,
UTC/ISO accessed date, at least one evidence id that exists in the register, a register row that references the path
with the SAME recorded hash, and the path is not also listed in manifest inputs_sha256.

Usage: python evidence_check.py [--root DIR] [--json FILE]     exit 0 = no FAIL, 1 = FAIL
"""
from __future__ import annotations

import argparse
import csv
import hashlib
import json
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
SHA_RE = re.compile(r"^[0-9a-f]{64}$")
DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}:\d{2}Z)?$")
# register columns: (file column, hash column) pairs; supporting_files holds "path#sha;path#sha"
REGISTER_PAIRS = (("evidence_file", "evidence_sha256"), ("text_sidecar", "text_sidecar_sha256"))
GENERIC_HASH_COLUMNS = ("evidence_sha256", "sha256")
SKIP_PARTS = {".cache", "__pycache__", ".git"}


def default_root() -> Path:
    return next(p for p in HERE.parents if (p / "data").is_dir() and (p / "AGENTS.md").exists())


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def read_csv(path: Path) -> list[dict]:
    with path.open(encoding="utf-8-sig", newline="") as fh:
        return list(csv.DictReader(fh))


def references(path: Path, rows: list[dict]) -> list[tuple[int, str, str, str]]:
    """(csv line, key, referenced file, recorded sha or '') for every evidence reference of one CSV."""
    out = []
    register = path.name == "evidence_register.csv"
    for line, r in enumerate(rows, start=2):
        key = r.get("evidence_id") or r.get("source_id") or r.get("param_id") or r.get("parameter_id") or str(line)
        if register:
            for fcol, hcol in REGISTER_PAIRS:
                if r.get(fcol):
                    out.append((line, key, r[fcol].strip(), (r.get(hcol) or "").strip()))
            for item in filter(None, (r.get("supporting_files") or "").split(";")):
                p, _, h = item.strip().partition("#")
                out.append((line, key, p, h))
            continue
        files = [f.strip() for f in (r.get("evidence_file") or "").split(";") if f.strip()]
        recorded = ""
        if len(files) == 1:
            recorded = next(((r.get(c) or "").strip() for c in GENERIC_HASH_COLUMNS if SHA_RE.match((r.get(c) or "").strip())), "")
        out.extend((line, key, f, recorded) for f in files)
    return out


def local_only_declarations(pkg: Path, root: Path, register: list[dict]) -> tuple[dict, list[str]]:
    """Valid LOCAL_ONLY declarations of one package {repo path: sha}, and the problems of invalid ones."""
    manifest_path = pkg / "manifest.json"
    if not manifest_path.is_file():
        return {}, []
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    block = manifest.get("local_only_evidence")
    if not block:
        return {}, []
    problems, valid = [], {}
    files = block.get("files") if isinstance(block, dict) else None
    if not isinstance(files, dict) or not files:
        return {}, [f"{manifest_path.relative_to(root).as_posix()}: local_only_evidence has no files"]
    by_id = {r.get("evidence_id"): r for r in register}
    inputs = manifest.get("inputs_sha256") or {}
    prefix = pkg.relative_to(root).as_posix() + "/"
    for path, meta in files.items():
        bad = []
        meta = meta if isinstance(meta, dict) else {}
        digest = str(meta.get("sha256") or meta.get("sha256_recorded") or "")
        ids = meta.get("evidence_ids") or ([meta["evidence_id"]] if meta.get("evidence_id") else [])
        rows = [by_id[i] for i in ids if i in by_id]
        first = rows[0] if rows else {}
        reason = meta.get("reason") or block.get("reason") or ""
        publisher = meta.get("publisher") or first.get("source_name") or first.get("publisher") or ""
        url = meta.get("source_url") or first.get("source_url") or ""
        accessed = meta.get("accessed_at") or first.get("accessed_at") or ""
        if not path.startswith(prefix) or ".." in Path(path).parts:
            bad.append("path outside its package")
        if not SHA_RE.match(digest):
            bad.append("no valid SHA-256")
        if not str(reason).strip():
            bad.append("no local-only reason")
        if not str(publisher).strip():
            bad.append("no publisher")
        if not str(url).startswith("https://"):
            bad.append("no https source URL")
        if not DATE_RE.match(str(accessed)):
            bad.append("no ISO/UTC accessed date")
        if not ids:
            bad.append("no evidence id")
        elif len(rows) != len(ids):
            bad.append(f"evidence id not in register: {sorted(set(ids) - set(by_id))}")
        cited = {(f, h) for r in rows for (_, _, f, h) in references(pkg / "evidence_register.csv", [r])}
        if rows and not any(f == path for f, _ in cited):
            bad.append("no cited register row references this path")
        elif rows and any(f == path and h and h != digest for f, h in cited):
            bad.append("register records a different SHA-256")
        if path in inputs:
            bad.append("also listed in inputs_sha256 (cannot be both distributed and local-only)")
        if bad:
            problems.append(f"{path}: " + "; ".join(bad))
        else:
            valid[path] = digest
    return valid, problems


def run(root: Path) -> dict:
    root = root.resolve()
    results, meta_problems, warnings = [], [], []
    local_only: dict[str, str] = {}
    for register_path in sorted(root.glob("data/**/evidence_register.csv")):
        if SKIP_PARTS & set(register_path.relative_to(root).parts):
            continue
        valid, problems = local_only_declarations(register_path.parent, root, read_csv(register_path))
        local_only.update(valid)
        meta_problems.extend(problems)
    for csv_path in sorted(root.glob("data/**/*.csv")):
        rel = csv_path.relative_to(root).as_posix()
        if SKIP_PARTS & set(csv_path.relative_to(root).parts):
            continue
        try:
            rows = read_csv(csv_path)
        except (UnicodeDecodeError, csv.Error):
            continue
        if not rows or "evidence_file" not in rows[0]:
            continue
        for line, key, ref, recorded in references(csv_path, rows):
            target = root / ref
            if ref in local_only:
                if not target.is_file():
                    status = "LOCAL_ONLY_ABSENT"
                    row = next((r for r in rows if (r.get("evidence_id") or "") == key), {})
                    if row.get("data_status") == "REAL_VERIFIED":
                        warnings.append(f"{rel}:{line} {key}: REAL_VERIFIED relies on LOCAL_ONLY evidence absent here")
                else:
                    status = "LOCAL_ONLY_VERIFIED" if sha256(target) == local_only[ref] else "FAIL_LOCAL_ONLY_HASH"
            elif not target.is_file():
                status = "FAIL_MISSING"
            elif recorded and SHA_RE.match(recorded) and sha256(target) != recorded:
                status = "FAIL_HASH"
            else:
                status = "PASS"
            results.append({"csv": rel, "line": line, "key": key, "file": ref, "status": status})
    counts: dict[str, int] = {}
    for r in results:
        counts[r["status"]] = counts.get(r["status"], 0) + 1
    if meta_problems:
        counts["FAIL_LOCAL_ONLY_META"] = len(meta_problems)
    failed = any(k.startswith("FAIL") for k in counts)
    return {
        "result": "FAIL" if failed else ("PASS_WITH_LOCAL_ONLY_NOT_VERIFIED" if counts.get("LOCAL_ONLY_ABSENT") else "PASS"),
        "counts": dict(sorted(counts.items())),
        "local_only_declared": sorted(local_only),
        "local_only_problems": meta_problems,
        "warnings": warnings,
        "failures": [r for r in results if r["status"].startswith("FAIL")],
        "local_only_absent": [r for r in results if r["status"] == "LOCAL_ONLY_ABSENT"],
    }


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--root", type=Path, default=None, help="repo root to check (default: this checkout)")
    ap.add_argument("--json", type=Path, default=None, help="also write the full result as JSON")
    args = ap.parse_args(argv)
    report = run(args.root or default_root())
    print("EVIDENCE CHECK", report["result"], json.dumps(report["counts"]))
    for p in report["local_only_problems"]:
        print("FAIL_LOCAL_ONLY_META", p)
    for r in report["failures"]:
        print(r["status"], f"{r['csv']}:{r['line']}", r["key"], r["file"])
    for r in report["local_only_absent"]:
        print("LOCAL_ONLY_ABSENT (accepted, not verified here)", f"{r['csv']}:{r['line']}", r["key"], r["file"])
    for w in report["warnings"]:
        print("WARN", w)
    if args.json:
        args.json.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return 1 if report["result"] == "FAIL" else 0


if __name__ == "__main__":
    sys.exit(main())
