"use client";

import { useState } from "react";

export function LoginForm({ onSuccess }: { onSuccess: () => void }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setIsSubmitting(true);

    const response = await fetch("/api/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password }),
    });

    setIsSubmitting(false);
    if (response.ok) {
      onSuccess();
    } else {
      setError("Invalid username or password");
    }
  }

  return (
    <div className="flex flex-1 items-center justify-center bg-[#032147]">
      <form
        onSubmit={handleSubmit}
        className="w-80 rounded-lg bg-white p-8 shadow-lg"
      >
        <h1 className="mb-6 text-xl font-semibold text-[#032147]">Sign in</h1>

        <label
          htmlFor="username"
          className="mb-1 block text-xs font-medium text-[#888888]"
        >
          Username
        </label>
        <input
          id="username"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          className="mb-4 w-full rounded border border-gray-300 px-3 py-2 text-sm"
          autoFocus
        />

        <label
          htmlFor="password"
          className="mb-1 block text-xs font-medium text-[#888888]"
        >
          Password
        </label>
        <input
          id="password"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="mb-4 w-full rounded border border-gray-300 px-3 py-2 text-sm"
        />

        {error && <p className="mb-4 text-xs text-red-600">{error}</p>}

        <button
          type="submit"
          disabled={isSubmitting}
          className="w-full rounded bg-[#753991] px-3 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          {isSubmitting ? "Signing in..." : "Sign in"}
        </button>
      </form>
    </div>
  );
}
