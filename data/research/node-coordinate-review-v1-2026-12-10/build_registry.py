"""Write the package-local transcription, param_catalog and source_registry for DATA-18R.

Review-only: these rows document the proposed PORT001_BERTH coordinate and the official
HICT points it is derived from. They do not change data/processed or data/source_registry.csv.
"""
import csv
from pathlib import Path

PKG = Path(__file__).resolve().parent
EV = PKG / "evidence"
REL = "data/research/node-coordinate-review-v1-2026-12-10"
URL = "https://hict.net.vn/thong-bao/ThongBaoFile/c4d29be4-e36e-4da0-bbd0-73209f8cc678.pdf"
ACC = "2026-12-09T20:40:33Z"
PUB = "2025-05-15"

pts = list(csv.DictReader(open(EV / "hict_berth_coordinates_wgs84.csv", encoding="utf-8", newline="")))
P = {p["point_id"]: p for p in pts}

md = [
    "# Transcription – 700/TB-HICT, page 3, WGS-84 column",
    "",
    "Source: " + URL,
    "Publisher: HICT (Thông báo số 700/TB-HICT ngày 15/05/2025, điều kiện khai thác bến cảng TC-HICT)",
    "Accessed: " + ACC,
    "Evidence: evidence/hict_700-TB-HICT_2025-05-15.pdf (scanned; text layer empty; transcribed manually by the reviewer).",
    "",
    "Page 3 heading: Bảng tọa độ tuyến bến cảng Container",
    "",
    "| TT | N (WGS-84) | E (WGS-84) |",
    "|---|---|---|",
]
for p in pts:
    md.append(f"| {p['point_id']} | {p['lat_dms']} | {p['lon_dms']} |")
md += [
    "",
    "Page 3 text: Cầu cảng số 1A tiếp nhận tàu, sà lan container có trọng tải đến 3.200DWT",
    "",
    "Page 3 sketch: B3–B4 is the berth face of 'Bến số 1A' at the north-west end; B1–B1'–B2 is the main quay (berths 1, 2).",
    "The scan prints the WGS-84 N values without the degree sign (e.g. 2048'08.71\"); they are read as 20°48'08.71\".",
    "The VN-2000 column of the same table is not used (it plots on land in imagery).",
    "",
]
(EV / "hict_berth_coordinates_wgs84.md").write_text("\n".join(md), encoding="utf-8", newline="\n")

cat, reg = [], []
for pid in ("B3", "B4"):
    p = P[pid]
    for field, dmsk in (("latitude", "lat_dms"), ("longitude", "lon_dms")):
        param = f"D18R.HICT_{pid}.{field}"
        cat.append({"param_id": param, "name": field, "node_id": "PORT001_BERTH", "unit": "degree",
                    "data_type": "decimal", "priority": "P1", "owner": "TV2"})
        reg.append({
            "source_id": f"SRC_D18R_HICT_{pid}_{field.upper()}", "param_id": param, "node_id": "PORT001_BERTH",
            "field": field, "value": p[field], "min": "", "mode": "", "max": "", "unit": "degree",
            "source_url": URL, "accessed_at": ACC, "published_at": PUB, "effective_at": PUB,
            "quote": f"| {pid} | {p['lat_dms']} | {p['lon_dms']} |",
            "evidence_file": f"{REL}/evidence/hict_berth_coordinates_wgs84.md",
            "source_type": "official", "status": "real", "confidence_level": "high", "owner": "TV2",
            "note": f"WGS-84 DMS {p[dmsk]} converted to decimal degrees (d+m/60+s/3600, 6 dp); manual transcription of scanned page 3, original PDF in evidence/hict_700-TB-HICT_2025-05-15.pdf",
        })
cmp = {r["node_id"]: r for r in csv.DictReader(open(PKG / "coordinate_comparison.csv", encoding="utf-8", newline=""))}
pb = cmp["PORT001_BERTH"]
for field, key in (("latitude", "proposed_lat"), ("longitude", "proposed_lon")):
    param = f"D18R.PORT001_BERTH.{field}"
    cat.append({"param_id": param, "name": field, "node_id": "PORT001_BERTH", "unit": "degree",
                "data_type": "decimal", "priority": "P0", "owner": "TV2"})
    reg.append({
        "source_id": f"SRC_D18R_PORT001_BERTH_{field.upper()}", "param_id": param, "node_id": "PORT001_BERTH",
        "field": field, "value": pb[key], "min": "", "mode": "", "max": "", "unit": "degree",
        "source_url": URL, "accessed_at": ACC, "published_at": PUB, "effective_at": PUB,
        "quote": "Cầu cảng số 1A tiếp nhận tàu, sà lan container có trọng tải đến 3.200DWT",
        "evidence_file": f"{REL}/evidence/hict_berth_coordinates_wgs84.md",
        "source_type": "derived", "status": "estimated", "confidence_level": "medium", "owner": "TV2",
        "note": "PROPOSED, not applied: midpoint of official WGS-84 berth line B3-B4 (SRC_D18R_HICT_B3_*, SRC_D18R_HICT_B4_*), arithmetic mean of decimal degrees, 6 dp; production verification_status stays PENDING until owner approval",
    })


def write(path, rows):
    with open(path, "w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0]), lineterminator="\n")
        w.writeheader()
        w.writerows(rows)


write(PKG / "param_catalog.csv", cat)
write(PKG / "source_registry.csv", reg)
