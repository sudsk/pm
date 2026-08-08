import hashlib
import os
from datetime import datetime, timezone
from pathlib import Path

from sqlalchemy import event
from sqlalchemy.pool import StaticPool
from sqlmodel import Session, SQLModel, create_engine, select

from app.auth import PASSWORD, USERNAME
from app.models import Board, BoardColumn, User

DEFAULT_COLUMN_TITLES = ["To Do", "In Progress", "Review", "Done"]

DATABASE_URL = os.environ.get("DATABASE_URL")
if DATABASE_URL is None:
    DATA_DIR = Path(__file__).resolve().parent.parent / "data"
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    DATABASE_URL = f"sqlite:///{DATA_DIR / 'app.db'}"

_connect_args = {"check_same_thread": False}
_is_memory = DATABASE_URL in ("sqlite://", "sqlite:///:memory:")
engine = create_engine(
    DATABASE_URL,
    connect_args=_connect_args,
    poolclass=StaticPool if _is_memory else None,
)


@event.listens_for(engine, "connect")
def _enable_foreign_keys(dbapi_connection, _connection_record):
    cursor = dbapi_connection.cursor()
    cursor.execute("PRAGMA foreign_keys=ON")
    cursor.close()


def get_session():
    with Session(engine) as session:
        yield session


def seed_default_user_and_board(session: Session) -> None:
    now = datetime.now(timezone.utc)

    user = session.exec(select(User).where(User.username == USERNAME)).first()
    if user is None:
        user = User(
            username=USERNAME,
            password_hash=hashlib.sha256(PASSWORD.encode()).hexdigest(),
            created_at=now,
        )
        session.add(user)
        session.commit()
        session.refresh(user)

    board = session.exec(select(Board).where(Board.user_id == user.id)).first()
    if board is None:
        board = Board(user_id=user.id, created_at=now)
        session.add(board)
        session.commit()
        session.refresh(board)

        for position, title in enumerate(DEFAULT_COLUMN_TITLES):
            session.add(
                BoardColumn(board_id=board.id, title=title, position=position, created_at=now)
            )
        session.commit()


def init_db() -> None:
    SQLModel.metadata.create_all(engine)
    with Session(engine) as session:
        seed_default_user_and_board(session)
