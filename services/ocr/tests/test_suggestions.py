import pytest

from bargelink_ocr.iso6346 import validate_container_number
from bargelink_ocr.suggestions import suggest_container


def test_valid_number_gets_no_suggestion():
    assert suggest_container("CSQU3054383") is None


def test_single_lookalike_gives_one_suggestion():
    s = suggest_container("CSQU3O54383")  # letter O instead of zero
    assert s is not None and s.value == "CSQU3054383"
    assert s.field == "container_number"
    assert validate_container_number(s.value)


@pytest.mark.parametrize(
    ("good", "bad"),
    [
        ("CSQU3054383", "CSQU3O54383"),
        ("MSCU6639870", "MSCU663987O"),
        ("TGHU7599330", "TGHU759933O"),
    ],
)
def test_o_zero_confusions(good, bad):
    assert not validate_container_number(bad)
    s = suggest_container(bad)
    assert s is not None and s.value == good


def test_suggestion_never_mutates_input():
    original = "CSQU3O54383"
    suggest_container(original)
    assert original == "CSQU3O54383"


def test_no_suggestion_when_no_lookalike_exists():
    assert suggest_container("CSQU3054384") is None  # plain wrong check digit


def test_no_suggestion_when_more_than_one_candidate_is_valid(monkeypatch):
    # With the O/0, I/1, S/5, B/8 map each character has a single look-alike and
    # ISO 6346 syntax fixes which side is right, so a real ambiguity is very
    # unlikely; the rule still must hold if the map or syntax rules ever change.
    monkeypatch.setattr(
        "bargelink_ocr.suggestions.container_candidates",
        lambda value: ["CSQU3054383", "MSCU6639870"],
    )
    assert suggest_container("CSQU3O54383") is None


def test_lookalikes_never_change_an_already_valid_number():
    for good in ("CSQU3054383", "MSCU6639870", "TGHU7599330"):
        assert suggest_container(good) is None


def test_garbage_gives_none():
    assert suggest_container("") is None
    assert suggest_container(None) is None
    assert suggest_container("HELLO") is None


@pytest.mark.parametrize(
    ("read", "expected"),
    [
        ("PORTOO1", "PORT001"),
        ("PORTO01", "PORT001"),
        ("ICDOO1", "ICD001"),
        ("ICD0O1", "ICD001"),
    ],
)
def test_issuer_lookalike_gives_one_suggestion(read, expected):
    from bargelink_ocr.suggestions import suggest_issuer

    s = suggest_issuer(read)
    assert s is not None and s.value == expected and s.field == "issuer_code"


@pytest.mark.parametrize("read", ["PORT001", "CANG LA", "PORTOO", "XYZ001", "", None])
def test_issuer_no_suggestion(read):
    from bargelink_ocr.suggestions import suggest_issuer

    assert suggest_issuer(read) is None


def test_issuer_hint_is_attached_but_still_blocks():
    from datetime import UTC, datetime

    from bargelink_ocr.schemas import ExtractedFields
    from bargelink_ocr.validation import validate_fields

    fields = ExtractedFields(
        container_number="CSQU3054383",
        size_type_code="22G1",
        teu=1,
        issuer_code="PORTOO1",
        transaction_type="GATE_IN",
        event_time_utc="2026-10-12T01:35:00Z",
        vehicle_mode="barge",
    )
    r = validate_fields(fields, now=datetime(2026, 11, 14, tzinfo=UTC))
    assert not r.can_confirm
    assert [e.code for e in r.errors] == ["UNKNOWN_ISSUER"]
    assert [(s.field, s.value) for s in r.suggestions] == [("issuer_code", "PORT001")]
    assert fields.issuer_code == "PORTOO1"  # never mutated
