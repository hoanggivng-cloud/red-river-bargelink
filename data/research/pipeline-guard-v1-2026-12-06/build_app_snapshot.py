"""Record the CURRENT hashes of application-source files that the historical protected_inputs.json also lists.

Layer C of guard.py: traceable, versioned, NOT a pass/fail gate. Excludes secrets and build artifacts.
Usage: python build_app_snapshot.py [--root REPO_ROOT] [--out FILE]
"""
import argparse, hashlib, json, subprocess
from pathlib import Path

EXCLUDE_SUFFIX = (".env", ".tsbuildinfo")  # secrets / build artifacts never recorded; .cache/ (other worktrees) also excluded
ap = argparse.ArgumentParser()
ap.add_argument("--root", default=None)
ap.add_argument("--out", default=str(Path(__file__).with_name("app_source_snapshot_v1.json")))
a = ap.parse_args()
root = Path(a.root) if a.root else next(p for p in Path(__file__).resolve().parents if (p / "data/research_dataset.py").exists())
hist = json.loads((root / "data/research/road-access-v1-2026-11-23/protected_inputs.json").read_bytes())
entries, skipped = {}, []
for path, old in sorted(hist.items()):
    if path.startswith("data/"):
        continue
    if path.endswith(EXCLUDE_SUFFIX) or path.startswith(".cache/"):
        skipped.append(path)
        continue
    f = root / path
    entries[path] = {"historical_sha256": old, "current_sha256": hashlib.sha256(f.read_bytes()).hexdigest() if f.exists() else None}
head = subprocess.run(["git", "-C", str(root), "rev-parse", "HEAD"], capture_output=True, text=True).stdout.strip()
out = {"version": "app_source_snapshot_v1", "git_head": head, "purpose": "informational drift trace for non-data files; not a gate",
       "skipped_secret_or_build_artifact": skipped, "entries": entries}
Path(a.out).write_bytes((json.dumps(out, indent=2, sort_keys=True) + "\n").encode("utf-8"))
print(len(entries), "entries,", len(skipped), "skipped,", sum(e["historical_sha256"] != e["current_sha256"] for e in entries.values()), "drifted since historical lock")
