"""Rebuild missing TV2 views offline without replacing existing baseline files.

The original stages run inside a disposable workspace. All source digests and
all generated outputs are validated before any missing file is published.
Existing files must match generated values; they are never overwritten.
"""

import argparse
import csv
import hashlib
import json
import shutil
import subprocess
import sys
from contextlib import contextmanager
from pathlib import Path
from uuid import uuid4

ROOT = Path(__file__).resolve().parents[1]
OUTPUTS = (
    "data/processed/locations.csv",
    "data/source_registry.csv",
    "data/param_catalog.csv",
    "data/data_gaps.csv",
    "data/processed/icd_terminal_validation_queue.csv",
    "data/processed/osm_lookup_queue.csv",
    "data/processed/locations_normalization_manifest.json",
    "data/data_quality_report.md",
    "data/processed/nodes.csv",
    "data/processed/nodes_pending.csv",
    "data/processed/nodes_candidates.csv",
    "data/processed/logistics_node_details.csv",
    "data/processed/terminal_barge_validation.csv",
    "data/processed/osm_coordinate_candidates.csv",
    "data/geospatial_data_quality_report.md",
    "data/processed/waterway_research.csv",
    "data/waterway_evidence_gaps.md",
)


def digest(path):
    h = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def inside(root, relative):
    path = (root / relative).resolve()
    if not path.is_relative_to(root.resolve()):
        raise ValueError(f"Path escapes workspace: {relative}")
    return path


def verify_sources(root):
    """Keep acquisition digests authoritative; never normalize bytes to pass."""
    manifest_path = root / "data/geospatial/fetch_manifest.json"
    if not manifest_path.is_file():
        raise ValueError(f"Missing acquisition manifest: {manifest_path}")
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    failures = []
    for record in manifest["requests"]:
        path = inside(root, record["evidence_file"])
        if not path.is_file():
            failures.append(f"Missing evidence: {record['evidence_file']}")
        elif digest(path) != record["sha256"]:
            failures.append(f"Evidence hash mismatch: {record['evidence_file']}")
    required = (
        "data/raw/kcn_bac_ninh_cu.csv",
        "data/collection/manual_coordinates.csv",
        "data/collection/manual_logistics_nodes.csv",
        "data/road_routing/calculate_routes.py",
        "data/processed/routes.csv",
        "data/source_registry.csv",
        "data/param_catalog.csv",
        "data/data_gaps.csv",
    )
    failures.extend(
        f"Missing prerequisite: {p}" for p in required if not (root / p).is_file()
    )
    if failures:
        raise ValueError(
            "\n".join(failures)
            + "\nRestore the original files; do not change expected hashes."
        )


def csv_value(path):
    with path.open(encoding="utf-8-sig", newline="") as stream:
        reader = csv.DictReader(stream)
        columns = reader.fieldnames or []
        rows = list(reader)
    if not columns or len(columns) != len(set(columns)):
        raise ValueError(f"Missing/duplicate CSV columns: {path}")
    if any(None in row or None in row.values() for row in rows):
        raise ValueError(f"Malformed CSV: {path}")
    return columns, rows


def equivalent(a, b):
    # Preserve existing serialization bytes; compare schema AND ordered records.
    if a.suffix == ".csv":
        return csv_value(a) == csv_value(b)
    if a.suffix == ".json":
        return json.loads(a.read_text(encoding="utf-8")) == json.loads(
            b.read_text(encoding="utf-8")
        )
    return a.read_text(encoding="utf-8") == b.read_text(encoding="utf-8")


def run_stage(stage, *args):
    result = subprocess.run(
        [sys.executable, *args],
        cwd=stage,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
    )
    if result.returncode:
        raise ValueError(
            f"Stage failed: {' '.join(args)}\n{result.stdout}{result.stderr}"
        )


def rebuild(stage):
    run_stage(stage, "data/normalize_locations.py")
    run_stage(stage, "data/geospatial/build_nodes.py")
    # Only this source-backed research view is regenerated, never road routing.
    run_stage(
        stage,
        "-c",
        "import sys; sys.path.insert(0, 'data/road_routing'); "
        "from calculate_routes import waterway_audit; waterway_audit()",
    )
    run_stage(stage, "data/normalize_locations.py", "--check")
    run_stage(stage, "data/geospatial/build_nodes.py", "--check")
    run_stage(stage, "data/road_routing/calculate_routes.py", "--check")


def copy_inputs(root, stage):
    # Deliberately exclude graphs and routing experiments: neither is rebuilt.
    for directory in (
        "data/collection",
        "data/raw",
        "data/geospatial",
        "data/processed",
    ):
        shutil.copytree(
            root / directory,
            stage / directory,
            ignore=shutil.ignore_patterns("__pycache__"),
        )
    for relative in (
        "AGENTS.md",
        "data/README.md",
        "data/normalize_locations.py",
        "data/road_routing/calculate_routes.py",
        "data/source_registry.csv",
        "data/param_catalog.csv",
        "data/data_gaps.csv",
    ):
        source = root / relative
        if source.is_file():
            target = stage / relative
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(source, target)
    for source in (root / "data/road_routing/evidence").glob("ROAD_*.json"):
        target = stage / source.relative_to(root)
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(source, target)


def publish(root, stage, repair):
    """Validate every comparison before creating any missing output."""
    missing = []
    for relative in OUTPUTS:
        target, generated = root / relative, stage / relative
        if not generated.is_file():
            raise ValueError(f"Stage did not generate expected output: {relative}")
        if not target.exists():
            missing.append(relative)
        elif not equivalent(target, generated):
            raise ValueError(
                f"Existing output differs: {relative}; preserved, review separately"
            )
    if missing and not repair:
        raise ValueError(
            "Missing generated outputs:\n"
            + "\n".join(missing)
            + "\nRun data/pipeline.py --rebuild-missing after reviewing the inputs."
        )
    for relative in missing:
        target = root / relative
        target.parent.mkdir(parents=True, exist_ok=True)
        # Exclusive create also protects a file created after the comparison.
        with target.open("xb") as stream:
            stream.write((stage / relative).read_bytes())
    return missing


@contextmanager
def workspace(root):
    # Path.mkdir inherits the workspace ACL on Windows. Python 3.13's
    # mkdtemp(mode=0o700) can exclude the restricted execution token.
    cache = (root / ".cache").resolve()
    cache.mkdir(exist_ok=True)
    stage = cache / ("tv2-pipeline-" + uuid4().hex)
    stage.mkdir()
    try:
        yield stage
    finally:
        if stage.resolve().parent != cache or not stage.name.startswith(
            "tv2-pipeline-"
        ):
            raise ValueError("Refusing cleanup outside pipeline workspace")
        shutil.rmtree(stage)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument(
        "--check", action="store_true", help="validate without publishing (default)"
    )
    mode.add_argument(
        "--rebuild-missing", action="store_true", help="create missing views only"
    )
    args = parser.parse_args()
    try:
        verify_sources(ROOT)
        with workspace(ROOT) as stage:
            copy_inputs(ROOT, stage)
            rebuild(stage)
            missing = publish(ROOT, stage, args.rebuild_missing)
        print(
            f"PASS: {len(OUTPUTS)} reproducible outputs; created {len(missing)} missing files."
        )
        print("Existing CSVs and road routing baseline were preserved.")
    except (ValueError, OSError) as error:
        print(f"ERROR: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
