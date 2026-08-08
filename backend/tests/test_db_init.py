from sqlmodel import Session, SQLModel, create_engine, select

from app.db import DEFAULT_COLUMN_TITLES, seed_default_user_and_board
from app.models import Board, BoardColumn, User


def test_db_file_created_and_seeded(tmp_path):
    db_path = tmp_path / "fresh.db"
    assert not db_path.exists()

    engine = create_engine(f"sqlite:///{db_path}")
    SQLModel.metadata.create_all(engine)
    with Session(engine) as session:
        seed_default_user_and_board(session)

    assert db_path.exists()

    with Session(engine) as session:
        user = session.exec(select(User)).one()
        assert user.username == "user"

        board = session.exec(select(Board).where(Board.user_id == user.id)).one()
        columns = session.exec(
            select(BoardColumn)
            .where(BoardColumn.board_id == board.id)
            .order_by(BoardColumn.position)
        ).all()
        assert [c.title for c in columns] == DEFAULT_COLUMN_TITLES


def test_seeding_is_idempotent(tmp_path):
    db_path = tmp_path / "fresh.db"
    engine = create_engine(f"sqlite:///{db_path}")
    SQLModel.metadata.create_all(engine)

    with Session(engine) as session:
        seed_default_user_and_board(session)
    with Session(engine) as session:
        seed_default_user_and_board(session)

    with Session(engine) as session:
        assert len(session.exec(select(User)).all()) == 1
        assert len(session.exec(select(Board)).all()) == 1
        assert len(session.exec(select(BoardColumn)).all()) == len(DEFAULT_COLUMN_TITLES)
