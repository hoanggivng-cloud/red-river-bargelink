import json
from pathlib import Path

import pytest

FIXTURES = Path(__file__).resolve().parent / "fixtures"


def load_fixture(name: str) -> tuple[bytes, dict]:
    """Return (file bytes, ground truth) for tests/fixtures/<name>.*."""
    gt = json.loads((FIXTURES / f"{name}.json").read_text(encoding="utf-8"))
    path = next(p for p in FIXTURES.glob(f"{name}.*") if p.suffix != ".json")
    return path.read_bytes(), gt


@pytest.fixture
def fixture():
    return load_fixture
