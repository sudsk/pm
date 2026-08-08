import { afterEach, describe, expect, test, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ChatSidebar } from "@/app/components/chat-sidebar";
import { BoardData } from "@/lib/types";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const emptyBoard: BoardData = { columns: [], cards: {} };

describe("ChatSidebar", () => {
  test("sends a message and renders the reply", async () => {
    const user = userEvent.setup();
    const onBoardUpdate = vi.fn();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(jsonResponse({ reply: "Done!", board: emptyBoard }))
    );

    render(<ChatSidebar onBoardUpdate={onBoardUpdate} />);

    await user.type(screen.getByPlaceholderText("Ask the assistant..."), "add a card");
    await user.click(screen.getByRole("button", { name: "Send" }));

    expect(await screen.findByText("Done!")).toBeDefined();
    expect(screen.getByText("add a card")).toBeDefined();
  });

  test("calls onBoardUpdate with the board from the response", async () => {
    const user = userEvent.setup();
    const onBoardUpdate = vi.fn();
    const updatedBoard: BoardData = {
      columns: [{ id: "1", title: "To Do", cardIds: ["1"] }],
      cards: { "1": { id: "1", title: "New card", description: "" } },
    };
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(jsonResponse({ reply: "Added it.", board: updatedBoard }))
    );

    render(<ChatSidebar onBoardUpdate={onBoardUpdate} />);
    await user.type(screen.getByPlaceholderText("Ask the assistant..."), "add a card");
    await user.click(screen.getByRole("button", { name: "Send" }));

    await screen.findByText("Added it.");
    expect(onBoardUpdate).toHaveBeenCalledWith(updatedBoard);
  });

  test("renders conversation history across multiple sends", async () => {
    const user = userEvent.setup();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ reply: "First reply", board: emptyBoard }))
      .mockResolvedValueOnce(jsonResponse({ reply: "Second reply", board: emptyBoard }));
    vi.stubGlobal("fetch", fetchMock);

    render(<ChatSidebar onBoardUpdate={vi.fn()} />);
    const input = screen.getByPlaceholderText("Ask the assistant...");
    const send = screen.getByRole("button", { name: "Send" });

    await user.type(input, "first message");
    await user.click(send);
    await screen.findByText("First reply");

    await user.type(input, "second message");
    await user.click(send);
    await screen.findByText("Second reply");

    expect(screen.getByText("first message")).toBeDefined();
    expect(screen.getByText("second message")).toBeDefined();
    expect(screen.getByText("First reply")).toBeDefined();
    expect(screen.getByText("Second reply")).toBeDefined();
  });

  test("shows an error and does not call onBoardUpdate when the request fails", async () => {
    const user = userEvent.setup();
    const onBoardUpdate = vi.fn();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({ detail: "nope" }, 500)));

    render(<ChatSidebar onBoardUpdate={onBoardUpdate} />);
    await user.type(screen.getByPlaceholderText("Ask the assistant..."), "hello");
    await user.click(screen.getByRole("button", { name: "Send" }));

    expect(await screen.findByText(/something went wrong/i)).toBeDefined();
    expect(onBoardUpdate).not.toHaveBeenCalled();
  });

  test("does not send an empty message", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    render(<ChatSidebar onBoardUpdate={vi.fn()} />);
    await user.click(screen.getByRole("button", { name: "Send" }));

    expect(fetchMock).not.toHaveBeenCalled();
  });
});
