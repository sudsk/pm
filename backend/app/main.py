from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import Cookie, Depends, FastAPI, HTTPException, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from app.auth import (
    PASSWORD,
    SESSION_COOKIE,
    USERNAME,
    create_session,
    end_session,
    require_session,
)
from app.board import router as board_router
from app.chat import conversation_history
from app.chat import router as chat_router
from app.db import init_db


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    yield


app = FastAPI(title="PM Backend", lifespan=lifespan)

STATIC_DIR = Path(__file__).parent / "static"


class LoginRequest(BaseModel):
    username: str
    password: str


@app.get("/api/hello")
def hello():
    return {"message": "hello world"}


@app.post("/api/login")
def login(credentials: LoginRequest, response: Response):
    if credentials.username != USERNAME or credentials.password != PASSWORD:
        raise HTTPException(status_code=401, detail="Invalid credentials")
    token = create_session()
    response.set_cookie(SESSION_COOKIE, token, httponly=True, samesite="lax", path="/")
    return {"ok": True}


@app.post("/api/logout")
def logout(response: Response, session: str | None = Cookie(default=None, alias=SESSION_COOKIE)):
    end_session(session)
    conversation_history.pop(session, None)
    response.delete_cookie(SESSION_COOKIE, path="/")
    return {"ok": True}


@app.get("/api/me")
def me(session: str = Depends(require_session)):
    return {"authenticated": True}


app.include_router(board_router)
app.include_router(chat_router)

app.mount("/", StaticFiles(directory=STATIC_DIR, html=True), name="static")
