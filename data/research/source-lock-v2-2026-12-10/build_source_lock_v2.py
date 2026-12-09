"""Build or check source_lock_v2.json (TV2-DATA-13L). Standard library only; reads, never edits, the inputs below.

Inputs (all in Git except the external artefacts, which are only described):
  pipeline-guard-v1-2026-12-06/protected_data_v2.json   reviewed data lock v2 (397 data/ entries, 5 declared supersedes)
  HISTORICAL_LOCKS                                       the seven 2026-11-22/23 protected_inputs.json snapshots (kept as is)
  road-access .../historical_hash_drift.json, provenance-recovery recovery inventories
                                                         recorded explanations of historical -> current byte changes
  supersedes.csv                                         changes declared by THIS lock version, each with old and new hash
  external_artifacts.json                                external artefacts (relative path, sha256, size, source, version)

Rules: every data/ entry of v2 becomes REPO_MANAGED (Git) or EXTERNAL_REQUIRED (not in Git). The lock differs from v2
only at rows of supersedes.csv whose old hash equals v2 and whose new hash equals the file now. Every historical
snapshot hash that differs from the lock hash must be explained by a recorded transition; otherwise the build FAILS.
Non-data/ snapshot entries are classified (application source / historical-only / secret) and are never read.

Usage: python build_source_lock_v2.py          -> write source_lock_v2.json and SHA256SUMS.external
       python build_source_lock_v2.py --check  -> exit 1 unless both files are byte-identical to a rebuild
"""
from __future__ import annotations

import argparse
import csv
import hashlib
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = next(p for p in HERE.parents if (p / "data/source_lock.py").is_file())
REL = HERE.relative_to(ROOT).as_posix()
V2 = "data/research/pipeline-guard-v1-2026-12-06/protected_data_v2.json"
HISTORICAL_LOCKS = [
    "data/research/barge-price-v1-2026-11-23/protected_inputs.json",
    "data/research/capacity-v1-2026-11-23/protected_inputs.json",
    "data/research/cost-model-v1-2026-11-23/protected_inputs.json",
    "data/research/identity-routing-v1-2026-11-22/protected_inputs.json",
    "data/research/road-access-v1-2026-11-23/protected_inputs.json",
    "data/research/road-price-v1-2026-11-23/protected_inputs.json",
    "data/research/schedule-time-v1-2026-11-23/protected_inputs.json",
]
DRIFT_RECORDS = [
    "data/research/road-access-v1-2026-11-23/historical_hash_drift.json",
    "data/research/provenance-recovery-v1-2026-11-24/recovery_inventory.json",
    "data/research/provenance-recovery-v1-2026-11-24/additional_recovery_inventory.json",
]
OPTIMIZER_ROLE = ("TV1 optimizer source copied from another developer's worktree when the snapshot was taken; "
                  "no data builder reads it; current authority is services/optimizer/src (TV1-owned)")


def sha_file(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def load(rel: str):
    return json.loads((ROOT / rel).read_text(encoding="utf-8-sig"))


def non_data_class(path: str) -> tuple[str, str]:
    name = path.rsplit("/", 1)[-1]
    if name == ".env" or name.startswith(".env.") and not name.endswith(".example"):
        return "SECRET_EXCLUDED", "secret file; never read, hashed or distributed by any data check"
    if path.startswith(".cache/"):
        return "HISTORICAL_ONLY", OPTIMIZER_ROLE if "/services/optimizer/" in path else "path outside any checkout"
    if path.endswith(".tsbuildinfo"):
        return "HISTORICAL_ONLY", "TypeScript incremental build artefact (git-ignored); not a source"
    return "APPLICATION_SOURCE", "application source outside data/; not read by data builders; drift is pipeline-guard layer C"


def build() -> tuple[bytes, bytes]:
    problems: list[str] = []
    v2 = load(V2)
    external = load(f"{REL}/external_artifacts.json")
    required = {a["path"]: a for a in external["artifacts"] if a["required_by_data_builders"]}
    with (HERE / "supersedes.csv").open(encoding="utf-8", newline="") as fh:
        declared = {r["path"]: r for r in csv.DictReader(fh)}

    lock_hash: dict[str, str] = {}
    for path, h in v2["entries"].items():
        lock_hash[path] = h
    for path, row in declared.items():
        if path not in v2["entries"]:
            problems.append(f"supersede {path}: not a protected_data_v2 entry")
            continue
        if row["protected_data_v2_sha256"] != v2["entries"][path]:
            problems.append(f"supersede {path}: old hash does not equal protected_data_v2")
        if not (ROOT / path).is_file() or sha_file(ROOT / path) != row["sha256"]:
            problems.append(f"supersede {path}: declared new hash does not equal the file in this checkout")
        if not row["reason"].strip() or not row["change"].strip():
            problems.append(f"supersede {path}: change/reason missing")
        lock_hash[path] = row["sha256"]

    repo_managed = {p: h for p, h in sorted(lock_hash.items()) if p not in required}
    external_required = {}
    for path, art in sorted(required.items()):
        if v2["entries"].get(path) != art["sha256"]:
            problems.append(f"external {path}: sha256 differs from protected_data_v2")
        external_required[path] = {k: art[k] for k in ("sha256", "size_bytes", "role", "source", "version", "reproduction")}
        external_required[path]["external_root_relative_path"] = path

    # Recorded explanations: (path, from_hash) -> (to_hash, cause, record)
    edges: dict[tuple[str, str], tuple[str, str, str]] = {}
    for rec in DRIFT_RECORDS:
        for row in load(rec):
            cause = row.get("resolved_cause") or row.get("classification")
            if cause == "UNEXPLAINED" or "observed_sha256" not in row:
                continue
            edges.setdefault((row["file"], row["historical_sha256"]), (row["observed_sha256"], cause, rec))
    for path, s in v2["supersedes"].items():
        edges[(path, s["old_sha256_lf_normalized"])] = (s["new_sha256_acquired_bytes"],
                                                       "RESTORED_ACQUIRED_BYTES (protected_data_v2 supersede)", V2)
    for path, row in declared.items():
        edges[(path, row["protected_data_v2_sha256"])] = (row["sha256"], f"{row['change']} (source lock v2 supersede)",
                                                         f"{REL}/supersedes.csv")

    def chain(path: str, start: str, target: str):
        steps, cur, seen = [], start, set()
        while cur != target and (path, cur) in edges and cur not in seen:
            seen.add(cur)
            nxt, cause, rec = edges[(path, cur)]
            steps.append({"from": cur, "to": nxt, "cause": cause, "record": rec})
            cur = nxt
        return steps if cur == target else None

    classes = {"APPLICATION_SOURCE": {}, "HISTORICAL_ONLY": {}, "SECRET_EXCLUDED": {}}
    transitions: dict[str, dict] = {}
    hist_locks = {}
    for lock_rel in HISTORICAL_LOCKS:
        snap = load(lock_rel)
        counts: dict[str, int] = {}
        for path, h in snap.items():
            if path in repo_managed or path in external_required:
                cls = "REPO_MANAGED" if path in repo_managed else "EXTERNAL_REQUIRED"
                current = repo_managed.get(path) or external_required[path]["sha256"]
                if h != current:
                    steps = chain(path, h, current)
                    if steps is None:
                        problems.append(f"{lock_rel}: {path} historical {h[:12]} -> lock {current[:12]} unexplained")
                    else:
                        t = transitions.setdefault(path, {"sha256": current, "historical_sha256": [], "steps": []})
                        if h not in t["historical_sha256"]:
                            t["historical_sha256"].append(h)
                        for s in steps:
                            if s not in t["steps"]:
                                t["steps"].append(s)
            elif path.startswith("data/"):
                cls = "UNCLASSIFIED"
                problems.append(f"{lock_rel}: data entry {path} is neither in protected_data_v2 nor external")
            else:
                cls, why = non_data_class(path)
                classes[cls][path] = why
            counts[cls] = counts.get(cls, 0) + 1
        hist_locks[lock_rel] = {"sha256": sha_file(ROOT / lock_rel), "entries": len(snap), "classes": dict(sorted(counts.items()))}
    for t in transitions.values():
        t["historical_sha256"].sort()

    if problems:
        raise SystemExit("SOURCE LOCK v2 BUILD FAIL:\n  " + "\n  ".join(problems))
    lock = {
        "version": "source_lock_v2",
        "task": "TV2-DATA-13L",
        "date_local": "2026-12-10",
        "policy": {
            "historical_snapshots": "kept byte-for-byte; verified against this lock by data/source_lock.py",
            "repo_managed": "data/ file in Git: missing or hash mismatch -> FAIL",
            "external_required": "outside Git: absent -> NOT_VERIFIED, hash mismatch -> FAIL; looked up under the repo root "
                                 "or an external root (--external-root / BARGELINK_EXTERNAL_DATA_ROOT) at the same relative path",
            "application_source": "not a data input; pipeline-guard layer C reports drift",
            "historical_only": "not part of any checkout; never read",
            "secret_excluded": "never read, hashed or distributed",
            "local_only_evidence": "never a protected input; C13 via pipeline-guard-v1-2026-12-06/evidence_check.py",
            "updates": "expected hashes change only through a new reviewed supersedes.csv row; nothing is auto-updated",
        },
        "derived_from": {
            "protected_data_v2": {"path": V2, "sha256": sha_file(ROOT / V2)},
            "supersedes_csv": {"path": f"{REL}/supersedes.csv", "sha256": sha_file(HERE / "supersedes.csv")},
            "external_artifacts": {"path": f"{REL}/external_artifacts.json", "sha256": sha_file(HERE / "external_artifacts.json")},
            "drift_records": {r: sha_file(ROOT / r) for r in DRIFT_RECORDS},
        },
        "repo_managed": repo_managed,
        "external_required": external_required,
        "supersedes": {p: {k: r[k] for k in ("protected_data_v2_sha256", "sha256", "change", "reason")}
                       for p, r in sorted(declared.items())},
        "historical_transitions": dict(sorted(transitions.items())),
        "historical_locks": hist_locks,
        "historical_entry_classes": {k: dict(sorted(v.items())) for k, v in classes.items()},
        "counts": {"repo_managed": len(repo_managed), "external_required": len(external_required),
                   "supersedes": len(declared), "historical_transitions": len(transitions),
                   **{k.lower(): len(v) for k, v in classes.items()}},
    }
    body = (json.dumps(lock, indent=1, ensure_ascii=False, sort_keys=False) + "\n").encode("utf-8")
    sums = "".join(f"{a['sha256']}  {a['path']}\n" for a in external["artifacts"]).encode("utf-8")
    return body, sums


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--check", action="store_true")
    args = ap.parse_args(argv)
    body, sums = build()
    targets = {HERE / "source_lock_v2.json": body, HERE / "SHA256SUMS.external": sums}
    if args.check:
        bad = [p.name for p, b in targets.items() if not p.is_file() or p.read_bytes() != b]
        print("SOURCE LOCK v2 CHECK", "FAIL " + ", ".join(bad) if bad else "PASS")
        return 1 if bad else 0
    for path, b in targets.items():
        path.write_bytes(b)
    print("wrote", ", ".join(p.name for p in targets))
    return 0


if __name__ == "__main__":
    sys.exit(main())
