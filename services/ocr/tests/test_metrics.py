import pytest

from eval.metrics import (
    SampleResult,
    char_error_rate,
    levenshtein,
    percentile,
    summarize,
)
from eval.run_eval import verdicts


def test_levenshtein_basic():
    assert levenshtein("kitten", "sitting") == 3
    assert levenshtein("", "abc") == 3
    assert levenshtein("same", "same") == 0


def test_cer_is_sum_of_edits_over_sum_of_truth_length():
    pairs = [("CSQU3054383", "CSQU3054383"), ("CSQU3O54383", "CSQU3054383")]
    assert char_error_rate(pairs) == pytest.approx(1 / 22)
    assert char_error_rate([(None, "ABC")]) == 1.0
    assert char_error_rate([("x", None)]) is None


def test_percentile_nearest_rank():
    values = [10, 20, 30, 40, 50]
    assert percentile(values, 50) == 30
    assert percentile(values, 95) == 50
    assert percentile(values, 0) == 10
    assert percentile([], 50) is None


def make(
    i,
    *,
    container_ok=True,
    other_ok=True,
    can=True,
    expected=True,
    ms=100.0,
    valid=True,
    status="evaluated",
):
    match = {
        "container_number": container_ok,
        "size_type_code": other_ok,
        "teu": other_ok,
        "issuer_code": other_ok,
        "transaction_type": other_ok,
        "event_time_utc": other_ok,
        "vehicle_mode": other_ok,
    }
    return SampleResult(
        sample_id=f"s{i}",
        source_kind="pdf_text",
        data_label="synthetic",
        defect="none",
        status=status,
        milliseconds=ms,
        fields_match=match,
        predicted_container="CSQU3054383",
        truth_container="CSQU3054383" if container_ok else "CSQU3054384",
        predicted_can_confirm=can,
        expected_can_confirm=expected,
        predicted_container_valid=valid,
    )


def test_summarize_hand_computed():
    results = [
        make(1),
        make(2),
        make(3, container_ok=False, can=False, expected=False, valid=False),
        make(
            4, other_ok=False, can=True, expected=False
        ),  # wrong field but "can confirm": dangerous
        make(5, status="not_evaluated:engine_unavailable", ms=None),
    ]
    s = summarize(results)
    assert (s["samples"], s["evaluated"], s["not_evaluated"]) == (5, 4, 1)
    assert s["container_exact_match"] == pytest.approx(3 / 4)
    assert s["manual_fix_rate"] == pytest.approx(2 / 4)  # sample 3 and 4
    assert s["invalid_container_predicted"] == 1
    assert s["invalid_container_blocked_rate"] == 1.0
    assert s["can_confirm_but_wrong"] == 1
    assert s["can_confirm_agrees_with_expected"] == pytest.approx(3 / 4)
    assert s["field_accuracy"]["event_time_utc"] == pytest.approx(3 / 4)


def test_summarize_with_nothing_evaluated_has_no_rates():
    s = summarize([make(1, status="not_evaluated:engine_unavailable", ms=None)])
    assert s["evaluated"] == 0 and "container_exact_match" not in s


def overall(evaluated, samples, exact, p95, blocked=1.0):
    return {
        "not_evaluated": samples - evaluated,
        "evaluated": evaluated,
        "samples": samples,
        "container_exact_match": exact,
        "milliseconds": {"p95": p95},
        "invalid_container_blocked_rate": blocked,
    }


def test_partial_evaluation_is_never_a_plain_met():
    o = overall(120, 120, 1.0, 10.0)
    o["not_evaluated"] = 0
    assert verdicts(o)["time_le_5s_p95"] == "MET"
    o = overall(120, 150, 1.0, 10.0)
    o["not_evaluated"] = 30
    v = verdicts(o)
    assert v["time_le_5s_p95"].startswith("PARTIAL")
    assert v["container_exact_ge_95pct"].startswith("PARTIAL")


def test_verdict_never_met_without_enough_samples():
    v = verdicts(overall(48, 120, 1.0, 50.0))
    assert v["container_exact_ge_95pct"].startswith("NOT EVALUABLE")


def test_verdict_thresholds():
    v = verdicts(overall(120, 120, 0.94, 6000.0))
    assert v["container_exact_ge_95pct"] == "NOT MET"
    assert v["time_le_5s_p95"] == "NOT MET"
    v = verdicts(overall(120, 120, 0.95, 4999.0))
    assert v["container_exact_ge_95pct"] == "MET"
    assert v["time_le_5s_p95"] == "MET"
    assert (
        verdicts(overall(120, 120, 1.0, 1.0, blocked=0.9))[
            "invalid_container_always_blocked"
        ]
        == "NOT MET"
    )
    assert verdicts(overall(120, 120, 1.0, 1.0, blocked=None))[
        "invalid_container_always_blocked"
    ].startswith("NOT EVALUABLE")


def test_good_p95_does_not_hide_a_slow_outlier():
    o = overall(120, 120, 0.95, 4900)
    o["milliseconds"]["max"] = 9000
    v = verdicts(o)
    assert v["time_le_5s_p95"] == "MET"
    assert v["time_le_5s_every_sample"] == "NOT MET"


def test_evaluation_rejects_tampered_sample(tmp_path):
    from datetime import UTC, datetime

    from eval.run_eval import run
    from tools.synth_eir.dataset import write_dataset
    from tools.synth_eir.generator import generate_sample

    write_dataset(tmp_path, [generate_sample(5, 0, source_kind="pdf_text")])
    sample = next((tmp_path / "samples").glob("*.pdf"))
    sample.write_bytes(sample.read_bytes() + b"tampered")
    with pytest.raises(ValueError, match="Sample hash"):
        run(tmp_path / "manifest.csv", datetime(2026, 11, 15, tzinfo=UTC))


def test_run_eval_end_to_end_on_pdf_text_samples(tmp_path):
    """Smoke test: real pipeline over a tiny manifest; report + markdown render."""
    from datetime import UTC, datetime

    from eval.run_eval import render_markdown, run
    from tools.synth_eir.dataset import write_dataset
    from tools.synth_eir.generator import generate_sample

    samples = [
        generate_sample(5, 0, source_kind="pdf_text"),
        generate_sample(5, 1, source_kind="pdf_text", issuer_code="PORT001"),
        generate_sample(5, 2, source_kind="pdf_text", defect="bad_check_digit"),
        generate_sample(5, 3, source_kind="pdf_text", defect="missing_time"),
    ]
    write_dataset(tmp_path, samples)
    report = run(tmp_path / "manifest.csv", datetime(2026, 11, 14, tzinfo=UTC))
    o = report["overall"]
    assert o["samples"] == 4 and o["evaluated"] == 4
    assert o["container_exact_match"] == 1.0
    assert o["invalid_container_blocked_rate"] == 1.0
    assert o["can_confirm_but_wrong"] == 0
    assert report["failures"] == []
    text = render_markdown(report)
    assert "OCR evaluation report" in text and "synthetic" in text.lower()
