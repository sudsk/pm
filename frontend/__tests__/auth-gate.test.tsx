import { afterEach, describe, expect, test, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AuthGate } from "@/app/components/auth-gate";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function mockFetch(handlers: Record<string, () => Response | Promise<Response>>) {
  vi.stubGlobal(
    "fetch",
    vi.fn((input: RequestInfo | URL) => {
      const url = String(input);
      const handler = handlers[url];
      if (!handler) throw new Error(`Unhandled fetch: ${url}`);
      return Promise.resolve(handler());
    })
  );
}

function findSignInHeading() {
  return screen.findByRole("heading", { name: "Sign in" });
}

describe("AuthGate", () => {
  test("shows the login form when unauthenticated", async () => {
    mockFetch({ "/api/me": () => new Response(null, { status: 401 }) });
    render(<AuthGate />);

    expect(await findSignInHeading()).toBeDefined();
  });

  test("shows the Kanban board when already authenticated", async () => {
    mockFetch({ "/api/me": () => new Response(null, { status: 200 }) });
    render(<AuthGate />);

    expect(await screen.findByText("Project Board")).toBeDefined();
  });

  test("shows an error on invalid credentials and stays on the login form", async () => {
    const user = userEvent.setup();
    mockFetch({
      "/api/me": () => new Response(null, { status: 401 }),
      "/api/login": () => new Response(null, { status: 401 }),
    });
    render(<AuthGate />);

    await findSignInHeading();
    await user.type(screen.getByLabelText("Username"), "user");
    await user.type(screen.getByLabelText("Password"), "wrong");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByText("Invalid username or password")).toBeDefined();
    expect(await findSignInHeading()).toBeDefined();
  });

  test("logs in with correct credentials and reveals the board", async () => {
    const user = userEvent.setup();
    mockFetch({
      "/api/me": () => new Response(null, { status: 401 }),
      "/api/login": () => new Response(null, { status: 200 }),
    });
    render(<AuthGate />);

    await findSignInHeading();
    await user.type(screen.getByLabelText("Username"), "user");
    await user.type(screen.getByLabelText("Password"), "password");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByText("Project Board")).toBeDefined();
  });

  test("logs out and returns to the login form", async () => {
    const user = userEvent.setup();
    mockFetch({
      "/api/me": () => new Response(null, { status: 200 }),
      "/api/logout": () => new Response(null, { status: 200 }),
    });
    render(<AuthGate />);

    await screen.findByText("Project Board");
    await user.click(screen.getByRole("button", { name: /log out/i }));

    expect(await findSignInHeading()).toBeDefined();
  });
});
