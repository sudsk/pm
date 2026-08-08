# Code Review — Full Codebase (backend/ + frontend/)

Date: 2026-08-08
Scope: entire repository at the initial commit (`b9c2d93`, both `backend/` and `frontend/` git histories) — reviewed whole-codebase since there is no prior commit to diff against. Effort level: high (broad coverage, recall-biased).

This is a point-in-time review; some findings may already be acceptable trade-offs given the project's stated scope (single hardcoded user, local-only Docker deployment — see root `CLAUDE.md` / `AGENTS.md`). Each finding below states a concrete failure scenario so severity can be judged in context.

**Update (2026-08-08):** all 6 confirmed findings (#2–#7) were fixed and verified — new/updated automated tests plus a live browser check against the running container for #2/#3 (the concurrent-edit race). See the "Fix" note under each finding and the summary table's Outcome column.

---

## 1. ~~`backend/pyproject.toml` — dev dependency looks like a typo for `httpx`~~ — INVALID, verified false positive

**File:** `backend/pyproject.toml:15`

The reviewing agent flagged `httpx2` as a likely typo for `httpx`, reasoning that nothing in `backend/` imports it directly. This was checked against the codebase but not against the installed `starlette` package's actual behavior in this project's environment, and the conclusion is wrong: `starlette.testclient` here does

```python
try:
    import httpx2 as httpx
except ImportError:  # pragma: no cover
    try:
        import httpx
        warnings.warn(
            "Using `httpx` with `starlette.testclient` is deprecated; install `httpx2` instead.",
            ...
        )
```

(`backend/.venv/Lib/site-packages/starlette/testclient.py:33-48`, confirmed by direct read). `httpx2` is the package this version of `starlette.testclient` actually wants; plain `httpx` is the deprecated fallback. This was added deliberately (see `docs/PLAN.md` Part 2) after seeing the deprecation warning fire with `httpx` installed instead. `uv run pytest` is currently clean with zero warnings using `httpx2`. Reverting to `httpx` per the original suggested fix would reintroduce the deprecation warning it was added to silence, not fix anything.

Left in this report (rather than deleted) as a record that the finding was checked and rejected, per the review's own "run subagents that verify claims before reporting" bar — this one needed a runtime check, not just a repo-wide grep, to resolve.

---

## 2. `frontend/app/components/kanban-card.tsx` — stale local edit state can silently overwrite a concurrent board update

**File:** `frontend/app/components/kanban-card.tsx:16-17`

```tsx
const [title, setTitle] = useState(card.title);
const [description, setDescription] = useState(card.description);
```

These are only initialized once, at mount. `key={card.id}` (set in `column.tsx`) means the component instance persists across board re-renders as long as the card isn't deleted — so if the `card` prop changes (new title/description from a fresh `board` state) while `isEditing` is already `true`, the local `title`/`description` state does **not** pick up the change.

**Failure scenario:** user opens edit mode on a card ("Foo"), then — before saving — the AI chat sidebar issues an `update_card` action that renames the same card to "Bar" (`onBoardUpdate` replaces `board` state, including this card's new title). The open edit box still shows "Foo". If the user now clicks Save without touching the title field, `handleSave` calls `onEdit(card.id, { title: "Foo", description })`, silently reverting the AI's concurrent edit. The same race applies in the other direction (manual edit clobbered by a concurrent AI edit that lands first).

**Fix:** `column.tsx` now keys each `KanbanCard` by `` `${card.id}:${card.title}:${card.description}` `` instead of just `card.id`, so React remounts (resetting all local state, including `isEditing`) whenever the card's content changes underneath it — the edit box simply disappears back to view mode showing the fresh data, rather than silently overwriting it. (First attempt used a `useEffect` calling `setState` to resync — flagged by `eslint-plugin-react-hooks`'s `set-state-in-effect` rule as the exact anti-pattern React's own docs warn about; the key-based remount is the idiomatic "reset state when a prop changes" pattern instead, with no effect at all.) Covered by a new test, `kanban-board.test.tsx`'s `"drops out of card edit mode instead of clobbering a concurrent chat-driven update"`, and verified live: opened a card for editing, asked the AI chat sidebar to rename that same card, confirmed the stale edit input was gone and the AI's new title rendered.

---

## 3. `frontend/app/components/column.tsx` — same stale-local-state pattern for column rename

**File:** `frontend/app/components/column.tsx:28`

```tsx
const [title, setTitle] = useState(column.title);
```

Identical issue to #2: initialized once from props, never resynced. If the column title changes externally (e.g. an AI chat `rename_column` action, or simply a second browser tab) while the rename `<input>` is open, `commitRename()` (`onBlur`/`Enter`) will send the stale local title and overwrite the newer one.

**Fix:** extracted the rename UI into its own `ColumnTitle` subcomponent, keyed by `column.title`. This scopes the remount-on-change to just the title editor — renaming a column no longer also resets any in-progress card edits within it (which a whole-`Column`-level key would have caused, an unrelated regression the fix deliberately avoids).

---

## 4. `backend/app/board.py` — `get_current_board` doesn't guard against a missing user/board

**File:** `backend/app/board.py:14-20`

```python
def get_current_board(
    session: Session = Depends(get_session),
    _session_token: str = Depends(require_session),
) -> Board:
    user = session.exec(select(User).where(User.username == USERNAME)).first()
    board = session.exec(select(Board).where(Board.user_id == user.id)).first()
    return board
```

If `user` is `None` (e.g. the seeded row was deleted from the DB out-of-band, or `init_db()` hasn't run yet against whatever `DATABASE_URL` is pointed at), `user.id` raises an unhandled `AttributeError`, producing a raw 500 instead of a clean error. If `user` exists but `board` is `None`, the `None` propagates into every route (`serialize_board(session, board)` etc.), which will also throw `AttributeError` on `board.id`. Every route under this router (`get_board`, `rename_column`, `create_card`, `update_card`, `delete_card`, `move_card`, and `chat`) depends on this function, so the blast radius is the whole API surface.

This is currently unreachable in the documented single-seed-user flow, but the project's own docs (`CLAUDE.md`: "the database must support multiple users for the future") flag multi-user support as a likely next step, at which point "a user exists with no board yet" becomes a real, easily-hit state rather than a hypothetical one.

**Fix:** `get_current_board` now raises a clean `HTTPException(500, ...)` for either missing case instead of letting `AttributeError` propagate unhandled. Covered by a new test, `test_board.py`'s `test_get_board_500s_cleanly_when_no_user_is_seeded`, which points the route at a freshly-created, unseeded in-memory database and asserts a clean 500 instead of a crash.

---

## 5. `backend/app/auth.py` — `active_sessions` grows without bound for the lifetime of the process

**File:** `backend/app/auth.py:9,12-15`

```python
active_sessions: set[str] = set()

def create_session() -> str:
    token = secrets.token_urlsafe(32)
    active_sessions.add(token)
    return token
```

Sessions are only ever removed via explicit `POST /api/logout` (`end_session`). There is no TTL/expiry and no cap. `conversation_history` in `backend/app/chat.py:65` follows the identical pattern and has the same property.

**Failure scenario:** any client that logs in and never explicitly logs out (browser closed, crashed tab, cookie cleared client-side without hitting `/api/logout`) leaves its token in `active_sessions` (and, if a chat was used, its history in `conversation_history`) forever, for as long as the container runs. Low impact for a local single-user MVP, but worth a one-line note or TODO before this pattern is copied into a multi-user future.

**Fix:** left as documented, deliberate MVP-scope trade-off rather than a functional change — added explicit code comments on both `active_sessions` (`auth.py`) and `conversation_history` (`chat.py`) spelling out the unbounded-growth trade-off and pointing at each other. A functional fix (TTL/eviction, or collapsing to one session per login) would change session semantics — e.g. a second browser tab logging in would invalidate the first — which is a product decision, not something to make unilaterally as part of a review-driven fix pass.

---

## 6. `backend/app/ai.py` — `ask()` is dead production code

**File:** `backend/app/ai.py:18-24`

```python
def ask(message: str) -> str:
    client = get_client()
    response = client.chat.completions.create(
        model=OPENROUTER_MODEL,
        messages=[{"role": "user", "content": message}],
    )
    return response.choices[0].message.content
```

Not called anywhere in `backend/app/` — the only caller is `backend/tests/test_ai.py`, which is itself skipped unless `OPENROUTER_API_KEY` is set. `chat.py` talks to the OpenRouter client directly via `client.chat.completions.parse(...)` instead of going through this helper. Per the project's own coding standard ("keep it simple — never over-engineer... no extra features beyond what's asked", root `CLAUDE.md`/`AGENTS.md`), this is unused surface area — either wire it into something or drop it (and its smoke test) to avoid it rotting silently.

**Fix:** removed `ask()` from `ai.py`. Its one genuinely useful property — a way to smoke-test raw OpenRouter connectivity independent of the chat/Structured-Outputs logic — was kept by having `test_ai.py` call `get_client()` and `client.chat.completions.create(...)` directly instead of through the now-deleted wrapper.

---

## 7. `backend/app/board.py` — `apply_move_card` commits twice per move

**File:** `backend/app/board.py:168-176`

```python
card.column_id = target_column.id
card.updated_at = datetime.now(timezone.utc)
session.add(card)
session.commit()

_reorder_column(session, target_ids)
if target_column.id != source_column_id:
    _reorder_column(session, source_ids)
session.commit()
```

The card's column/timestamp change and the position resequencing are both part of the same logical move and could be committed once at the end instead of twice (the first `commit()` isn't needed for `_reorder_column`'s `session.get(Card, ...)` calls to see the updated `card.column_id`, since it's the same in-memory session). Minor — an extra round trip to SQLite per move, not currently a correctness issue, but a needless split of one atomic operation into two commits (and thus two fsyncs) worth collapsing.

**Fix:** removed the first `session.commit()`; the card's column/timestamp change and both columns' resequencing now commit together, once, at the end of `apply_move_card`. SQLAlchemy's identity map means `_reorder_column`'s `session.get(Card, ...)` calls still see the pending (uncommitted) `card.column_id` change within the same session, so behavior is unchanged — confirmed by the existing move-card tests (`test_move_card_within_column_reorders`, `test_move_card_across_columns`) passing unmodified.

---

## Summary table

| # | File | Severity | Category | Outcome |
|---|------|----------|----------|---------|
| 1 | `backend/pyproject.toml:15` | — | Correctness / dependency hygiene | **Invalid** — verified false positive, see above |
| 2 | `frontend/app/components/kanban-card.tsx:16-17` | Medium | Correctness (stale state race) | **Fixed** — content-based `key` remount + new test + live verification |
| 3 | `frontend/app/components/column.tsx:28` | Medium | Correctness (stale state race) | **Fixed** — extracted `ColumnTitle`, keyed by title |
| 4 | `backend/app/board.py:14-20` | Medium | Correctness (missing null guard) | **Fixed** — clean 500 + new test |
| 5 | `backend/app/auth.py:9` | Low | Efficiency (unbounded memory growth) | **Documented** — deliberate MVP trade-off, code comments added |
| 6 | `backend/app/ai.py:18-24` | Low | Cleanup (dead code) | **Fixed** — removed, smoke-test value preserved |
| 7 | `backend/app/board.py:168-176` | Low | Efficiency (redundant commit) | **Fixed** — collapsed to one commit |

All fixes verified: `uv run pytest` (30 tests, backend), `npx vitest run` (18 tests, frontend), `npx eslint .` and `npm run build` (frontend) all clean; full stack rebuilt and re-run in Docker with a live, real-browser check of the #2/#3 fix against the actual running container.
