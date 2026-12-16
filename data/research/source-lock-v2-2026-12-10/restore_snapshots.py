"""Restore the original bytes of the historical protected_inputs.json snapshots (TV2-DATA-13L). Standard library only.

The 2026-11-22/23 snapshots were written with CRLF (identity-routing: UTF-8 BOM + final CRLF). Git's ``* text=auto eol=lf``
stored them LF-normalised, so the bytes in a checkout no longer equal the hashes recorded by the later locks and by the
package manifests. provenance-recovery-v1-2026-11-24 recovered every original (``recovered_originals.zip``, status
PASS_EXACT_HASH in its recovery inventories).

Content-addressed and fail-closed: a file is written only when the archive member hashes to the ``historical_sha256``
recorded in the inventory. JSON content is never parsed or re-serialised. Dry-run by default; ``--apply`` needs an empty
``--backup-dir`` and saves the current bytes plus restore_manifest.json first. .gitattributes must mark these paths
``-text`` so Git keeps the bytes.

Usage: python restore_snapshots.py                         -> report only
       python restore_snapshots.py --apply --backup-dir D  -> back up, then restore
"""
from __future__ import annotations

import argparse
import hashlib
import json
import sys
import zipfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = next(p for p in HERE.parents if (p / "data/source_lock.py").is_file())
REC = "data/research/provenance-recovery-v1-2026-11-24"
SNAPSHOTS = [
    "data/research/barge-price-v1-2026-11-23/protected_inputs.json",
    "data/research/capacity-v1-2026-11-23/protected_inputs.json",
    "data/research/cost-model-v1-2026-11-23/protected_inputs.json",
    "data/research/identity-routing-v1-2026-11-22/protected_inputs.json",
    "data/research/road-price-v1-2026-11-23/protected_inputs.json",
    "data/research/schedule-time-v1-2026-11-23/protected_inputs.json",
]


def sha(b: bytes) -> str:
    return hashlib.sha256(b).hexdigest()


def plan(root: Path = ROOT) -> list[dict]:
    inventory = {}
    for name in ("recovery_inventory.json", "additional_recovery_inventory.json"):
        for row in json.loads((root / REC / name).read_text(encoding="utf-8-sig")):
            inventory[row["file"]] = row
    archive = zipfile.ZipFile(root / REC / "recovered_originals.zip")
    members = set(archive.namelist())
    out = []
    for path in SNAPSHOTS:
        row = inventory.get(path)
        current = (root / path).read_bytes()
        item = {"path": path, "current_sha256": sha(current)}
        if row is None or row.get("recovery_status") != "PASS_EXACT_HASH":
            item["status"] = "BLOCKED_NO_RECORDED_ORIGINAL"
        elif path not in members:
            item["status"] = "BLOCKED_ORIGINAL_NOT_IN_ARCHIVE"
        else:
            original = archive.read(path)
            item["historical_sha256"] = row["historical_sha256"]
            if sha(original) != row["historical_sha256"]:
                item["status"] = "BLOCKED_ARCHIVE_HASH_MISMATCH"
            elif sha(current) == row["historical_sha256"]:
                item["status"] = "ALREADY_ORIGINAL"
            elif current.replace(b"\r\n", b"\n").lstrip(b"\xef\xbb\xbf") != original.replace(b"\r\n", b"\n").lstrip(b"\xef\xbb\xbf"):
                item["status"] = "BLOCKED_CONTENT_DIFFERS"  # only EOL/BOM may differ
            else:
                item["status"] = "RESTORABLE"
                item["bytes"] = original
        out.append(item)
    return out


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--apply", action="store_true")
    ap.add_argument("--backup-dir", type=Path)
    args = ap.parse_args(argv)
    items = plan()
    for it in items:
        print(it["status"], it["path"], it.get("historical_sha256", ""))
    blocked = [it for it in items if it["status"].startswith("BLOCKED")]
    if not args.apply:
        return 1 if blocked else 0
    if blocked:
        print("not applied: blocked items present", file=sys.stderr)
        return 1
    if args.backup_dir is None or (args.backup_dir.exists() and any(args.backup_dir.iterdir())):
        print("--apply needs an empty --backup-dir", file=sys.stderr)
        return 2
    args.backup_dir.mkdir(parents=True, exist_ok=True)
    manifest = []
    for it in items:
        if it["status"] != "RESTORABLE":
            continue
        target = ROOT / it["path"]
        backup = args.backup_dir / it["path"]
        backup.parent.mkdir(parents=True, exist_ok=True)
        backup.write_bytes(target.read_bytes())
        manifest.append({"path": it["path"], "before_sha256": it["current_sha256"], "after_sha256": it["historical_sha256"]})
    (args.backup_dir / "restore_manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    for it in items:
        if it["status"] == "RESTORABLE":
            (ROOT / it["path"]).write_bytes(it["bytes"])
            assert sha((ROOT / it["path"]).read_bytes()) == it["historical_sha256"]
    print(f"restored {len(manifest)} file(s); backup in {args.backup_dir}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
