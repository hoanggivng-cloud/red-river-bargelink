"""Run the OCR pipeline over a manifest and write report.json + report.md.

    python -m eval.run_eval --manifest datasets/manifest.csv --out eval/reports/dev

All numbers come from this run. Samples whose engine is unavailable (scan/image
without the [ocr] extra) are listed as NOT EVALUATED, never counted as correct.
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
import os
import platform
import time
from dataclasses import asdict
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from bargelink_ocr.engine import get_engine
from bargelink_ocr.errors import ErrorCode, OcrServiceError
from bargelink_ocr.iso6346 import validate_container_number
from bargelink_ocr.pipeline import process
from eval.keep_awake import keep_awake
from eval.metrics import FIELDS, SampleResult, summarize

TARGET_CONTAINER_EXACT = 0.95
TARGET_P95_MS = {"pdf_text": 1000.0, "pdf_scan": 10000.0, "image": 10000.0}
MIN_SAMPLES_FOR_TARGET = 100


def _truth_value(gt: dict[str, Any], name: str) -> Any:
    return gt[name]


def _predicted_value(fields: dict[str, Any], name: str) -> Any:
    return fields.get(name)


def evaluate_sample(row: dict[str, str], root: Path, now: datetime) -> SampleResult:
    gt = json.loads((root / row["ground_truth_file"]).read_text(encoding="utf-8"))
    result = SampleResult(
        sample_id=row["sample_id"],
        source_kind=row["source_kind"],
        data_status=row["data_status"],
        defect=row["defect"],
        status="evaluated",
        truth_container=gt["container_number"],
        expected_can_confirm=gt["expected_can_confirm"],
    )
    data = (root / row["file_name"]).read_bytes()
    if hashlib.sha256(data).hexdigest() != row["sha256"]:
        raise ValueError(f"Sample hash does not match manifest: {row['sample_id']}")
    started, cpu_started = time.perf_counter(), time.process_time()
    try:
        response = process(data, f"eval-{row['sample_id']}", now=now)
    except OcrServiceError as exc:
        if exc.code is ErrorCode.OCR_ENGINE_UNAVAILABLE:
            result.status = "not_evaluated:engine_unavailable"
        else:
            result.status = f"not_evaluated:{exc.code.value}"
        return result
    result.milliseconds = (time.perf_counter() - started) * 1000
    record = response.records[0]
    fields = record.extracted_fields.model_dump(mode="json")
    result.fields_match = {
        name: _predicted_value(fields, name) == _truth_value(gt, name)
        for name in FIELDS
    }
    result.mismatches = {
        name: [_predicted_value(fields, name), _truth_value(gt, name)]
        for name, ok in result.fields_match.items()
        if not ok
    }
    result.predicted_container = fields.get("container_number")
    # "can confirm" here = no blocking field error; a person must still confirm
    result.predicted_can_confirm = not any(e.blocking for e in record.validation_errors)
    result.can_confirm_at_extract = record.can_confirm
    result.review_reasons = list(record.review_reasons)
    result.cpu_milliseconds = (time.process_time() - cpu_started) * 1000
    # a sleeping machine adds wall time but no CPU time
    result.suspected_suspension = (
        result.milliseconds > 60_000
        and result.cpu_milliseconds < 0.2 * result.milliseconds
    )
    result.predicted_container_valid = bool(
        result.predicted_container
        and validate_container_number(result.predicted_container)
    )
    return result


def _group(results: list[SampleResult], key: str) -> dict[str, dict[str, Any]]:
    values = sorted({getattr(r, key) for r in results})
    return {v: summarize([r for r in results if getattr(r, key) == v]) for v in values}


def _partial(overall: dict[str, Any], status: str) -> str:
    """Never report a plain MET/NOT MET when some samples were not evaluated."""
    if overall["not_evaluated"] == 0 or status.startswith("NOT EVALUABLE"):
        return status
    return (
        f"PARTIAL ({status} on {overall['evaluated']} of {overall['samples']} "
        "evaluated samples only; the rest were not evaluated)"
    )


def verdicts(
    overall: dict[str, Any],
    by_kind: dict[str, dict[str, Any]] | None = None,
    ocr_only: dict[str, Any] | None = None,
) -> dict[str, str]:
    """Target status computed from the numbers. Never 'MET' without enough data."""
    out: dict[str, str] = {}
    exact = overall.get("container_exact_match")
    if exact is None or overall["evaluated"] < MIN_SAMPLES_FOR_TARGET:
        out["container_exact_ge_95pct"] = (
            f"NOT EVALUABLE: only {overall['evaluated']} of "
            f"{overall['samples']} samples evaluated "
            f"(need >= {MIN_SAMPLES_FOR_TARGET})"
        )
    else:
        met = exact >= TARGET_CONTAINER_EXACT
        out["container_exact_ge_95pct"] = _partial(overall, "MET" if met else "NOT MET")
    if ocr_only is not None:
        value = ocr_only.get("container_exact_match")
        out["container_exact_scan_image_ge_95pct"] = (
            "NOT EVALUABLE: no scan or photo evaluated"
            if value is None
            else _partial(
                ocr_only, "MET" if value >= TARGET_CONTAINER_EXACT else "NOT MET"
            )
        )
    for kind, target in TARGET_P95_MS.items():
        group = (by_kind or {}).get(kind)
        if group is None:
            continue
        name = f"time_{kind}_p95_le_{int(target / 1000)}s"
        p95 = group.get("milliseconds", {}).get("p95")
        out[name] = (
            "NOT EVALUABLE: no timed sample"
            if p95 is None
            else _partial(group, "MET" if p95 <= target else "NOT MET")
        )
    overall_p95 = overall.get("milliseconds", {}).get("p95")
    out["time_overall_p95_le_5s"] = (
        "NOT EVALUABLE: no timed sample"
        if overall_p95 is None
        else _partial(overall, "MET" if overall_p95 <= 5000.0 else "NOT MET")
    )
    if ocr_only is not None:
        ocr_p95 = ocr_only.get("milliseconds", {}).get("p95")
        out["time_scan_image_p95_le_5s"] = (
            "NOT EVALUABLE: no timed sample"
            if ocr_p95 is None
            else _partial(ocr_only, "MET" if ocr_p95 <= 5000.0 else "NOT MET")
        )
    blocked = overall.get("invalid_container_blocked_rate")
    if blocked is None:
        out["invalid_container_always_blocked"] = (
            "NOT EVALUABLE: no invalid container predicted"
        )
    else:
        out["invalid_container_always_blocked"] = _partial(
            overall, "MET" if blocked == 1.0 else "NOT MET"
        )
    return out


def run(manifest: Path, now: datetime) -> dict[str, Any]:
    root = manifest.parent
    with manifest.open(encoding="utf-8", newline="") as handle:
        rows = list(csv.DictReader(handle))
    results = [evaluate_sample(row, root, now) for row in rows]
    try:
        engine = get_engine()
    except OcrServiceError:
        engine = None
    overall = summarize(results)
    return {
        "generated_at_utc": datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "validation_reference_time_utc": now.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "manifest": str(manifest.name),
        "manifest_sha256": hashlib.sha256(manifest.read_bytes()).hexdigest(),
        "environment": {
            "python": platform.python_version(),
            "platform": platform.platform(),
            "processor": platform.processor(),
            "cpu_count": os.cpu_count(),
            "ocr_engine": (
                f"{engine.name} {engine.version}" if engine else "NOT INSTALLED"
            ),
        },
        "overall": overall,
        "samples": [asdict(result) for result in results],
        # pdf_text is trivially easy for this template; scans/photos are what OCR does
        "overall_ocr_only": summarize(
            [r for r in results if r.source_kind != "pdf_text"]
        ),
        "failures": [
            {
                "sample_id": r.sample_id,
                "source_kind": r.source_kind,
                "defect": r.defect,
                "field": name,
                "predicted": pair[0],
                "truth": pair[1],
            }
            for r in results
            for name, pair in r.mismatches.items()
        ],
        "by_source_kind": _group(results, "source_kind"),
        "by_data_status": _group(results, "data_status"),
        "by_defect": _group(results, "defect"),
        "targets": verdicts(
            overall,
            _group(results, "source_kind"),
            summarize([r for r in results if r.source_kind != "pdf_text"]),
        ),
        "not_evaluated_samples": [
            {"sample_id": r.sample_id, "reason": r.status}
            for r in results
            if not r.evaluated
        ],
        "limitations": [
            "All samples are SYNTHETIC with a layout designed by the team; "
            "accuracy here must NOT be read as accuracy on real EIR documents.",
            "Synthetic labels use ASCII only, so Vietnamese diacritics are not tested.",
            "Timing is for this machine only (see environment).",
        ],
    }


def _pct(value: float | None) -> str:
    return "n/a" if value is None else f"{value * 100:.1f}%"


def render_markdown(report: dict[str, Any]) -> str:
    o = report["overall"]
    env = report["environment"]
    lines = [
        "# OCR evaluation report",
        "",
        f"Generated {report['generated_at_utc']} from `{report['manifest']}` "
        f"(sha256 `{report['manifest_sha256'][:16]}...`).",
        f"Machine: Python {env['python']}, {env['platform']}, "
        f"{env['cpu_count']} CPUs. OCR engine: {env['ocr_engine']}.",
        "",
        "**Read data labels separately; synthetic samples do not establish "
        "accuracy on real EIR documents.**",
        "",
        "## Overall",
        "",
        f"- Samples: {o['samples']}; evaluated: {o['evaluated']}; "
        f"not evaluated: {o['not_evaluated']}",
    ]
    if o["evaluated"]:
        ms = o["milliseconds"]
        lines += [
            f"- Container exact match: {_pct(o['container_exact_match'])}",
            f"- Container character error rate: {_pct(o['container_cer'])}",
            f"- Time exact match: {_pct(o['time_exact_match'])}",
            f"- Manual fix needed (any wrong field or cannot confirm): "
            f"{_pct(o['manual_fix_rate'])}",
            f"- Invalid container numbers blocked: "
            f"{_pct(o['invalid_container_blocked_rate'])} "
            f"of {o['invalid_container_predicted']}",
            f"- Confirmable after human check but with a wrong field: "
            f"{o['can_confirm_but_wrong']}",
            f"- Wrong container that no automatic check stops (valid check digit "
            f"and in plan): {o['wrong_container_not_caught']}",
            f"- Records auto-confirmable at extraction (must be 0): "
            f"{o['auto_confirmable_at_extract']}",
            f"- Second-pass readings: {o['second_pass_reads']}; "
            f"flagged NOT_IN_PLAN: {o['flagged_not_in_plan']}",
            f"- Suspected machine suspension during a sample: "
            f"{o['suspected_suspensions']}",
            f"- Time per sample p50/p95/max (ms): {ms['p50']:.1f} / "
            f"{ms['p95']:.1f} / {ms['max']:.1f}",
            "",
            "| Field | Accuracy |",
            "|---|---|",
        ]
        lines += [f"| {k} | {_pct(v)} |" for k, v in o["field_accuracy"].items()]
    ocr = report["overall_ocr_only"]
    if ocr["evaluated"]:
        lines += [
            "",
            f"Scans and photos only ({ocr['evaluated']} samples): container exact "
            f"{_pct(ocr['container_exact_match'])}, CER {_pct(ocr['container_cer'])}, "
            f"time p50/p95/max (ms) {ocr['milliseconds']['p50']:.0f} / "
            f"{ocr['milliseconds']['p95']:.0f} / {ocr['milliseconds']['max']:.0f}",
        ]
    counts: dict[str, int] = {}
    for item in report["failures"]:
        counts[item["field"]] = counts.get(item["field"], 0) + 1
    if counts:
        lines += ["", "## Wrong fields (count over all samples)", ""]
        lines += [f"- {k}: {v}" for k, v in sorted(counts.items())]
    lines += ["", "## Targets", "", "| Target | Status |", "|---|---|"]
    lines += [f"| {k} | {v} |" for k, v in report["targets"].items()]
    lines += [
        "",
        "## By source kind",
        "",
        "| Kind | Samples | Evaluated | Container exact | p95 ms |",
        "|---|---|---|---|---|",
    ]
    for kind, s in report["by_source_kind"].items():
        p95 = s.get("milliseconds", {}).get("p95")
        lines.append(
            f"| {kind} | {s['samples']} | {s['evaluated']} | "
            f"{_pct(s.get('container_exact_match'))} | "
            f"{'n/a' if p95 is None else f'{p95:.1f}'} |"
        )
    kinds = [k for k, v in report["by_source_kind"].items() if v["evaluated"]]
    if kinds:
        lines += [
            "",
            "## Accuracy by input type and field",
            "",
            "| Field | " + " | ".join(kinds) + " |",
            "|---" * (len(kinds) + 1) + "|",
        ]
        for name in FIELDS:
            cells = [
                _pct(report["by_source_kind"][k]["field_accuracy"][name]) for k in kinds
            ]
            lines.append(f"| {name} | " + " | ".join(cells) + " |")
    if report["not_evaluated_samples"]:
        reasons = sorted({s["reason"] for s in report["not_evaluated_samples"]})
        lines += [
            "",
            f"## Not evaluated ({len(report['not_evaluated_samples'])} samples)",
            "",
            "Reasons: " + ", ".join(reasons) + ".",
        ]
    lines += ["", "## Limitations", ""] + [f"- {t}" for t in report["limitations"]]
    return "\n".join(lines) + "\n"


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--manifest", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument(
        "--now",
        default=datetime.now(UTC).strftime("%Y-%m-%d"),
        help="reference date (UTC) for the future-time check",
    )
    args = parser.parse_args()
    now = datetime.strptime(args.now, "%Y-%m-%d").replace(tzinfo=UTC)
    with keep_awake():
        engine = get_engine()
        warm = getattr(engine, "warmup", None)
        if warm is not None:
            warm()  # cold start is reported by eval.bench, not mixed in here
        report = run(args.manifest, now)
    args.out.mkdir(parents=True, exist_ok=True)
    (args.out / "report.json").write_text(
        json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    (args.out / "report.md").write_text(render_markdown(report), encoding="utf-8")
    print(f"wrote {args.out / 'report.json'} and report.md")


if __name__ == "__main__":
    main()
