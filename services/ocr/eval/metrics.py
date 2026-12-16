"""Metric formulas for the OCR evaluation (see docs/ocr-test-plan.md).

Pure functions; every number in a report is produced by these and by
``eval.run_eval`` - never typed by hand.
"""

from __future__ import annotations

import math
from collections.abc import Iterable, Sequence
from dataclasses import dataclass, field
from typing import Any

FIELDS = (
    "container_number",
    "size_type_code",
    "teu",
    "issuer_code",
    "transaction_type",
    "event_time_utc",
    "vehicle_mode",
)


def levenshtein(a: str, b: str) -> int:
    if a == b:
        return 0
    prev = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        cur = [i]
        for j, cb in enumerate(b, 1):
            cur.append(min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (ca != cb)))
        prev = cur
    return prev[-1]


def char_error_rate(pairs: Iterable[tuple[str | None, str | None]]) -> float | None:
    """sum(levenshtein) / sum(len(truth)); None if there is no truth text."""
    errors = total = 0
    for predicted, truth in pairs:
        if truth is None:
            continue
        errors += levenshtein(predicted or "", truth)
        total += len(truth)
    return errors / total if total else None


def percentile(values: Sequence[float], q: float) -> float | None:
    """Nearest-rank percentile, q in [0, 100]."""
    if not values:
        return None
    ordered = sorted(values)
    rank = max(1, math.ceil(q / 100 * len(ordered)))
    return ordered[rank - 1]


def ratio(numerator: int, denominator: int) -> float | None:
    return numerator / denominator if denominator else None


@dataclass
class SampleResult:
    sample_id: str
    source_kind: str
    data_status: str
    defect: str
    status: str  # "evaluated" | "not_evaluated:<reason>"
    milliseconds: float | None = None
    fields_match: dict[str, bool] | None = None
    # field -> [predicted, truth] for every wrong field (for error analysis)
    mismatches: dict[str, list[Any]] = field(default_factory=dict)
    predicted_container: str | None = None
    truth_container: str | None = None
    predicted_can_confirm: bool | None = None
    expected_can_confirm: bool | None = None
    predicted_container_valid: bool | None = None
    review_reasons: list[str] = field(default_factory=list)
    can_confirm_at_extract: bool | None = None  # must always be False
    cpu_milliseconds: float | None = None
    suspected_suspension: bool = False

    @property
    def evaluated(self) -> bool:
        return self.status == "evaluated"

    @property
    def all_fields_correct(self) -> bool:
        match = self.fields_match
        return match is not None and all(match.values())


def summarize(results: Sequence[SampleResult]) -> dict[str, Any]:
    """Aggregate one group of results into the report numbers."""
    done = [r for r in results if r.evaluated]
    n = len(done)
    out: dict[str, Any] = {
        "samples": len(results),
        "evaluated": n,
        "not_evaluated": len(results) - n,
    }
    if not n:
        return out
    out["container_exact_match"] = ratio(
        sum(1 for r in done if (r.fields_match or {}).get("container_number")), n
    )
    out["container_cer"] = char_error_rate(
        (r.predicted_container, r.truth_container) for r in done
    )
    out["field_accuracy"] = {
        f: ratio(sum(1 for r in done if (r.fields_match or {}).get(f)), n)
        for f in FIELDS
    }
    out["time_exact_match"] = out["field_accuracy"]["event_time_utc"]
    out["manual_fix_rate"] = ratio(
        sum(1 for r in done if not r.all_fields_correct or not r.predicted_can_confirm),
        n,
    )
    invalid = [r for r in done if r.predicted_container_valid is False]
    out["invalid_container_predicted"] = len(invalid)
    out["invalid_container_blocked_rate"] = ratio(
        sum(1 for r in invalid if r.predicted_can_confirm is False), len(invalid)
    )
    # Dangerous case: the service says "can confirm" although some field is wrong.
    out["can_confirm_but_wrong"] = sum(
        1 for r in done if r.predicted_can_confirm and not r.all_fields_correct
    )
    out["can_confirm_agrees_with_expected"] = ratio(
        sum(1 for r in done if r.predicted_can_confirm == r.expected_can_confirm), n
    )
    out["second_pass_reads"] = sum("SECOND_PASS_READ" in r.review_reasons for r in done)
    out["flagged_not_in_plan"] = sum("NOT_IN_PLAN" in r.review_reasons for r in done)
    # a wrong container that no automatic check would stop: not blocked, in plan
    out["wrong_container_not_caught"] = sum(
        1
        for r in done
        if r.predicted_can_confirm
        and not (r.fields_match or {}).get("container_number")
        and "NOT_IN_PLAN" not in r.review_reasons
    )
    out["auto_confirmable_at_extract"] = sum(
        bool(r.can_confirm_at_extract) for r in done
    )
    out["suspected_suspensions"] = sum(r.suspected_suspension for r in done)
    times = [r.milliseconds for r in done if r.milliseconds is not None]
    out["milliseconds"] = {
        "p50": percentile(times, 50),
        "p95": percentile(times, 95),
        "max": max(times) if times else None,
    }
    return out
