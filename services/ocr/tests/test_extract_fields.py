import pytest

from bargelink_ocr.catalog import classify_size_type
from bargelink_ocr.extract import extract_fields
from bargelink_ocr.extract.normalize import parse_event_time
from bargelink_ocr.pdf_text import read_text_pages
from bargelink_ocr.schemas import TransactionType, VehicleMode

TEXT_FIXTURES = [
    "icd_valid_barge",
    "port_valid_truck",
    "icd_bad_check_digit",
    "icd_missing_time",
]


@pytest.mark.parametrize("name", TEXT_FIXTURES)
def test_fixture_fields_match_ground_truth(fixture, name):
    data, gt = fixture(name)
    result = extract_fields(read_text_pages(data)[0].text)
    f = result.fields
    assert f.container_number == gt["container_number"]
    assert f.size_type_code == gt["size_type_code"]
    assert f.teu == gt["teu"]
    assert f.issuer_code == gt["issuer_code"]
    assert f.transaction_type == TransactionType(gt["transaction_type"])
    assert f.vehicle_mode == VehicleMode(gt["vehicle_mode"])
    assert f.event_time_utc == gt["event_time_utc"]
    assert result.synthetic_marker is True


def test_valid_fixture_has_all_six_fields_and_time_conversion(fixture):
    data, _ = fixture("icd_valid_barge")
    f = extract_fields(read_text_pages(data)[0].text).fields
    assert f.event_time_raw == "12/10/2026 08:35"
    assert f.event_time_utc == "2026-10-12T01:35:00Z"  # 08:35 UTC+7
    assert f.vehicle_mode is VehicleMode.BARGE


def test_missing_time_is_none_not_guessed(fixture):
    data, _ = fixture("icd_missing_time")
    result = extract_fields(read_text_pages(data)[0].text)
    assert result.fields.event_time_utc is None
    assert result.fields.event_time_raw is None


def test_missing_everything_gives_nulls():
    result = extract_fields("hello world\nnothing here")
    f = result.fields
    assert f.container_number is None and f.issuer_code is None
    assert f.event_time_utc is None and f.transaction_type is None
    assert f.vehicle_mode is VehicleMode.UNKNOWN
    assert result.synthetic_marker is False


def test_accented_vietnamese_labels_are_understood():
    text = (
        "Số container: CSQU3054383\n"
        "Kích cỡ/loại: 40HC\n"
        "Nơi phát: ICD001 - ICD QUẾ VÕ\n"
        "Loại giao dịch: Hạ bãi\n"
        "Ngày giờ: 12/10/2026 08:35\n"
        "Phương tiện: Sà lan\n"
    )
    f = extract_fields(text).fields
    assert f.container_number == "CSQU3054383"
    assert f.teu == 2
    assert f.issuer_code == "ICD001"
    assert f.transaction_type is TransactionType.GATE_IN
    assert f.vehicle_mode is VehicleMode.BARGE


def test_container_field_only_takes_the_strict_shape():
    r = extract_fields("Container No: CSQU3O54383")  # letter O, not zero
    assert r.fields.container_number is None
    assert r.raw_container == "CSQU3O54383"  # kept for the hint, not as value


def test_container_found_without_label():
    f = extract_fields("random header\nCSQU 305438 3 something").fields
    assert f.container_number == "CSQU3054383"


def test_unknown_issuer_kept_raw_not_guessed():
    f = extract_fields("Noi phat: CANG LA\nContainer No: CSQU3054383").fields
    assert f.issuer_code == "CANG LA"


def test_unrecognised_transaction_reports_error():
    r = extract_fields("Loai giao dich: SOMETHING ELSE")
    assert r.fields.transaction_type is None
    assert [e.code for e in r.errors] == ["UNKNOWN_TRANSACTION"]


def test_ambiguous_transaction_is_not_guessed():
    r = extract_fields("Transaction: GATE-IN / GATE-OUT")
    assert r.fields.transaction_type is None


def test_invalid_time_reports_error_and_keeps_raw():
    r = extract_fields("Ngay gio: 31/02/2026 08:35")
    assert r.fields.event_time_utc is None
    assert r.fields.event_time_raw == "31/02/2026 08:35"
    assert [e.code for e in r.errors] == ["INVALID_TIME"]


def test_date_without_time_is_invalid():
    r = extract_fields("Ngay gio: 12/10/2026")
    assert r.fields.event_time_utc is None
    assert [e.code for e in r.errors] == ["INVALID_TIME"]


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("12/10/2026 08:35", "2026-10-12T01:35:00Z"),
        ("12-10-2026 08:35:10", "2026-10-12T01:35:10Z"),
        ("12.10.2026 8h05", "2026-10-12T01:05:00Z"),
        ("2026-10-12 08:35", "2026-10-12T01:35:00Z"),
        ("2026-10-12T08:35:00Z", "2026-10-12T08:35:00Z"),
        ("2026-10-12 08:35 +05:30", "2026-10-12T03:05:00Z"),
        ("12/10/2026 00:10", "2026-10-11T17:10:00Z"),
        ("garbage", None),
        ("32/01/2026 10:00", None),
        ("12/10/2026 25:00", None),
        ("2026-10-12 08:35 +25:00", None),
        ("2026-10-12 08:35 +07:99", None),
        ("0001-01-01 00:00 +07:00", None),
        ("9999-12-31 23:59 -23:00", None),
    ],
)
def test_parse_event_time(raw, expected):
    assert parse_event_time(raw) == expected


@pytest.mark.parametrize(
    ("code", "teu", "dry"),
    [
        ("22G1", 1, True),
        ("42G1", 2, True),
        ("45G1", 2, True),
        ("20GP", 1, True),
        ("40HC", 2, True),
        ("22R1", 1, False),  # reefer: out of scope
        ("42U1", 2, False),  # open top
        ("L5G1", None, True),  # 45 ft: not 20/40
    ],
)
def test_size_type_catalog(code, teu, dry):
    info = classify_size_type(code)
    assert info.known and info.teu == teu and info.dry is dry


def test_unknown_size_type():
    assert not classify_size_type("ZZZ").known
    assert extract_fields("Size-Type: ZZZ").fields.teu is None


def test_teu_follows_size_for_20_and_40():
    assert extract_fields("Size-Type: 20GP").fields.teu == 1
    assert extract_fields("Size-Type: 40GP").fields.teu == 2


# Text exactly as PaddleOCR returned it for a synthetic receipt photo
# (colons dropped, look-alike letters, garbled English labels). Real engine output.
REAL_OCR_TEXT = """PHIEU GIAO NHAN CONTAINER/ EQUIPMENT INTERCHANGE RECEIPT
 SYNTHETIC - MAU MO PHONG - KHONG PHAI CHUNG TU THAT
So phieu /Receipt No: SYN-000006
Noi phat / lssuer. PORT001 - CANG HAI PHCNG (MAU)
Loai giao dich / Transaction HA BAl (GATE-(N)
So container / Container No: VGDU9939844
Kich co/loai / Size-Type 22G1
Ngay gio / Date-Time: 12/10/2026 08:35
Phuong tien / Vehicle: SA LAN (BARGL)
Ten PT/bien so / Name Plate: SYN-7870"""


def test_real_ocr_output_with_dropped_colons_and_lookalikes():
    r = extract_fields(REAL_OCR_TEXT, base_confidence=0.95)
    f = r.fields
    assert f.container_number == "VGDU9939844"
    assert f.size_type_code == "22G1" and f.teu == 1
    assert f.issuer_code == "PORT001"
    assert f.transaction_type is TransactionType.GATE_IN
    assert f.event_time_utc == "2026-10-12T01:35:00Z"
    assert f.event_time_raw == "12/10/2026 08:35"
    assert f.vehicle_mode is VehicleMode.BARGE
    assert r.errors == [] and r.synthetic_marker
    assert "SYN-7870" not in r.fields.model_dump_json()


@pytest.mark.parametrize(
    ("line", "expected"),
    [
        ("Transaction: HA BAl (GATE-IN)", TransactionType.GATE_IN),
        ("Transaction: HA BA1", TransactionType.GATE_IN),
        ("Transaction: GATE-(N)", TransactionType.GATE_IN),
        ("Transaction: XUAT ICD (GATE-0UT)", TransactionType.GATE_OUT),
        ("Transaction: GATE OUT", TransactionType.GATE_OUT),
    ],
)
def test_transaction_tolerates_lookalikes(line, expected):
    assert extract_fields(line).fields.transaction_type is expected


def test_slightly_garbled_label_still_found():
    f = extract_fields("Nol phat: ICD001\nSo contalner: CSQU3054383").fields
    assert f.issuer_code == "ICD001"
    assert f.container_number == "CSQU3054383"


def test_ocr_error_is_not_corrected_by_extraction():
    r = extract_fields("So container: CSQU3O54383")
    assert r.fields.container_number is None  # never silently turned into 0
    assert r.raw_container == "CSQU3O54383"


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("Ngay gio / Date-Time. 18/10/2026 08.59", "2026-10-18T01:59:00Z"),
        ("Ngay gio / Date-Time: 27/11/2026 09 44", "2026-11-27T02:44:00Z"),
        ("Ngay gio / Date-Time: 15/09/2026 08.26", "2026-09-15T01:26:00Z"),
    ],
)
def test_time_colon_misread_as_dot_or_space(raw, expected):
    """Real OCR output on three scanned synthetic receipts (eval 08/12/2026)."""
    f = extract_fields(raw).fields
    assert f.event_time_utc == expected


@pytest.mark.parametrize(
    "raw", ["Ngay gio: 18/10/2026 25.10", "Ngay gio: 18/10/2026 08.75"]
)
def test_dot_separated_time_is_still_range_checked(raw):
    r = extract_fields(raw)
    assert r.fields.event_time_utc is None
    assert [e.code for e in r.errors] == ["INVALID_TIME"]
