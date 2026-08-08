from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlmodel import Session, select

from app.auth import USERNAME, require_session
from app.db import get_session
from app.models import Board, BoardColumn, Card, User

router = APIRouter(prefix="/api")


def get_current_board(
    session: Session = Depends(get_session),
    _session_token: str = Depends(require_session),
) -> Board:
    user = session.exec(select(User).where(User.username == USERNAME)).first()
    if user is None:
        raise HTTPException(status_code=500, detail="No user configured")
    board = session.exec(select(Board).where(Board.user_id == user.id)).first()
    if board is None:
        raise HTTPException(status_code=500, detail="No board configured for user")
    return board


def _get_owned_column(session: Session, board: Board, column_id: int) -> BoardColumn:
    column = session.get(BoardColumn, column_id)
    if column is None or column.board_id != board.id:
        raise HTTPException(status_code=404, detail="Column not found")
    return column


def _get_owned_card(session: Session, board: Board, card_id: int) -> Card:
    card = session.get(Card, card_id)
    if card is not None:
        column = session.get(BoardColumn, card.column_id)
        if column is not None and column.board_id == board.id:
            return card
    raise HTTPException(status_code=404, detail="Card not found")


def _resequence_column(session: Session, column_id: int) -> None:
    cards = session.exec(
        select(Card).where(Card.column_id == column_id).order_by(Card.position)
    ).all()
    _reorder_column(session, [card.id for card in cards])


def _reorder_column(session: Session, ordered_card_ids: list[int]) -> None:
    for index, card_id in enumerate(ordered_card_ids):
        card = session.get(Card, card_id)
        if card.position != index:
            card.position = index
            session.add(card)


def serialize_board(session: Session, board: Board) -> dict:
    columns = session.exec(
        select(BoardColumn).where(BoardColumn.board_id == board.id).order_by(BoardColumn.position)
    ).all()

    all_cards: dict[str, dict] = {}
    column_payloads = []
    for column in columns:
        cards = session.exec(
            select(Card).where(Card.column_id == column.id).order_by(Card.position)
        ).all()
        for card in cards:
            all_cards[str(card.id)] = {
                "id": str(card.id),
                "title": card.title,
                "description": card.description,
            }
        column_payloads.append(
            {
                "id": str(column.id),
                "title": column.title,
                "cardIds": [str(card.id) for card in cards],
            }
        )

    return {"columns": column_payloads, "cards": all_cards}


# --- Mutation logic, shared between the HTTP routes below and app.chat's
# --- AI-driven actions. Each raises HTTPException on an invalid id, which
# --- routes let propagate but app.chat catches per-action and skips.


def apply_rename_column(session: Session, board: Board, column_id: int, title: str) -> None:
    column = _get_owned_column(session, board, column_id)
    column.title = title
    session.add(column)
    session.commit()


def apply_create_card(
    session: Session, board: Board, column_id: int, title: str, description: str
) -> None:
    column = _get_owned_column(session, board, column_id)
    existing_count = len(
        session.exec(select(Card).where(Card.column_id == column.id)).all()
    )
    now = datetime.now(timezone.utc)
    card = Card(
        column_id=column.id,
        title=title,
        description=description,
        position=existing_count,
        created_at=now,
        updated_at=now,
    )
    session.add(card)
    session.commit()


def apply_update_card(
    session: Session,
    board: Board,
    card_id: int,
    title: str | None,
    description: str | None,
) -> None:
    card = _get_owned_card(session, board, card_id)
    if title is not None:
        card.title = title
    if description is not None:
        card.description = description
    card.updated_at = datetime.now(timezone.utc)
    session.add(card)
    session.commit()


def apply_delete_card(session: Session, board: Board, card_id: int) -> None:
    card = _get_owned_card(session, board, card_id)
    column_id = card.column_id
    session.delete(card)
    session.commit()
    _resequence_column(session, column_id)
    session.commit()


def apply_move_card(
    session: Session, board: Board, card_id: int, column_id: int, position: int
) -> None:
    card = _get_owned_card(session, board, card_id)
    target_column = _get_owned_column(session, board, column_id)

    source_column_id = card.column_id
    source_ids = [
        c.id
        for c in session.exec(
            select(Card).where(Card.column_id == source_column_id).order_by(Card.position)
        ).all()
        if c.id != card.id
    ]

    if target_column.id == source_column_id:
        target_ids = source_ids
    else:
        target_ids = [
            c.id
            for c in session.exec(
                select(Card).where(Card.column_id == target_column.id).order_by(Card.position)
            ).all()
        ]

    clamped_position = max(0, min(position, len(target_ids)))
    target_ids.insert(clamped_position, card.id)

    card.column_id = target_column.id
    card.updated_at = datetime.now(timezone.utc)
    session.add(card)

    _reorder_column(session, target_ids)
    if target_column.id != source_column_id:
        _reorder_column(session, source_ids)
    session.commit()


class RenameColumnRequest(BaseModel):
    title: str


class CreateCardRequest(BaseModel):
    column_id: int
    title: str = "New card"
    description: str = ""


class UpdateCardRequest(BaseModel):
    title: str | None = None
    description: str | None = None


class MoveCardRequest(BaseModel):
    column_id: int
    position: int


@router.get("/board")
def get_board(
    board: Board = Depends(get_current_board),
    session: Session = Depends(get_session),
):
    return serialize_board(session, board)


@router.patch("/columns/{column_id}")
def rename_column(
    column_id: int,
    body: RenameColumnRequest,
    board: Board = Depends(get_current_board),
    session: Session = Depends(get_session),
):
    apply_rename_column(session, board, column_id, body.title)
    return serialize_board(session, board)


@router.post("/cards")
def create_card(
    body: CreateCardRequest,
    board: Board = Depends(get_current_board),
    session: Session = Depends(get_session),
):
    apply_create_card(session, board, body.column_id, body.title, body.description)
    return serialize_board(session, board)


@router.patch("/cards/{card_id}")
def update_card(
    card_id: int,
    body: UpdateCardRequest,
    board: Board = Depends(get_current_board),
    session: Session = Depends(get_session),
):
    apply_update_card(session, board, card_id, body.title, body.description)
    return serialize_board(session, board)


@router.delete("/cards/{card_id}")
def delete_card(
    card_id: int,
    board: Board = Depends(get_current_board),
    session: Session = Depends(get_session),
):
    apply_delete_card(session, board, card_id)
    return serialize_board(session, board)


@router.patch("/cards/{card_id}/move")
def move_card(
    card_id: int,
    body: MoveCardRequest,
    board: Board = Depends(get_current_board),
    session: Session = Depends(get_session),
):
    apply_move_card(session, board, card_id, body.column_id, body.position)
    return serialize_board(session, board)
