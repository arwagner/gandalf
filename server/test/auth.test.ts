import type { FastifyInstance, LightMyRequestResponse } from "fastify";
import { beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { openDb, type Db } from "../src/db.js";

let db: Db;
let clock: number;
let app: FastifyInstance;

beforeEach(async () => {
  db = openDb(":memory:");
  clock = 1_000_000;
  app = await buildApp({ db, now: () => clock });
});

const post = (url: string, payload: object, cookie?: string) =>
  app.inject({ method: "POST", url: `/api/auth${url}`, payload, ...(cookie ? { headers: { cookie } } : {}) });

const me = (cookie?: string) => app.inject({ method: "GET", url: "/api/auth/me", ...(cookie ? { headers: { cookie } } : {}) });

function sessionCookie(res: LightMyRequestResponse): string {
  const c = res.cookies.find((c) => c.name === "session");
  if (!c) throw new Error("no session cookie");
  return `session=${c.value}`;
}

describe("signup", () => {
  it("creates an account, signs in, and stores only a hash of the password", async () => {
    const res = await post("/signup", { email: " Frodo@Shire.example ", password: "second breakfast" });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toEqual({ user: { id: 1, email: "frodo@shire.example" } });

    const cookie = res.cookies.find((c) => c.name === "session");
    expect(cookie).toMatchObject({ httpOnly: true, sameSite: "Lax", path: "/" });

    const { password_hash } = db.prepare("SELECT password_hash FROM users").get() as { password_hash: string };
    expect(password_hash).toMatch(/^scrypt\$/);
    expect(password_hash).not.toContain("second breakfast");

    expect((await me(sessionCookie(res))).json()).toEqual({ user: { id: 1, email: "frodo@shire.example" } });
  });

  it("refuses an email that's taken, ignoring case", async () => {
    await post("/signup", { email: "sam@shire.example", password: "potatoes!" });
    const res = await post("/signup", { email: "SAM@shire.example", password: "potatoes!" });
    expect(res.statusCode).toBe(409);
  });

  it.each([
    ["a bad email", { email: "not-an-email", password: "long enough" }],
    ["a short password", { email: "pippin@shire.example", password: "short" }],
    ["a missing password", { email: "pippin@shire.example" }],
  ])("rejects %s", async (_, body) => {
    expect((await post("/signup", body)).statusCode).toBe(400);
  });
});

describe("login and logout", () => {
  beforeEach(async () => {
    await post("/signup", { email: "gandalf@grey.example", password: "you shall not pass" });
  });

  it("signs in with the right password", async () => {
    const res = await post("/login", { email: "GANDALF@grey.example", password: "you shall not pass" });
    expect(res.statusCode).toBe(200);
    expect((await me(sessionCookie(res))).statusCode).toBe(200);
  });

  it("gives the same answer for a wrong password and an unknown email", async () => {
    const wrong = await post("/login", { email: "gandalf@grey.example", password: "you shall pass" });
    const unknown = await post("/login", { email: "saruman@white.example", password: "you shall pass" });
    expect(wrong.statusCode).toBe(401);
    expect(unknown.statusCode).toBe(401);
    expect(wrong.json()).toEqual(unknown.json());
    expect(wrong.cookies).toHaveLength(0);
  });

  it("logs out, ending the session", async () => {
    const cookie = sessionCookie(await post("/login", { email: "gandalf@grey.example", password: "you shall not pass" }));
    expect((await post("/logout", {}, cookie)).statusCode).toBe(204);
    expect((await me(cookie)).statusCode).toBe(401);
  });

  it("is not signed in without a valid session", async () => {
    expect((await me()).statusCode).toBe(401);
    expect((await me("session=forged")).statusCode).toBe(401);
  });

  it("expires sessions after 30 days", async () => {
    const cookie = sessionCookie(await post("/login", { email: "gandalf@grey.example", password: "you shall not pass" }));
    clock += 30 * 24 * 60 * 60 * 1000 + 1;
    expect((await me(cookie)).statusCode).toBe(401);
  });

  // Each attempt hashes a password at full strength, which can take seconds on a CI runner.
  it("rate-limits repeated login attempts", { timeout: 30_000 }, async () => {
    const codes: number[] = [];
    for (let i = 0; i < 11; i++) codes.push((await post("/login", { email: "gandalf@grey.example", password: "guess number " + i })).statusCode);
    expect(codes.at(-1)).toBe(429);
  });
});

describe("change password", () => {
  let session: string;
  let otherDevice: string;

  beforeEach(async () => {
    session = sessionCookie(await post("/signup", { email: "aragorn@gondor.example", password: "strider123" }));
    otherDevice = sessionCookie(await post("/login", { email: "aragorn@gondor.example", password: "strider123" }));
  });

  const change = (body: object, cookie?: string) => post("/change-password", body, cookie);

  it("sets a new password and signs out every other session", async () => {
    const res = await change({ currentPassword: "strider123", newPassword: "elessar456" }, session);
    expect(res.statusCode).toBe(200);
    expect((await me(sessionCookie(res))).statusCode).toBe(200);
    expect((await me(session)).statusCode).toBe(401);
    expect((await me(otherDevice)).statusCode).toBe(401);

    expect((await post("/login", { email: "aragorn@gondor.example", password: "strider123" })).statusCode).toBe(401);
    expect((await post("/login", { email: "aragorn@gondor.example", password: "elessar456" })).statusCode).toBe(200);
  });

  it("needs the current password", async () => {
    const res = await change({ currentPassword: "wrong guess", newPassword: "elessar456" }, session);
    expect(res.statusCode).toBe(403);
    expect((await me(session)).statusCode).toBe(200);
    expect((await post("/login", { email: "aragorn@gondor.example", password: "strider123" })).statusCode).toBe(200);
  });

  it("needs a session", async () => {
    expect((await change({ currentPassword: "strider123", newPassword: "elessar456" })).statusCode).toBe(401);
  });

  it("rejects a short new password", async () => {
    expect((await change({ currentPassword: "strider123", newPassword: "short" }, session)).statusCode).toBe(400);
  });
});
