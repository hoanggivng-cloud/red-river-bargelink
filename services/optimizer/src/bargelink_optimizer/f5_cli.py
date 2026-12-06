"""JSON CLI for synthetic F5 solving or independent validation of a saved plan."""

import argparse
import json
import sys
from pathlib import Path
from typing import Any

from pydantic import ValidationError

from bargelink_optimizer.f5_models import F5Input, OfflinePlan
from bargelink_optimizer.milp import solve_plan
from bargelink_optimizer.validator import validate_plan


def unique_object(pairs: list[tuple[str, Any]]) -> dict[str, Any]:
    result: dict[str, Any] = {}
    for key, value in pairs:
        if key in result:
            raise ValueError(f"duplicate JSON key: {key}")
        result[key] = value
    return result


def reject_constant(value: str) -> None:
    raise ValueError(f"non-finite JSON number: {value}")


def read_json(path: Path) -> Any:
    return json.loads(
        path.read_text(encoding="utf-8-sig"),
        object_pairs_hook=unique_object,
        parse_constant=reject_constant,
    )


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", required=True, type=Path)
    parser.add_argument("--output", type=Path, help="JSON file (default: stdout)")
    parser.add_argument("--time-limit-ms", type=int, default=60000)
    parser.add_argument(
        "--validate-plan",
        type=Path,
        help="check a saved plan/result without invoking SCIP",
    )
    args = parser.parse_args(argv)
    result: dict[str, Any]
    try:
        if args.output and args.output.resolve() in {
            p.resolve() for p in (args.input, args.validate_plan) if p is not None
        }:
            raise ValueError("output must not overwrite an input or saved plan")
        inp = F5Input.model_validate(read_json(args.input))
        if args.validate_plan:
            raw = read_json(args.validate_plan)
            if isinstance(raw, dict) and "plan" in raw:
                raw = raw["plan"]
            plan = OfflinePlan.model_validate(raw)
            result = {
                "contract_version": inp.contract_version,
                "scenario_id": inp.scenario_id,
                "data_status": "synthetic",
                "validator": validate_plan(inp, plan),
            }
            code = 0 if result["validator"]["valid"] else 4
        else:
            result = solve_plan(inp, time_limit_ms=args.time_limit_ms)
            code = (
                0
                if result["solve_status"] in ("OPTIMAL", "FEASIBLE")
                else 3
                if result["solve_status"] in ("INFEASIBLE", "TIMEOUT")
                else 4
            )
    except (OSError, ValueError, ValidationError) as exc:
        result = {
            "contract_version": "f5-offline.1",
            "solve_status": "INVALID_INPUT",
            "data_status": "synthetic",
            "plan": None,
            "message": str(exc),
        }
        code = 2
    except RuntimeError as exc:
        result = {
            "contract_version": "f5-offline.1",
            "solve_status": "ERROR",
            "data_status": "synthetic",
            "plan": None,
            "message": str(exc),
        }
        code = 4
    encoded = json.dumps(result, ensure_ascii=False, indent=2, allow_nan=False) + "\n"
    # Never write to a protected input even when returning the error envelope.
    protected = {p.resolve() for p in (args.input, args.validate_plan) if p is not None}
    if args.output and args.output.resolve() not in protected:
        try:
            args.output.parent.mkdir(parents=True, exist_ok=True)
            args.output.write_text(encoded, encoding="utf-8", newline="\n")
        except OSError as exc:
            print(f"Cannot write output: {exc}", file=sys.stderr)
            return 2
    else:
        print(encoded, end="")
    return code


if __name__ == "__main__":
    raise SystemExit(main())
