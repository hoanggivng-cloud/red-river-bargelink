import json
import shutil
from collections import Counter
from pathlib import Path

import pytest

from bargelink_optimizer import hybrid_research as hybrid
from bargelink_optimizer.http_v2 import SCENARIO as HTTP_V2_SCENARIO
from bargelink_optimizer.research_base import SCENARIO as BASE_SCENARIO

ROOT = Path(__file__).resolve().parents[3]
REJECTED = {"HYB_MEDIUM_DRY_R4"} | {
    f"HYB_HIGH_{season}_R{replicate}"
    for season in ("DRY", "WET")
    for replicate in range(1, 6)
}


@pytest.fixture(scope="module")
def registry():
    return hybrid.load_registry(ROOT)


def copy_package(tmp_path: Path) -> Path:
    target = tmp_path / hybrid.PACKAGE_DIR
    shutil.copytree(ROOT / hybrid.PACKAGE_DIR, target)
    return tmp_path


def test_registry_exposes_exactly_the_allowlisted_scenarios(registry):
    assert [entry["scenario_id"] for entry in registry] == list(hybrid.SCENARIO_IDS)
    assert len(registry) == 30
    assert Counter(entry["demand_tier"] for entry in registry) == {
        "LOW": 10,
        "MEDIUM": 10,
        "HIGH": 10,
    }
    assert sum(entry["shipment_count"] for entry in registry) == 671
    assert sum(entry["container_count"] for entry in registry) == 1666
    assert sum(entry["teu"] for entry in registry) == 2694


def test_registry_keeps_rejected_scenarios_visible_with_their_reason(registry):
    status = {entry["scenario_id"]: entry["admission"] for entry in registry}
    assert {sid for sid, row in status.items() if row["status"] == "REJECTED"} == (
        REJECTED
    )
    for sid in REJECTED:
        assert status[sid] == {
            "status": "REJECTED",
            "reason": "conservative gross precheck failed",
            "classification": "TV1_ADMISSION_REJECTION",
        }
    admitted = [entry for entry in registry if entry["scenario_id"] not in REJECTED]
    assert len(admitted) == 19
    for entry in admitted:
        assert set(entry["evidence"]["modes"]) == set(hybrid.MODES)
        assert {row["solve_status"] for row in entry["evidence"]["modes"].values()} == {
            "OPTIMAL"
        }
    for entry in registry:
        if entry["scenario_id"] in REJECTED:
            assert entry["evidence"]["modes"] == {}


def test_registry_entries_carry_research_provenance(registry):
    entry = registry[0]
    assert entry["seed"] == 2026121101
    assert entry["season"] == "dry"
    assert entry["condition"]["data19_season_id"] == "S2_DRY_OPERATING"
    assert entry["condition"]["mapping_status"].startswith("ASSUMED_PENDING_TV5")
    wet = next(row for row in registry if row["season"] == "wet")
    assert wet["condition"]["data19_season_id"] == "S1_FLOOD_OPERATING"
    for row in registry:
        provenance = row["provenance"]
        assert provenance["logistics_ready"] is False
        assert provenance["verification_status"] == "NOT_VERIFIED_RESEARCH_ONLY"
        assert provenance["package_status"] == "RESEARCH_ONLY_NOT_VERIFIED"
        assert provenance["manifest_sha256"] == hybrid.MANIFEST_SHA256
        assert set(provenance["file_sha256"]) == set(hybrid.SCENARIO_FILES)


@pytest.mark.parametrize(
    "value",
    [
        "../research-dataset-v1-2026-11-24",
        "HYB_LOW_DRY_R1/../HYB_HIGH_DRY_R1",
        "hyb_low_dry_r1",
        "HYB_LOW_DRY_R6",
        "TV1_BASE_CONTROL_APPROVED_20261124",
        Path("HYB_LOW_DRY_R1"),
        None,
    ],
)
def test_unknown_identifiers_and_paths_are_refused(value):
    with pytest.raises(hybrid.HybridResearchError, match="unknown hybrid"):
        hybrid.load_scenario(ROOT, value)
    with pytest.raises(hybrid.HybridResearchError, match="unknown hybrid"):
        hybrid.run_scenario(ROOT, value)


def test_altered_scenario_file_is_refused(tmp_path):
    root = copy_package(tmp_path)
    path = root / hybrid.PACKAGE_DIR / "scenarios/HYB_LOW_DRY_R1/f5_input.json"
    payload = json.loads(path.read_text(encoding="utf-8"))
    payload["seed"] += 1
    path.write_text(json.dumps(payload), encoding="utf-8")
    with pytest.raises(hybrid.HybridResearchError, match="hash mismatch"):
        hybrid.load_scenario(root, "HYB_LOW_DRY_R1")
    with pytest.raises(hybrid.HybridResearchError, match="hash mismatch"):
        hybrid.run_scenario(root, "HYB_LOW_DRY_R1")


@pytest.mark.parametrize(
    "name", ["manifest.json", "scenario_index.csv", "solver_results.csv"]
)
def test_altered_package_level_artifacts_are_refused(tmp_path, name):
    root = copy_package(tmp_path)
    with (root / hybrid.PACKAGE_DIR / name).open("ab") as handle:
        handle.write(b"\n")
    with pytest.raises(hybrid.HybridResearchError, match="hash mismatch"):
        hybrid.load_registry(root)


def test_missing_scenario_file_is_refused(tmp_path):
    root = copy_package(tmp_path)
    (root / hybrid.PACKAGE_DIR / "scenarios/HYB_LOW_WET_R2/scenario.json").unlink()
    with pytest.raises(hybrid.HybridResearchError, match="missing research"):
        hybrid.load_registry(root)


@pytest.mark.parametrize("sid", sorted(set(hybrid.SCENARIO_IDS) - REJECTED))
def test_admitted_scenarios_reproduce_the_pinned_tv1_evidence(sid):
    run = hybrid.run_scenario(ROOT, sid)
    assert run["admission"]["status"] == "ADMITTED"
    assert set(run["runs"]) == set(hybrid.MODES)
    assert hybrid.compare_with_evidence(ROOT, run) == []
    for result in run["runs"].values():
        assert result["counts"]["violations"] == "0"
        assert result["counts"]["chartered_opened"] == "0"


@pytest.mark.parametrize("sid", sorted(REJECTED))
def test_rejected_scenarios_never_fall_back(sid):
    run = hybrid.run_scenario(ROOT, sid)
    assert run == {
        "scenario_id": sid,
        "admission": {
            "status": "REJECTED",
            "reason": "conservative gross precheck failed",
        },
        "runs": {},
    }
    assert hybrid.compare_with_evidence(ROOT, run) == []


def test_runs_are_deterministic():
    first = hybrid.run_scenario(ROOT, "HYB_MEDIUM_WET_R3")
    second = hybrid.run_scenario(ROOT, "HYB_MEDIUM_WET_R3")
    assert first == second


def test_comparison_reports_a_changed_result():
    run = hybrid.run_scenario(ROOT, "HYB_LOW_DRY_R1", modes=("cheapest",))
    run["runs"]["cheapest"]["counts"]["total_cost_vnd"] = "1"
    assert hybrid.compare_with_evidence(ROOT, run) == ["cheapest.total_cost_vnd"]


def test_http_v2_still_admits_only_the_pinned_base_control():
    assert HTTP_V2_SCENARIO == BASE_SCENARIO
    assert HTTP_V2_SCENARIO not in hybrid.SCENARIO_IDS


def test_frontend_preview_matches_the_verified_registry_export():
    committed = (ROOT / hybrid.PREVIEW_PATH).read_bytes()
    assert committed == hybrid.preview_bytes(ROOT)
    preview = json.loads(committed)
    assert preview["logistics_ready"] is False
    for entry in preview["scenarios"]:
        assert "assignments" not in json.dumps(entry)
