from fastapi.testclient import TestClient

from main import app


def test_health_returns_liveness_status() -> None:
    with TestClient(app) as client:
        response = client.get("/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_health_rejects_post() -> None:
    with TestClient(app) as client:
        response = client.post("/health")

    assert response.status_code == 405
