"""TV2 contract audit/guard; imports the existing F5 model, never a solver."""

import argparse
import csv
import hashlib
import io
import json
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "data/research/data-contract-v1-2026-11-24"
REC = ROOT / "data/research/provenance-recovery-v1-2026-11-24"
TV1 = ROOT / ".cache/worktrees/f5-offline/services/optimizer"
sys.path.insert(0, str(TV1 / "src"))
from bargelink_optimizer.f5_models import F5Input


def sha(body):
    return hashlib.sha256(body).hexdigest()


def require(ok, message):
    if not ok:
        raise ValueError(message)


class Snapshot:
    def __init__(self):
        self.used = {}
        manifest = json.loads((REC / "manifest.json").read_text(encoding="utf-8"))
        for name, expected in manifest["package_sha256"].items():
            require(
                sha((REC / name).read_bytes()) == expected,
                "Recovery package mismatch: " + name,
            )
        self.archive = zipfile.ZipFile(REC / "recovered_originals.zip")
        inventory = json.loads(
            (REC / "recovery_inventory.json").read_text()
        ) + json.loads((REC / "additional_recovery_inventory.json").read_text())
        self.recovered = {row["file"]: row["historical_sha256"] for row in inventory}
        for name, expected in self.recovered.items():
            require(
                sha(self.archive.read(name)) == expected,
                "Recovered SHA mismatch: " + name,
            )
        self.protected = json.loads(
            (
                ROOT / "data/research/road-access-v1-2026-11-23/protected_inputs.json"
            ).read_text()
        )
        self.road = json.loads(
            (ROOT / "data/research/road-access-v1-2026-11-23/manifest.json").read_text()
        )
        audit = json.loads(
            (
                ROOT
                / "data/research/tv2-pre-contract-audit-v1-2026-11-24/manifest.json"
            ).read_text()
        )
        expected = audit["road_inputs_sha256"][
            "data/research/road-access-v1-2026-11-23/manifest.json"
        ]
        require(
            sha(
                (
                    ROOT / "data/research/road-access-v1-2026-11-23/manifest.json"
                ).read_bytes()
            )
            == expected,
            "ROAD ACCESS anchor mismatch",
        )

    def read(self, path):
        if path in self.recovered:
            body, expected, origin = (
                self.archive.read(path),
                self.recovered[path],
                "RECOVERED_ZIP",
            )
        elif path.startswith("data/research/road-access-v1-2026-11-23/"):
            body = (ROOT / path).read_bytes()
            expected = self.road["output_sha256"][path.split("/", 3)[3]]
            origin = "ROAD_ACCESS_PINNED_VERSION"
        else:
            body, expected, origin = (
                (ROOT / path).read_bytes(),
                self.protected[path],
                "UNCHANGED_FROZEN_SOURCE",
            )
        require(sha(body) == expected, "Source bytes mismatch: " + path)
        self.used[path] = {"sha256": expected, "origin": origin}
        return body

    def rows(self, bundle, name):
        return list(
            csv.DictReader(
                io.StringIO(
                    self.read(f"data/research/{bundle}/{name}").decode("utf-8-sig")
                )
            )
        )


def numeric_paths(value, prefix=""):
    result = {}
    if isinstance(value, dict):
        for key, item in value.items():
            result.update(numeric_paths(item, f"{prefix}.{key}" if prefix else key))
    elif isinstance(value, list):
        for index, item in enumerate(value):
            result.update(numeric_paths(item, f"{prefix}[{index}]"))
    elif type(value) in (int, float):
        result[prefix] = value
    return result


def validate_research(payload, sidecar):
    """Sidecar is TV2 policy/provenance, not a replacement F5 payload schema."""
    require(
        sidecar.get("mode") == "RESEARCH_SCENARIO",
        "SOURCE_DATA export BLOCKED: F5 is synthetic-only",
    )
    model = F5Input.model_validate(payload)
    require(sidecar.get("scenario_id") == model.scenario_id, "Scenario ID mismatch")
    bindings = sidecar.get("scenario_bindings", {})
    require(
        set(bindings) == {"cost", "time", "capacity", "route"},
        "Explicit four-source scenario binding required",
    )
    require(
        all(
            row.get("joint_scenario_id") == model.scenario_id
            and row.get("source_version")
            and row.get("source_scenario_id")
            for row in bindings.values()
        ),
        "Mixed or missing scenario binding",
    )
    for path, value in numeric_paths(payload).items():
        record = sidecar.get("assumptions", {}).get(path, {})
        require(
            record.get("value") == value and record.get("reason"),
            "Missing explicit numeric assumption: " + path,
        )
        require(value != 0 or record.get("zero_reason"), "Silent zero: " + path)
    routes = sidecar.get("routes", [])
    require(routes, "Route evidence required")
    accepted = sidecar.get("allow_unverified_route_ids", [])
    for route in routes:
        require(
            route.get("status") != "OSM_RESTRICTED",
            "Known prohibited route cannot be admitted",
        )
        require(
            route.get("status") in {"OSM_NO_RESTRICTION_FOUND", "NEEDS_VERIFICATION"},
            "Unknown route status",
        )
        require(
            route.get("id") in accepted and sidecar.get("route_policy_reason"),
            "Explicit research-only route exception required",
        )
    require(
        set(sidecar.get("road_time_eligible_shipments", []))
        == {s.id for s in model.model.shipments},
        "ROAD deadline precheck required outside current F5",
    )
    require(
        sidecar.get("gross_weight_precheck") == "PASS_RESEARCH_PRECHECK",
        "Weight/stowage precheck missing; F5 only constrains TEU",
    )
    trips = sidecar.get("trips", {})
    for trip in model.model.trips:
        ref = trips.get(trip.id, {})
        require(
            ref.get("capacity_kind") == "SYNTHETIC_AVAILABLE_NOT_BOOKING"
            and ref.get("available_teu") == trip.capacity_teu,
            "Capacity basis mismatch",
        )
        require(
            ref.get("departure_utc")
            == trip.departure_at.isoformat().replace("+00:00", "Z")
            and ref.get("arrival_utc")
            == trip.arrival_at.isoformat().replace("+00:00", "Z"),
            "Trip/time binding mismatch",
        )
    seen = set()
    expected_components = sum(
        len(row.components)
        for row in (*model.road_costs, *model.multimodal_costs, *model.trip_costs)
    )
    events = sidecar.get("cost_events", [])
    require(
        len(events) == expected_components,
        "Every cost component needs an event boundary",
    )
    expected = set()
    for kind, records in (
        ("ROAD", model.road_costs),
        ("MULTIMODAL", model.multimodal_costs),
        ("TRIP", model.trip_costs),
    ):
        for record in records:
            for component in record.components:
                expected.add(
                    (
                        kind,
                        getattr(record, "shipment", None),
                        getattr(record, "trip", None),
                        component.code,
                        component.amount_vnd,
                    )
                )
    supplied = {
        (
            row.get("alternative"),
            row.get("shipment"),
            row.get("trip"),
            row.get("component_code"),
            row.get("amount_vnd"),
        )
        for row in events
    }
    require(supplied == expected, "Cost event/component bijection or amount mismatch")
    for row in events:
        key = (
            row.get("alternative"),
            row.get("shipment"),
            row.get("trip"),
            row.get("event"),
        )
        require(
            all(row.get(k) for k in ("alternative", "event", "component_code"))
            and key not in seen,
            "Duplicate/undefined billing event",
        )
        require(
            not row.get("already_inside_bundle"),
            "Fee already included in bundle counted again",
        )
        seen.add(key)
    require(
        not (
            sidecar.get("barge_price_basis") == "PER_CONTAINER_BUNDLE"
            and any(j.fixed_vnd > 0 for j in model.model.trips)
        )
        or sidecar.get("fixed_cost_exclusion_evidence"),
        "MSC per-container plus charter fixed charge risks double count",
    )
    return {
        "status": "PASS_RESEARCH_POLICY_ONLY",
        "contract_version": model.contract_version,
        "logistics_ready": False,
        "milp_executed": False,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    snapshot = Snapshot()
    datasets = [
        ("IDENTITY", "identity-routing-v1-2026-11-22", "nodes.csv"),
        ("ROUTING", "identity-routing-v1-2026-11-22", "routes.csv"),
        ("ROAD_ACCESS", "road-access-v1-2026-11-23", "alternative_routes.csv"),
        ("HANDLING_PRICE", "handling-price-v1-2026-11-22", "fees.csv"),
        ("ROAD_PRICE", "road-price-v1-2026-11-23", "prices.csv"),
        ("BARGE_PRICE", "barge-price-v1-2026-11-23", "scenario_candidates.csv"),
        ("COST_MODEL", "cost-model-v1-2026-11-23", "scenario_results.csv"),
        ("SCHEDULE_TIME", "schedule-time-v1-2026-11-23", "scenario_times.csv"),
        ("CAPACITY", "capacity-v1-2026-11-23", "capacity_scenarios.csv"),
    ]
    inventory = []
    for group, bundle, name in datasets:
        rows = snapshot.rows(bundle, name)
        inventory.append(
            {
                "dataset": group,
                "file": f"data/research/{bundle}/{name}",
                "rows": len(rows),
                "fields": ";".join(rows[0]),
                "status": "HASH_VERIFIED_NOT_OPERATIONALLY_VERIFIED",
            }
        )
        if group == "ROAD_PRICE":
            require(
                len(rows) == 32
                and all(
                    r["price_status"] == "MISSING" and not r["price_vnd"] for r in rows
                ),
                "Preserve32 missing prices",
            )
    OUT.mkdir(exist_ok=True)

    def write(name, value):
        body = (json.dumps(value, indent=2, ensure_ascii=False) + "\n").encode("utf-8")
        if args.check:
            require(
                (OUT / name).read_bytes() == body, "Contract artifact differs: " + name
            )
        else:
            (OUT / name).write_bytes(body)

    write("f5-input.schema.json", F5Input.model_json_schema())
    write("source_inventory.json", inventory)
    write("source_lock.json", snapshot.used)
    write(
        "validation.json",
        {
            "schema": "EXPORTED_FROM_EXISTING_F5Input",
            "contract_version": "f5-offline.1",
            "datasets_read": len(inventory),
            "recovered_files_verified": len(snapshot.recovered),
            "source_data_export": "BLOCKED",
            "research_dataset": "BLOCKED_PENDING_EXPLICIT_TV1_FIXTURE_AND_POLICY",
            "missing_road_prices": 32,
            "logistics_ready": False,
            "milp_executed": False,
        },
    )
    print("PASS contract/schema/source audit; RESEARCH DATASET remains BLOCKED")


if __name__ == "__main__":
    main()
