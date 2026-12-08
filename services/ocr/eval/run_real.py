"""Run the OCR pipeline on the small set of REAL public EIR images.

    python -m eval.run_real --root datasets/real \
        --images ../../data/raw/private/ocr_real \
        --out eval/reports/<date>-real-public --pipeline-note "..."

Say in --pipeline-note whether rules were changed after looking at these images:
once they were, a run on them is no longer an independent check.

The set is a handful of receipts taken from public guides; it shows how the
pipeline behaves on real layouts. It is far too small for an accuracy figure and
its labels are a draft until a person checks them (see ground_truth.json).
Fields whose truth is null are reported but not scored.
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
import platform
import time
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from bargelink_ocr.engine import get_engine
from bargelink_ocr.errors import OcrServiceError
from bargelink_ocr.iso6346 import validate_container_number
from bargelink_ocr.pipeline import process
from eval.keep_awake import keep_awake

SCORED = ("container_number", "transaction_type", "event_time_utc", "vehicle_mode")


def run_sample(
    row: dict[str, str], truth: dict[str, Any], root: Path
) -> dict[str, Any]:
    data = (root / row["file_name"]).read_bytes()
    if hashlib.sha256(data).hexdigest() != row["sha256"]:
        raise ValueError(f"Sample hash does not match manifest: {row['sample_id']}")
    out: dict[str, Any] = {"sample_id": row["sample_id"], "source": row["source_name"]}
    started, cpu_started = time.perf_counter(), time.process_time()
    try:
        response = process(data, f"real-{row['sample_id']}", now=datetime.now(UTC))
    except OcrServiceError as exc:
        out["status"] = f"not_evaluated:{exc.code.value}"
        return out
    out["milliseconds"] = round((time.perf_counter() - started) * 1000, 1)
    out["cpu_milliseconds"] = round((time.process_time() - cpu_started) * 1000, 1)
    out["status"] = "evaluated"
    out["records"] = len(response.records)
    record = response.records[0]
    fields = record.extracted_fields.model_dump(mode="json")
    out["predicted"] = {
        k: fields.get(k)
        for k in (
            "container_number",
            "size_type_code",
            "issuer_code",
            "transaction_type",
            "event_time_raw",
            "event_time_utc",
            "vehicle_mode",
        )
    }
    out["truth"] = {k: truth.get(k) for k in SCORED}
    out["match"] = {
        k: (fields.get(k) == truth[k]) if truth.get(k) is not None else None
        for k in SCORED
    }
    pred = fields.get("container_number")
    out["predicted_container_valid"] = bool(pred and validate_container_number(pred))
    out["container_label_confidence"] = truth.get("container_label_confidence")
    out["duplicate_of"] = truth.get("duplicate_of")
    out["validation_errors"] = [e.code for e in record.validation_errors]
    out["review_reasons"] = list(record.review_reasons)
    out["can_confirm_at_extract"] = record.can_confirm
    return out


def to_markdown(report: dict[str, Any]) -> str:
    lines = [
        "# OCR check on real public EIR images",
        "",
        f"Generated {report['generated_at_utc']}. Engine: {report['engine']}. "
        f"Python {report['python']}.",
        "",
        "**Not an accuracy figure:** "
        f"{report['unique_receipts']} unique receipts from public guides; labels are a "
        "draft read by Claude, not yet checked by a person.",
        "",
        f"Pipeline state: {report['pipeline_note']}",
        "",
        "| Sample | Container (pred / truth) | Txn (pred / truth) | "
        "Time raw (pred) | Vehicle (pred / truth) | Review reasons | ms |",
        "|---|---|---|---|---|---|---|",
    ]
    for r in report["results"]:
        if r["status"] != "evaluated":
            lines.append(f"| {r['sample_id']} | {r['status']} | | | | | |")
            continue
        p, t = r["predicted"], r["truth"]
        lines.append(
            f"| {r['sample_id']} | {p['container_number']} / {t['container_number']} | "
            f"{p['transaction_type']} / {t['transaction_type']} | "
            f"{p['event_time_raw']} | {p['vehicle_mode']} / {t['vehicle_mode']} | "
            f"{', '.join(r['review_reasons']) or '-'} | {r['milliseconds']} |"
        )
    lines += ["", "## Scored fields (null truth = not scored)", ""]
    for name, s in report["field_summary"].items():
        lines.append(f"- {name}: {s['correct']}/{s['scored']} correct")
    lines.append("")
    return "\n".join(lines)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument(
        "--root",
        type=Path,
        default=Path("datasets/real"),
        help="manifest.csv + ground_truth.json (committed)",
    )
    ap.add_argument(
        "--images",
        type=Path,
        default=Path("../../data/raw/private/ocr_real"),
        help="folder holding samples/ (real images live only in git-ignored "
        "data/raw/private/, see docs/eir-field-mapping.md)",
    )
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument(
        "--pipeline-note",
        required=True,
        help="How the pipeline relates to these samples, e.g. whether its rules "
        "were changed after looking at them (then the run is not independent).",
    )
    args = ap.parse_args()

    gt = json.loads((args.root / "ground_truth.json").read_text(encoding="utf-8"))
    rows = list(csv.DictReader((args.root / "manifest.csv").open(encoding="utf-8")))
    engine = get_engine()
    with keep_awake():
        results = [
            run_sample(r, gt["samples"][r["sample_id"]], args.images) for r in rows
        ]

    summary = {}
    for name in SCORED:
        scored = [r for r in results if r.get("match", {}).get(name) is not None]
        summary[name] = {
            "scored": len(scored),
            "correct": sum(1 for r in scored if r["match"][name]),
        }
    report = {
        "generated_at_utc": datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "python": platform.python_version(),
        "engine": f"{engine.name} {engine.version}" if engine else "NOT INSTALLED",
        "manifest_sha256": hashlib.sha256(
            (args.root / "manifest.csv").read_bytes()
        ).hexdigest(),
        "labels_human_checked": gt["human_checked"],
        "pipeline_note": args.pipeline_note,
        "samples": len(results),
        "unique_receipts": len(
            {gt["samples"][r["sample_id"]]["receipt_id"] for r in rows}
        ),
        "field_summary": summary,
        "results": results,
    }
    args.out.mkdir(parents=True, exist_ok=True)
    (args.out / "report.json").write_text(
        json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    (args.out / "report.md").write_text(to_markdown(report), encoding="utf-8")
    print(to_markdown(report))


if __name__ == "__main__":
    main()
