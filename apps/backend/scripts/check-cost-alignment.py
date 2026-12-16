"""Explicit live research acceptance probe; creates 3 synthetic plans, no data imports.

Run from repo root: python apps/backend/scripts/check-cost-alignment.py
Uses only Nest public research APIs. Saves evidence under ignored .cache.
"""
import csv
import json
import urllib.error
import urllib.request
from pathlib import Path
from uuid import uuid4

BASE = 'http://127.0.0.1:3000/api/v1'
MODEL = 'tlc-alignment-experimental-v1-2026-12-14'
OUT = Path('.cache/cost-alignment/live')
OUT.mkdir(parents=True, exist_ok=True)


def http(path, body=None):
    req = urllib.request.Request(BASE+path, data=None if body is None else json.dumps(body).encode(), headers={'Content-Type': 'application/json'})
    try:
        with urllib.request.urlopen(req, timeout=100) as response:
            return response.status, json.load(response)
    except urllib.error.HTTPError as error:
        return error.code, json.load(error)


status, scenarios = http('/research-planning/scenarios')
assert status == 200, scenarios
scenario = next(s for s in scenarios if s['id'] == 'HYB_MEDIUM_WET_R3')
cases = []
for variant, mode, cap in [('BASE', 'cheapest', None), ('ROAD_TERMINAL_BUNDLED', 'cheapest', None), ('BASE', 'balanced', 9525)]:
    saved = OUT/(variant+'_'+mode+'.json')
    key = json.loads(saved.read_text(encoding='utf-8'))['request']['idempotencyKey'] if saved.exists() else str(uuid4())
    request = dict(scenarioId=scenario['id'], shipmentIds=[s['id'] for s in scenario['shipments']], mode=mode, betaBps=1000, costModelId=MODEL, costVariant=variant, idempotencyKey=key)
    if cap is not None:
        request['epsilonKgco2e'] = cap
    status, plan = http('/research-planning/plans', request)
    assert status == 201 and plan['status'] == 'succeeded', plan
    status, comparison = http('/research-planning/plans/'+plan['id']+'/cost-comparison')
    assert status == 200, comparison
    assert comparison['inputHash'] == plan['inputSnapshot']['inputHash']
    assert comparison['counts'] == dict(lots=26, containers=53, teu=87)
    assert comparison['milp']['plan']['verification']['violations'] == []
    expected = '286169080' if variant == 'ROAD_TERMINAL_BUNDLED' else '352269640'
    assert plan['totalCostVnd'] == expected
    assert comparison['comparison']['all_road']['verification']['violations'] == ([] if cap is None else ['R7: emissions exceeded'])
    for key, metrics in [('allRoad', comparison['comparison']['all_road']['metrics']), ('milp', comparison['milp']['plan']['metrics'])]:
        total = sum(int(r['amountVnd']) for r in comparison['costDetails'][key])
        if key == 'milp':
            total += sum(int(r['cost_vnd']) for r in comparison['costDetails']['fixedTrips'])
        assert total == int(metrics['total_cost_vnd']), (key, total, metrics)
    # Replay does not dispatch/save another plan.
    status, replay = http('/research-planning/plans', request)
    assert status == 201 and replay['id'] == plan['id'], replay
    status, read = http('/plans/'+plan['id'])
    assert status == 200 and read == plan
    status, allocations = http('/plans/'+plan['id']+'/allocations?limit=100')
    assert status == 200 and allocations['meta']['total'] == 26
    name = variant+'_'+mode
    (OUT/(name+'.json')).write_text(json.dumps(dict(request=request, plan=plan, comparison=comparison), ensure_ascii=False, indent=2), encoding='utf-8')
    with (OUT/(name+'-costs.csv')).open('w', encoding='utf-8-sig', newline='') as f:
        writer = csv.writer(f)
        writer.writerow(['alternative','shipment','trip','cost','basis','quantity','unitVnd','amountVnd','status','sources'])
        for key in ('allRoad','milp'):
            for line in comparison['costDetails'][key]:
                writer.writerow([key,line['shipmentId'],line['tripId'],line['name'],line['basis'],line['quantity'],line['unitAmountVnd'],line['amountVnd'],line['status'],';'.join(line['sourceIds'])])
        for fixed in comparison['costDetails']['fixedTrips']:
            writer.writerow(['milp','',''+fixed['trip_id'],'Opened trip fixed','PER_TRIP',1,fixed['cost_vnd'],fixed['cost_vnd'],'ASSUMED','Hybrid/F4 profile'])
    cases.append(dict(planId=plan['id'], variant=variant, mode=mode, inputHash=comparison['inputHash'], metrics=comparison['milp']['plan']['metrics'], allRoad=comparison['comparison']['all_road']['metrics'], delta=comparison['comparison']['delta'], allRoadViolations=comparison['comparison']['all_road']['verification']['violations']))

by_code = {s['referenceCode'].rsplit('_',1)[1]:s['id'] for s in scenario['shipments']}
trip = next(t['id'] for t in scenario['trips'] if t['code'].endswith('_J1'))
selection = dict(scenarioId=scenario['id'], shipmentIds=[by_code['L002']], tripId=trip, betaBps=1000, profileId='TLC_RESEARCH_SEPARATE_V1', costModelId=MODEL)
status, f4 = http('/research-planning/total-cost', selection)
assert status in (200, 201), (status, f4.get('message'))
assert f4['assessment']['roadCostVnd'] == '12880400'
assert f4['assessment']['multimodalCostVnd'] == '11703920'
assert f4['assessment']['breakevenMinContainers'] == 1
assert f4['fixedTripCostVnd'] == '0'
status, cohort = http('/research-planning/total-cost', {**selection, 'shipmentIds':[by_code['L002'],by_code['L016']]})
assert status in (200, 201), (status, cohort.get('message'))
assert cohort['risk']['costVnd'] == '72000'
assert cohort['assessment']['breakevenMinContainers'] is None
status, unrepresentable = http('/research-planning/total-cost', {**selection, 'shipmentIds':[by_code['L002'],by_code['L011'],by_code['L016']]})
assert status == 400 and 'precision' in str(unrepresentable), unrepresentable
charter_trip = next(t['id'] for t in scenario['trips'] if t['code'].endswith('_C1'))
status, charter = http('/research-planning/total-cost', {**selection, 'shipmentIds':[by_code['L002'],by_code['L011']], 'tripId':charter_trip})
assert status in (200,201), (status,charter.get('message'))
assert charter['fixedTripCostVnd'] == '109200000'
assert charter['result']['barge_trips'] == 1
assert charter['assessment']['breakevenMinContainers'] == 46
thresholds = {s['variant']:s['assessment']['breakevenMinContainers'] for s in charter['sensitivity']}
assert thresholds['CHARTER_LOW'] == 37 and thresholds['CHARTER_HIGH'] == 55
status, legacy_f4 = http('/research-planning/total-cost', {k:v for k,v in {**selection, 'shipmentIds':[by_code['L002'],by_code['L016']]}.items() if k != 'costModelId'})
assert status in (200, 201) and legacy_f4['risk']['costVnd'] == '108000'
# The old F5 plan remains in its original scope and cannot masquerade as TLC.
status, legacy = http('/plans/5baa276e-38d1-42ab-8109-71ad7639dc94')
if status == 200:
    assert legacy['totalCostVnd'] == '287041000'
    assert http('/research-planning/plans/'+legacy['id']+'/cost-comparison')[0] == 404

(OUT/'f4.json').write_text(json.dumps(dict(single=f4, cohort=cohort, originalCohort=legacy_f4, charter=charter, unrepresentable=unrepresentable), ensure_ascii=False, indent=2), encoding='utf-8')
(OUT/'summary.json').write_text(json.dumps(cases, ensure_ascii=False, indent=2), encoding='utf-8')
print(json.dumps(cases, ensure_ascii=False, indent=2))
