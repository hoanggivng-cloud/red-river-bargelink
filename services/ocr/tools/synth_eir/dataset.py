"""Write samples, ground truth, manifest and registry to a directory."""

from __future__ import annotations

import csv
import hashlib
import json
import platform
from importlib import metadata
from pathlib import Path

from tools.synth_eir.generator import Sample, generate_batch

MANIFEST_COLUMNS = [
    "sample_id",
    "file_name",
    "sha256",
    "source_kind",
    "issuer_code",
    "data_status",
    "anonymized",
    "generator_seed",
    "owner",
    "note",
    "pair_group",
    "defect",
    "expected_can_confirm",
    "ground_truth_file",
]
REGISTRY_COLUMNS = MANIFEST_COLUMNS[:10]


def sha256_hex(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _write_csv(path: Path, columns: list[str], rows: list[dict[str, object]]) -> None:
    with path.open("w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(
            f, fieldnames=columns, extrasaction="ignore", lineterminator="\n"
        )
        writer.writeheader()
        writer.writerows(rows)


def write_dataset(
    out: Path,
    samples: list[Sample],
    *,
    write_samples: bool = True,
    write_registry: bool = False,
) -> list[dict[str, object]]:
    """Write ground truth + manifest (+ sample files). Returns manifest rows."""
    (out / "ground_truth").mkdir(parents=True, exist_ok=True)
    if write_samples:
        (out / "samples").mkdir(parents=True, exist_ok=True)
    rows: list[dict[str, object]] = []
    for s in samples:
        file_name = f"{s.sample_id}.{s.ext}"
        if write_samples:
            (out / "samples" / file_name).write_bytes(s.content)
        gt_name = f"{s.sample_id}.json"
        (out / "ground_truth" / gt_name).write_text(
            json.dumps(s.ground_truth, ensure_ascii=False, indent=2, sort_keys=True)
            + "\n",
            encoding="utf-8",
        )
        rows.append(
            {
                "sample_id": s.sample_id,
                "file_name": f"samples/{file_name}",
                "sha256": sha256_hex(s.content),
                "source_kind": s.source_kind,
                "issuer_code": s.ground_truth["issuer_code"],
                "data_status": "SYNTHETIC",
                "anonymized": "true",
                "generator_seed": s.ground_truth["generator_seed"],
                "owner": "TV3",
                "note": "synthetic; layout designed by the team, not a real EIR",
                "pair_group": s.ground_truth["pair_group"] or "",
                "defect": s.ground_truth["defect"],
                "expected_can_confirm": str(
                    s.ground_truth["expected_can_confirm"]
                ).lower(),
                "ground_truth_file": f"ground_truth/{gt_name}",
            }
        )
    _write_csv(out / "manifest.csv", MANIFEST_COLUMNS, rows)
    if write_registry:
        _write_csv(out / "sample_registry.csv", REGISTRY_COLUMNS, rows)
    env = {
        "note": "sha256 of sample files is reproducible only with these versions",
        "python": platform.python_version(),
        **{p: metadata.version(p) for p in ("fpdf2", "pillow", "pdfplumber")},
    }
    (out / "generator_env.json").write_text(
        json.dumps(env, indent=2) + "\n", encoding="utf-8"
    )
    return rows


def build(
    out: Path, seed: int, count: int, **kwargs: object
) -> list[dict[str, object]]:
    samples = generate_batch(seed, count)
    return write_dataset(out, samples, **kwargs)  # type: ignore[arg-type]
