"""Derive the two TV4 review tables from verified experiment outputs.

Reads comparison.csv, removed_edges.csv and paths.json written by
run_experiment.py. Does not reload the graph or recompute any route.
"""
import csv
import json
from pathlib import Path

OUT = Path(__file__).resolve().parent
TOLERANCE_KM = 1e-6


def read(name):
    with (OUT / name).open(encoding='utf-8', newline='') as f:
        return list(csv.DictReader(f))


def write(name, rows):
    with (OUT / name).open('w', encoding='utf-8', newline='') as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0]))
        w.writeheader()
        w.writerows(rows)


def change_class(row):
    if row['status'] == 'UNROUTABLE':
        return 'UNROUTABLE'
    if row['status'] != 'SUCCESS':
        return 'ERROR'
    return 'CHANGED' if abs(float(row['delta_km'])) > TOLERANCE_KM else 'UNCHANGED'


def main():
    comparison = read('comparison.csv')
    removed = read('removed_edges.csv')
    paths = json.loads((OUT / 'paths.json').read_text(encoding='utf-8'))
    by = {(r['scenario'], r['route_id']): r for r in comparison}
    excluded = {(r['u'], r['v'], r['key']) for r in removed}

    usage = {}
    for name, edges in paths.items():
        scenario, route_id = name.split('/', 1)
        if scenario != 'baseline':
            continue
        for e in edges:
            ident = (e['u'], e['v'], e['key'])
            if ident in excluded:
                usage.setdefault(ident, []).append(route_id)

    routes = []
    for r in (x for x in comparison if x['scenario'] == 'baseline'):
        rid = r['route_id']
        strict = by[('strict', rid)]
        hits = [e for e in paths['baseline/' + rid] if (e['u'], e['v'], e['key']) in excluded]
        routes.append(dict(
            route_id=rid, origin_id=r['origin_id'], dest_id=r['dest_id'],
            routes_csv_km=r['official_km'], baseline_recomputed_km=r['experiment_km'],
            baseline_match=r['baseline_match'], strict_km=strict['experiment_km'],
            delta_km=strict['delta_km'], delta_percent=strict['delta_percent'],
            strict_status=strict['status'], change_class=change_class(strict),
            baseline_restricted_edges=len(hits),
            baseline_restricted_length_m=f"{sum(e['length'] for e in hits):.3f}",
            specific_permission_km=by[('specific_permission_sensitivity', rid)]['experiment_km'],
            conditional_closed_km=by[('conditional_closed_sensitivity', rid)]['experiment_km'],
        ))
    write('route_comparison.csv', routes)

    write('restricted_edges.csv', [
        dict(r, used_by_baseline_routes=';'.join(usage.get((r['u'], r['v'], r['key']), [])))
        for r in removed])


if __name__ == '__main__':
    main()
