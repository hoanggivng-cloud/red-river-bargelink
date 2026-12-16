import pytest

from bargelink_ocr.errors import ErrorCode, OcrServiceError
from bargelink_ocr.pdf_text import read_text_pages


def test_reads_text_layer(fixture):
    data, gt = fixture("icd_valid_barge")
    pages = read_text_pages(data)
    assert len(pages) == 1 and pages[0].page == 1
    assert "SYNTHETIC" in pages[0].text
    assert gt["container_number"] in pages[0].text
    assert "Container No" in pages[0].text


def test_scan_has_empty_text(fixture):
    data, _ = fixture("icd_scan_pdf")
    assert read_text_pages(data)[0].text.strip() == ""


def test_selected_pages_only(fixture):
    data, _ = fixture("icd_valid_barge")
    assert [p.page for p in read_text_pages(data, pages=(1,))] == [1]


def test_garbage_is_unreadable():
    with pytest.raises(OcrServiceError) as e:
        read_text_pages(b"%PDF-1.4\ngarbage")
    assert e.value.code is ErrorCode.UNREADABLE_DOCUMENT
