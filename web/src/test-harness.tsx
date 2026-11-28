import { render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, vi } from "vitest";
import { App } from "./App";
import { AuthProvider } from "./auth";

type Handler = (body: Record<string, string>) => { status: number; body?: unknown };

/** Fake API: handlers keyed by "METHOD /api/path". Unknown routes answer 404. */
export let routes: Record<string, Handler>;
/** Every request the app made, in order. */
export let calls: { method: string; path: string; body: Record<string, string> }[];

export const frodo = { id: 1, email: "frodo@shire.example" };

export const signedIn = () => {
  routes["GET /api/auth/me"] = () => ({ status: 200, body: { user: frodo } });
};

beforeEach(() => {
  calls = [];
  routes = {
    "GET /api/auth/me": () => ({ status: 401, body: { error: "Not signed in." } }),
    "GET /api/worlds": () => ({ status: 200, body: { worlds: [] } }),
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (path: string, init: RequestInit = {}) => {
      const method = init.method ?? "GET";
      const body = init.body ? (JSON.parse(init.body as string) as Record<string, string>) : {};
      calls.push({ method, path, body });
      const handler = routes[`${method} ${path}`];
      const res = handler ? handler(body) : { status: 404, body: { error: "not found" } };
      return new Response(res.status === 204 ? null : JSON.stringify(res.body ?? {}), { status: res.status });
    }),
  );
});

afterEach(() => vi.unstubAllGlobals());

export function renderAt(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </MemoryRouter>,
  );
  return userEvent.setup();
}
