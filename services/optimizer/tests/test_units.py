from bargelink_optimizer.units import TEU_20FT, TEU_40FT


def test_container_teu():
    assert TEU_20FT == 1
    assert TEU_40FT == 2
    assert 3 * TEU_20FT + 2 * TEU_40FT == 7
