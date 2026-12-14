"""Field extraction on table-style EIR layouts (labels mid-line, no transaction label).

Texts are invented in the shape real OCR returns for a printed table: several cells
on one line, English subtitles, the gate move printed as a title. They are not
copied from any real receipt.
"""

from bargelink_ocr.extract import extract_fields
from bargelink_ocr.pipeline import _looks_upright
from bargelink_ocr.schemas import TransactionType, VehicleMode

TITLE_GATE_IN = "PHIEU GIAO NHAN CONTAINER DIEN TU Ha bai"
ADDRESS = "Add: Lot 5 Industrial Zone, Some Ward, Some City"


def codes(result):
    return [e.code for e in result.errors]


def test_english_word_is_not_taken_for_a_container():
    # "INDUSTRIAL Z(one)" has the letter shape of a container number.
    r = extract_fields(f"{ADDRESS}\nCont No B& Cont CSQU3054383 Hang Cont COS")
    assert r.fields.container_number == "CSQU3054383"
    assert r.raw_container == "CSQU3054383"
    assert r.multiple_containers is False


def test_misread_serial_with_few_look_alikes_is_still_found():
    r = extract_fields("So container: CSQU3O54383")
    assert r.raw_container == "CSQU3O54383"  # kept as read; validation reports it
    assert r.fields.container_number is None


def test_title_gate_in_and_arrival_time_from_table_row():
    text = "\n".join(
        [
            TITLE_GATE_IN,
            "So Cont CSQU3054383 Hang Cont COS",
            "So xe 15C-123.45 Thoi gian xe vao 06/05/2023 01:36:11 "
            "Thoi gian xe ra 06/05/2023 01:54:41",
        ]
    )
    r = extract_fields(text)
    f = r.fields
    assert f.container_number == "CSQU3054383"
    assert f.transaction_type == TransactionType.GATE_IN
    assert f.event_time_utc == "2023-05-05T18:36:11Z"  # arrival, UTC+7
    assert f.vehicle_mode == VehicleMode.TRUCK
    assert "TRANSACTION_WITHOUT_LABEL" in codes(r)
    blocking = {e.code for e in r.errors if e.blocking}
    assert "TRANSACTION_WITHOUT_LABEL" not in blocking


def test_gate_out_uses_departure_time():
    text = "\n".join(
        [
            "Tac nghiep: Xuat ICD",
            "Thoi gian xe vao 06/05/2023 01:36:11 Thoi gian xe ra 06/05/2023 01:54:41",
        ]
    )
    r = extract_fields(text)
    assert r.fields.transaction_type == TransactionType.GATE_OUT
    assert r.fields.event_time_utc == "2023-05-05T18:54:41Z"


def test_two_gate_times_and_unknown_move_choose_nothing():
    r = extract_fields(
        "Thoi gian xe vao 06/05/2023 01:36:11 Thoi gian xe ra 06/05/2023 01:54:41"
    )
    assert r.fields.transaction_type is None
    assert r.fields.event_time_utc is None
    assert "AMBIGUOUS_EVENT_TIME" in codes(r)


def test_unreadable_arrival_time_is_not_replaced_by_departure():
    text = "\n".join(
        [
            TITLE_GATE_IN,
            "Thoi gian xe vao 06/05:2023 01 36:11 Thoi gian xe ra 06/05/2023 01:54:41",
        ]
    )
    r = extract_fields(text)
    assert r.fields.event_time_utc is None
    assert "INVALID_TIME" in codes(r)


def test_issued_date_is_not_an_event_time():
    r = extract_fields("Issued date Ngay phat hanh: 06/05/2023 01:54:41")
    assert r.fields.event_time_utc is None
    assert "INVALID_TIME" not in codes(r)


def test_export_drop_reads_as_gate_in_not_gate_out():
    r = extract_fields("Tac nghiep: Ha hang xuat")
    assert r.fields.transaction_type == TransactionType.GATE_IN


def test_export_cargo_word_alone_is_not_a_gate_out_on_the_page():
    r = extract_fields("Ghi chu: hang xuat di Lach Huyen")
    assert r.fields.transaction_type is None
    assert "TRANSACTION_WITHOUT_LABEL" not in codes(r)


def test_both_moves_on_a_page_without_label_choose_nothing():
    r = extract_fields("GATE IN 06/05/2023 01:36\nGATE OUT 06/05/2023 01:54")
    assert r.fields.transaction_type is None


def test_empty_truck_number_box_says_nothing_about_the_vehicle():
    r = extract_fields("DRIVER NAME: TRUCK NUMBER:\nCONTAINER: CSQU3054383")
    assert r.fields.vehicle_mode == VehicleMode.UNKNOWN
    assert r.fields.container_number == "CSQU3054383"


def test_filled_truck_number_means_truck():
    r = extract_fields("TRUCK NUMBER: 15C-123.45")
    assert r.fields.vehicle_mode == VehicleMode.TRUCK


def test_inline_size_type_label():
    r = extract_fields("Loai Cont Size/Type 45G1 Trang thai F")
    assert r.fields.size_type_code == "45G1"
    assert r.fields.teu == 2


def test_looks_upright_accepts_real_table_and_header_lines():
    assert _looks_upright("CANG HAI PHONG\nPHIEU GIAO NHAN CONTAINER")
    assert _looks_upright("So xe 15C-123.45 Thoi gian xe vao\nSo Cont CSQU3054383")


def test_looks_upright_rejects_upside_down_or_noise():
    assert not _looks_upright("uuu 1234\nxyz abc")
    assert not _looks_upright("")
