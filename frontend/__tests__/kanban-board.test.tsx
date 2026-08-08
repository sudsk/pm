import { afterEach, describe, expect, test, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { KanbanBoard } from "@/app/components/kanban-board";
import { BoardData } from "@/lib/types";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function makeBoard(): BoardData {
  return {
    columns: [
      { id: "1", title: "To Do", cardIds: ["10"] },
      { id: "2", title: "Done", cardIds: [] },
    ],
    cards: {
      "10": { id: "10", title: "First task", description: "Do it" },
    },
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function mockFetch(
  handlers: Record<string, (init?: RequestInit) => Response | Promise<Response>>
) {
  vi.stubGlobal(
    "fetch",
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const method = (init?.method ?? "GET").toUpperCase();
      const key = `${method} ${String(input)}`;
      const handler = handlers[key];
      if (!handler) throw new Error(`Unhandled fetch: ${key}`);
      return Promise.resolve(handler(init));
    })
  );
}

describe("KanbanBoard", () => {
  test("shows a loading state, then renders columns and cards from the API", async () => {
    mockFetch({ "GET /api/board": () => jsonResponse(makeBoard()) });
    render(<KanbanBoard />);

    expect(screen.getByText(/loading board/i)).toBeDefined();

    expect(await screen.findByText("To Do")).toBeDefined();
    expect(screen.getByText("Done")).toBeDefined();
    expect(screen.getByText("First task")).toBeDefined();
    expect(screen.getByText("Do it")).toBeDefined();
  });

  test("shows an error state if the board fails to load", async () => {
    mockFetch({ "GET /api/board": () => jsonResponse({ detail: "nope" }, 500) });
    render(<KanbanBoard />);

    expect(await screen.findByText(/couldn.t load the board/i)).toBeDefined();
  });

  test("renames a column via the API and re-renders from the response", async () => {
    const user = userEvent.setup();
    const board = makeBoard();
    const renamed = { ...board, columns: [{ ...board.columns[0], title: "Backlog" }, board.columns[1]] };
    mockFetch({
      "GET /api/board": () => jsonResponse(board),
      "PATCH /api/columns/1": () => jsonResponse(renamed),
    });
    render(<KanbanBoard />);

    await user.click(await screen.findByText("To Do"));
    const input = screen.getByDisplayValue("To Do");
    await user.clear(input);
    await user.type(input, "Backlog{Enter}");

    expect(await screen.findByText("Backlog")).toBeDefined();
    expect(screen.queryByText("To Do")).toBeNull();
  });

  test("adds a card to a column via the API", async () => {
    const user = userEvent.setup();
    const board = makeBoard();
    const withNewCard: BoardData = {
      columns: [board.columns[0], { ...board.columns[1], cardIds: ["20"] }],
      cards: { ...board.cards, "20": { id: "20", title: "New card", description: "" } },
    };
    mockFetch({
      "GET /api/board": () => jsonResponse(board),
      "POST /api/cards": () => jsonResponse(withNewCard),
    });
    render(<KanbanBoard />);

    await screen.findByText("To Do");
    const columns = screen.getAllByTestId("kanban-column");
    const done = columns[1];
    await user.click(within(done).getByText("+ Add card"));

    expect(await within(done).findByText("New card")).toBeDefined();
  });

  test("edits a card via the API", async () => {
    const user = userEvent.setup();
    const board = makeBoard();
    const updated: BoardData = {
      ...board,
      cards: { "10": { id: "10", title: "Updated task", description: "Do it" } },
    };
    mockFetch({
      "GET /api/board": () => jsonResponse(board),
      "PATCH /api/cards/10": () => jsonResponse(updated),
    });
    render(<KanbanBoard />);

    await user.click(await screen.findByText("First task"));
    const titleInput = screen.getByDisplayValue("First task");
    await user.clear(titleInput);
    await user.type(titleInput, "Updated task");
    await user.click(screen.getByText("Save"));

    expect(await screen.findByText("Updated task")).toBeDefined();
    expect(screen.queryByText("First task")).toBeNull();
  });

  test("deletes a card via the API", async () => {
    const user = userEvent.setup();
    const board = makeBoard();
    const afterDelete: BoardData = {
      columns: [{ ...board.columns[0], cardIds: [] }, board.columns[1]],
      cards: {},
    };
    mockFetch({
      "GET /api/board": () => jsonResponse(board),
      "DELETE /api/cards/10": () => jsonResponse(afterDelete),
    });
    render(<KanbanBoard />);

    await screen.findByText("First task");
    await user.click(screen.getByLabelText("Delete card"));

    await waitFor(() => expect(screen.queryByText("First task")).toBeNull());
  });

  test("drops out of card edit mode instead of clobbering a concurrent chat-driven update", async () => {
    const user = userEvent.setup();
    const board = makeBoard();
    const afterChatEdit: BoardData = {
      ...board,
      cards: { "10": { id: "10", title: "Renamed by AI", description: "Do it" } },
    };
    mockFetch({
      "GET /api/board": () => jsonResponse(board),
      "POST /api/chat": () =>
        jsonResponse({ reply: "Renamed it for you.", board: afterChatEdit }),
    });
    render(<KanbanBoard />);

    // Open the card for editing.
    await user.click(await screen.findByText("First task"));
    expect(screen.getByDisplayValue("First task")).toBeDefined();

    // Concurrent update arrives via the chat sidebar while the card is still
    // open for editing.
    await user.type(screen.getByPlaceholderText("Ask the assistant..."), "rename it");
    await user.click(screen.getByRole("button", { name: "Send" }));
    await screen.findByText("Renamed it for you.");

    // The edit box must be gone (not silently overwritten on a later Save) -
    // the card shows the new title in view mode instead.
    expect(screen.queryByDisplayValue("First task")).toBeNull();
    expect(await screen.findByText("Renamed by AI")).toBeDefined();
  });

  test("shows an inline error banner when a mutation fails", async () => {
    const user = userEvent.setup();
    const board = makeBoard();
    mockFetch({
      "GET /api/board": () => jsonResponse(board),
      "PATCH /api/columns/1": () => jsonResponse({ detail: "nope" }, 500),
    });
    render(<KanbanBoard />);

    await user.click(await screen.findByText("To Do"));
    const input = screen.getByDisplayValue("To Do");
    await user.clear(input);
    await user.type(input, "Backlog{Enter}");

    expect(await screen.findByText(/something went wrong/i)).toBeDefined();
    // Board state is untouched on failure.
    expect(screen.getByText("To Do")).toBeDefined();
  });
});
