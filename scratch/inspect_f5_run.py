import json
import sys
from pathlib import Path

# Add worktree optimizer src to path
sys.path.insert(0, str(Path(r"E:\DATTSM\.cache\worktrees\f5-offline\services\optimizer\src").resolve()))

from bargelink_optimizer.f5_models import F5Input, OfflinePlan
from bargelink_optimizer.milp import solve_plan
from bargelink_optimizer.validator import validate_plan
from bargelink_optimizer.f7_baselines import evaluate_baseline

input_path = Path(r"E:\DATTSM\data\research\research-dataset-v1-2026-11-24\runs\base-control-approved-v1-2026-11-24\f5_input.json")
raw_data = json.loads(input_path.read_text(encoding="utf-8"))
f5_inp = F5Input.model_validate(raw_data)

print(f"Scenario: {f5_inp.scenario_id}")
print(f"Contract version: {f5_inp.contract_version}")
print(f"Seed: {f5_inp.seed}")
print(f"Total shipments: {len(f5_inp.model.shipments)}")
print(f"Total pairs: {len(f5_inp.model.pairs)}")
print(f"Total trips: {len(f5_inp.model.trips)}")

shipments_info = []
for s in f5_inp.model.shipments:
    shipments_info.append({
        "id": s.id,
        "park": s.park,
        "terminal": s.terminal,
        "n20": s.n20,
        "n40": s.n40,
        "containers": s.count,
        "teu": s.teu,
        "ready_at": s.ready_at.isoformat(),
        "cutoff_at": s.cutoff_at.isoformat(),
        "truck_vnd_per_container": s.truck_vnd_per_container,
        "penalty_vnd_per_container": s.penalty_vnd_per_container,
        "truck_kgco2e": s.truck_kgco2e,
    })

print(f"Total containers: {sum(s['containers'] for s in shipments_info)}")
print(f"Total TEU: {sum(s['teu'] for s in shipments_info)}")
print(f"20ft containers: {sum(s['n20'] for s in shipments_info)}")
print(f"40ft containers: {sum(s['n40'] for s in shipments_info)}")

# Solve F5
res = solve_plan(f5_inp)
print(f"F5 Solve status: {res.get('solve_status')}")
plan = res.get('plan')
print(f"Expected cost VND: {plan.get('expected_cost_vnd') if plan else None}")
print(f"Opened trips: {plan.get('opened_trips') if plan else None}")
print(f"Solver details: {res.get('solver')}")
print(f"Validator checked: {res.get('validator', {}).get('checked')}, valid: {res.get('validator', {}).get('valid')}, violations: {res.get('validator', {}).get('violations')}")

# Trips load
trip_loads = res.get('validator', {}).get('trip_loads')
print("Trip loads:", trip_loads)

# Baselines
print("\n--- BASELINES ---")
for b_name in ["ALL_ROAD", "ALL_MULTIMODAL", "GREEDY"]:
    b_res = evaluate_baseline(f5_inp, b_name)
    print(f"Baseline {b_name}: status={b_res.get('status')}, feasible={b_res.get('feasible')}, cost={b_res.get('cost')}, violations={b_res.get('violations')}, metrics={b_res.get('metrics')}")
