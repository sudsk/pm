import json
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlmodel import Session

from app.ai import OPENROUTER_MODEL, get_client
from app.auth import require_session
from app.board import (
    apply_create_card,
    apply_delete_card,
    apply_move_card,
    apply_rename_column,
    apply_update_card,
    get_current_board,
    serialize_board,
)
from app.db import get_session
from app.models import Board

router = APIRouter(prefix="/api")

ActionType = Literal["rename_column", "create_card", "update_card", "delete_card", "move_card"]


class CardAction(BaseModel):
    type: ActionType
    column_id: int | None = None
    card_id: int | None = None
    title: str | None = None
    description: str | None = None
    position: int | None = None


class ChatResponse(BaseModel):
    reply: str
    actions: list[CardAction]


SYSTEM_PROMPT_TEMPLATE = """You are an assistant embedded in a Kanban project board app. \
You can chat with the user and, when they ask, change their board by returning actions.

Current board (JSON):
{board_json}

Column and card "id" values in the JSON above are strings but represent integer database ids \
(e.g. "3" means id 3) - use the integer form in actions. Never invent ids that aren't in the \
board JSON.

Available action types (only include the fields relevant to that type; leave the rest null):
- rename_column: column_id, title
- create_card: column_id, title, description
- update_card: card_id, and title and/or description (whichever should change; leave the other null)
- delete_card: card_id
- move_card: card_id, column_id (destination), position (0-based index within that column)

If the user's message doesn't require changing the board, return an empty actions list. Always \
write a short, friendly reply describing what you did or answering their question."""

# In-memory conversation history, keyed by session token. Not persisted across
# restarts - consistent with app.auth's existing in-memory session store, and
# conversation history isn't something AGENTS.md requires surviving a restart
# (only the board itself does). Same unbounded-growth trade-off as
# app.auth.active_sessions: entries only go away via explicit logout.
conversation_history: dict[str, list[dict[str, str]]] = {}


class ChatRequest(BaseModel):
    message: str


def _apply_action(session: Session, board: Board, action: CardAction) -> None:
    if action.type == "rename_column":
        if action.column_id is None or action.title is None:
            raise ValueError("rename_column requires column_id and title")
        apply_rename_column(session, board, action.column_id, action.title)
    elif action.type == "create_card":
        if action.column_id is None:
            raise ValueError("create_card requires column_id")
        apply_create_card(
            session,
            board,
            action.column_id,
            action.title or "New card",
            action.description or "",
        )
    elif action.type == "update_card":
        if action.card_id is None:
            raise ValueError("update_card requires card_id")
        apply_update_card(session, board, action.card_id, action.title, action.description)
    elif action.type == "delete_card":
        if action.card_id is None:
            raise ValueError("delete_card requires card_id")
        apply_delete_card(session, board, action.card_id)
    elif action.type == "move_card":
        if action.card_id is None or action.column_id is None or action.position is None:
            raise ValueError("move_card requires card_id, column_id and position")
        apply_move_card(session, board, action.card_id, action.column_id, action.position)


@router.post("/chat")
def chat(
    body: ChatRequest,
    session_token: str = Depends(require_session),
    board: Board = Depends(get_current_board),
    session: Session = Depends(get_session),
):
    board_json = json.dumps(serialize_board(session, board))
    history = conversation_history.setdefault(session_token, [])

    messages = [
        {"role": "system", "content": SYSTEM_PROMPT_TEMPLATE.format(board_json=board_json)},
        *history,
        {"role": "user", "content": body.message},
    ]

    client = get_client()
    completion = client.chat.completions.parse(
        model=OPENROUTER_MODEL,
        messages=messages,
        response_format=ChatResponse,
    )
    parsed = completion.choices[0].message.parsed
    if parsed is None:
        raise HTTPException(status_code=502, detail="AI response could not be parsed")

    # Apply each action independently; a malformed or invalid one is skipped
    # rather than aborting the whole response or corrupting the board - each
    # apply_* call commits its own change, so a later failure can't roll back
    # earlier successful ones (nor should it).
    for action in parsed.actions:
        try:
            _apply_action(session, board, action)
        except (ValueError, HTTPException):
            continue

    history.append({"role": "user", "content": body.message})
    history.append({"role": "assistant", "content": parsed.reply})

    return {"reply": parsed.reply, "board": serialize_board(session, board)}
