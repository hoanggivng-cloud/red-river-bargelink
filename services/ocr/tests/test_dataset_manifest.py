import csv
import hashlib
import json
import re
from pathlib import Path

import pytest

from tools.synth_eir import generate_batch

DATASETS = Path(__file__).resolve().parents[1] / "datasets"
PLATE_LIKE = re.compile(
    r"(?<![A-Za-z0-9])\d{2}[A-Z]{1,2}[- ]?\d{3,5}(?:[.\-]\d{2})?(?![A-Za-z0-9])"
)
SEED = 20261114


def read_rows(name: str) -> list[dict[str, str]]:
    with (DATASETS / name).open(encoding="utf-8", newline="") as f:
        return list(csv.DictReader(f))


@pytest.fixture(scope="module")
def rows():
    return read_rows("manifest.csv")


def test_at_least_100_samples(rows):
    assert len(rows) >= 100


def test_unique_ids_and_hashes(rows):
    assert len({r["sample_id"] for r in rows}) == len(rows)
    assert len({r["sha256"] for r in rows}) == len(rows)
    assert all(re.fullmatch(r"[0-9a-f]{64}", r["sha256"]) for r in rows)


def test_every_row_is_labelled_synthetic_and_anonymised(rows):
    for r in rows:
        assert r["data_status"] == "SYNTHETIC"
        assert r["anonymized"] == "true"
        assert r["owner"] == "TV3"


def test_all_three_source_kinds_present(rows):
    kinds = {r["source_kind"] for r in rows}
    assert kinds == {"pdf_text", "pdf_scan", "image"}


def test_defect_cases_exist_for_blocking_tests(rows):
    defects = {r["defect"] for r in rows}
    assert {"none", "bad_check_digit", "missing_time"} <= defects
    for r in rows:
        assert (r["expected_can_confirm"] == "true") == (r["defect"] == "none")


def test_ground_truth_files_match_manifest(rows):
    for r in rows:
        gt = json.loads((DATASETS / r["ground_truth_file"]).read_text("utf-8"))
        assert gt["sample_id"] == r["sample_id"]
        assert gt["data_status"] == "SYNTHETIC"
        assert gt["source_kind"] == r["source_kind"]
        assert gt["defect"] == r["defect"]
        assert gt["issuer_code"] == r["issuer_code"]


def test_registry_is_consistent_with_manifest(rows):
    registry = read_rows("sample_registry.csv")
    assert [r["sample_id"] for r in registry] == [r["sample_id"] for r in rows]
    assert [r["sha256"] for r in registry] == [r["sha256"] for r in rows]
    assert "defect" not in registry[0]


def test_no_plate_like_strings_in_ground_truth(rows):
    for r in rows:
        text = (DATASETS / r["ground_truth_file"]).read_text("utf-8")
        assert PLATE_LIKE.search(text) is None, r["sample_id"]


def test_vehicle_names_are_clearly_synthetic(rows):
    for r in rows:
        gt = json.loads((DATASETS / r["ground_truth_file"]).read_text("utf-8"))
        assert gt["vehicle_name"].startswith("SYN-")


def test_sample_files_match_hashes_when_present(rows):
    samples = DATASETS / "samples"
    if not samples.exists():
        pytest.skip("datasets/samples not generated; run python -m tools.synth_eir")
    for r in rows:
        data = (DATASETS / r["file_name"]).read_bytes()
        assert hashlib.sha256(data).hexdigest() == r["sha256"], r["sample_id"]


def test_committed_ground_truth_is_reproducible(rows):
    """Regenerating with the recorded seed must give the same ground truth."""
    fresh = generate_batch(SEED, 12)
    for sample in fresh:
        committed = json.loads(
            (DATASETS / "ground_truth" / f"{sample.sample_id}.json").read_text("utf-8")
        )
        assert committed == json.loads(json.dumps(sample.ground_truth))
