"""Second recognition pass: new reading only when it is unambiguous."""

import io

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from bargelink_ocr.app import app
from bargelink_ocr.engine import PageOcr, Row, set_engine

BAD = "CSQU3054384"  # wrong check digit
GOOD = "CSQU3054383"


class Engine:
    name, version = "fake", "0"

    def __init__(self, first: str, readings: list[str]):
        self.first, self.readings, self.rereads = first, readings, 0

    def read_page(self, image, hints=None):
        text = f"So container / Container No: {self.first}"
        row = Row(text, 0.9, (0, 0, 50, 10))
        return PageOcr(text, 0.9, rows=(row,), image=Image.new("RGB", (60, 20)))

    def reread(self, image, box):
        self.rereads += 1
        return [(r, 0.7) for r in self.readings]


def extract(engine):
    buf = io.BytesIO()
    Image.new("RGB", (60, 20), "white").save(buf, format="PNG")
    set_engine(engine)
    try:
        r = TestClient(app).post(
            "/v1/extract",
            files={"file": ("a.png", buf.getvalue())},
            data={"file_id": "s-1"},
        )
    finally:
        set_engine(None)
    return r.json()["records"][0]


def test_agreeing_valid_reading_is_used_and_flagged():
    rec = extract(Engine(BAD, [GOOD, GOOD]))
    assert rec["extracted_fields"]["container_number"] == GOOD
    assert "SECOND_PASS_READ" in rec["review_reasons"]
    assert rec["review_required"] is True
    assert rec["confidence_by_field"]["container_number"] == 0.7
    assert rec["can_confirm"] is False


@pytest.mark.parametrize(
    "readings",
    [
        [BAD, BAD],  # still wrong
        [GOOD, "MSCU6639870"],  # two different valid numbers
        ["CSQU30543", ""],  # unreadable
    ],
)
def test_otherwise_the_first_reading_stays_blocked(readings):
    rec = extract(Engine(BAD, readings))
    assert rec["extracted_fields"]["container_number"] == BAD
    assert "SECOND_PASS_READ" not in rec["review_reasons"]
    codes = [e["code"] for e in rec["validation_errors"]]
    assert "ISO6346_CHECK_DIGIT" in codes


def test_no_second_pass_when_the_first_reading_checks_out():
    engine = Engine(GOOD, [BAD])
    extract(engine)
    assert engine.rereads == 0


def test_lookalike_is_only_suggested_never_applied():
    rec = extract(Engine("CSQU3O54383", ["CSQU3O54383"]))
    assert rec["extracted_fields"]["container_number"] is None
    assert [s["value"] for s in rec["suggestions"]] == [GOOD]
    assert rec["validation_errors"][0]["code"] == "ISO6346_SYNTAX"
