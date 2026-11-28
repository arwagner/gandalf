import type { FastifyInstance } from "fastify";
import { beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { AuthStore } from "../src/auth/store.js";
import { openDb, type Db } from "../src/db.js";

let db: Db;
let app: FastifyInstance;
let frodo: string;
let sam: string;

/** A signed-in user's session cookie. Skips signup so the tests don't spend time hashing passwords. */
function signedIn(email: string): string {
  const auth = new AuthStore(db, Date.now);
  const user = auth.createUser(email, "not a real hash");
  if (!user) throw new Error("email taken");
  return `session=${auth.createSession(user.id)}`;
}

beforeEach(async () => {
  db = openDb(":memory:");
  app = await buildApp({ db });
  frodo = signedIn("frodo@shire.example");
  sam = signedIn("sam@shire.example");
});

const call = (method: "GET" | "POST" | "PUT" | "DELETE", url: string, cookie?: string, payload?: object) =>
  app.inject({ method, url: `/api/worlds${url}`, ...(payload ? { payload } : {}), ...(cookie ? { headers: { cookie } } : {}) });

async function createWorld(cookie: string, name: string, description?: string): Promise<number> {
  const res = await call("POST", "", cookie, { name, ...(description === undefined ? {} : { description }) });
  expect(res.statusCode).toBe(201);
  return (res.json() as { world: { id: number } }).world.id;
}

async function createElement(cookie: string, worldId: number, name: string, kind: string): Promise<number> {
  const res = await call("POST", `/${worldId}/elements`, cookie, { name, kind });
  expect(res.statusCode).toBe(201);
  return (res.json() as { element: { id: number } }).element.id;
}

describe("worlds", () => {
  it("creates, lists, renames and deletes a world", async () => {
    const res = await call("POST", "", frodo, { name: "  Middle-earth ", description: " Where hobbits live. " });
    expect(res.json()).toEqual({ world: { id: 1, name: "Middle-earth", description: "Where hobbits live." } });

    await createWorld(frodo, "arda");
    expect((await call("GET", "", frodo)).json()).toEqual({
      worlds: [
        { id: 2, name: "arda", description: "" },
        { id: 1, name: "Middle-earth", description: "Where hobbits live." },
      ],
    });

    const renamed = await call("PUT", "/1", frodo, { name: "Endor", description: "" });
    expect(renamed.json()).toEqual({ world: { id: 1, name: "Endor", description: "" } });

    expect((await call("DELETE", "/1", frodo)).statusCode).toBe(204);
    expect((await call("GET", "/1", frodo)).statusCode).toBe(404);
  });

  it("refuses a second world with the same name, ignoring case", async () => {
    await createWorld(frodo, "Éa");
    expect((await call("POST", "", frodo, { name: "éA" })).statusCode).toBe(409);

    const other = await createWorld(frodo, "Arda");
    expect((await call("PUT", `/${other}`, frodo, { name: "ÉA" })).statusCode).toBe(409);
    expect((await call("PUT", `/${other}`, frodo, { name: "arda" })).statusCode).toBe(200);
  });

  it("lets different users use the same name", async () => {
    await createWorld(frodo, "Middle-earth");
    await createWorld(sam, "Middle-earth");
  });

  it.each([
    ["an empty name", { name: "   " }],
    ["a long name", { name: "x".repeat(101) }],
    ["no name", { description: "nameless" }],
  ])("rejects %s", async (_, body) => {
    expect((await call("POST", "", frodo, body)).statusCode).toBe(400);
  });

  it("accepts a 100-character name", async () => {
    await createWorld(frodo, "x".repeat(100));
  });

  it("needs a session", async () => {
    expect((await call("GET", "")).statusCode).toBe(401);
    expect((await call("POST", "", undefined, { name: "Arda" })).statusCode).toBe(401);
    expect((await call("POST", "", "session=forged", { name: "Arda" })).statusCode).toBe(401);
  });

  it("hides other users' worlds", async () => {
    const world = await createWorld(frodo, "Middle-earth");
    await createElement(frodo, world, "Gandalf", "Character");

    expect((await call("GET", "", sam)).json()).toEqual({ worlds: [] });
    expect((await call("GET", `/${world}`, sam)).statusCode).toBe(404);
    expect((await call("PUT", `/${world}`, sam, { name: "Mine now" })).statusCode).toBe(404);
    expect((await call("DELETE", `/${world}`, sam)).statusCode).toBe(404);
    expect((await call("POST", `/${world}/elements`, sam, { name: "Saruman", kind: "Character" })).statusCode).toBe(404);
    expect((await call("GET", `/${world}`, frodo)).json()).toMatchObject({ world: { name: "Middle-earth" }, elements: [{ name: "Gandalf" }] });
  });
});

describe("elements", () => {
  let world: number;

  beforeEach(async () => {
    world = await createWorld(frodo, "Middle-earth");
  });

  const elementsOf = async (w: number) => ((await call("GET", `/${w}`, frodo)).json() as { elements: unknown[] }).elements;

  it("adds, lists, edits and deletes elements", async () => {
    const res = await call("POST", `/${world}/elements`, frodo, { name: " The One Ring ", kind: "Item" });
    expect(res.json()).toEqual({ element: { id: 1, name: "The One Ring", kind: "Item" } });
    await createElement(frodo, world, "bree", "Location");
    await createElement(frodo, world, "Aragorn", "Character");

    expect(await elementsOf(world)).toEqual([
      { id: 3, name: "Aragorn", kind: "Character" },
      { id: 2, name: "bree", kind: "Location" },
      { id: 1, name: "The One Ring", kind: "Item" },
    ]);

    const edited = await call("PUT", `/${world}/elements/3`, frodo, { name: "Strider", kind: "Other" });
    expect(edited.json()).toEqual({ element: { id: 3, name: "Strider", kind: "Other" } });

    expect((await call("DELETE", `/${world}/elements/1`, frodo)).statusCode).toBe(204);
    expect(await elementsOf(world)).toEqual([
      { id: 2, name: "bree", kind: "Location" },
      { id: 3, name: "Strider", kind: "Other" },
    ]);
  });

  it("refuses a second element with the same name in a world, ignoring case and kind", async () => {
    await createElement(frodo, world, "Gandalf", "Character");
    expect((await call("POST", `/${world}/elements`, frodo, { name: "GANDALF", kind: "Concept" })).statusCode).toBe(409);

    const other = await createElement(frodo, world, "Mithrandir", "Character");
    expect((await call("PUT", `/${world}/elements/${other}`, frodo, { name: "gandalf", kind: "Character" })).statusCode).toBe(409);
  });

  it("allows the same name in different worlds", async () => {
    const other = await createWorld(frodo, "Arda");
    await createElement(frodo, world, "Gandalf", "Character");
    await createElement(frodo, other, "Gandalf", "Character");
  });

  it.each([
    ["an unknown kind", { name: "Gandalf", kind: "Wizard" }],
    ["no kind", { name: "Gandalf" }],
    ["an empty name", { name: "", kind: "Character" }],
    ["a long name", { name: "x".repeat(101), kind: "Character" }],
  ])("rejects %s", async (_, body) => {
    expect((await call("POST", `/${world}/elements`, frodo, body)).statusCode).toBe(400);
  });

  it("only edits elements through their own world", async () => {
    const other = await createWorld(frodo, "Arda");
    const gandalf = await createElement(frodo, world, "Gandalf", "Character");
    expect((await call("PUT", `/${other}/elements/${gandalf}`, frodo, { name: "Olórin", kind: "Character" })).statusCode).toBe(404);
    expect((await call("DELETE", `/${other}/elements/${gandalf}`, frodo)).statusCode).toBe(404);
  });

  it("hides other users' elements", async () => {
    const gandalf = await createElement(frodo, world, "Gandalf", "Character");
    expect((await call("PUT", `/${world}/elements/${gandalf}`, sam, { name: "Saruman", kind: "Character" })).statusCode).toBe(404);
    expect((await call("DELETE", `/${world}/elements/${gandalf}`, sam)).statusCode).toBe(404);
    expect(await elementsOf(world)).toEqual([{ id: gandalf, name: "Gandalf", kind: "Character" }]);
  });

  it("deletes a world's elements with it", async () => {
    await createElement(frodo, world, "Gandalf", "Character");
    await call("DELETE", `/${world}`, frodo);
    expect(db.prepare("SELECT COUNT(*) AS n FROM elements").get()).toEqual({ n: 0 });
  });
});
