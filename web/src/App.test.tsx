import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { App } from "./App";
import { AuthProvider } from "./auth";

type Handler = (body: Record<string, string>) => { status: number; body?: unknown };

let routes: Record<string, Handler>;
let calls: { path: string; body: Record<string, string> }[];

const frodo = { id: 1, email: "frodo@shire.example" };

beforeEach(() => {
  calls = [];
  routes = { "GET /api/auth/me": () => ({ status: 401, body: { error: "Not signed in." } }) };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (path: string, init: RequestInit = {}) => {
      const body = init.body ? (JSON.parse(init.body as string) as Record<string, string>) : {};
      calls.push({ path, body });
      const handler = routes[`${init.method ?? "GET"} ${path}`];
      const res = handler ? handler(body) : { status: 404, body: { error: "not found" } };
      return new Response(res.status === 204 ? null : JSON.stringify(res.body ?? {}), { status: res.status });
    }),
  );
});

afterEach(() => vi.unstubAllGlobals());

function renderAt(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </MemoryRouter>,
  );
  return userEvent.setup();
}

it("sends a signed-out visitor to the login screen", async () => {
  renderAt("/");
  expect(await screen.findByRole("heading", { name: "Sign in" })).toBeInTheDocument();
});

it("goes straight home with an existing session", async () => {
  routes["GET /api/auth/me"] = () => ({ status: 200, body: { user: frodo } });
  renderAt("/login");
  expect(await screen.findByRole("heading", { name: "Welcome, adventurer" })).toBeInTheDocument();
  expect(screen.getByText("frodo@shire.example")).toBeInTheDocument();
});

it("signs in and out", async () => {
  routes["POST /api/auth/login"] = () => ({ status: 200, body: { user: frodo } });
  routes["POST /api/auth/logout"] = () => ({ status: 204 });
  const user = renderAt("/login");

  await user.type(await screen.findByLabelText("Email"), "frodo@shire.example");
  await user.type(screen.getByLabelText("Password"), "second breakfast");
  await user.click(screen.getByRole("button", { name: "Sign in" }));

  expect(await screen.findByRole("heading", { name: "Welcome, adventurer" })).toBeInTheDocument();
  expect(calls).toContainEqual({ path: "/api/auth/login", body: { email: "frodo@shire.example", password: "second breakfast" } });

  await user.click(screen.getByRole("button", { name: "Sign out" }));
  expect(await screen.findByRole("heading", { name: "Sign in" })).toBeInTheDocument();
});

it("shows the server's error when sign-in fails", async () => {
  routes["POST /api/auth/login"] = () => ({ status: 401, body: { error: "Wrong email or password." } });
  const user = renderAt("/login");

  await user.type(await screen.findByLabelText("Email"), "frodo@shire.example");
  await user.type(screen.getByLabelText("Password"), "elevenses!");
  await user.click(screen.getByRole("button", { name: "Sign in" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("Wrong email or password.");
});

it("creates an account", async () => {
  routes["POST /api/auth/signup"] = () => ({ status: 201, body: { user: frodo } });
  const user = renderAt("/login");

  await user.click(await screen.findByRole("link", { name: "Create an account" }));
  await user.type(screen.getByLabelText("Email"), "frodo@shire.example");
  await user.type(screen.getByLabelText("Password"), "second breakfast");
  await user.click(screen.getByRole("button", { name: "Create account" }));

  expect(await screen.findByRole("heading", { name: "Welcome, adventurer" })).toBeInTheDocument();
});

it("changes the password", async () => {
  routes["GET /api/auth/me"] = () => ({ status: 200, body: { user: frodo } });
  routes["POST /api/auth/change-password"] = () => ({ status: 200, body: { user: frodo } });
  const user = renderAt("/");

  await user.click(await screen.findByRole("link", { name: "Change password" }));
  await user.type(screen.getByLabelText("Current password"), "second breakfast");
  await user.type(screen.getByLabelText("New password"), "mithril vest");
  await user.click(screen.getByRole("button", { name: "Change password" }));

  expect(await screen.findByRole("heading", { name: "Password changed" })).toBeInTheDocument();
  expect(calls).toContainEqual({ path: "/api/auth/change-password", body: { currentPassword: "second breakfast", newPassword: "mithril vest" } });
});

it("explains a wrong current password", async () => {
  routes["GET /api/auth/me"] = () => ({ status: 200, body: { user: frodo } });
  routes["POST /api/auth/change-password"] = () => ({ status: 403, body: { error: "Your current password is wrong." } });
  const user = renderAt("/account/password");

  await user.type(await screen.findByLabelText("Current password"), "elevenses!");
  await user.type(screen.getByLabelText("New password"), "mithril vest");
  await user.click(screen.getByRole("button", { name: "Change password" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("Your current password is wrong.");
});
