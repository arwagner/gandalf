import { screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { calls, frodo, renderAt, routes, signedIn } from "./test-harness";

it("sends a signed-out visitor to the login screen", async () => {
  renderAt("/");
  expect(await screen.findByRole("heading", { name: "Sign in" })).toBeInTheDocument();
});

it("goes straight home with an existing session", async () => {
  signedIn();
  renderAt("/login");
  expect(await screen.findByRole("heading", { name: "Your worlds" })).toBeInTheDocument();
  expect(screen.getByText("frodo@shire.example")).toBeInTheDocument();
});

it("signs in and out", async () => {
  routes["POST /api/auth/login"] = () => ({ status: 200, body: { user: frodo } });
  routes["POST /api/auth/logout"] = () => ({ status: 204 });
  const user = renderAt("/login");

  await user.type(await screen.findByLabelText("Email"), "frodo@shire.example");
  await user.type(screen.getByLabelText("Password"), "second breakfast");
  await user.click(screen.getByRole("button", { name: "Sign in" }));

  expect(await screen.findByRole("heading", { name: "Your worlds" })).toBeInTheDocument();
  expect(calls).toContainEqual({ method: "POST", path: "/api/auth/login", body: { email: "frodo@shire.example", password: "second breakfast" } });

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

  expect(await screen.findByRole("heading", { name: "Your worlds" })).toBeInTheDocument();
});

it("changes the password", async () => {
  signedIn();
  routes["POST /api/auth/change-password"] = () => ({ status: 200, body: { user: frodo } });
  const user = renderAt("/");

  await user.click(await screen.findByRole("link", { name: "Change password" }));
  await user.type(screen.getByLabelText("Current password"), "second breakfast");
  await user.type(screen.getByLabelText("New password"), "mithril vest");
  await user.click(screen.getByRole("button", { name: "Change password" }));

  expect(await screen.findByRole("heading", { name: "Password changed" })).toBeInTheDocument();
  expect(calls).toContainEqual({ method: "POST", path: "/api/auth/change-password", body: { currentPassword: "second breakfast", newPassword: "mithril vest" } });
});

it("explains a wrong current password", async () => {
  signedIn();
  routes["POST /api/auth/change-password"] = () => ({ status: 403, body: { error: "Your current password is wrong." } });
  const user = renderAt("/account/password");

  await user.type(await screen.findByLabelText("Current password"), "elevenses!");
  await user.type(screen.getByLabelText("New password"), "mithril vest");
  await user.click(screen.getByRole("button", { name: "Change password" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("Your current password is wrong.");
});
