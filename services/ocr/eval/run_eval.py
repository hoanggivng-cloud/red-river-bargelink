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
from eval.metrics import FIELDS, SampleResult, summarize

TARGET_CONTAINER_EXACT = 0.95
TARGET_MAX_SECONDS = 5.0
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
        data_label=row["data_label"],
        defect=row["defect"],
        status="evaluated",
        truth_container=gt["container_number"],
        expected_can_confirm=gt["expected_can_confirm"],
    )
    data = (root / row["file_name"]).read_bytes()
    if hashlib.sha256(data).hexdigest() != row["sha256"]:
        raise ValueError(f"Sample hash does not match manifest: {row['sample_id']}")
    started = time.perf_counter()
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
    result.predicted_can_confirm = record.can_confirm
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


def verdicts(overall: dict[str, Any]) -> dict[str, str]:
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
    p95 = overall.get("milliseconds", {}).get("p95")
    if p95 is None:
        out["time_le_5s_p95"] = "NOT EVALUABLE: no timed sample"
    else:
        met = p95 <= TARGET_MAX_SECONDS * 1000
        out["time_le_5s_p95"] = _partial(overall, "MET" if met else "NOT MET")
    maximum = overall.get("milliseconds", {}).get("max")
    if maximum is None:
        out["time_le_5s_every_sample"] = "NOT EVALUABLE: no timed sample"
    else:
        out["time_le_5s_every_sample"] = _partial(
            overall, "MET" if maximum <= TARGET_MAX_SECONDS * 1000 else "NOT MET"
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
        "by_data_label": _group(results, "data_label"),
        "by_defect": _group(results, "defect"),
        "targets": verdicts(overall),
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
            f"- Records that can be confirmed but contain a wrong field: "
            f"{o['can_confirm_but_wrong']}",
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
    report = run(args.manifest, now)
    args.out.mkdir(parents=True, exist_ok=True)
    (args.out / "report.json").write_text(
        json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    (args.out / "report.md").write_text(render_markdown(report), encoding="utf-8")
    print(f"wrote {args.out / 'report.json'} and report.md")


if __name__ == "__main__":
    main()
