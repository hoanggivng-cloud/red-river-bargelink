"""Restore Git-tracked evidence whose bytes differ from the LOCKED hash, from hash-verified sources only.

Content-addressed and fail-closed: a file is rewritten ONLY when a candidate source has
sha256 == the locked value in protected_data_v2.json. It never edits a manifest, never normalizes
line endings and never guesses bytes. Files that already match are left alone. Files with no
verified source are reported as BLOCKED_EVIDENCE_ORIGINAL_MISSING and left untouched.

Candidate sources (all re-hashed before use):
  1. members of provenance-recovery-v1-2026-11-24/recovered_originals.zip (tracked, hash-locked by guard layer A)
  2. --source-dir DIR: a directory laid out like the repo root (e.g. a preserved acquisition copy)

Usage:
  python restore_evidence.py [--source-dir DIR]                       dry run (default, writes nothing)
  python restore_evidence.py [--source-dir DIR] --apply --backup-dir BACKUP
                                                                       copy current bytes to BACKUP, then restore
Exit code: 0 nothing to do / all restored or restorable; 1 some file has no verified source.
"""
import argparse
import hashlib
import json
import sys
import zipfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = next(p for p in HERE.parents if (p / "data/research_dataset.py").exists())
V2 = HERE / "protected_data_v2.json"
ZIP = ROOT / "data/research/provenance-recovery-v1-2026-11-24/recovered_originals.zip"
# Eligible: acquired web responses (.../evidence/*.html) and the three acquired collection files that git stored LF-normalized.
ELIGIBLE = ("evidence/",)
LF_STORED_ACQUIRED = {
    "data/collection/kcn_bac_ninh_cu_osm_queue.csv",
    "data/collection/kcn_bac_ninh_cu_raw.csv",
    "data/collection/kcn_bac_ninh_cu_report.json",
}
sha = lambda b: hashlib.sha256(b).hexdigest()


def candidates(rel, expected, source_dir, current=None):
    """Yield (label, bytes) for every candidate whose hash equals the locked value."""
    if rel in LF_STORED_ACQUIRED and current is not None:
        # Accepted ONLY if the reconstruction hashes to the locked value.
        crlf = current.replace(b"\r\n", b"\n").replace(b"\n", b"\r\n")
        if sha(crlf) == expected:
            yield "LF->CRLF of tracked bytes (hash-verified)", crlf
    if ZIP.exists():
        with zipfile.ZipFile(ZIP) as zf:
            if rel in zf.namelist():
                data = zf.read(rel)
                if sha(data) == expected:
                    yield "recovered_originals.zip", data
    if source_dir is not None:
        path = source_dir / rel
        if path.is_file():
            data = path.read_bytes()
            if sha(data) == expected:
                yield f"source-dir:{source_dir}", data


def plan(source_dir):
    entries = json.loads(V2.read_bytes())["entries"]
    rows = []
    for rel, expected in sorted(entries.items()):
        is_html = rel.endswith(".html") and any(tag in rel for tag in ELIGIBLE)
        if not is_html and rel not in LF_STORED_ACQUIRED:
            continue
        target = ROOT / rel
        raw = target.read_bytes() if target.exists() else None
        current = sha(raw) if raw is not None else None
        if current == expected:
            continue
        found = next(candidates(rel, expected, source_dir, raw), None)
        rows.append({"path": rel, "current": current, "expected": expected, "source": found[0] if found else None,
                     "bytes": found[1] if found else None})
    return rows


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--source-dir", type=Path, default=None)
    ap.add_argument("--apply", action="store_true")
    ap.add_argument("--backup-dir", type=Path, default=None)
    a = ap.parse_args(argv)
    rows = plan(a.source_dir)
    if not rows:
        print("Nothing to restore: every eligible evidence file already matches its locked hash.")
        return 0
    blocked = [r for r in rows if r["source"] is None]
    for r in rows:
        print(("RESTORABLE " if r["source"] else "BLOCKED_EVIDENCE_ORIGINAL_MISSING ") + r["path"]
              + (f"  <- {r['source']}" if r["source"] else ""))
    if not a.apply:
        print(f"dry run: {len(rows) - len(blocked)} restorable, {len(blocked)} blocked; nothing written")
        return 1 if blocked else 0
    if a.backup_dir is None:
        sys.exit("--apply requires --backup-dir (current bytes must be preserved first)")
    if a.backup_dir.exists() and any(a.backup_dir.iterdir()):
        sys.exit(f"--backup-dir {a.backup_dir} is not empty; refusing to overwrite an existing backup")
    manifest = []
    for r in rows:
        if r["source"] is None:
            continue
        target = ROOT / r["path"]
        if target.exists():
            dst = a.backup_dir / r["path"]
            dst.parent.mkdir(parents=True, exist_ok=True)
            dst.write_bytes(target.read_bytes())
        manifest.append({"path": r["path"], "sha256_before": r["current"], "sha256_after": r["expected"], "source": r["source"]})
    (a.backup_dir).mkdir(parents=True, exist_ok=True)
    (a.backup_dir / "restore_manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    for r in rows:
        if r["source"] is not None:
            (ROOT / r["path"]).write_bytes(r["bytes"])
            assert sha((ROOT / r["path"]).read_bytes()) == r["expected"]
    print(f"restored {len(manifest)} file(s); backup + restore_manifest.json in {a.backup_dir}; blocked={len(blocked)}")
    return 1 if blocked else 0


if __name__ == "__main__":
    sys.exit(main())
