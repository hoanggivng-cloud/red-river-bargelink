from concurrent.futures import ThreadPoolExecutor
from types import SimpleNamespace

from fastapi.testclient import TestClient

from bargelink_ocr import engine
from bargelink_ocr.app import app


def test_concurrent_first_requests_load_one_predictor(monkeypatch):
    import time

    calls = []
    predictor = object()

    def create():
        calls.append(1)
        time.sleep(0.02)
        return predictor

    monkeypatch.setattr(engine, "_cached", None)
    monkeypatch.setattr(engine, "_override", None)
    monkeypatch.setattr(engine, "extras_installed", lambda: True)
    monkeypatch.setattr(
        engine, "import_module", lambda _: SimpleNamespace(PaddleEngine=create)
    )
    with ThreadPoolExecutor(max_workers=8) as pool:
        results = list(pool.map(lambda _: engine.get_engine(), range(8)))
    assert all(result is predictor for result in results)
    assert len(calls) == 1


def test_failed_model_initialization_returns_private_503_and_can_retry(
    monkeypatch, fixture
):
    def fail():
        raise RuntimeError("secret document or cache location")

    monkeypatch.setattr(engine, "_cached", None)
    monkeypatch.setattr(engine, "_override", None)
    monkeypatch.setattr(engine, "extras_installed", lambda: True)
    module = SimpleNamespace(PaddleEngine=fail)
    monkeypatch.setattr(engine, "import_module", lambda _: module)
    data, _ = fixture("port_image_jpg")
    response = TestClient(app).post(
        "/v1/extract",
        files={"file": ("image.jpg", data)},
        data={"file_id": "init-failure"},
    )
    assert response.status_code == 503
    assert response.json()["code"] == "OCR_ENGINE_UNAVAILABLE"
    assert "secret" not in response.text
    assert engine._cached is None
    sentinel = object()
    module.PaddleEngine = lambda: sentinel
    assert engine.get_engine() is sentinel
