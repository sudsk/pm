from datetime import datetime, timezone

from fastapi.testclient import TestClient
from sqlalchemy.pool import StaticPool
from sqlmodel import Session, SQLModel, create_engine

from app.auth import SESSION_COOKIE, create_session
from app.db import get_session
from app.main import app
from app.models import Board, BoardColumn, Card, User


def test_get_board_requires_auth():
    response = TestClient(app).get("/api/board")
    assert response.status_code == 401


def test_get_board_500s_cleanly_when_no_user_is_seeded():
    # A valid session but a database with no seeded user/board (e.g.
    # init_db() hasn't run against this DATABASE_URL yet) must not crash
    # with an unhandled AttributeError - it should 500 cleanly instead.
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    SQLModel.metadata.create_all(engine)

    def get_session_override():
        with Session(engine) as session:
            yield session

    app.dependency_overrides[get_session] = get_session_override
    token = create_session()

    try:
        test_client = TestClient(app, raise_server_exceptions=False)
        test_client.cookies.set(SESSION_COOKIE, token)
        response = test_client.get("/api/board")
        assert response.status_code == 500
    finally:
        app.dependency_overrides.clear()


def test_get_board_returns_seeded_columns(client):
    response = client.get("/api/board")
    assert response.status_code == 200
    body = response.json()
    assert [c["title"] for c in body["columns"]] == ["To Do", "In Progress", "Review", "Done"]
    assert body["cards"] == {}


def test_rename_column(client):
    board = client.get("/api/board").json()
    column_id = board["columns"][0]["id"]

    response = client.patch(f"/api/columns/{column_id}", json={"title": "Backlog"})
    assert response.status_code == 200
    assert response.json()["columns"][0]["title"] == "Backlog"


def test_rename_missing_column_404(client):
    response = client.patch("/api/columns/999999", json={"title": "Nope"})
    assert response.status_code == 404


def test_create_and_read_card(client):
    board = client.get("/api/board").json()
    column_id = board["columns"][0]["id"]

    response = client.post(
        "/api/cards", json={"column_id": int(column_id), "title": "Write tests", "description": "for real"}
    )
    assert response.status_code == 200
    body = response.json()
    assert len(body["columns"][0]["cardIds"]) == 1
    card_id = body["columns"][0]["cardIds"][0]
    assert body["cards"][card_id] == {
        "id": card_id,
        "title": "Write tests",
        "description": "for real",
    }


def test_create_card_defaults(client):
    board = client.get("/api/board").json()
    column_id = board["columns"][0]["id"]

    response = client.post("/api/cards", json={"column_id": int(column_id)})
    body = response.json()
    card_id = body["columns"][0]["cardIds"][0]
    assert body["cards"][card_id]["title"] == "New card"
    assert body["cards"][card_id]["description"] == ""


def test_create_card_in_missing_column_404(client):
    response = client.post("/api/cards", json={"column_id": 999999, "title": "x"})
    assert response.status_code == 404


def test_update_card(client):
    board = client.get("/api/board").json()
    column_id = board["columns"][0]["id"]
    card_id = client.post("/api/cards", json={"column_id": int(column_id)}).json()["columns"][0][
        "cardIds"
    ][0]

    response = client.patch(f"/api/cards/{card_id}", json={"title": "Updated"})
    assert response.status_code == 200
    assert response.json()["cards"][card_id]["title"] == "Updated"
    assert response.json()["cards"][card_id]["description"] == ""


def test_update_missing_card_404(client):
    response = client.patch("/api/cards/999999", json={"title": "x"})
    assert response.status_code == 404


def test_delete_card_resequences_remaining(client):
    board = client.get("/api/board").json()
    column_id = int(board["columns"][0]["id"])

    ids = []
    for title in ["A", "B", "C"]:
        body = client.post("/api/cards", json={"column_id": column_id, "title": title}).json()
        ids = body["columns"][0]["cardIds"]

    first_card_id = ids[0]
    response = client.delete(f"/api/cards/{first_card_id}")
    assert response.status_code == 200
    body = response.json()
    remaining_ids = body["columns"][0]["cardIds"]
    assert first_card_id not in remaining_ids
    assert [body["cards"][cid]["title"] for cid in remaining_ids] == ["B", "C"]


def test_delete_missing_card_404(client):
    response = client.delete("/api/cards/999999")
    assert response.status_code == 404


def test_move_card_within_column_reorders(client):
    board = client.get("/api/board").json()
    column_id = int(board["columns"][0]["id"])

    ids = []
    for title in ["A", "B", "C"]:
        body = client.post("/api/cards", json={"column_id": column_id, "title": title}).json()
        ids = body["columns"][0]["cardIds"]

    # Move "A" (first) to position 2 (end)
    response = client.patch(f"/api/cards/{ids[0]}/move", json={"column_id": column_id, "position": 2})
    assert response.status_code == 200
    body = response.json()
    reordered = body["columns"][0]["cardIds"]
    assert [body["cards"][cid]["title"] for cid in reordered] == ["B", "C", "A"]


def test_move_card_across_columns(client):
    board = client.get("/api/board").json()
    todo_id = int(board["columns"][0]["id"])
    in_progress_id = int(board["columns"][1]["id"])

    card_body = client.post("/api/cards", json={"column_id": todo_id, "title": "Movable"}).json()
    card_id = card_body["columns"][0]["cardIds"][0]

    response = client.patch(
        f"/api/cards/{card_id}/move", json={"column_id": in_progress_id, "position": 0}
    )
    assert response.status_code == 200
    body = response.json()
    assert body["columns"][0]["cardIds"] == []
    assert body["columns"][1]["cardIds"] == [card_id]


def test_move_card_to_missing_column_404(client):
    board = client.get("/api/board").json()
    column_id = int(board["columns"][0]["id"])
    card_id = client.post("/api/cards", json={"column_id": column_id}).json()["columns"][0][
        "cardIds"
    ][0]

    response = client.patch(f"/api/cards/{card_id}/move", json={"column_id": 999999, "position": 0})
    assert response.status_code == 404


def test_routes_scoped_to_owners_board(client):
    # Create a second board (and column/card) that the authenticated user does not own.
    engine = client.engine
    now = datetime.now(timezone.utc)
    with Session(engine) as session:
        other_user = User(username="other", password_hash="unused", created_at=now)
        session.add(other_user)
        session.commit()
        session.refresh(other_user)

        other_board = Board(user_id=other_user.id, created_at=now)
        session.add(other_board)
        session.commit()
        session.refresh(other_board)

        other_column = BoardColumn(board_id=other_board.id, title="Other", position=0, created_at=now)
        session.add(other_column)
        session.commit()
        session.refresh(other_column)

        other_card = Card(
            column_id=other_column.id,
            title="Not yours",
            position=0,
            created_at=now,
            updated_at=now,
        )
        session.add(other_card)
        session.commit()
        session.refresh(other_card)

        other_column_id = other_column.id
        other_card_id = other_card.id

    assert client.patch(f"/api/columns/{other_column_id}", json={"title": "Hijack"}).status_code == 404
    assert client.patch(f"/api/cards/{other_card_id}", json={"title": "Hijack"}).status_code == 404
    assert client.delete(f"/api/cards/{other_card_id}").status_code == 404
    assert (
        client.post("/api/cards", json={"column_id": other_column_id, "title": "x"}).status_code == 404
    )
