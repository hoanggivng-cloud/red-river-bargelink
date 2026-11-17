"""Generate a seeded synthetic suite and append-only SYN_F5 provenance.

No real logistics values, routing files or stash are read or altered.
--check compares artifacts without writing. Generated amounts are exercises.
"""

import argparse
import copy
import csv
import io
import json
import random
import sys
from pathlib import Path
from typing import Any

SERVICE = Path(__file__).resolve().parents[1]
ROOT = SERVICE.parents[1]
sys.path.insert(0, str(SERVICE / "src"))
from bargelink_optimizer.f5_models import F5Input  # noqa: E402

SEED = 20261117
STAMP = "2026-11-17T00:00:00Z"  # fixture creation label, not web access
CASES = (
    "all-road",
    "all-multimodal",
    "mixed",
    "capacity",
    "late-cutoff",
    "infeasible",
    "risk-excluded",
    "r7-cap",
)


def build_case(name: str, seed: int = SEED) -> dict[str, Any]:
    if name not in CASES:
        raise ValueError(name)
    model = copy.deepcopy(
        json.loads(
            (SERVICE / "tests/fixtures/milp_toy_synthetic.json").read_text(
                encoding="utf-8"
            )
        )
    )
    model["reason"] = (
        "SYNTHETIC F5 arithmetic exercise; no real tariffs or operating data."
    )
    if name in ("all-road", "all-multimodal", "late-cutoff", "risk-excluded"):
        model["emission_cap_kgco2e"] = 1000
    if name == "all-road":
        for p in model["pairs"]:
            p["multimodal_vnd_per_container"] = 12000000
    elif name == "all-multimodal":
        for s in model["shipments"]:
            s["ready_at"] = "2026-11-02T00:00:00Z"
        model["trips"][0]["capacity_teu"] = 8
    elif name == "capacity":
        model["trips"][0]["capacity_teu"] = 2
    elif name == "late-cutoff":
        for s in model["shipments"]:
            s["ready_at"] = "2026-11-02T00:00:00Z"
            s["cutoff_at"] = "2026-11-02T17:00:00Z"
    elif name == "infeasible":
        model["trips"][0]["capacity_teu"] = 0
        model["locks"] = [{"shipment": "S1", "option": "J1"}]
    elif name == "risk-excluded":
        model["beta_bps"] = 499
    elif name == "r7-cap":
        model["emission_cap_kgco2e"] = 160
    rng = random.Random(seed)
    road = []
    for s in model["shipments"]:
        toll, port = rng.randint(1, 3) * 50000, rng.randint(1, 3) * 50000
        road.append(
            {
                "shipment": s["id"],
                "basis": "VND/container",
                "components": [
                    {
                        "code": "TRUCK_DIRECT",
                        "amount_vnd": s["truck_vnd_per_container"] - toll - port,
                    },
                    {"code": "TOLL", "amount_vnd": toll},
                    {"code": "PORT_FEE", "amount_vnd": port},
                ],
            }
        )
    multimodal = []
    for p in model["pairs"]:
        icd = rng.randint(3, 7) * 100000
        multimodal.append(
            {
                "shipment": p["shipment"],
                "trip": p["trip"],
                "basis": "VND/container",
                "components": [
                    {"code": "DRAYAGE", "amount_vnd": 1000000},
                    {"code": "ICD", "amount_vnd": icd},
                    {"code": "LIFTING", "amount_vnd": 1000000 - icd},
                    {
                        "code": "BARGE_VARIABLE",
                        "amount_vnd": p["multimodal_vnd_per_container"] - 2100000,
                    },
                    {"code": "PORT_FEE", "amount_vnd": 100000},
                ],
            }
        )
    result = {
        "contract_version": "f5-offline.1",
        "scenario_id": name,
        "data_status": "synthetic",
        "seed": seed,
        "generation_method": (
            "TV1 toy coefficients; seeded random split into disjoint cost "
            "components. No operational data."
        ),
        "model": model,
        "road_costs": road,
        "multimodal_costs": multimodal,
        "trip_costs": [
            {
                "trip": j["id"],
                "basis": "VND/trip",
                "components": [{"code": "BARGE_FIXED", "amount_vnd": j["fixed_vnd"]}],
            }
            for j in model["trips"]
        ],
    }
    F5Input.model_validate(result)
    return result


def numbers(value: Any, path: str = "") -> list[tuple[str, int]]:
    if isinstance(value, dict):
        return [
            pair
            for key, v in value.items()
            for pair in numbers(v, f"{path}.{key}".strip("."))
        ]
    if isinstance(value, list):
        return [pair for i, v in enumerate(value) for pair in numbers(v, f"{path}.{i}")]
    return [(path, value)] if type(value) is int else []


def unit(field: str) -> str:
    if "bps" in field:
        return "basis_point"
    if "kgco2e" in field:
        return "kgCO2e"
    if "capacity_teu" in field:
        return "TEU"
    if field.endswith(("n20", "n40")):
        return "container"
    if field.endswith("_h"):
        return "h"
    if "vnd" in field:
        if "per_container" in field or field.startswith(
            ("road_costs.", "multimodal_costs.")
        ):
            return "VND/container"
        if "fixed_vnd" in field or field.startswith("trip_costs."):
            return "VND/trip"
        return "VND"
    return "integer"


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    source_rows: list[dict[str, str]] = []
    catalog_rows: list[dict[str, str]] = []
    outputs: dict[Path, bytes] = {}
    for name in CASES:
        data = build_case(name)
        path = SERVICE / "tests/fixtures/f5" / f"{name}.json"
        outputs[path] = (json.dumps(data, ensure_ascii=False, indent=2) + "\n").encode()
        relative = path.relative_to(ROOT).as_posix()
        for field, value in numbers(data):
            key = f"SYN_F5_{name}_{field}"
            quote = f"{field} = {value}"
            # JSON-pointer-like numeric path and literal value are recorded together
            # in an audit sidecar, so repeated numeric values remain unambiguous.
            source_rows.append(
                {
                    "source_id": key,
                    "param_id": key,
                    "node_id": "",
                    "field": field,
                    "value": str(value),
                    "min": "",
                    "mode": "",
                    "max": "",
                    "unit": unit(field),
                    "source_url": "repo:///" + relative,
                    "accessed_at": STAMP,
                    "published_at": "",
                    "effective_at": "",
                    "quote": quote,
                    "evidence_file": (
                        "services/optimizer/tests/fixtures/f5/provenance.txt"
                    ),
                    "source_type": "synthetic",
                    "status": "synthetic",
                    "confidence_level": "low",
                    "owner": "TV1",
                    "note": (
                        f"seed={SEED}; generated arithmetic exercise; artifact "
                        f"creation label, not website access; fixture={relative}"
                    ),
                }
            )
            catalog_rows.append(
                {
                    "param_id": key,
                    "name": field,
                    "node_id": "",
                    "unit": unit(field),
                    "data_type": "number",
                    "priority": "P0",
                    "owner": "TV1",
                }
            )
    proof = "SYNTHETIC F5 ONLY. No operating evidence. Fixed seed=" + str(SEED) + "\n"
    proof += "\n".join(r["source_id"] + ": " + r["quote"] for r in source_rows) + "\n"
    outputs[SERVICE / "tests/fixtures/f5/provenance.txt"] = proof.encode()
    for filename, additions, idfield in (
        ("source_registry.csv", source_rows, "source_id"),
        ("param_catalog.csv", catalog_rows, "param_id"),
    ):
        path = ROOT / "data" / filename
        with path.open(encoding="utf-8-sig", newline="") as stream:
            reader = csv.DictReader(stream)
            columns = reader.fieldnames
            old = list(reader)
        # F5 owns a trailing section only. Preserve all existing non-F5 bytes,
        # including their encoding/quotes/newlines, instead of reserializing them.
        raw = path.read_bytes()
        marker = b"\nSYN_F5_"
        if marker in raw:
            prefix, _ = raw.split(marker, 1)
            prefix += b"\n"
            first_f5 = next(
                i for i, r in enumerate(old) if r[idfield].startswith("SYN_F5_")
            )
            if any(not r[idfield].startswith("SYN_F5_") for r in old[first_f5:]):
                raise ValueError("F5 registry rows are no longer a trailing section")
        else:
            prefix = raw if raw.endswith(b"\n") else raw + b"\n"
        buffer = io.StringIO(newline="")
        writer = csv.DictWriter(buffer, fieldnames=columns, lineterminator="\n")
        writer.writerows(additions)
        outputs[path] = prefix + buffer.getvalue().encode("utf-8")
    for path, content in outputs.items():
        if args.check:
            if not path.exists() or path.read_bytes() != content:
                raise SystemExit("Generated artifact differs: " + str(path))
        else:
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(content)
    print(
        f"{'Checked' if args.check else 'Generated'} {len(CASES)} synthetic cases, "
        f"{len(source_rows)} registered numeric fields."
    )


if __name__ == "__main__":
    main()
