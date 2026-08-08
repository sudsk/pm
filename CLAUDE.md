# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project status

All 10 parts of `docs/PLAN.md` are complete — this is a working end-to-end MVP. A FastAPI backend (`backend/`) with a SQLite-backed persistence API serves a statically-exported NextJS Kanban board (`frontend/`) at `/`, gated behind a hardcoded login (`user` / `password`); every board read/mutation goes through the real API and persists (including across container restarts, via a named Docker volume). An AI chat sidebar (OpenRouter, `openai/gpt-oss-120b`, Structured Outputs) can create/edit/move/delete cards through natural-language requests, including multi-turn pronoun resolution ("move *that* card"), with the board UI updating live with no manual reload. All packaged by the root `Dockerfile` and runnable with `scripts/start.ps1` / `scripts/start.sh`.

Since this file was last substantially rewritten, only incidental changes have likely happened — re-verify anything load-bearing (file paths, route names, test counts) against the actual code before relying on it, same as always, but treat the overall architecture described below as current.

A full-codebase review (`docs/CODE_REVIEW.md`) found and fixed 6 real issues after the initial 10-part build — a stale-local-edit-state race in both `KanbanCard` and `Column` (fixed with content-based `key` remounts, not a `useEffect`+`setState`, which `eslint-plugin-react-hooks` flags as an anti-pattern), a missing null guard in `get_current_board`, unbounded in-memory growth of `active_sessions`/`conversation_history` (documented as an accepted MVP trade-off, not changed), dead code in `ai.py`, and a redundant extra commit in `apply_move_card`. One reported finding (a supposed `httpx2` typo) was checked and rejected as a false positive — that package is genuinely required by this environment's `starlette.testclient`, not a typo. Read that file before assuming similar patterns elsewhere are bugs.

A real `OPENROUTER_API_KEY` is in the project-root `.env` (gitignored, never committed). If it's ever missing, ask the user for it directly — don't fabricate one or skip live verification silently.

`docs/PLAN.md` has the full history of how this was built, part by part, including real bugs found and fixed along the way — worth reading before making non-trivial changes, since a lot of "why is it built this way" context lives there rather than in code comments. Also read `frontend/AGENTS.md` before touching frontend code — this Next.js version has conventions that differ from training data; that file explains what changed and points at the bundled docs.

For future feature work beyond the original 10-part plan: the user told Claude (2026-08-08) not to pause for step-by-step approval once work is underway — proceed and keep `docs/PLAN.md`-style notes as record-keeping, but don't block on confirmation unless something is a genuine open question only the user can answer (e.g. a missing credential).

## Commands

Run everything from the project root unless noted.

- Start the app (builds the Docker image and runs it): `scripts/start.ps1` (Windows) or `scripts/start.sh` (Mac/Linux) — serves at `http://localhost:8000`
- Stop the app: `scripts/stop.ps1` / `scripts/stop.sh`
- Backend tests: `cd backend && uv run pytest`
- Run the backend locally without Docker (for fast iteration): `cd backend && uv run uvicorn app.main:app --reload --port 8000` — static mount will be empty unless the frontend has been built into `backend/app/static/`
- Add a backend dependency: `cd backend && uv add <package>` (or `uv add --dev <package>` for dev/test-only deps)
- Reset the local database: delete `backend/data/app.db` (local `uv run` dev) or `docker volume rm pm-mvp-data` (containerized) — it's recreated and reseeded automatically on next startup
- Frontend dev server (hot reload, port 3000 or next free port): `cd frontend && npm run dev`
- Frontend production build (static export to `frontend/out/`): `cd frontend && npm run build`
- Frontend tests: `cd frontend && npm test` (Vitest + React Testing Library)
- Frontend lint: `cd frontend && npm run lint`

Docker/Docker Desktop must be installed and running for the start/stop scripts.

## CI

`.github/workflows/ci.yml` runs on every push: `backend` (`uv sync --locked && uv run pytest`), `frontend` (`npm ci`, lint, test, build), and `docker` (builds the root `Dockerfile`, gated on the other two jobs passing first). No secrets are configured — the AI connectivity test (`backend/tests/test_ai.py`) is `skipif`-guarded on `OPENROUTER_API_KEY` and just skips in CI. Keep action versions current when touching this file (checked live against each action's actual releases when written, not assumed from training data — versions drift).

## Architecture

- `backend/app/main.py` — the FastAPI app: `GET /api/hello`, `POST /api/login`, `POST /api/logout`, `GET /api/me`, plus the board router (`app/board.py`) mounted via `include_router`. Runs `app.db.init_db()` in a `lifespan` startup hook (creates tables + seeds the default user/board if missing). A `StaticFiles` mount serves `backend/app/static/` at `/`.
- `backend/app/auth.py` — hardcoded-credential auth: `create_session`/`end_session`/`require_session` backed by an in-memory token set (`active_sessions`), not persisted — deliberate, since there's only ever one hardcoded user (see `AGENTS.md`) and no plan step upgrades this to real DB-backed auth. `require_session` is a FastAPI dependency, reused by `board.py`'s `get_current_board`. Only the API layer is gated, not the static shell itself — the frontend's `AuthGate` decides what to render by calling `GET /api/me`.
- `backend/app/models.py` / `db.py` / `board.py` — the persistence layer (Part 6). SQLModel models (`User`, `Board`, `BoardColumn`, `Card`) matching `docs/schema.json`; `db.py` owns the engine (path controlled by `DATABASE_URL` env var, defaulting to `backend/data/app.db` — tests override this to an in-memory DB, see `backend/tests/conftest.py`) and startup seeding; `board.py` has the CRUD routes (`GET /api/board`, `PATCH /api/columns/{id}`, `POST/PATCH/DELETE /api/cards/{id}`, `PATCH /api/cards/{id}/move`). Every mutating route returns the *full* updated board (same shape as `GET /api/board`) rather than just the changed entity, so the frontend can always just refetch-and-replace. All routes scope to the current session's board via `get_current_board` and 404 (not 403) on unowned column/card ids; `get_current_board` itself raises a clean 500 rather than crashing if the seeded user/board is somehow missing (see `docs/CODE_REVIEW.md` #4).
- `backend/app/ai.py` — OpenRouter connectivity (Part 8). `get_client()` returns an `openai` SDK client pointed at OpenRouter's `base_url`; `OPENROUTER_MODEL = "openai/gpt-oss-120b"`. Calls `load_dotenv()` at import time so `OPENROUTER_API_KEY` in the project-root `.env` is picked up for local `uv run` dev (Docker gets it via `--env-file .env`, see `scripts/`).
- `backend/app/chat.py` — `POST /api/chat` (Part 9). `ChatResponse { reply, actions[] }` is a Pydantic model passed as `response_format` to `client.chat.completions.parse(...)` (OpenAI-style Structured Outputs); `CardAction` is one flat, mostly-nullable shape covering all five mutation kinds rather than a strict per-type union — simpler to validate and to get right in a JSON schema. Every action is applied through `board.py`'s `apply_*` functions (the same ones the CRUD routes use — `board.py` was refactored in Part 9 to expose these as plain functions precisely so both call sites share one implementation) and applied leniently: a `ValueError` or `HTTPException` from an invalid/malformed action is caught and that one action is skipped, never aborting the whole response or corrupting the board. Conversation history is in-memory, keyed by session token (`conversation_history` dict, same non-persisted pattern as `app.auth.active_sessions`), and is cleared by `main.py`'s `/api/logout` alongside the session.
- `backend/app/static/` — static assets served at `/`. Populated by the Docker build (copied from `frontend/out/` after `next build`), not hand-written or committed as real content — only a `.gitkeep` is tracked so the directory (and thus the `StaticFiles` mount) exists for backend-only local dev.
- `frontend/` — the NextJS Kanban board, fully API-backed (Part 7) with an AI chat sidebar (Part 10, `app/components/chat-sidebar.tsx`). See `frontend/AGENTS.md` for structure, conventions, and gotchas hit while building it — notably a dnd-kit SSR hydration issue, a column/card id collision (both are separate DB auto-increment sequences), and a `closestCorners`-vs-`pointerWithin` collision-detection bug that only showed up when dragging into an empty column (all three found via real Playwright-driven browser sessions, not unit tests). `output: 'export'` in `frontend/next.config.ts` is what makes the multi-stage Docker build possible.
- Root `Dockerfile` — multi-stage: a `frontend-builder` stage (`node:24-slim`) runs `npm ci && npm run build` to produce the static export, then the backend stage installs Python deps via `uv sync --frozen`, copies `backend/app`, copies the frontend's `out/` into `app/static`, and runs uvicorn on port 8000.
- `scripts/` — idempotent start/stop scripts for Mac/PC/Linux; container and image are both named `pm-mvp`. `start` scripts mount a named Docker volume (`pm-mvp-data:/app/data`) so the SQLite database survives `docker restart`/`scripts/stop` + `scripts/start` cycles, and pass `--env-file .env` to the container only if `.env` exists at the project root (needed from Part 8 onward for `OPENROUTER_API_KEY`).

## What this project is

A Project Management MVP web app with:
- Sign-in (MVP: hardcoded to username `user` / password `password`, but the database must support multiple users for the future)
- A Kanban board per signed-in user (MVP: exactly one board per user), with fixed but renamable columns
- Drag-and-drop card editing/moving
- An AI chat sidebar that can create/edit/move one or more cards on the board

## Technical decisions (from AGENTS.md)

- Frontend: NextJS
- Backend: Python FastAPI, also responsible for serving the static NextJS build at `/`
- Packaging: everything runs in a single Docker container, intended for local use only
- Python package manager: `uv`
- AI: OpenRouter, model `openai/gpt-oss-120b`; `OPENROUTER_API_KEY` is read from a `.env` file in the project root
- Database: SQLite, created automatically on first run if it doesn't exist
- Start/stop scripts for Mac, PC, and Linux belong in `scripts/`

Note: `AGENTS.md`'s "Starting Point" section describes a frontend demo that predates this checkout; the actual `frontend/` here was scaffolded fresh in Part 3 (user-confirmed, see `docs/PLAN.md` Part 1) rather than reused.

## Coding standards (from AGENTS.md — apply these to all work in this repo)

1. Use latest versions of libraries and idiomatic approaches as of today.
2. Keep it simple — never over-engineer, always simplify, no unnecessary defensive programming, no extra features beyond what's asked.
3. Be concise. Keep README minimal. No emojis, ever.
4. When hitting issues, identify root cause before attempting a fix — don't guess, prove with evidence first.

## Color scheme

- Accent Yellow: `#ecad0a` — accent lines, highlights
- Blue Primary: `#209dd7` — links, key sections
- Purple Secondary: `#753991` — submit buttons, important actions
- Dark Navy: `#032147` — main headings
- Gray Text: `#888888` — supporting text, labels

## Working documentation

All planning and execution documents for this project live in `docs/`. `docs/PLAN.md` is the authoritative roadmap and checklist — keep it updated as parts are completed (see the note under "Project status" above about the current sign-off process), including a brief log entry for any notable work done after the original 10 parts (e.g. CI setup, code review passes). `docs/CODE_REVIEW.md` is a point-in-time review report with fix outcomes recorded per finding, not a living document — don't update it for unrelated future changes; write a new dated review file instead if another review pass happens. The root `README.md` is the user-facing quick-start (not dev-agent guidance) — keep it minimal per the coding standards above; it links back to `AGENTS.md`, `docs/PLAN.md`, `docs/DATABASE.md`, `docs/CODE_REVIEW.md`, this file, and `frontend/AGENTS.md`.
