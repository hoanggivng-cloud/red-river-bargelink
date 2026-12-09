"""Source Lock v2 (TV2-DATA-13L): versioned verification of the historical ``protected_inputs.json`` snapshots.

The 2026-11-22/23 research builders froze a repo-wide snapshot (``<package>/protected_inputs.json``) and refused to run
unless every path in it still had the snapshot hash. Those snapshots also pinned paths that can never exist on a clean
checkout (another developer's ``.cache/worktrees/f5-offline``), a secret (``apps/backend/.env``), a build artefact,
application source owned by other teams, and data files whose bytes later changed for documented reasons.

Source Lock v2 keeps every historical snapshot byte-for-byte (traceability) and verifies each of its entries against the
current, reviewed lock ``data/research/source-lock-v2-2026-12-10/source_lock_v2.json``:

  REPO_MANAGED        data/ file tracked in Git          -> must exist and match the v2 hash, else FAIL.
                                                            A historical hash that differs from v2 must be explained by
                                                            a recorded transition (drift record / declared supersede).
  EXTERNAL_REQUIRED   data/ file kept outside Git        -> looked up under the repo root and the external roots;
                                                            wrong hash -> FAIL, absent -> NOT_VERIFIED (never PASS).
  APPLICATION_SOURCE  tracked file outside data/         -> not a data input; reported by pipeline-guard layer C.
  HISTORICAL_ONLY     path that is not part of any checkout (other worktree, build artefact) -> never read.
  SECRET_EXCLUDED     secret file (.env)                 -> never read, never hashed, never distributed.
  anything else                                          -> FAIL (unclassified entry).

Local-only evidence is never a protected input; it stays under the C13 rule of
``data/research/pipeline-guard-v1-2026-12-06/evidence_check.py``.

Expected hashes are never updated here: a changed file fails until a reviewed lock version declares it.
Standard library only.
"""
from __future__ import annotations

import hashlib
import json
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
LOCK_REL = "data/research/source-lock-v2-2026-12-10/source_lock_v2.json"
EXTERNAL_ENV = "BARGELINK_EXTERNAL_DATA_ROOT"
NON_INPUT_CLASSES = ("APPLICATION_SOURCE", "HISTORICAL_ONLY", "SECRET_EXCLUDED")


class SourceLockError(ValueError):
    """Raised when a protected input is missing, changed or unclassified."""


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with Path(path).open("rb") as fh:
        for block in iter(lambda: fh.read(1 << 20), b""):
            h.update(block)
    return h.hexdigest()


def load_json(path: Path):
    return json.loads(Path(path).read_text(encoding="utf-8-sig"))


def external_roots(extra=()) -> list[Path]:
    roots = [Path(p) for p in extra]
    env = os.environ.get(EXTERNAL_ENV, "")
    roots += [Path(p) for p in env.split(os.pathsep) if p]
    return roots


def classify(lock: dict, path: str) -> str:
    if path in lock["repo_managed"]:
        return "REPO_MANAGED"
    if path in lock["external_required"]:
        return "EXTERNAL_REQUIRED"
    for cls in NON_INPUT_CLASSES:
        if path in lock["historical_entry_classes"][cls]:
            return cls
    return "UNCLASSIFIED"


def transition_documented(lock: dict, path: str, historical: str, current: str) -> bool:
    if historical == current:
        return True
    record = lock["historical_transitions"].get(path, {})
    return historical in record.get("historical_sha256", []) and record.get("sha256") == current


def locate_external(path: str, root: Path, extra_roots=()) -> Path | None:
    """First copy of an external artefact under the repo root, then each external root; None when absent."""
    for base in [Path(root), *external_roots(extra_roots)]:
        candidate = base / path
        if candidate.is_file():
            return candidate
    return None


def check_external(path: str, expected: str, root: Path, extra_roots=()) -> tuple[str, str]:
    """-> (status, location). status: PASS | FAIL | NOT_VERIFIED."""
    candidate = locate_external(path, root, extra_roots)
    if candidate is None:
        return "NOT_VERIFIED", "absent under the repo root and every external root"
    got = sha256_file(candidate)
    return ("PASS" if got == expected else "FAIL"), f"{candidate} sha256={got}"


def verify_entries(entries: dict, *, root: Path | None = None, lock: dict | None = None, extra_roots=(),
                   label: str = "protected inputs") -> dict:
    """Verify a mapping path -> historical sha256. Returns a report; never raises."""
    root = Path(root or ROOT)
    lock = lock if lock is not None else load_json(root / LOCK_REL)
    report = {"label": label, "entries": len(entries), "fail": [], "not_verified": [], "counts": {}}
    for path, historical in sorted(entries.items()):
        cls = classify(lock, path)
        report["counts"][cls] = report["counts"].get(cls, 0) + 1
        if cls == "REPO_MANAGED":
            expected = lock["repo_managed"][path]
            if not transition_documented(lock, path, historical, expected):
                report["fail"].append(f"UNDOCUMENTED_CHANGE {path}: historical {historical} -> lock {expected} "
                                      "has no recorded transition")
            target = root / path
            if not target.is_file():
                report["fail"].append(f"MISSING {path}: repo-managed input absent (expected sha256 {expected})")
                continue
            got = sha256_file(target)
            if got != expected:
                report["fail"].append(f"HASH_MISMATCH {path}: expected {expected} (source lock v2), got {got}")
        elif cls == "EXTERNAL_REQUIRED":
            expected = lock["external_required"][path]["sha256"]
            if not transition_documented(lock, path, historical, expected):
                report["fail"].append(f"UNDOCUMENTED_CHANGE {path}: historical {historical} -> lock {expected}")
            status, where = check_external(path, expected, root, extra_roots)
            if status == "FAIL":
                report["fail"].append(f"EXTERNAL_HASH_MISMATCH {path}: expected {expected}, found {where}")
            elif status == "NOT_VERIFIED":
                report["not_verified"].append(f"EXTERNAL_NOT_PROVIDED {path}: {where}")
        elif cls == "UNCLASSIFIED":
            report["fail"].append(f"UNCLASSIFIED {path}: not in source lock v2; classify it in a reviewed lock version")
    report["status"] = "FAIL" if report["fail"] else ("NOT_VERIFIED" if report["not_verified"] else "PASS")
    return report


def verify_historical_lock(lock_file, root=None, extra_roots=(), quiet=False) -> dict:
    """Builder entry point: verify ``<package>/protected_inputs.json`` under Source Lock v2.

    Returns the historical snapshot mapping (callers use len()); raises SourceLockError on FAIL.
    NOT_VERIFIED (external artefact not provided) is reported on stderr and does not raise: the builders that read the
    artefact fail on their own when it is absent, and pipeline-guard reports NOT_VERIFIED instead of PASS.
    """
    root = Path(root or ROOT)
    lock_file = Path(lock_file)
    snapshot = load_json(lock_file)
    lock = load_json(root / LOCK_REL)
    rel = lock_file.resolve().relative_to(root.resolve()).as_posix()
    record = lock["historical_locks"].get(rel)
    if record is None:
        raise SourceLockError(f"SOURCE LOCK v2 FAIL: {rel} is not a registered historical snapshot")
    if sha256_file(lock_file) != record["sha256"]:
        raise SourceLockError(f"SOURCE LOCK v2 FAIL: historical snapshot {rel} changed "
                              f"(expected {record['sha256']}); snapshots are immutable")
    report = verify_entries(snapshot, root=root, lock=lock, extra_roots=extra_roots, label=rel)
    if report["fail"]:
        shown = "\n  ".join(report["fail"][:20])
        more = len(report["fail"]) - 20
        raise SourceLockError(f"SOURCE LOCK v2 FAIL for {rel} ({len(report['fail'])} problem(s)):\n  {shown}"
                              + (f"\n  ... {more} more" if more > 0 else ""))
    if report["not_verified"] and not quiet:
        print(f"SOURCE LOCK v2 NOT_VERIFIED for {rel}: " + "; ".join(report["not_verified"]), file=sys.stderr)
    return snapshot
