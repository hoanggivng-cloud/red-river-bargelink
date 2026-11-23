"""Audit local F5 schema against TV2 inventory; never supplies model values.

Default writes only validation/f5-readiness-* artifacts. --check verifies freshness.
Exit 0 means audit completed/fresh, NOT that operational data is ready.
"""

import argparse
import ast
import csv
import hashlib
import io
import json
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_TV1 = ROOT / ".cache/worktrees/f5-offline"
PREFIX = ROOT / "data/validation/f5-readiness-2026-11-22"

# Each schema field has an explicit interpretation; new fields fail closed.
GROUPS = {
    "CODE_ONLY|CONTRACT|text": "F5Input.contract_version",
    "DECLARATION_REQUIRED|CONTRACT|text": "F5Input.data_status F5Input.generation_method "
    "ToyInput.status ToyInput.reason",
    "DECLARATION_REQUIRED|CONTRACT|integer seed": "F5Input.seed",
    "USER_INPUT_REQUIRED|SHIPMENTS|text": "F5Input.scenario_id Shipment.id Shipment.park Shipment.terminal "
    "Trip.id RoadCosts.shipment MultimodalCosts.trip TripCosts.trip "
    "Pair.shipment Pair.trip Lock.shipment Lock.option",
    "CANDIDATE_ONLY|IDENTITY|identifier": "ToyInput.industrial_parks ToyInput.icd ToyInput.terminal "
    "Trip.icd Trip.terminal",
    "POLICY_REQUIRED|POLICY|bps": "ToyInput.beta_bps",
    "POLICY_REQUIRED|POLICY|trip": "ToyInput.max_chartered_trips",
    "POLICY_REQUIRED|POLICY|kgCO2e": "ToyInput.emission_cap_kgco2e",
    "POLICY_REQUIRED|POLICY|VND/container": "Shipment.penalty_vnd_per_container",
    "USER_INPUT_REQUIRED|SHIPMENTS|container": "Shipment.n20 Shipment.n40",
    "USER_INPUT_REQUIRED|SHIPMENTS|UTC": "Shipment.ready_at Shipment.cutoff_at",
    "MISSING_TV2|ROAD_PRICE|VND/container": "Shipment.truck_vnd_per_container",
    "BLOCKED_TV1|EMISSIONS|kgCO2e/lot": "Shipment.truck_kgco2e Pair.kgco2e",
    "MISSING_TV2|SCHEDULE|UTC": "Trip.departure_at Trip.arrival_at",
    "MISSING_TV2|SCHEDULE|TEU": "Trip.capacity_teu",
    "MISSING_TV2|BARGE_PRICE|VND/trip": "Trip.fixed_vnd",
    "MISSING_TV2|SCHEDULE|boolean": "Trip.chartered",
    "MISSING_TV2|ACCOUNTING|VND/container": "Pair.multimodal_vnd_per_container",
    "BLOCKED_TV1|RISK|bps": "Pair.p_bps",
    "MISSING_TV2|TIME|h": "Pair.drayage_h Pair.terminal_buffer_h",
    "CODE_ONLY|ACCOUNTING|unit": "RoadCosts.basis TripCosts.basis",
    "MISSING_TV2|ACCOUNTING|VND": "CostComponent.amount_vnd",
    "DECLARATION_REQUIRED|ACCOUNTING|text": "CostComponent.code",
    "STRUCTURE_ONLY|CONTRACT|nested": "F5Input.model F5Input.road_costs F5Input.multimodal_costs "
    "F5Input.trip_costs ToyInput.shipments ToyInput.trips ToyInput.pairs "
    "RoadCosts.components TripCosts.components",
    "OPTIONAL_INPUT|POLICY|nested": "ToyInput.locks",
}
NOTES = {
    "Trip.capacity_teu": "Sức chở còn dùng được theo mùa; sandbox hiện từ chối số lẻ.",
    "Shipment.truck_kgco2e": "Tổng cả lô; không phải hệ số trên mỗi container.",
    "Pair.kgco2e": "Tổng cả lô trên phương án; schema chưa có phát thải cấp chuyến.",
    "Pair.p_bps": "Xác suất nhập sẵn; simulation.py còn stub; không suy từ lịch đúng giờ.",
    "Pair.drayage_h": "Số nguyên giờ; schema chưa nhận trực tiếp thời gian thực dạng lẻ.",
    "Pair.terminal_buffer_h": "Số nguyên giờ; cần chốt quy tắc chuyển đổi khi tích hợp.",
    "Shipment.truck_vnd_per_container": "Cùng đơn giá cho cả lô; 20 và 40 khác giá phải tách lô.",
    "Pair.multimodal_vnd_per_container": "Tổng phí biến đổi; fixed trip tính riêng một lần.",
    "F5Input.data_status": "Chỉ chấp nhận synthetic; không nhận real hoặc estimated.",
    "ToyInput.status": "Chỉ chấp nhận synthetic; không phải nhãn chứng minh dữ liệu thực.",
    "Shipment.cutoff_at": "Cut-off của đúng booking/cảng; không đồng nhất với ETD tàu biển.",
    "Shipment.penalty_vnd_per_container": "Chính sách/giả định chi phí; không mặc định bằng cước xe.",
}


def read_csv(path):
    with path.open(encoding="utf-8-sig", newline="") as stream:
        reader = csv.DictReader(stream)
        if len(reader.fieldnames or []) != len(set(reader.fieldnames or [])):
            raise ValueError(f"Duplicate columns: {path}")
        rows = list(reader)
    if any(None in row or any(v is None for v in row.values()) for row in rows):
        raise ValueError(f"Malformed CSV: {path}")
    return rows


def display_path(path):
    return (
        path.relative_to(ROOT).as_posix()
        if path.is_relative_to(ROOT)
        else path.as_posix()
    )


def schema_fields(path, wanted):
    tree = ast.parse(path.read_text(encoding="utf-8"))
    fields = {}
    for node in tree.body:
        if isinstance(node, ast.ClassDef) and node.name in wanted:
            for member in node.body:
                if isinstance(member, ast.AnnAssign):
                    fields[f"{node.name}.{member.target.id}"] = {
                        "type": ast.unparse(member.annotation),
                        "definition": f"{display_path(path)}:{member.lineno}",
                    }
    return fields


def render(tv1):
    src = tv1 / "services/optimizer/src/bargelink_optimizer"
    paths = [src / "f5_models.py", src / "toy_milp.py"]
    fields = schema_fields(
        paths[0],
        {
            "F5Input",
            "CostComponent",
            "RoadCosts",
            "MultimodalCosts",
            "TripCosts",
        },
    )
    fields.update(
        schema_fields(paths[1], {"ToyInput", "Shipment", "Trip", "Pair", "Lock"})
    )
    mapping = {}
    for spec, names in GROUPS.items():
        for name in names.split():
            if name in mapping:
                raise ValueError(f"Duplicate mapping: {name}")
            mapping[name] = spec.split("|")
    if fields.keys() != mapping.keys():
        raise ValueError(
            f"Schema drift: unmapped={fields.keys() - mapping.keys()}, "
            f"removed={mapping.keys() - fields.keys()}"
        )
    plan_path = ROOT / "data/f5_collection_plan.csv"
    plan = {r["work_id"]: r for r in read_csv(plan_path)}
    matrix = []
    for field, definition in fields.items():
        status, work, unit = mapping[field]
        matrix.append(
            {
                "field": field,
                "schema_type": definition["type"],
                "unit": unit,
                "status": status,
                "work_id": work,
                "owner": plan[work]["owner"],
                "current_evidence": (
                    "data/processed/nodes_candidates.csv"
                    if status == "CANDIDATE_ONLY"
                    else ""
                ),
                "action": plan[work]["subject"],
                "acceptance": plan[work]["acceptance"],
                "note": NOTES.get(field, ""),
                "definition": definition["definition"],
            }
        )
    inventory_names = [
        "processed/locations.csv",
        "processed/nodes_candidates.csv",
        "processed/nodes_pending.csv",
        "processed/routes.csv",
        "processed/waterway_research.csv",
        "source_registry.csv",
        "param_catalog.csv",
        "data_gaps.csv",
    ]
    inventory = {n: read_csv(ROOT / "data" / n) for n in inventory_names}
    registry = inventory["source_registry.csv"]
    catalog = inventory["param_catalog.csv"]
    issues = []

    def issue(group, key, reason):
        issues.append({"group": group, "key": key, "reason": reason})

    for name in ("raw/nodes.csv", "raw/routes.csv"):
        if not (ROOT / "data" / name).is_file():
            issue("A", name, "Thiếu bảng raw chuẩn; không tạo placeholder để đạt Gate.")
    for name, key in [
        ("source_registry.csv", "source_id"),
        ("param_catalog.csv", "param_id"),
        ("processed/nodes_candidates.csv", "node_id"),
        ("processed/routes.csv", "route_id"),
    ]:
        counts = Counter(r[key] for r in inventory[name])
        for value, count in counts.items():
            if not value or count != 1:
                issue("A", f"{name}:{value}", "Khóa trống hoặc trùng.")
    params = {r["param_id"]: r for r in catalog}
    status_map = {
        "official": "real",
        "company_web": "estimated",
        "article": "estimated",
        "derived": "estimated",
        "synthetic": "synthetic",
    }
    # Quote/numeric fidelity is exercised by the existing data tests, not inferred here.
    for row in registry:
        key = row["source_id"]
        param = params.get(row["param_id"])
        if param is None or param["unit"] != row["unit"]:
            issue("B", key, "param_id hoặc unit không khớp catalog.")
        if status_map.get(row["source_type"]) != row["status"]:
            issue("B", key, "source_type và status không khớp.")
        missing = [
            c
            for c in ("source_url", "accessed_at", "quote", "evidence_file")
            if not row[c]
        ]
        if missing:
            issue("C", key, "Thiếu " + ", ".join(missing))
        if row["evidence_file"] and not (ROOT / row["evidence_file"]).is_file():
            issue("C", key, "File evidence không tồn tại.")
    nodes = {r["node_id"] for r in inventory["processed/nodes_candidates.csv"]}
    for row in inventory["processed/routes.csv"]:
        if row["origin_id"] not in nodes or row["dest_id"] not in nodes:
            issue(
                "B",
                row["route_id"],
                "OD không thuộc candidates; chưa kiểm FK raw chuẩn.",
            )
    for row in catalog:
        if row["priority"] == "P0" and not any(
            r["param_id"] == row["param_id"] for r in registry
        ):
            issue("D", row["param_id"], "P0 trong catalog không có dòng nguồn.")
    for work in ("ROAD_PRICE", "HANDLING_PRICE", "BARGE_PRICE", "SCHEDULE", "TIME"):
        issue(
            "D",
            work,
            "Chưa có bộ dữ liệu vận hành áp dụng đúng tuyến trong inventory hiện tại.",
        )
    paths += [ROOT / "data" / n for n in inventory_names]
    paths += [plan_path, Path(__file__)]
    facts = {
        "audit_date": "2026-11-22",
        "scope": "local schema and inventory; no web collection",
        "operational_ready": False,
        "audit_success_is_readiness": False,
        "fields": len(matrix),
        "direct_field_status_counts": dict(Counter(r["status"] for r in matrix)),
        "note": "Đếm trường khai báo trực tiếp; RoadCosts được MultimodalCosts kế thừa. "
        "Số trường không phải tỷ lệ hoàn thành dự án.",
        "inventory_counts": {n: len(rows) for n, rows in inventory.items()},
        "registry_status_counts": dict(Counter(r["status"] for r in registry)),
        "incomplete_registry_rows": sum(
            not r["source_url"] or not r["accessed_at"] for r in registry
        ),
        "route_duration_present": sum(
            bool(r["duration_h"]) for r in inventory["processed/routes.csv"]
        ),
        "verified_candidates": sum(
            r["verification_status"] == "VERIFIED"
            for r in inventory["processed/nodes_candidates.csv"]
        ),
        "work_packages": list(plan.values()),
        "check_data_issues": issues,
        "limitations": [
            "Quote và numeric fidelity dựa vào bộ test hiện có; không audit lại từng quote ở script này.",
            "Không kiểm toán lại toàn graph hoặc toàn bộ manifest routing.",
            "Thông tin lô tuần và chính sách phải khai báo theo kịch bản, không thu như biểu phí.",
            "HANDLING_PRICE và WATERWAY là đầu vào upstream dù schema không có field riêng.",
        ],
        "input_sha256": {
            display_path(p): hashlib.sha256(p.read_bytes()).hexdigest() for p in paths
        },
    }
    stream = io.StringIO(newline="")
    writer = csv.DictWriter(stream, fieldnames=list(matrix[0]), lineterminator="\n")
    writer.writeheader()
    writer.writerows(matrix)
    return {
        Path(str(PREFIX) + ".csv"): stream.getvalue().encode("utf-8-sig"),
        Path(str(PREFIX) + ".json"): (
            json.dumps(facts, ensure_ascii=False, indent=2) + "\n"
        ).encode("utf-8"),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--tv1-root", type=Path, default=DEFAULT_TV1)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    outputs = render(args.tv1_root.resolve())
    for path, content in outputs.items():
        if args.check:
            if not path.is_file() or path.read_bytes() != content:
                raise SystemExit(f"STALE audit artifact: {path}")
        else:
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(content)
    print("Audit artifacts fresh." if args.check else "Audit artifacts written.")
    print(
        "Operational readiness: NOT READY. See matrix and report; no model values supplied."
    )


if __name__ == "__main__":
    main()
