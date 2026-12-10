"""Exercise the actual F5 schema with TV2 research cases; no dataset writes."""

import json
import re
from copy import deepcopy
from pathlib import Path

import pytest
from jsonschema import Draft202012Validator, FormatChecker

ROOT = Path(__file__).resolve().parents[2]
BASE = (
    ROOT
    / "data/research/research-dataset-v1-2026-11-24/runs/base-control-approved-v1-2026-11-24/f5_input.json"
)
SCHEMA = ROOT / "services/optimizer/src/bargelink_optimizer/f5-input.schema.json"


def validator():
    return Draft202012Validator(
        json.loads(SCHEMA.read_text(encoding="utf-8")), format_checker=FormatChecker()
    )


def test_base_is_valid_in_the_actual_f5_schema():
    validator().validate(json.loads(BASE.read_text(encoding="utf-8")))


@pytest.mark.parametrize(
    "case",
    [
        "research_label",
        "missing_emission",
        "missing_time",
        "fractional_emission",
        "mode_b",
        "factor_instead_of_coefficient",
        "invalid_timestamp_type",
        "missing_provenance",
    ],
)
def test_research_cannot_be_silently_coerced_to_f5(case):
    value = deepcopy(json.loads(BASE.read_text(encoding="utf-8")))
    if case == "research_label":
        value["data_status"] = "CANDIDATE_PENDING_REVIEW"
    elif case == "missing_emission":
        value["model"]["pairs"][0]["kgco2e"] = None
    elif case == "missing_time":
        value["model"]["pairs"][0]["drayage_h"] = None
    elif case == "fractional_emission":
        value["model"]["shipments"][0]["truck_kgco2e"] = 1.5
    elif case == "mode_b":
        value["model"]["trips"][0]["fixed_kgco2e"] = 1
    elif case == "factor_instead_of_coefficient":
        value["model"]["pairs"][0]["emission_factor_g_per_tkm"] = 1
    elif case == "invalid_timestamp_type":
        value["model"]["trips"][0]["departure_at"] = 1
    else:
        del value["generation_method"]
    assert list(validator().iter_errors(value)), case


def test_backend_data_labels_do_not_encode_research_approval():
    schema = (ROOT / "apps/backend/prisma/schema.prisma").read_text(encoding="utf-8")
    body = re.search(r"enum DataLabel\s*\{([^}]+)\}", schema).group(1)
    labels = set(re.findall(r"^\s*([a-z_]+)\s*$", body, re.MULTILINE))
    assert labels == {"real", "estimated", "synthetic"}
    # A label alone cannot carry pending approval, evidence hashes or activation.
    adapter = (ROOT / "apps/backend/src/plans/planning-research-base.ts").read_text(
        encoding="utf-8"
    )
    assert "fc3e23a7981204816446db86a5fdba9edbfab9cc157a3c24616e2ccaa5a8f15a" in adapter
    assert "verifyPlanningResearchSourcePackage" in adapter
