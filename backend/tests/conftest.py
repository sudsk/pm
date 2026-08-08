import os

os.environ.setdefault("DATABASE_URL", "sqlite://")

from datetime import datetime, timezone

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.pool import StaticPool
from sqlmodel import Session, SQLModel, create_engine

from app.db import get_session
from app.main import app
from app.models import Board, BoardColumn, User


@pytest.fixture()
def client():
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    SQLModel.metadata.create_all(engine)

    now = datetime.now(timezone.utc)
    with Session(engine) as session:
        user = User(username="user", password_hash="unused", created_at=now)
        session.add(user)
        session.commit()
        session.refresh(user)

        board = Board(user_id=user.id, created_at=now)
        session.add(board)
        session.commit()
        session.refresh(board)

        for position, title in enumerate(["To Do", "In Progress", "Review", "Done"]):
            session.add(
                BoardColumn(board_id=board.id, title=title, position=position, created_at=now)
            )
        session.commit()

    def get_session_override():
        with Session(engine) as session:
            yield session

    app.dependency_overrides[get_session] = get_session_override

    test_client = TestClient(app)
    test_client.post("/api/login", json={"username": "user", "password": "password"})
    test_client.engine = engine

    yield test_client

    app.dependency_overrides.clear()
