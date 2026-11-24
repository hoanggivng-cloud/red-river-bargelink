"""Create/check a separate test tree; never restore files into the source root."""

import argparse
import hashlib
import json
import shutil
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
OUT = Path(__file__).resolve().parent
MIRROR = ROOT / ".cache/provenance-recovery-v1-2026-11-24"


def digest(path):
    with path.open("rb") as handle:
        return hashlib.file_digest(handle, "sha256").hexdigest()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    rows = json.loads((OUT / "recovery_inventory.json").read_text()) + json.loads(
        (OUT / "additional_recovery_inventory.json").read_text()
    )
    expected = {row["file"]: row["historical_sha256"] for row in rows}
    if not args.check:
        MIRROR.mkdir(exist_ok=False)
        protected = json.loads(
            (
                ROOT / "data/research/road-access-v1-2026-11-23/protected_inputs.json"
            ).read_text()
        )
        names = set(protected)
        names.update(
            p.relative_to(ROOT).as_posix()
            for p in (ROOT / "data").rglob("*")
            if p.is_file() and "__pycache__" not in p.parts and OUT not in p.parents
        )
        for name in sorted(names):
            source = ROOT / name
            if source.suffix == ".graphml" and source.name != "road.graphml":
                continue
            target = MIRROR / name
            if not target.resolve().is_relative_to(MIRROR.resolve()):
                raise ValueError("Path escapes test mirror")
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(source, target)
        with zipfile.ZipFile(OUT / "recovered_originals.zip") as archive:
            for name in archive.namelist():
                body = archive.read(name)
                if hashlib.sha256(body).hexdigest() != expected[name]:
                    raise ValueError("Unauthenticated archive member")
                target = MIRROR / name
                if not target.resolve().is_relative_to(MIRROR.resolve()):
                    raise ValueError("Unsafe archive path")
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_bytes(body)
    for name, sha in expected.items():
        if digest(MIRROR / name) != sha:
            raise ValueError("Recovered mirror mismatch: " + name)
    print(
        json.dumps(
            {
                "check": args.check,
                "authenticated_mirror_files": len(expected),
                "protected_source_writes": 0,
            }
        )
    )


if __name__ == "__main__":
    main()
