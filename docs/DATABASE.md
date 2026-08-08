# Database schema

Proposed SQLite schema for Part 6 (backend persistence). The formal field-by-field definition lives in `docs/schema.json`; this document explains the reasoning behind it. Nothing here is implemented yet — this is the design for user sign-off before Part 6 writes the actual models and migrations.

## Tables

Four tables, one per level of the Kanban hierarchy: `users` → `boards` → `columns` → `cards`.

- **`users`** — one row per person who can sign in. MVP seeds exactly one row (`user`), and the currently-hardcoded login in `backend/app/auth.py` doesn't query this table at all. It exists anyway because `AGENTS.md` requires the database to support multiple users even though MVP auth is hardcoded — building the multi-user-capable table now means Part 6 doesn't have to redesign it later, and swapping the hardcoded check for a real DB-backed one (if ever needed) touches only `auth.py`, not the schema.
- **`boards`** — one row per Kanban board, owned by a user via `user_id`. A `UNIQUE` constraint on `boards.user_id` enforces the MVP rule of exactly one board per user at the database level, not just in application code. Per `AGENTS.md`'s explicit statement that the MVP limitation is temporary ("the database will support multiple users for future"), the schema is written so that removing this one constraint is the entire migration needed to support multiple boards per user later — nothing else about the shape changes.
- **`columns`** — one row per Kanban column, owned by a board via `board_id`. MVP columns are fixed in number and only renamable (see `frontend/lib/initial-board.ts` for the current four), so nothing enforces a specific count or lets a user add/remove columns — that would be a product decision, not a schema one, if it's ever wanted.
- **`cards`** — one row per card, owned by a column via `column_id`.

## Ordering: `position`

Both `columns` and `cards` have a `position` integer (0-based, ascending). This is what lets the API return columns left-to-right and cards top-to-bottom in a stable order, and it's what a drag-and-drop reorder mutates — the frontend already has this exact concept: `ColumnData.cardIds` in `frontend/lib/types.ts` is an ordered array, and `position` is just that ordering made persistent. When Part 7 wires the frontend to real data, a column's cards are `SELECT * FROM cards WHERE column_id = ? ORDER BY position`, which reconstructs `cardIds` directly.

## Cascade deletes

`boards.user_id`, `columns.board_id`, and `cards.column_id` all cascade on delete. There's no user-facing way to delete a board or a column in the current spec (columns are fixed, and there's exactly one board per user), so this mostly matters for cards (deleting a card is a real feature per `AGENTS.md`) and for keeping the database consistent if a user or board row is ever removed administratively.

## Mapping to the frontend

The frontend's local-state shape (`frontend/lib/types.ts`) already mirrors this schema on purpose, so Part 7's swap from local `useState` to real API calls should be mechanical:

| Frontend (`BoardData`)            | Database                                    |
| ---------------------------------- | -------------------------------------------- |
| `columns: ColumnData[]`            | `columns` rows for the user's board, ordered by `position` |
| `ColumnData.title`                 | `columns.title`                              |
| `ColumnData.cardIds` (order)       | `cards.position` within that `column_id`     |
| `cards: Record<id, CardData>`      | `cards` rows                                 |
| `CardData.title` / `.description`  | `cards.title` / `cards.description`          |

## Deliberately excluded

- **No board name/title field.** Nothing in `AGENTS.md` or the current UI (the header is a static "Project Board" string) needs one. Trivial to add later if a per-board display name is ever wanted — not adding it now per the project's "no extra features" standard.
- **No column count/identity constraints.** The set of columns isn't validated as "exactly these four" at the schema level; that's an application/seeding concern (Part 6 seeds a new user's board with the default four columns), not something the schema should hardcode.
