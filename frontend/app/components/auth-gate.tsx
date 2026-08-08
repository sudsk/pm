"use client";

import { useEffect, useState } from "react";
import { KanbanBoard } from "./kanban-board";
import { LoginForm } from "./login-form";

type Status = "loading" | "authenticated" | "unauthenticated";

export function AuthGate() {
  const [status, setStatus] = useState<Status>("loading");

  useEffect(() => {
    fetch("/api/me")
      .then((res) => setStatus(res.ok ? "authenticated" : "unauthenticated"))
      .catch(() => setStatus("unauthenticated"));
  }, []);

  async function handleLogout() {
    await fetch("/api/logout", { method: "POST" });
    setStatus("unauthenticated");
  }

  if (status === "loading") {
    return (
      <div className="flex flex-1 items-center justify-center bg-[#f5f6f8] text-sm text-[#888888]">
        Loading&hellip;
      </div>
    );
  }

  if (status === "unauthenticated") {
    return <LoginForm onSuccess={() => setStatus("authenticated")} />;
  }

  return (
    <div className="flex flex-1 flex-col bg-[#f5f6f8]">
      <header className="flex items-center justify-between border-b border-gray-200 bg-white px-6 py-4">
        <h1 className="text-xl font-semibold text-[#032147]">Project Board</h1>
        <button
          onClick={handleLogout}
          className="text-sm text-[#209dd7] hover:underline"
        >
          Log out
        </button>
      </header>
      <KanbanBoard />
    </div>
  );
}
