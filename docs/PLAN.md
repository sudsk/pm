# High level steps for project

This document is the authoritative roadmap for the Project Management MVP described in `AGENTS.md`. Work proceeds strictly part by part. A part is not "done" until its checklist is complete, its tests pass, and the user has explicitly signed off — only then does work start on the next part.

**Resolved discrepancy:** `AGENTS.md` states "A working MVP of the frontend has been built and is already in `frontend/`", but this checkout currently contains only `AGENTS.md`, `CLAUDE.md`, and `docs/` — there is no `frontend/` directory. User confirmed (2026-08-07): no existing frontend code will be supplied; the NextJS Kanban demo will be scaffolded from scratch in Part 3. The "create an `AGENTS.md` file inside the frontend directory" deliverable is deferred to Part 3, once that code exists.

---

## Part 1: Plan

**Goal:** Turn the terse part list into a detailed, checkable plan; get user sign-off before any implementation begins.

Substeps:
- [x] Read `AGENTS.md` and confirm technical decisions
- [x] Enrich `docs/PLAN.md` with per-part checklists, tests, and success criteria (this document)
- [x] Create `frontend/AGENTS.md` describing the existing frontend code — N/A, no existing code; deferred to Part 3 (frontend will be scaffolded fresh, see resolved discrepancy note above)
- [x] User reviews and approves this plan — approved 2026-08-07

Tests: N/A (planning only)

Success criteria: user has read this document and explicitly approved it before Part 2 starts.

---

## Part 2: Scaffolding — COMPLETE, approved 2026-08-07

**Goal:** Docker infrastructure, a minimal FastAPI backend, and start/stop scripts, proven with a "hello world" page that also makes one API call.

Substeps:
- [x] Create `backend/` FastAPI app with `pyproject.toml` managed by `uv`
- [x] Add `GET /api/hello` route returning simple JSON (`{"message": "hello world"}`)
- [x] Serve a minimal static HTML page at `/` that fetches `/api/hello` client-side and displays the result
- [x] Write `Dockerfile` (uv-based) that installs deps and runs the FastAPI app with uvicorn
- [x] Write `scripts/start.sh` / `scripts/stop.sh` (Mac/Linux) and `scripts/start.ps1` / `scripts/stop.ps1` (PC) that build/run and stop the container
- [x] Add `.env.example` documenting `OPENROUTER_API_KEY` (value not committed; real `.env` stays local/gitignored)

Tests:
- [x] Backend unit test (pytest) asserting `GET /api/hello` returns expected JSON — `backend/tests/test_hello.py`, passes
- [x] Manual smoke test: ran `scripts/start.ps1`, confirmed `http://localhost:8000/` renders and calls `/api/hello` successfully; re-ran `start.ps1` against an already-running container (idempotency check — caught and fixed a PowerShell stderr/`$ErrorActionPreference` bug in the container-removal step); ran `scripts/stop.ps1` and confirmed the container is removed

Success criteria: met. A single `scripts/start` command builds and runs the container; the hello-world page loads and displays a successful API call result; `scripts/stop` cleanly tears it down.

Notes for later parts: image/container name is `pm-mvp`, backend listens on container port 8000 mapped to host 8000. Root `Dockerfile` currently builds only `backend/`; Part 3 will extend it to a multi-stage build that also builds and copies in the static NextJS export.

---

## Part 3: Add in Frontend — COMPLETE, approved 2026-08-08

**Goal:** Serve the statically built NextJS frontend from FastAPI at `/`, showing the demo Kanban board (no backend persistence yet — this part is UI only).

Substeps:
- [x] Scaffold a new NextJS app implementing the demo Kanban (fixed, renamable columns; drag-and-drop cards; card edit) — Next.js 16, React 19, TypeScript, Tailwind v4, `@dnd-kit` for drag-and-drop
- [x] Write `frontend/AGENTS.md` describing the frontend's structure and conventions (deferred deliverable from Part 1)
- [x] Configure NextJS static export (`output: 'export'`)
- [x] Update `Dockerfile` to a multi-stage build: build the NextJS static export, copy the output into the backend's static directory
- [x] FastAPI serves the built frontend at `/` (and static assets under their paths) — `backend/app/static/` now holds the Docker-build-generated export (Part 2's placeholder `index.html` removed, `.gitkeep` keeps the dir tracked for backend-only local dev)
- [x] Confirm the demo Kanban board renders and drag-and-drop / column rename / card edit work against local component state (still no backend persistence)

Tests:
- [x] Frontend unit/component tests (Vitest + React Testing Library) for board rendering, column rendering, card rendering — `frontend/__tests__/kanban-board.test.tsx`, 5 tests passing (`npm test` in `frontend/`)
- [x] Integration smoke test: built the Docker image, started the container, confirmed `/` serves the Kanban markup and `/api/hello` still works

Success criteria: met. Verified beyond the plan's minimum: drove the app with a headless-Chromium Playwright session (both `next dev` and the actual built container) exercising rename, add, edit, delete, and real pointer-drag across columns, with zero console/hydration errors and screenshots confirming the visuals. Caught and fixed one real bug along the way: dnd-kit's `DndContext` needs an explicit `id` prop or its internal accessibility-id counter mismatches between server and client render, causing a hydration warning — see `frontend/AGENTS.md` for detail.

Notes for later parts: `frontend/lib/types.ts` (`BoardData`/`ColumnData`/`CardData`) is the shape Part 5's DB schema and Part 6/7's API should track closely, since Part 7 swaps `KanbanBoard`'s local `useState` for real API calls against that same shape.

---

## Part 4: Add in a fake user sign-in experience — COMPLETE, approved 2026-08-08

**Goal:** Gate the Kanban behind a hardcoded login (`user` / `password`), with logout.

Substeps:
- [x] Backend: `POST /api/login` validating hardcoded credentials, issuing a session (httpOnly cookie, `samesite=lax`) — `backend/app/auth.py` + `backend/app/main.py`
- [x] Backend: session-validation dependency (`require_session`) — applied to `GET /api/me` for now; reused as-is by future board/API routes in Part 6
- [x] Backend: `POST /api/logout` clearing the session
- [x] Frontend: login form shown when unauthenticated; `AuthGate` checks `GET /api/me` on mount and renders `LoginForm` or the Kanban board accordingly
- [x] Frontend: logout control (top-right of the board header), returning the user to the login form

Tests:
- [x] Backend unit tests: login success, login failure (wrong credentials), logout, protected route rejects unauthenticated requests and accepts authenticated ones — `backend/tests/test_auth.py`, 4 tests passing (9 total backend tests)
- [x] Frontend tests: unauthenticated state shows login form, authenticated state shows Kanban, invalid-credentials error, successful login, logout returns to login form — `frontend/__tests__/auth-gate.test.tsx`, 5 tests passing (10 total frontend tests)
- [x] Integration test against the running container: full login → view Kanban → logout flow, plus session persists across reload and does not persist after logout

Success criteria: met. Session storage is a simple in-memory token set (`backend/app/auth.py`) — deliberately not persisted, since Part 5/6 will add the real database and this is a single hardcoded user for local-only MVP use; no reason to build persistence twice.

Design note: only the API layer is gated (`/api/me`, and future board data routes), not the static HTML/JS shell itself — the static export has no sensitive data baked in, so the frontend JS decides what to render based on calling `/api/me`, the standard pattern for an SPA with server-side sessions. Same-origin serving (backend serves the frontend build) means no CORS configuration was needed for cookies to work.

---

## Part 5: Database modeling — COMPLETE, approved 2026-08-08

**Goal:** Design and get sign-off on the SQLite schema before writing any persistence code.

Substeps:
- [x] Design schema: `users`, `boards`, `columns`, `cards` (cards need an explicit ordering/position field; sensible timestamps), structured so multiple users/boards are possible later even though MVP enforces one board per user
- [x] Write the schema as JSON (`docs/schema.json`)
- [x] Write `docs/DATABASE.md` explaining the schema, relationships, and rationale for MVP simplifications
- [x] Present schema to user for review — approved 2026-08-08

Tests: N/A (design only)

Success criteria: user has reviewed and explicitly approved `docs/DATABASE.md` and `docs/schema.json` before Part 6 starts.

---

## Part 6: Backend (persistence API) — COMPLETE, approved 2026-08-08

**Goal:** Real CRUD API for the Kanban board, backed by SQLite, created automatically on first run.

Substeps:
- [x] Implement models per the approved schema — SQLModel (`backend/app/models.py`): `User`, `Board`, `BoardColumn`, `Card`, with FK cascade deletes and `PRAGMA foreign_keys=ON` enabled per connection (SQLite ignores FK constraints otherwise)
- [x] Auto-create the DB file on first run if missing; seed a default board with fixed columns for a new user — `backend/app/db.py`, run via FastAPI `lifespan` on startup; seeding is idempotent (safe to run on every startup)
- [x] API routes: `GET /api/board`, `PATCH /api/columns/{id}` (rename), `POST /api/cards` (create), `PATCH /api/cards/{id}` (update), `DELETE /api/cards/{id}`, `PATCH /api/cards/{id}/move` (column + position) — `backend/app/board.py`
- [x] Scope every route to the authenticated user's own board — `get_current_board` dependency + ownership checks on every column/card lookup (404, not 403, if not owned)

Tests:
- [x] Backend unit tests for every route (happy path and error cases) against an isolated in-memory test database — `backend/tests/test_board.py`, using a per-test SQLite engine via `dependency_overrides` (real disk `backend/data/app.db` is never touched by the test suite — `DATABASE_URL` is forced to in-memory in `tests/conftest.py`)
- [x] Test DB-creation-on-first-run behavior — `backend/tests/test_db_init.py`, including a seeding-idempotency test
- [x] Test that route scoping actually restricts access to the authenticated user's own data — `test_routes_scoped_to_owners_board`, seeds a second user/board/column/card and confirms every mutating route 404s against it

22 backend tests passing total.

Success criteria: met. Verified against the actual running container (not just the test suite): logged in, fetched the seeded board (4 empty columns), created/renamed/moved/deleted cards via `curl`, and confirmed data survives a full `docker restart` — this required adding a named Docker volume (`pm-mvp-data:/app/data`) to `scripts/start.ps1`/`start.sh`, since the plan's "creating a new db if it doesn't exist" behavior only matters if the db can persist across restarts in the first place.

Design notes:
- Every mutating endpoint returns the full updated board (same shape as `GET /api/board`), not just the changed entity — this matches the shape Part 7 already expects (`frontend/lib/types.ts`'s `BoardData`) and keeps the "refetch after mutation" approach from Part 7's plan trivial: the frontend can just replace its whole local state with the response.
- `users.password_hash` is populated (a sha256 hash of the hardcoded password, not a real password-hashing scheme) but never read — `backend/app/auth.py`'s login check is still the hardcoded comparison from Part 4. This is intentional: the schema is multi-user-ready per `AGENTS.md`, but wiring real DB-backed auth isn't in this 10-part plan.

---

## Part 7: Frontend + Backend integration

**Goal:** The frontend becomes a real persistent Kanban board, driven entirely by the Part 6 API.

Substeps:
- [x] Replace the frontend's local/demo state with real API calls: fetch board on load; persist column renames, card edits, card moves — `frontend/app/components/kanban-board.tsx`
- [x] Simple, consistent approach to state refresh after mutations (refetch-after-mutation) — every mutation's `fetch` response (the full updated board) directly replaces local state; no optimistic updates, no manual array-splicing
- [x] Loading and error states for API calls — loading spinner text while the initial board fetch is in flight, full-page error state if it fails, inline error banner (state untouched) if a mutation fails

Tests:
- [x] Frontend integration tests with a mocked API — `frontend/__tests__/kanban-board.test.tsx`, `global.fetch` mocked per test (12 total frontend tests passing)
- [x] End-to-end test (Playwright) against the running Docker container: login, rename a column, create/edit/move a card, reload the page, confirm everything persisted

Success criteria: met. Kanban changes persist across page reloads and container restarts; verified with a real browser session against the running container (not just mocked tests).

Real bugs found and fixed by the E2E run (neither was, or could have been, caught by unit tests, since jsdom doesn't exercise real drag collision detection):
1. **dnd-kit id collision.** Column ids and card ids are independent DB auto-increment sequences that can collide (column `"1"` and card `"1"` both exist), breaking dnd-kit's `over.id` resolution. Fixed by namespacing column droppable ids (`frontend/lib/dnd.ts`).
2. **Collision detection wrong on empty columns.** `closestCorners` (the common dnd-kit example default) sums all 4 corner-distances per droppable; a giant, mostly-empty column's far corners are very distant, so a small card in a merely-nearby *different* column could score as "closer" than the actual empty column the pointer was over — dragging into an empty column landed the card in the wrong column entirely. Fixed by switching to `pointerWithin` collision detection.

Both are documented in `frontend/AGENTS.md`'s "Conventions and gotchas" section.

---

## Part 8: AI connectivity

**Goal:** Prove the backend can call OpenRouter successfully, in isolation from the Kanban logic.

Substeps:
- [x] Load `OPENROUTER_API_KEY` from `.env` — `backend/app/ai.py` calls `load_dotenv()`; the real key was provided by the user directly in chat and written to the project-root `.env` (gitignored, never logged)
- [x] Backend client wrapper calling OpenRouter chat completions with model `openai/gpt-oss-120b` — `backend/app/ai.py`'s `ask()`, using the `openai` SDK pointed at OpenRouter's `base_url`
- [x] Simple route or script that asks "what is 2+2" and confirms a sane response comes back — no permanent route/script was added; Part 9's real `/api/chat` endpoint supersedes any throwaway version of this, so verification was ad hoc (`uv run python -c "from app.ai import ask; print(ask(...))"`)

Tests:
- [x] Backend test verifying the AI call returns a well-formed response, marked `skipif` when `OPENROUTER_API_KEY` isn't set — `backend/tests/test_ai.py`

Success criteria: met. Live call to OpenRouter (`openai/gpt-oss-120b`) succeeded, response was exactly `"4"` to "What is 2+2?". 23 backend tests passing (including the live AI test, run with the real key in `.env`).

---

## Part 9: AI chat with structured Kanban updates — COMPLETE, approved 2026-08-08

**Goal:** Every chat turn sends the AI the current board JSON plus conversation history, and the AI responds with a Structured Output containing a reply and an optional board update.

Substeps:
- [x] Define the Structured Output schema — `backend/app/chat.py`: `ChatResponse { reply: str, actions: CardAction[] }`, where `CardAction` is a flat, all-nullable-except-`type` shape covering all five mutation kinds (`rename_column`, `create_card`, `update_card`, `delete_card`, `move_card`) — one uniform action shape rather than a strict per-type union, which is far simpler to express in OpenAI-style structured-output JSON schema and to validate
- [x] `POST /api/chat` — assembles the current board JSON + conversation history + the new message into a system+history+user message list, calls OpenRouter via `client.chat.completions.parse(response_format=ChatResponse)`
- [x] Applies each returned action via the same `apply_*` functions Part 6's routes use (`board.py` was refactored to expose these as plain functions, not just route bodies, precisely so both call sites share one implementation)
- [x] Conversation history: in-memory, keyed by session token (`app.chat.conversation_history`) — not persisted across restarts, consistent with `app.auth`'s existing in-memory session pattern; cleared on logout alongside the session itself

Tests (`backend/tests/test_chat.py`, 6 tests, using a hand-rolled fake OpenAI client — no real network calls in the suite):
- [x] Mocked AI response with a `create_card` action verified applied to the board
- [x] Conversation history verified present in the message list sent on a second call
- [x] An action referencing a nonexistent card, and an action missing required fields, are both silently skipped — board is byte-for-byte unchanged in both cases
- [x] An empty-actions response leaves the board unchanged

Success criteria: met, including the live-call requirement. Ran the real backend locally against the live OpenRouter API (not mocked) through three real chat turns:
1. "Please add a card titled 'Buy milk' to the To Do column." → card created correctly.
2. "Add a card called 'Write report' to Review." → card created correctly.
3. "Actually, move that card to Done instead." → correctly resolved "that card" to the just-created card via conversation history + the fresh board JSON, and moved it.

Multi-turn pronoun resolution ("that card") worked without any special handling — the AI naturally used conversation history plus the current board JSON already included in the system prompt every turn.

---

## Part 10: AI chat sidebar UI — COMPLETE, approved 2026-08-08

**Goal:** A sidebar chat widget wired to the Part 9 endpoint, refreshing the board automatically on AI-driven updates.

Substeps:
- [x] Sidebar component: message list, input box, send button, styled per the project color scheme — `frontend/app/components/chat-sidebar.tsx`, rendered as a fixed-width panel to the right of the board (`kanban-board.tsx`)
- [x] Wire sidebar to `POST /api/chat`; render AI replies and conversation history — local `messages` state accumulates both sides of the conversation as they happen; the backend independently keeps its own history (Part 9) for building the AI's context
- [x] When a response includes a board update, automatically refresh the Kanban board in the UI — `ChatSidebar` takes an `onBoardUpdate` callback; `KanbanBoard` passes its own `setBoard`, so a chat response's `board` field flows straight into the same state the drag-and-drop/CRUD UI already renders from — no separate refetch, no page reload
- [x] Loading and error states in the chat UI — "Thinking…" placeholder bubble while a request is in flight, inline error text on failure (matches the board's own `mutate()` error-banner pattern)

Tests:
- [x] Frontend component tests for the chat sidebar — `frontend/__tests__/chat-sidebar.test.tsx`, 5 tests (send + render reply, `onBoardUpdate` called with the response board, multi-turn history rendering, error state leaves `onBoardUpdate` uncalled, empty message not sent). 17 frontend tests passing total.
- [x] E2E test: real live AI chat session against the running container (not mocked) — asked the assistant to create a card, then in a second message asked it to move "that card" (pronoun resolved via conversation history + fresh board JSON, no special handling needed); board UI updated both times with no manual reload.

Success criteria: met. Screenshots confirm the full round trip visually as well as programmatically.

**Follow-up (2026-08-08, user-requested):** the AI's replies sometimes include markdown (bold, lists, italics) that was rendering as literal `**`/`-` characters in the plain-text chat bubbles. Fixed by rendering message content through `react-markdown` (`frontend/app/components/chat-sidebar.tsx`) instead of raw text — chosen over a hand-rolled regex parser since it's the standard, actively-maintained choice for this and doesn't use `dangerouslySetInnerHTML` (renders to React elements, so no XSS exposure from AI-generated text). Verified live: asked the assistant for a bulleted, bold-column-name board summary and confirmed `<strong>` tags render as actual bold text, not literal asterisks.

This completes all 10 parts of the plan.

---

## Post-plan work (2026-08-08)

Work done after the original 10 parts signed off, logged here per `CLAUDE.md`'s record-keeping convention rather than as new numbered parts.

- **Git repository.** Repo had never been initialized. Ran `git init`, added a root `.gitignore` (`.env`, `__pycache__/`, `*.pyc`, `.venv/`, `node_modules/`, `.claude/settings.local.json`), initial commit `b9c2d93`, pushed to `https://github.com/sudsk/pm.git` on `master`.
- **Full-codebase code review.** No meaningful diff existed to review incrementally, so a whole-repo review was run instead; findings and fixes recorded in `docs/CODE_REVIEW.md` (6 real issues fixed, 1 false positive rejected and documented). Fix commit `d8e4ffe`.
- **GitHub Actions CI.** Added `.github/workflows/ci.yml` (backend pytest, frontend lint/test/build, Docker image build gated on both). First run failed because `astral-sh/setup-uv@v9` doesn't exist as a floating tag (only exact `vX.Y.Z` tags do, per direct GitHub API check) — fixed by pinning to `@v9.0.0`. Commits `8b31578`, `e348e79`.
- **Root `README.md`.** Minimal user-facing quick-start (title, CI badge, `scripts/start.sh`/`start.ps1` usage, login credentials, `.env` setup, stack summary, links to the rest of the docs). Commit `591d9b9`.
