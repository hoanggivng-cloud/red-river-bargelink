import pytest

from bargelink_ocr.iso6346 import calculate_check_digit, validate_container_number


@pytest.mark.parametrize("number", ["CSQU3054383", "MSCU6639870", "TGHU7599330"])
def test_known_valid(number):
    assert validate_container_number(number)
    assert calculate_check_digit(number[:10]) == int(number[-1])


@pytest.mark.parametrize(
    "number",
    [
        "CSQU3054384",
        "MSCU6639871",
        "",
        "csqu3054383",
        "CSQA3054383",
        "CSQU30543",
        " CSQU3054383",
        "CSQU３０５４３８3",
    ],
)
def test_invalid(number):
    assert not validate_container_number(number)


def test_remainder_ten_maps_to_zero():
    # Synthetic identifier: weighted sum 4025 has remainder 10 modulo 11.
    assert calculate_check_digit("CSQU000007") == 0
    assert validate_container_number("CSQU0000070")


def test_bad_prefix_raises():
    with pytest.raises(ValueError):
        calculate_check_digit("CSQA305438")
