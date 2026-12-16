"""Every JSON example under contract/examples must parse with its model."""

import json
from pathlib import Path

import pytest
from pydantic import BaseModel, ValidationError

from bargelink_ocr.app import app
from bargelink_ocr.errors import ErrorBody
from bargelink_ocr.schemas import (
    EirRecord,
    ExtractedFields,
    ExtractResponse,
    TravelTimeRequest,
    TravelTimeResponse,
    ValidateResponse,
)

EXAMPLES = Path(__file__).resolve().parents[1] / "contract" / "examples"
MODELS: dict[str, type[BaseModel]] = {
    "extract-response": ExtractResponse,
    "validate-response": ValidateResponse,
    "error": ErrorBody,
    "travel-request": TravelTimeRequest,
    "travel-response": TravelTimeResponse,
}
FILES = sorted(EXAMPLES.glob("*.json"))


def test_has_enough_examples():
    assert len(FILES) >= 5
    assert {p.name.split(".")[0] for p in FILES} == set(MODELS)


@pytest.mark.parametrize("path", FILES, ids=lambda p: p.name)
def test_example_matches_schema(path):
    model = MODELS[path.name.split(".")[0]]
    model.model_validate_json(path.read_text(encoding="utf-8"))


@pytest.mark.parametrize("path", FILES, ids=lambda p: p.name)
def test_example_has_no_plate_or_customer_field(path):
    text = path.read_text(encoding="utf-8").lower()
    for forbidden in ("plate", "bien_so", "customer", "khach_hang"):
        assert forbidden not in text


def test_extract_examples_pending_and_blocking_means_not_confirmable():
    checked = 0
    for path in FILES:
        if not path.name.startswith("extract-response"):
            continue
        data = json.loads(path.read_text(encoding="utf-8"))
        for r in data["records"]:
            checked += 1
            assert r["status"] == "pending"
            if any(e["blocking"] for e in r["validation_errors"]):
                assert r["can_confirm"] is False
    assert checked >= 3


def test_unknown_field_rejected():
    with pytest.raises(ValidationError):
        ExtractedFields.model_validate({"license_plate": "X"})


def test_confirmed_not_allowed_in_ocr_record():
    base = {
        "page": 1,
        "extracted_fields": {},
        "confidence_by_field": {},
        "validation_errors": [],
        "suggestions": [],
        "needs_review_fields": [],
        "review_required": False,
        "review_reasons": [],
        "can_confirm": True,
    }
    EirRecord.model_validate({**base, "status": "pending"})
    with pytest.raises(ValidationError):
        EirRecord.model_validate({**base, "status": "confirmed"})


def _normalize_upload_schema(spec: dict) -> dict:
    # FastAPI versions vary on format="binary" and/or contentMediaType for UploadFile.
    normalized = json.loads(json.dumps(spec))
    file_prop = (
        normalized.get("components", {})
        .get("schemas", {})
        .get("Body_extract_v1_extract_post", {})
        .get("properties", {})
        .get("file")
    )
    if isinstance(file_prop, dict):
        assert "format" in file_prop or "contentMediaType" in file_prop
        file_prop.pop("format", None)
        file_prop.pop("contentMediaType", None)
    return normalized


def test_openapi_json_matches_app():
    saved = json.loads((EXAMPLES.parent / "openapi.json").read_text(encoding="utf-8"))
    assert _normalize_upload_schema(saved) == _normalize_upload_schema(app.openapi())
