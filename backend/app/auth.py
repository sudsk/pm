import secrets

from fastapi import Cookie, HTTPException

SESSION_COOKIE = "session"
USERNAME = "user"
PASSWORD = "password"

# In-memory, not persisted or bounded - tokens accumulate for the life of the
# process unless a client explicitly logs out (POST /api/logout). Acceptable
# for this MVP's local, single-hardcoded-user scope; revisit with a TTL or
# max-size eviction if this ever moves beyond that (app.chat.conversation_history
# has the identical trade-off, for the same reason).
active_sessions: set[str] = set()


def create_session() -> str:
    token = secrets.token_urlsafe(32)
    active_sessions.add(token)
    return token


def end_session(token: str | None) -> None:
    if token:
        active_sessions.discard(token)


def require_session(session: str | None = Cookie(default=None, alias=SESSION_COOKIE)) -> str:
    if session is None or session not in active_sessions:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session
