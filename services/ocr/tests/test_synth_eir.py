import hashlib
import io
import json
import re

import pdfplumber
import pytest
from PIL import Image

from bargelink_ocr.iso6346 import validate_container_number
from tools.synth_eir import generate_batch, generate_sample
from tools.synth_eir.dataset import write_dataset
from tools.synth_eir.generator import BANNER

PLATE_LIKE = re.compile(r"\b\d{2}[A-Z]{1,2}-?\d{3,5}(\.\d{2})?\b")


def test_same_seed_same_ground_truth_and_bytes():
    a = generate_batch(7, 12)
    b = generate_batch(7, 12)
    assert [s.ground_truth for s in a] == [s.ground_truth for s in b]
    assert [hashlib.sha256(s.content).hexdigest() for s in a] == [
        hashlib.sha256(s.content).hexdigest() for s in b
    ]


def test_different_seed_differs():
    assert generate_batch(1, 4)[0].ground_truth != generate_batch(2, 4)[0].ground_truth


def test_all_three_kinds_and_magic_bytes():
    samples = generate_batch(3, 20)
    kinds = {s.source_kind for s in samples}
    assert kinds == {"pdf_text", "pdf_scan", "image"}
    for s in samples:
        if s.ext == "pdf":
            assert s.content.startswith(b"%PDF")
        elif s.ext == "png":
            assert s.content.startswith(b"\x89PNG")
        else:
            assert s.content.startswith(b"\xff\xd8")


def test_every_record_is_labelled_synthetic():
    for s in generate_batch(5, 30):
        gt = s.ground_truth
        assert gt["data_status"] == "SYNTHETIC"
        assert BANNER in s.lines
        assert gt["vehicle_name"].startswith("SYN-")
        assert "(MAU)" in "\n".join(s.lines)


def test_pdf_text_layer_contains_banner_and_values():
    s = generate_sample(11, 0, source_kind="pdf_text")
    with pdfplumber.open(io.BytesIO(s.content)) as doc:
        text = doc.pages[0].extract_text() or ""
    assert "SYNTHETIC" in text
    assert s.ground_truth["container_number"] in text


def test_pdf_scan_has_no_text_layer_and_image_decodes():
    s = generate_sample(11, 5, source_kind="pdf_scan")
    with pdfplumber.open(io.BytesIO(s.content)) as doc:
        assert not (doc.pages[0].extract_text() or "").strip()
        assert doc.pages[0].images
    img = Image.open(io.BytesIO(generate_sample(11, 8, source_kind="image").content))
    assert img.size[0] > 100


def test_check_digit_valid_unless_defect():
    seen_bad = seen_missing = False
    for s in generate_batch(9, 60, bad_check_rate=0.25, missing_time_rate=0.15):
        gt = s.ground_truth
        valid = validate_container_number(gt["container_number"])
        assert valid == gt["iso6346_valid"]
        assert gt["expected_can_confirm"] == (gt["defect"] == "none")
        if gt["defect"] == "bad_check_digit":
            seen_bad = True
            assert not valid
        if gt["defect"] == "missing_time":
            seen_missing = True
            assert gt["event_time_utc"] is None
    assert seen_bad and seen_missing


def test_pairs_share_container_and_time_order():
    samples = generate_batch(4, 20, bad_check_rate=0, missing_time_rate=0)
    for out, back in zip(samples[0::2], samples[1::2], strict=True):
        assert (
            out.ground_truth["container_number"]
            == back.ground_truth["container_number"]
        )
        assert out.ground_truth["transaction_type"] == "GATE_OUT"
        assert back.ground_truth["transaction_type"] == "GATE_IN"
        assert out.ground_truth["event_time_utc"] < back.ground_truth["event_time_utc"]


def test_no_plate_like_strings_in_text():
    for s in generate_batch(6, 40):
        assert PLATE_LIKE.search("\n".join(s.lines)) is None


def test_write_dataset_manifest(tmp_path):
    samples = generate_batch(2, 6)
    rows = write_dataset(tmp_path, samples, write_registry=True)
    assert len(rows) == 6
    assert (tmp_path / "manifest.csv").exists()
    assert (tmp_path / "sample_registry.csv").exists()
    for row in rows:
        data = (tmp_path / str(row["file_name"])).read_bytes()
        assert hashlib.sha256(data).hexdigest() == row["sha256"]
        gt = json.loads((tmp_path / str(row["ground_truth_file"])).read_text("utf-8"))
        assert gt["data_status"] == "SYNTHETIC"


def test_unknown_defect_rejected():
    with pytest.raises(ValueError):
        generate_sample(1, 0, defect="nope")
