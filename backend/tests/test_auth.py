from fastapi.testclient import TestClient

from app.main import app


def test_login_success_and_me():
    client = TestClient(app)
    response = client.post("/api/login", json={"username": "user", "password": "password"})
    assert response.status_code == 200

    me_response = client.get("/api/me")
    assert me_response.status_code == 200
    assert me_response.json() == {"authenticated": True}


def test_login_failure():
    client = TestClient(app)
    response = client.post("/api/login", json={"username": "user", "password": "wrong"})
    assert response.status_code == 401


def test_me_requires_session():
    client = TestClient(app)
    response = client.get("/api/me")
    assert response.status_code == 401


def test_logout_clears_session():
    client = TestClient(app)
    client.post("/api/login", json={"username": "user", "password": "password"})

    logout_response = client.post("/api/logout")
    assert logout_response.status_code == 200

    me_response = client.get("/api/me")
    assert me_response.status_code == 401
