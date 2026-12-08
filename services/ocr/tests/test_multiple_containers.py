"""TV3-OCR-01: a second container number on the page must never be picked silently."""

from bargelink_ocr import pipeline
from bargelink_ocr.engine import ReadHints
from bargelink_ocr.extract import extract_fields
from bargelink_ocr.validation import MULTIPLE_CONTAINER_NUMBERS, validate_fields

GOOD = "CSQU3054383"  # check digit valid (ISO 6346 example)
OTHER = "MSKU0000000"[:10] + "0"  # shape only; never used as a valid number


def page(*rows: str) -> str:
    return "\n".join(rows)


def check(text: str):
    result = extract_fields(text)
    checked = validate_fields(
        result.fields,
        extraction_errors=result.errors,
        raw_container=result.raw_container,
        multiple_containers=result.multiple_containers,
    )
    return result, checked


def test_single_container_is_not_flagged():
    result, checked = check(page(f"So container / Container No: {GOOD}"))
    assert result.multiple_containers is False
    assert MULTIPLE_CONTAINER_NUMBERS not in checked.review_reasons


def test_same_number_twice_is_not_flagged():
    result, _ = check(page(f"So container: {GOOD}", f"Ghi chu / Remark: {GOOD}"))
    assert result.multiple_containers is False


def test_second_distinct_number_is_flagged_and_marks_the_field():
    result, checked = check(
        page(f"So container: {GOOD}", f"Booking ref / Seal: {OTHER}")
    )
    assert result.multiple_containers is True
    assert result.fields.container_number == GOOD  # the labelled line still wins
    assert MULTIPLE_CONTAINER_NUMBERS in checked.review_reasons
    assert checked.review_required is True
    assert "container_number" in checked.needs_review


def test_unreadable_labelled_value_does_not_borrow_a_number_from_another_line():
    result, checked = check(
        page("So container / Container No: ??--??", f"Ghi chu / Remark: {GOOD}")
    )
    assert result.fields.container_number is None
    assert any(e.field == "container_number" and e.blocking for e in checked.errors)
    assert checked.can_confirm is False


def test_without_any_container_label_the_first_number_is_still_used():
    result, _ = check(page(f"CONTAINER {GOOD}"))
    assert result.fields.container_number == GOOD


def test_roi_shortcut_is_opt_in(monkeypatch):
    seen = []

    class Engine:
        name, version = "fake", "0"

        def read_page(self, image, hints: ReadHints | None = None):
            seen.append(hints.read_all)
            raise RuntimeError("stop")

    from PIL import Image

    monkeypatch.delenv("BARGELINK_OCR_ROI", raising=False)
    monkeypatch.delenv("BARGELINK_OCR_STORAGE_DIR", raising=False)
    for value in (None, "1"):
        if value:
            monkeypatch.setenv("BARGELINK_OCR_ROI", value)
        try:
            pipeline._ocr_page(Engine(), Image.new("RGB", (10, 10)))
        except Exception:
            pass
    assert seen == [True, False]


# Label and number printed on two lines.


def test_number_on_the_line_below_the_label():
    result, checked = check(
        page("So container / Container No:", GOOD, "Size-Type: 22G1")
    )
    assert result.fields.container_number == GOOD
    assert result.multiple_containers is False


def test_number_below_with_spaces_or_hyphen_is_joined():
    result, _ = check(page("Container No", "CSQU 305438-3"))
    assert result.fields.container_number == GOOD


def test_labelled_line_below_is_not_borrowed():
    result, checked = check(page("So container:", f"Ghi chu / Remark: {GOOD}"))
    assert result.fields.container_number is None
    assert any(
        e.code == "MISSING_FIELD" or e.code == "ISO6346_SYNTAX" for e in checked.errors
    )


def test_long_free_text_line_below_is_not_borrowed():
    result, _ = check(
        page("So container:", f"xe vao cong luc 8h chuyen hang {GOOD} sang bai B")
    )
    assert result.fields.container_number is None


def test_number_below_plus_another_number_elsewhere_is_flagged():
    result, checked = check(page("So container:", GOOD, f"Ghi chu: thay cho {OTHER}"))
    assert result.fields.container_number == GOOD
    assert MULTIPLE_CONTAINER_NUMBERS in checked.review_reasons
    assert "container_number" in checked.needs_review


def test_value_on_label_line_wins_over_line_below():
    result, checked = check(page(f"So container: {GOOD}", OTHER))
    assert result.fields.container_number == GOOD
    assert MULTIPLE_CONTAINER_NUMBERS in checked.review_reasons
