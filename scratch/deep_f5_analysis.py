import json
import sys
from pathlib import Path
from fractions import Fraction
from datetime import timedelta

sys.path.insert(0, str(Path(r"E:\DATTSM\.cache\worktrees\f5-offline\services\optimizer\src").resolve()))

from bargelink_optimizer.f5_models import F5Input
from bargelink_optimizer.milp import solve_plan
from bargelink_optimizer.validator import validate_plan
from bargelink_optimizer.toy_validator import emissions

input_path = Path(r"E:\DATTSM\data\research\research-dataset-v1-2026-11-24\runs\base-control-approved-v1-2026-11-24\f5_input.json")
raw_data = json.loads(input_path.read_text(encoding="utf-8"))
inp = F5Input.model_validate(raw_data)
model = inp.model

res = solve_plan(inp)
plan = res["plan"]
assignments = {a["shipment_id"]: a for a in plan["assignments"]}

# Inspect all pairs and eligibility
pairs_by_shipment = {}
for p in model.pairs:
    pairs_by_shipment.setdefault(p.shipment, {})[p.trip] = p

trips_by_id = {j.id: j for j in model.trips}
road_costs = {r.shipment: r for r in inp.road_costs}
multimodal_costs = {(r.shipment, r.trip): r for r in inp.multimodal_costs}

print("=== 16 SHIPMENTS DETAILED BREAKDOWN ===")
total_cost = 0
total_co2 = 0
total_penalty = Fraction(0)
total_cash = Fraction(0)

shipment_rows = []
container_rows = []

container_idx = 1
for s in model.shipments:
    a = assignments[s.id]
    mode = a["option"]
    trip_id = a["trip_id"]
    
    # check pair info
    p_info = pairs_by_shipment[s.id].get(trip_id) if trip_id else None
    
    # Cost calculation
    if mode == "ROAD":
        rc = road_costs[s.id]
        unit_cash = sum(c.amount_vnd for c in rc.components)
        unit_penalty = 0
        shipment_co2 = s.truck_kgco2e
        co2_per_container = shipment_co2 / s.count
    else:
        mc = multimodal_costs[(s.id, trip_id)]
        unit_cash = sum(c.amount_vnd for c in mc.components)
        unit_penalty = Fraction(s.penalty_vnd_per_container * p_info.p_bps, 10000)
        shipment_co2 = p_info.kgco2e
        co2_per_container = shipment_co2 / s.count
        
    unit_total = unit_cash + unit_penalty
    shipment_total = unit_total * s.count
    shipment_cash = unit_cash * s.count
    shipment_penalty = unit_penalty * s.count
    
    total_cost += shipment_total
    total_cash += shipment_cash
    total_penalty += shipment_penalty
    total_co2 += shipment_co2
    
    c_type = "20ft" if s.n20 > 0 else "40ft"
    teu_per_cont = 1 if c_type == "20ft" else 2
    
    shipment_rows.append({
        "shipment_id": s.id,
        "park": s.park,
        "type": c_type,
        "count": s.count,
        "teu": s.teu,
        "mode": mode,
        "trip_id": trip_id or "N/A",
        "unit_cash_vnd": int(unit_cash),
        "unit_penalty_vnd": float(unit_penalty),
        "unit_total_vnd": float(unit_total),
        "shipment_total_vnd": int(shipment_total),
        "co2_kg": shipment_co2
    })
    
    for c_sub in range(1, s.count + 1):
        container_rows.append({
            "container_index": container_idx,
            "container_id": f"{s.id}_C{c_sub}",
            "shipment_id": s.id,
            "origin_park": s.park,
            "container_type": c_type,
            "teu": teu_per_cont,
            "mode": mode,
            "assigned_trip": trip_id or "DIRECT_ROAD",
            "cash_cost_vnd": int(unit_cash),
            "expected_risk_penalty_vnd": float(unit_penalty),
            "total_expected_cost_vnd": float(unit_total),
            "co2_kg": co2_per_container
        })
        container_idx += 1

print(f"Total cost calculated: {total_cost} VND")
print(f"Total cash cost: {total_cash} VND")
print(f"Total penalty: {total_penalty} VND ({float(total_penalty):,.2f} VND)")
print(f"Total CO2: {total_co2} kgCO2e")

print("\n=== ALL-ROAD CO2 CALCULATION ===")
all_road_co2 = sum(s.truck_kgco2e for s in model.shipments)
print(f"ALL_ROAD total CO2: {all_road_co2} kgCO2e (Cap is {model.emission_cap_kgco2e}) -> Excess: {all_road_co2 - model.emission_cap_kgco2e} kg")

print("\n=== ELIGIBILITY OF ALL 32 PAIRS (16 shipments x 2 trips) ===")
for s in model.shipments:
    for j in model.trips:
        p = pairs_by_shipment[s.id][j.id]
        # check R3
        drayage_ok = (j.departure_at - s.ready_at).total_seconds() >= p.drayage_h * 3600
        cutoff_ok = j.arrival_at <= s.cutoff_at - timedelta(hours=p.terminal_buffer_h)
        terminal_ok = s.terminal == j.terminal
        r3_ok = drayage_ok and cutoff_ok and terminal_ok
        
        # check R4
        r4_ok = p.p_bps <= model.beta_bps
        
        reasons = []
        if not drayage_ok: reasons.append("DRAYAGE_FAIL")
        if not cutoff_ok: reasons.append(f"CUTOFF_FAIL(arr={j.arrival_at.isoformat()} > cutoff-buffer={s.cutoff_at - timedelta(hours=p.terminal_buffer_h)})")
        if not r4_ok: reasons.append(f"R4_RISK_FAIL(p={p.p_bps}bps > {model.beta_bps}bps)")
        
        status = "ELIGIBLE" if (r3_ok and r4_ok) else "INELIGIBLE"
        print(f"Pair ({s.id}, {j.id}): {status} [{' , '.join(reasons)}]")


print("\n=== SHIPMENTS PLAN AND EMISSIONS ===")
for r in shipment_rows:
    print(f"{r['shipment_id']:<15} {r['type']:<5} cnt={r['count']} teu={r['teu']} mode={r['mode']:<10} trip={r['trip_id']:<8} unit_cash={r['unit_cash_vnd']:,} penalty={r['unit_penalty_vnd']:,.0f} total_vnd={r['shipment_total_vnd']:,} co2={r['co2_kg']}")

print("\n=== SUMMARY METRICS ===")
barge_shipments = [r for r in shipment_rows if r['mode'] == 'MULTIMODAL']
road_shipments = [r for r in shipment_rows if r['mode'] == 'ROAD']
print(f"Barge shipments: {len(barge_shipments)}, containers: {sum(r['count'] for r in barge_shipments)}, TEU: {sum(r['teu'] for r in barge_shipments)}")
print(f"Road shipments: {len(road_shipments)}, containers: {sum(r['count'] for r in road_shipments)}, TEU: {sum(r['teu'] for r in road_shipments)}")
print(f"Total cost: {total_cost:,} VND")
print(f"Total CO2: {total_co2:,} kgCO2e (Cap: {model.emission_cap_kgco2e} kgCO2e)")

# Check Road Deadline scope vs 25 containers
print("\n=== ROAD DEADLINES VS 25 CONTAINERS ===")
for s in model.shipments:
    # check truck travel time
    # In tv1_parameters.approved.csv / tv2 routing, truck travel time is around 2.5h - 3.5h
    # ready_at to cutoff_at duration:
    duration_h = (s.cutoff_at - s.ready_at).total_seconds() / 3600
    print(f"Shipment {s.id}: type={'20ft' if s.n20 else '40ft'}, containers={s.count}, ready={s.ready_at.isoformat()}, cutoff={s.cutoff_at.isoformat()}, span={duration_h:.1f}h")
