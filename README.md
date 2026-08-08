# Project Management MVP

A Kanban board with an AI chat assistant that can create, edit, and move cards for you. FastAPI + SQLite backend, NextJS frontend, packaged as a single Docker image.

[![CI](https://github.com/sudsk/pm/actions/workflows/ci.yml/badge.svg)](https://github.com/sudsk/pm/actions/workflows/ci.yml)

## Quick start

Requires Docker Desktop.

```bash
scripts/start.sh   # or scripts\start.ps1 on Windows
```

Open http://localhost:8000 and sign in with `user` / `password`. Stop with `scripts/stop.sh` (`scripts\stop.ps1` on Windows).

To use the AI chat sidebar, add an OpenRouter API key to a `.env` file in the project root first (see `.env.example`):

```
OPENROUTER_API_KEY=sk-or-...
```

## Stack

- Frontend: NextJS (static export), Tailwind, dnd-kit
- Backend: FastAPI, SQLModel/SQLite, uv
- AI: OpenRouter (`openai/gpt-oss-120b`), Structured Outputs
- Packaging: single multi-stage Dockerfile

## More documentation

- `AGENTS.md` — original project spec
- `docs/PLAN.md` — full build history, part by part
- `docs/DATABASE.md` / `docs/schema.json` — data model
- `docs/CODE_REVIEW.md` — code review findings and fixes
- `CLAUDE.md` — commands and architecture notes for AI coding agents
- `frontend/AGENTS.md` — frontend-specific conventions and gotchas
