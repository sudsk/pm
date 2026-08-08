"use client";

import { useState } from "react";
import ReactMarkdown from "react-markdown";
import { BoardData } from "@/lib/types";

const markdownComponents = {
  p: ({ children }: { children?: React.ReactNode }) => <p className="m-0">{children}</p>,
};

interface Message {
  role: "user" | "assistant";
  content: string;
}

export function ChatSidebar({
  onBoardUpdate,
}: {
  onBoardUpdate: (board: BoardData) => void;
}) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    const message = input.trim();
    if (!message || isSending) return;

    setMessages((prev) => [...prev, { role: "user", content: message }]);
    setInput("");
    setIsSending(true);
    setError(null);

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message }),
      });
      if (!response.ok) throw new Error("Chat request failed");

      const data: { reply: string; board: BoardData } = await response.json();
      setMessages((prev) => [...prev, { role: "assistant", content: data.reply }]);
      onBoardUpdate(data.board);
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setIsSending(false);
    }
  }

  return (
    <aside className="flex w-80 shrink-0 flex-col border-l border-gray-200 bg-white">
      <div className="border-b border-gray-200 px-4 py-3">
        <h2 className="text-sm font-semibold text-[#032147]">AI Assistant</h2>
      </div>

      <div className="flex max-h-[65vh] flex-1 flex-col gap-2 overflow-y-auto p-4">
        {messages.length === 0 && (
          <p className="text-xs text-[#888888]">
            Ask me to add, edit, or move cards on your board.
          </p>
        )}
        {messages.map((message, index) => (
          <div
            key={index}
            data-testid="chat-message"
            data-role={message.role}
            className={`rounded-md px-3 py-2 text-sm ${
              message.role === "user"
                ? "ml-6 bg-[#209dd7] text-white"
                : "mr-6 bg-[#f5f6f8] text-[#032147]"
            }`}
          >
            <ReactMarkdown components={markdownComponents}>{message.content}</ReactMarkdown>
          </div>
        ))}
        {isSending && (
          <div className="mr-6 rounded-md bg-[#f5f6f8] px-3 py-2 text-sm text-[#888888]">
            Thinking&hellip;
          </div>
        )}
      </div>

      {error && (
        <p className="border-t border-gray-200 px-4 py-2 text-xs text-red-600">{error}</p>
      )}

      <form onSubmit={handleSend} className="flex gap-2 border-t border-gray-200 p-3">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask the assistant..."
          className="flex-1 rounded border border-gray-300 px-3 py-2 text-sm"
        />
        <button
          type="submit"
          disabled={isSending || !input.trim()}
          className="rounded bg-[#753991] px-3 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          Send
        </button>
      </form>
    </aside>
  );
}
