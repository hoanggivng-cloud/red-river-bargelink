"""Build DATA-18R node coordinate review tables (deterministic, review-only)."""
import csv
import json
import math
import sys
from pathlib import Path

WT = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).resolve().parents[3]

PKG = WT / "data/research/node-coordinate-review-v1-2026-12-10"
EV = PKG / "evidence"
EV.mkdir(parents=True, exist_ok=True)


def read(p):
    with open(p, encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


def write(p, rows, fields):
    with open(p, "w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=fields, lineterminator="\n")
        w.writeheader()
        w.writerows(rows)


def hav(a, b):
    r = 6371008.8
    la1, lo1, la2, lo2 = map(math.radians, (a[0], a[1], b[0], b[1]))
    h = math.sin((la2 - la1) / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin((lo2 - lo1) / 2) ** 2
    return 2 * r * math.asin(math.sqrt(h))


def dms(d, m, s):
    return d + m / 60 + s / 3600


def seg_dist(p, a, b):
    # local equirectangular metres around p
    k = math.cos(math.radians(p[0]))
    def xy(q):
        return ((q[1] - p[1]) * 111320 * k, (q[0] - p[0]) * 110574)
    ax, ay = xy(a)
    bx, by = xy(b)
    dx, dy = bx - ax, by - ay
    t = max(0.0, min(1.0, -(ax * dx + ay * dy) / (dx * dx + dy * dy)))
    return math.hypot(ax + t * dx, ay + t * dy)


# --- official HICT berth table, 700/TB-HICT page 3, WGS-84 column ---
HICT = [
    ("B1", (20, 48, 9.53), (106, 54, 22.20)),
    ("B1'", (20, 47, 59.02), (106, 54, 28.77)),
    ("B2", (20, 47, 48.50), (106, 54, 35.33)),
    ("B3", (20, 48, 8.71), (106, 54, 20.71)),
    ("B4", (20, 48, 6.23), (106, 54, 16.23)),
]
hict = {}
rows = []
for pid, la, lo in HICT:
    lat, lon = round(dms(*la), 6), round(dms(*lo), 6)
    hict[pid] = (lat, lon)
    rows.append({
        "point_id": pid, "crs": "WGS-84", "lat_dms": "%d°%02d'%05.2f\"" % la,
        "lon_dms": "%d°%02d'%05.2f\"" % lo, "latitude": f"{lat:.6f}", "longitude": f"{lon:.6f}",
        "source_doc": "700/TB-HICT 2025-05-15", "page": "3",
        "table": "Bảng tọa độ tuyến bến cảng Container", "transcription": "MANUAL_FROM_SCANNED_PAGE",
    })
write(EV / "hict_berth_coordinates_wgs84.csv", rows, list(rows[0]))
b3, b4 = hict["B3"], hict["B4"]
mid1a = (round((b3[0] + b4[0]) / 2, 6), round((b3[1] + b4[1]) / 2, 6))

base = {r["node_id"]: r for r in read(WT / "data/processed/nodes_candidates.csv")}
res = {r["node_id"]: r for r in read(WT / "data/research/identity-routing-v1-2026-11-22/nodes.csv")}
snaps = {r["node_id"]: r for r in read(WT / "data/research/identity-routing-v1-2026-11-22/snaps.csv")}
osm = json.load(open(EV / "osm_context_2026-10-23.json", encoding="utf-8"))["nodes"]

ORDER = ["KCN001", "KCN002", "KCN003", "KCN004", "KCN005", "KCN006", "KCN007", "KCN008",
         "ICD001_GATE", "ICD001_BERTH", "PORT001_GATE", "PORT001_BERTH"]

# review decisions (from OSM + imagery + official sources; see README)
DEC = {
    "KCN001": ("KEEP_2026-11-22", "PENDING", "ROAD_ACCESS_REFERENCE",
               "22/11 inside OSM way/597872887 'Khu công nghiệp Quế Võ', 5 m from Đường N3-1; baseline lies in a vacant lot 1.6 km west, also inside polygon"),
    "KCN002": ("KEEP_2026-11-22", "PENDING", "ROAD_ACCESS_REFERENCE",
               "both inside OSM way/597920929 'KCN Quế Võ II'; 22/11 on tertiary road near Võ Văn Kiệt entrance; no gate mapped"),
    "KCN003": ("KEEP_2026-11-22", "PENDING", "ROAD_ACCESS_REFERENCE",
               "inside OSM way/1184113104 'KCN Quế Võ III' on Tuyến 5; OSM barrier=gate 6-24 m; snap 62.5 m to trunk"),
    "KCN004": ("KEEP_2026-11-22", "PENDING", "ROAD_ACCESS_REFERENCE",
               "inside OSM way/598146230 'KCN Yên Phong - Giai đoạn 1' on Đường YP2-1; common gate not identified"),
    "KCN005": ("KEEP_2026-11-22_WITH_CONDITION", "PENDING", "ROAD_ACCESS_REFERENCE",
               "22/11 lies 404 m outside OSM way/1257183934 'KCN Yên Phong II C'; imagery shows it at the junction of the park's main boulevard with the external road (entry junction), so the point is an access junction not inside the mapped park"),
    "KCN006": ("KEEP_2026-11-22_WITH_CONDITION", "PENDING", "ROAD_ACCESS_REFERENCE",
               "22/11 is 17.8 m outside OSM way/28473576 'KCN Tiên Sơn', inside 'Nút giao Tiên Sơn'; imagery: south end of park main road at expressway interchange; snap node 8831708687 is on oneway motorway_link way/326189311"),
    "KCN007": ("KEEP_2026-11-22", "PENDING", "ROAD_ACCESS_REFERENCE",
               "inside OSM way/642268651 'KCN Đại Đồng - Hoàn Sơn'; OSM gate 81 m"),
    "KCN008": ("KEEP_2026-11-22", "PENDING", "ROAD_ACCESS_REFERENCE",
               "inside OSM way/1265422032 'KCN Nam Sơn - Hạp Lĩnh'; gates ~130 m; snap 98 m to service road"),
    "ICD001_GATE": ("KEEP_2026-11-22", "PENDING", "TRUCK_GATE_CANDIDATE",
                    "22/11 is 57 m outside OSM way/973597471 'Công ty cổ phần Tân Cảng Quế Võ' and 44 m from QL18 trunk; consistent with a gate onto QL18 (official source: 'giáp với quốc lộ 18'); no OSM gate node; baseline is on the polygon edge"),
    "ICD001_BERTH": ("KEEP", "PENDING", "BARGE_BERTH_CANDIDATE",
                     "inside OSM way/973597471, 10.6 m from Sông Đuống water relation/11926088; official source: 'nằm trên hạ lưu sông Đuống'"),
    "PORT001_GATE": ("KEEP_2026-11-22", "PENDING", "TRUCK_GATE_CANDIDATE",
                     "both inside OSM relation/12582730 'Cảng Lạch Huyện' near secondary way/630945617; imagery shows gate canopies, 22/11 on road-side apron; HICT official layout legend 9 'Cổng vào cho xe đầu kéo' on landside; no official coordinate"),
    "PORT001_BERTH": ("REPLACE_WITH_OFFICIAL_1A", "OFFICIAL_SOURCE_DERIVED", "BARGE_BERTH",
                      "baseline is inside HICT container yard landward of berth line B1-B2 (not on a berth face); 22/11 is inside OSM relation/17013564 'Bến cảng số 3,4,5,6' (another terminal); 700/TB-HICT gives Cầu cảng số 1A (tàu, sà lan container) on line B3-B4 WGS-84"),
}

cmp_rows, prov_rows, osm_rows = [], [], []
for nid in ORDER:
    b = (float(base[nid]["latitude"]), float(base[nid]["longitude"]))
    r = (float(res[nid]["latitude"]), float(res[nid]["longitude"]))
    action, status, role, why = DEC[nid]
    prop = mid1a if nid == "PORT001_BERTH" else r
    row = {
        "node_id": nid, "node_name": res[nid]["name"], "node_type": res[nid]["type"],
        "baseline_lat": f"{b[0]:.6f}", "baseline_lon": f"{b[1]:.6f}",
        "research_2026_11_22_lat": f"{r[0]:.6f}", "research_2026_11_22_lon": f"{r[1]:.6f}",
        "proposed_lat": f"{prop[0]:.6f}", "proposed_lon": f"{prop[1]:.6f}",
        "dist_baseline_to_research_m": f"{hav(b, r):.1f}",
        "dist_research_to_proposed_m": f"{hav(r, prop):.1f}",
        "dist_baseline_to_proposed_m": f"{hav(b, prop):.1f}",
        "snap_osm_node_2026_11_22": snaps.get(nid, {}).get("osm_node", ""),
        "snap_distance_m_2026_11_22": snaps.get(nid, {}).get("snap_distance_m", ""),
        "proposed_role": role, "review_action": action, "review_status": status,
        "finding": why,
    }
    if nid == "PORT001_BERTH":
        row["finding"] += (f"; baseline->B1-B2 line {seg_dist(b, hict['B1'], hict['B2']):.0f} m,"
                           f" 22/11->B1-B2 line {seg_dist(r, hict['B1'], hict['B2']):.0f} m,"
                           f" 22/11->1A midpoint {hav(r, mid1a):.0f} m")
    cmp_rows.append(row)

    if nid == "PORT001_BERTH":
        prov = dict(source_url="https://hict.net.vn/thong-bao/ThongBaoFile/c4d29be4-e36e-4da0-bbd0-73209f8cc678.pdf",
                    publisher="Công ty TNHH Cảng Công-ten-nơ Quốc tế Hải Phòng (HICT)",
                    accessed_at="2026-12-09T20:40:33Z", source_type="official",
                    evidence_ref="data/research/node-coordinate-review-v1-2026-12-10/evidence/hict_700-TB-HICT_2025-05-15.pdf#page=3;data/research/node-coordinate-review-v1-2026-12-10/evidence/hict_berth_coordinates_wgs84.csv",
                    data_status="OFFICIAL_SOURCE_DERIVED",
                    verification_method="OFFICIAL_TABLE_TRANSCRIPTION+MIDPOINT_B3_B4+IMAGERY_FIT+OSM_CROSSCHECK",
                    limitations="midpoint of berth line B3-B4 derived by reviewer; not a barge mooring point confirmed by HICT; scanned PDF transcribed manually; PDF kept LOCAL_ONLY; not field-verified; production verification_status stays PENDING")
    else:
        prov = dict(source_url="",
                    publisher="User decision 2026-11-22 (TV1/TV2); cross-checked with OpenStreetMap contributors (ODbL) BBBike extract 2026-10-23",
                    accessed_at="", source_type="user_selected",
                    evidence_ref=res[nid]["identity_file"] + ";data/research/node-coordinate-review-v1-2026-12-10/evidence/osm_context_2026-10-23.json",
                    data_status="PENDING",
                    verification_method="OSM_FEATURE_CROSSCHECK+SATELLITE_IMAGERY_VIEW",
                    limitations="no official coordinate source; OSM is not field verification; " +
                    ("point outside mapped KCN polygon (entry junction); " if nid == "KCN005" else "") +
                    ("snap on oneway motorway_link, route direction must be checked; " if nid == "KCN006" else "") +
                    "gate/truck access not confirmed")
    prov_rows.append({"node_id": nid, "node_name": res[nid]["name"], "node_type": res[nid]["type"],
                      "latitude": f"{prop[0]:.6f}", "longitude": f"{prop[1]:.6f}", **prov})

    for ver, key in (("baseline", "baseline"), ("2026-11-22", "2026-11-22")):
        o = osm[nid].get(key)
        if o is None:
            continue
        named = o["named_industrial_or_port_areas"]
        hw = o["nearest_highways"][0] if o["nearest_highways"] else None
        gate = o["nearest_gates"][0] if o["nearest_gates"] else None
        wat = o["nearest_water"][0] if o["nearest_water"] else None
        osm_rows.append({
            "node_id": nid, "version": ver,
            "nearest_named_area_osm": named[0]["osm"] if named else "",
            "nearest_named_area_name": named[0]["tags"].get("name", "") if named else "",
            "nearest_named_area_dist_m": named[0]["dist_m"] if named else "",
            "nearest_highway_osm": hw["osm"] if hw else "", "nearest_highway_class": hw["tags"].get("highway", "") if hw else "",
            "nearest_highway_dist_m": hw["dist_m"] if hw else "",
            "nearest_gate_osm": gate["osm"] if gate else "", "nearest_gate_dist_m": gate["dist_m"] if gate else "",
            "nearest_water_osm": wat["osm"] if wat else "", "nearest_water_dist_m": wat["dist_m"] if wat else "",
        })

write(PKG / "coordinate_comparison.csv", cmp_rows, list(cmp_rows[0]))
write(PKG / "node_provenance.csv", prov_rows, list(prov_rows[0]))
write(PKG / "osm_feature_checks.csv", osm_rows, list(osm_rows[0]))

# affected routes
routes = read(WT / "data/processed/routes.csv")
moved = {r["node_id"]: float(r["dist_baseline_to_proposed_m"]) for r in cmp_rows}
aff = []
for rt in routes:
    ends = [rt["origin_id"], rt["dest_id"]]
    mv = [f"{n}:{moved[n]:.0f}m" for n in ends if moved.get(n, 0) > 0]
    flags = [n for n in ends if n in ("KCN005", "KCN006")]
    aff.append({
        "route_id": rt["route_id"], "dataset": "data/processed/routes.csv",
        "baseline_distance_km": rt["distance_km"],
        "endpoints_moved_vs_baseline": ";".join(mv),
        "impact": "RECOMPUTE_AFTER_APPROVAL" if mv else "NO_COORDINATE_CHANGE",
        "condition_flags": ";".join(flags),
        "note": "research distance for 22/11 points already exists in identity-routing-v1-2026-11-22/routes.csv (RESEARCH_APPROVED, PENDING); do not edit distance by hand",
    })
aff.append({
    "route_id": "WATERWAY_ICD001_BERTH_PORT001_BERTH", "dataset": "data/processed/waterway_research.csv",
    "baseline_distance_km": "", "endpoints_moved_vs_baseline": f"PORT001_BERTH:{moved['PORT001_BERTH']:.0f}m",
    "impact": "UPDATE_ENDPOINT_AFTER_APPROVAL", "condition_flags": "",
    "note": "no waterway distance computed yet (PENDING_VERIFICATION); use HICT 1A endpoint when the waterway leg is derived",
})
write(PKG / "affected_routes.csv", aff, list(aff[0]))
print("1A midpoint", mid1a)
for r in cmp_rows:
    print(r["node_id"], r["dist_baseline_to_research_m"], r["dist_research_to_proposed_m"], r["review_action"])
