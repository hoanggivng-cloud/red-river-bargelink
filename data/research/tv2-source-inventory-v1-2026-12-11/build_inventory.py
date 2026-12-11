from __future__ import annotations

import argparse
import csv
import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
OUT = Path(__file__).with_name("source_inventory.csv")
MANIFEST = Path(__file__).with_name("manifest.json")

DATASETS = [
    {
        "dataset_key": "locations.data18c",
        "category": "Locations",
        "version": "node-coordinate-review-v1-2026-12-10 / DATA-18C",
        "source_branch": "origin/docs/tv2-data18-clean-coordinate-review",
        "source_branch_sha": "eeab7c339e0651dda556540d9859f74413965ed7",
        "artifact_revision_commit": "eeab7c339e0651dda556540d9859f74413965ed7",
        "artifact_path": "data/research/node-coordinate-review-v1-2026-12-10/coordinate_decisions.csv",
        "manifest_path": "data/research/node-coordinate-review-v1-2026-12-10/manifest.json",
        "expected_sha256": "35a0321d17cef2c372959737909d05e77c4fd283365cb042ae8f314336c8c1aa",
        "verification_summary": "12 RESEARCH_APPROVED; 12 PENDING; 0 field-verified; logistics_ready=false",
        "import_readiness": "Live locations API/React; estimated and inactive; not operational",
        "in_consolidated_branch": True,
        "current_live_status": "DATA-18C live path implemented and verified",
        "notes": "11 user-selected without primary coordinate source; PORT001_BERTH midpoint derived from HICT notice; coordinate CSV remains the eeab7c3 snapshot; package manifest test checksum finalized at f5969c49041b4cdb0f7235f7a25b45eaddba63f2 (no source-data change)",
    },
    {
        "dataset_key": "routes.road-final",
        "category": "Routes",
        "version": "road-final-review-v1-2026-12-10",
        "source_branch": "origin/feature/tv2-road-final",
        "source_branch_sha": "6523906f195460422f27852097978d3388cd6301",
        "artifact_revision_commit": "6523906f195460422f27852097978d3388cd6301",
        "artifact_path": "data/research/road-final-review-v1-2026-12-10/route_review.csv",
        "manifest_path": "data/research/road-final-review-v1-2026-12-10/manifest.json",
        "expected_sha256": "08803390620ad2ab3e2d2ebd696013b4e7e076ea5e3d81c7ddd1ee2e4ee52aaa",
        "verification_summary": "16 PENDING; 7 UNVERIFIED; 7 RESTRICTED; 2 BLOCKED_ORIGIN_CONNECTOR; 0 logistics-ready",
        "import_readiness": "Research-only table; retain route candidate and restriction labels",
        "in_consolidated_branch": True,
        "current_live_status": "Imported to read-only research API and React panel",
        "notes": "OSM-derived distances are candidate values, not operational route approval",
    },
    {
        "dataset_key": "routes.road-legal-hict",
        "category": "Routes",
        "version": "road-legal-review-v1-2026-12-10",
        "source_branch": "origin/feature/tv2-road-legal",
        "source_branch_sha": "c99c788a7d2d9e3eb4b5406c9bdc9570b987bca9",
        "artifact_revision_commit": "c99c788a7d2d9e3eb4b5406c9bdc9570b987bca9",
        "artifact_path": "data/research/road-legal-review-v1-2026-12-10/hict_routes.csv",
        "manifest_path": "data/research/road-legal-review-v1-2026-12-10/manifest.json",
        "expected_sha256": "5944fcabf3f9b2a2807be19de3b8723c9ef3d14df6edf1f4eaaf978e78b73cc8",
        "verification_summary": "8 PENDING; 8 NOT_DEMONSTRATED; 0 logistics-ready",
        "import_readiness": "Research-only supplement; legal feasibility remains unverified",
        "in_consolidated_branch": True,
        "current_live_status": "Imported to read-only research API and React panel",
        "notes": "HICT-bound subset; preserves legal assessment, named road sequence, and research flags",
    },
    {
        "dataset_key": "tariffs.barge-price",
        "category": "Tariffs",
        "version": "barge-price-v1-2026-11-23",
        "source_branch": "origin/feat/tv2-logistics-data",
        "source_branch_sha": "089da23ec686b9ccefc2f6d5007cac3eb8b7c908",
        "artifact_revision_commit": "6a98e5e101cdfad31eff0bcea2d3ad1d470dbfc7",
        "artifact_path": "data/research/barge-price-v1-2026-11-23/tariffs.csv",
        "manifest_path": "data/research/barge-price-v1-2026-11-23/manifest.json",
        "expected_sha256": "42c5f181b2c9a18b3250d42b2d97bcf311029b08fc8ad2f1523f7bdaafe1a56a",
        "verification_summary": "4 DOCUMENT_TEXT_CONFIRMED_APPLICABILITY_PENDING; 4 logistics_ready=false",
        "import_readiness": "Blocked for operational tariff API: USD basis and applicability/FX unresolved",
        "in_consolidated_branch": True,
        "current_live_status": "Inventory only; no operational tariff rows imported",
        "notes": "Published validity does not establish current booking applicability or VND conversion; package manifest Source Lock v2 revision 4bc98f1b0893005bb56a4642d5c27c9b0e08f8eb; source CSV unchanged",
    },
    {
        "dataset_key": "tariffs.road-price",
        "category": "Tariffs",
        "version": "road-price-v1-2026-11-23",
        "source_branch": "origin/feat/tv2-logistics-data",
        "source_branch_sha": "089da23ec686b9ccefc2f6d5007cac3eb8b7c908",
        "artifact_revision_commit": "6a98e5e101cdfad31eff0bcea2d3ad1d470dbfc7",
        "artifact_path": "data/research/road-price-v1-2026-11-23/prices.csv",
        "manifest_path": "data/research/road-price-v1-2026-11-23/manifest.json",
        "expected_sha256": "cdce568c18d5701ece39a327bf5ef149602a5e2e103da92332a2661e016b6500",
        "verification_summary": "32 MISSING road prices; 32 logistics_ready=false",
        "import_readiness": "Blocked: no road price values to map into BieuPhi",
        "in_consolidated_branch": True,
        "current_live_status": "Inventory only; no tariff rows imported",
        "notes": "No prices inferred from distance or route candidates; package manifest Source Lock v2 revision 4bc98f1b0893005bb56a4642d5c27c9b0e08f8eb; source CSV unchanged",
    },
    {
        "dataset_key": "tariffs.handling-price",
        "category": "Tariffs",
        "version": "handling-price-v1-2026-11-22",
        "source_branch": "origin/feat/tv2-logistics-data",
        "source_branch_sha": "089da23ec686b9ccefc2f6d5007cac3eb8b7c908",
        "artifact_revision_commit": "6a98e5e101cdfad31eff0bcea2d3ad1d470dbfc7",
        "artifact_path": "data/research/handling-price-v1-2026-11-22/fees.csv",
        "manifest_path": "data/research/handling-price-v1-2026-11-22/manifest.json",
        "expected_sha256": "6f544b62fd62f9ed3889e32c385297bd1a5a5a6694c95fd8fdf901321cb2f326",
        "verification_summary": "48 PUBLISHED source fees; all 48 logistics_ready=false",
        "import_readiness": "Research only: applicability, inclusion boundary, and VAT treatment unresolved",
        "in_consolidated_branch": True,
        "current_live_status": "Inventory only; no operational tariff rows imported",
        "notes": "Published amount does not mean applicable to this shipment or outside bundled tariffs; package manifest Source Lock v2 revision 4bc98f1b0893005bb56a4642d5c27c9b0e08f8eb; source CSV unchanged",
    },
    {
        "dataset_key": "time.data19",
        "category": "Time parameters",
        "version": "TIME_PARAMETERS_V1 / DATA-19A-19F / 2026-12-08",
        "source_branch": "origin/feature/tv2-data19-clean-handoff",
        "source_branch_sha": "8d3b09826e761bd28c2ea5da85ce2080831c7efb",
        "artifact_revision_commit": "8d3b09826e761bd28c2ea5da85ce2080831c7efb",
        "artifact_path": "data/research/time-parameters-v1-2026-12-08/time_parameters.csv",
        "manifest_path": "data/research/time-parameters-v1-2026-12-08/manifest.json",
        "expected_sha256": "a74fca42cb121f04cb7c40633a833c990c8336f13525daa5e7a650c0eef3eff7",
        "verification_summary": "35 rows; 0 real-verified durations; 16 synthetic; 10 missing; 7 real-unverified; 1 estimated; 1 N/A",
        "import_readiness": "Blocked from optimizer/time API: operational Monte Carlo not ready",
        "in_consolidated_branch": True,
        "current_live_status": "Inventory only; no time values imported into operational tables",
        "notes": "DATA-19A raw branch has same file SHA; clean handoff is the consolidated ancestor",
    },
    {
        "dataset_key": "emissions.data20a",
        "category": "Emission factors",
        "version": "emission-factors-v1-2026-12-08 / DATA-20A",
        "source_branch": "origin/feature/tv2-data20a-clean-handoff",
        "source_branch_sha": "98435a6a4cd48a413383ea4d138655632009c584",
        "artifact_revision_commit": "02711363ba2e58c5f9489b7881eb1cd893fcbe30",
        "artifact_path": "data/research/emission-factors-v1-2026-12-08/emission_parameters.csv",
        "manifest_path": "data/research/emission-factors-v1-2026-12-08/manifest.json",
        "expected_sha256": "2310b0a837c609a0db6577c24ce079fbe12beb0ba5d29c053074678596c52ede",
        "verification_summary": "38 rows; 18 real-verified references, 4 estimated, 1 real-unverified, 15 missing; 16 pending approval",
        "import_readiness": "Reference/research only: applicability, Viet Nam boundary, vehicle class, and mass inputs unresolved",
        "in_consolidated_branch": True,
        "current_live_status": "Inventory only; not connected to optimizer or operational emissions API",
        "notes": "The emission branch original and clean handoff contain the same CSV SHA",
    },
]

FIELDS = [
    "dataset_key", "category", "version", "source_branch", "source_branch_sha",
    "artifact_revision_commit", "artifact_path", "artifact_sha256", "manifest_path",
    "manifest_sha256", "record_count", "verification_summary", "import_readiness",
    "in_consolidated_branch", "current_live_status", "notes",
]


def build() -> list[dict[str, object]]:
    rows: list[dict[str, object]] = []
    for dataset in DATASETS:
        artifact = ROOT / dataset["artifact_path"]
        manifest = ROOT / dataset["manifest_path"]
        raw = artifact.read_bytes()
        actual_hash = hashlib.sha256(raw).hexdigest()
        if actual_hash != dataset["expected_sha256"]:
            raise SystemExit(f"SHA-256 mismatch: {dataset['artifact_path']}")
        manifest_value = json.loads(manifest.read_text(encoding="utf-8"))
        if not manifest_value:
            raise SystemExit(f"Empty source manifest: {dataset['manifest_path']}")
        with artifact.open(encoding="utf-8-sig", newline="") as stream:
            count = sum(1 for _ in csv.DictReader(stream))
        rows.append({
            **{key: value for key, value in dataset.items() if key != "expected_sha256"},
            "artifact_sha256": actual_hash,
            "manifest_sha256": hashlib.sha256(manifest.read_bytes()).hexdigest(),
            "record_count": count,
        })
    return rows


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    rows = build()
    if args.check:
        with OUT.open(encoding="utf-8", newline="") as stream:
            existing = list(csv.DictReader(stream))
        expected = [{key: str(row[key]) for key in FIELDS} for row in rows]
        if existing != expected:
            raise SystemExit("TV2 source inventory is stale; rebuild it from the pinned source snapshots.")
        expected_manifest = {
            "package_id": "TV2_SOURCE_INVENTORY_V1",
            "snapshot_date": "2026-12-11",
            "source_inventory_sha256": hashlib.sha256(OUT.read_bytes()).hexdigest(),
            "source_entry_count": len(rows),
            "source_packages": sorted({str(row["version"]) for row in rows}),
        }
        if json.loads(MANIFEST.read_text(encoding="utf-8")) != expected_manifest:
            raise SystemExit("TV2 source inventory manifest is stale.")
        print(f"PASS: {len(rows)} TV2 source inventory entries match pinned hashes and counts")
        return
    with OUT.open("w", encoding="utf-8", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=FIELDS, lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)
    manifest = {
        "package_id": "TV2_SOURCE_INVENTORY_V1",
        "snapshot_date": "2026-12-11",
        "source_inventory_sha256": hashlib.sha256(OUT.read_bytes()).hexdigest(),
        "source_entry_count": len(rows),
        "source_packages": sorted({str(row["version"]) for row in rows}),
    }
    MANIFEST.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8", newline="\n")
    print(f"Wrote {len(rows)} entries to {OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
