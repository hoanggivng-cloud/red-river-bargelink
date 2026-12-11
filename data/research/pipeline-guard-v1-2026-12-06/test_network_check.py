"""Tests for network_check.py on synthetic mini-repos (stdlib only; no project data values are used)."""
from __future__ import annotations

import csv
import importlib.util
import tempfile
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("network_check", HERE / "network_check.py")
nc = importlib.util.module_from_spec(spec)
spec.loader.exec_module(nc)

IDS = sorted(nc.EXPECTED_NODES)


def write(path: Path, rows: list[dict], header: list[str]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8", newline="") as fh:
        w = csv.DictWriter(fh, fieldnames=header)
        w.writeheader()
        w.writerows(rows)


def build(root: Path, *, verified_nodes=False, dest="ICD001_GATE", lat="21.1", raw_class="OSM_NO_RESTRICTION_FOUND",
          admissibility="NO_STORED_OSM_RESTRICTION_FOUND_NOT_ACCESS_APPROVAL", routing="CANDIDATE_FOUND",
          op="NEEDS_VERIFICATION", n_routes=16) -> None:
    node_hdr = ["node_id", "latitude", "longitude", "verification_status"]
    nodes = [{"node_id": i, "latitude": lat, "longitude": "106.1", "verification_status": "PENDING"} for i in IDS]
    write(root / nc.PROCESSED / "nodes.csv", nodes if verified_nodes else [], node_hdr)
    write(root / nc.PROCESSED / "nodes_candidates.csv", nodes, node_hdr)
    write(root / nc.IDENTITY / "nodes.csv", nodes, node_hdr)
    route_ids = [f"R{i:02d}" for i in range(n_routes)]
    write(root / nc.PROCESSED / "routes.csv",
          [{"route_id": r, "origin_id": "KCN001", "dest_id": dest, "distance_km": "10", "truck_access_status": "UNVERIFIED",
            "verification_status": "PENDING"} for r in route_ids],
          ["route_id", "origin_id", "dest_id", "distance_km", "truck_access_status", "verification_status"])
    acc, alt = [], []
    for r in route_ids:
        for p in ("P20", "P40"):
            acc.append({"route_id": r, "profile_id": p, "original_distance_km": "10", "osm_path_classification": raw_class,
                        "blocked_edge_count": "0", "unknown_edge_count": "0", "operational_status": op, "logistics_ready": "false"})
            alt.append({"route_id": r, "profile_id": p, "alternative_distance_km": "10", "routing_status": routing,
                        "candidate_admissibility": admissibility, "blocked_edge_count": "0",
                        "operational_status": op, "logistics_ready": "false"})
    write(root / nc.ACCESS / "route_access.csv", acc, list(acc[0]))
    write(root / nc.ACCESS / "alternative_routes.csv", alt, list(alt[0]))


class NetworkCheckTests(unittest.TestCase):
    def run_case(self, **kw) -> dict:
        with tempfile.TemporaryDirectory() as d:
            build(Path(d), **kw)
            return nc.run(Path(d))

    def test_empty_verified_allowlist_is_blocked_not_pass(self):
        rep = self.run_case()
        self.assertEqual(rep["result"], "BLOCKED_BY_DATA")
        self.assertTrue(rep["blocked_by_data"][0].startswith("B4"))

    def test_no_label_is_ever_verified(self):
        rep = self.run_case(verified_nodes=True)
        self.assertEqual(rep["result"], "PASS")
        self.assertNotIn("VERIFIED", rep["access_label_counts"]["raw_label"])
        self.assertTrue(all(t["verified"] is False for t in rep["access"]))

    def test_restricted_and_unroutable_mapping(self):
        rep = self.run_case(raw_class="OSM_RESTRICTED", admissibility="UNDETERMINED_RESTRICTIONS")
        self.assertEqual(rep["access_label_counts"], {"raw_label": {"RESTRICTED": 32}, "candidate_label": {"RESTRICTED": 32}})
        rep = self.run_case(routing="UNROUTABLE")
        self.assertEqual(rep["access_label_counts"]["candidate_label"], {"UNROUTABLE": 32})

    def test_operational_claim_fails(self):
        self.assertEqual(self.run_case(op="VERIFIED")["result"], "FAIL")

    def test_fk_and_bbox_fail(self):
        self.assertEqual(self.run_case(dest="UNKNOWN_NODE")["result"], "FAIL")
        rep = self.run_case(lat="22.5")
        self.assertTrue(any(f.startswith("B9") for f in rep["fails"]))

    def test_route_count_must_be_16(self):
        self.assertEqual(self.run_case(n_routes=15)["result"], "FAIL")


if __name__ == "__main__":
    unittest.main()
