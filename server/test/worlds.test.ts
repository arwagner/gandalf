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

async function createElement(cookie: string, worldId: number, name: string, templates: number[] = []): Promise<number> {
  const res = await call("POST", `/${worldId}/elements`, cookie, { name, templates });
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
    await createElement(frodo, world, "Gandalf");

    expect((await call("GET", "", sam)).json()).toEqual({ worlds: [] });
    expect((await call("GET", `/${world}`, sam)).statusCode).toBe(404);
    expect((await call("PUT", `/${world}`, sam, { name: "Mine now" })).statusCode).toBe(404);
    expect((await call("DELETE", `/${world}`, sam)).statusCode).toBe(404);
    expect((await call("POST", `/${world}/elements`, sam, { name: "Saruman" })).statusCode).toBe(404);
    expect((await call("GET", `/${world}`, frodo)).json()).toMatchObject({ world: { name: "Middle-earth" }, elements: [{ name: "Gandalf" }] });
  });
});


type Field = { name: string; type: unknown; list: boolean; from: number | null; values: unknown[] };
type Fact = { text: string; from: number | null };
type Element = { id: number; name: string; templates: number[]; fields: Field[]; facts: Fact[] };
type Template = { id: number; name: string; description: string; fields: { name: string; type: unknown; list: boolean }[]; facts: string[] };

describe("templates", () => {
  let world: number;

  beforeEach(async () => {
    world = await createWorld(frodo, "Middle-earth");
  });

  const templatesOf = async () => ((await call("GET", `/${world}`, frodo)).json() as { templates: Template[] }).templates;

  async function createTemplate(body: object): Promise<Template> {
    const res = await call("POST", `/${world}/templates`, frodo, body);
    expect(res.statusCode).toBe(201);
    return (res.json() as { template: Template }).template;
  }

  it("starts every world with the starter templates", async () => {
    const templates = await templatesOf();
    expect(templates.map((t) => t.name)).toEqual(["Character", "Concept", "Event", "Faction", "Item", "Location"]);
    expect(templates[0]).toMatchObject({ description: "A being who can act: a person, monster, god, animal.", fields: [], facts: [] });
  });

  it("creates, edits and deletes a template with fields and facts", async () => {
    const wizard = await createTemplate({
      name: " Wizard ",
      description: " Wields magic. ",
      fields: [
        { name: " Power ", type: "text", list: false },
        { name: "Spells", type: "text", list: true },
      ],
      facts: [" Ages slowly ", "  "],
    });
    expect(wizard).toEqual({
      id: wizard.id,
      name: "Wizard",
      description: "Wields magic.",
      fields: [
        { name: "Power", type: "text", list: false },
        { name: "Spells", type: "text", list: true },
      ],
      facts: ["Ages slowly"],
    });

    const edited = await call("PUT", `/${world}/templates/${wizard.id}`, frodo, {
      name: "Istar",
      fields: [{ name: "Staff", type: "boolean", list: false }],
      facts: [],
    });
    expect(edited.json()).toEqual({ template: { id: wizard.id, name: "Istar", description: "", fields: [{ name: "Staff", type: "boolean", list: false }], facts: [] } });

    expect((await call("DELETE", `/${world}/templates/${wizard.id}`, frodo)).statusCode).toBe(204);
    expect((await templatesOf()).map((t) => t.name)).not.toContain("Istar");
  });

  it("lets a field's type be a template, including its own", async () => {
    const person = await createTemplate({ name: "Person" });
    const res = await call("PUT", `/${world}/templates/${person.id}`, frodo, {
      name: "Person",
      fields: [{ name: "Mother", type: { template: person.id }, list: false }],
    });
    expect(res.json()).toMatchObject({ template: { fields: [{ name: "Mother", type: { template: person.id } }] } });
  });

  it.each([
    ["no name", { fields: [] }],
    ["an empty name", { name: " " }],
    ["a field without a name", { name: "Wizard", fields: [{ name: " ", type: "text", list: false }] }],
    ["two fields with one name", { name: "Wizard", fields: [{ name: "Power", type: "text", list: false }, { name: "power", type: "integer", list: true }] }],
    ["an unknown field type", { name: "Wizard", fields: [{ name: "Power", type: "magic", list: false }] }],
    ["a template type from nowhere", { name: "Wizard", fields: [{ name: "Master", type: { template: 999 }, list: false }] }],
  ])("rejects %s", async (_, body) => {
    expect((await call("POST", `/${world}/templates`, frodo, body)).statusCode).toBe(400);
  });

  it("doesn't take a template type from another world", async () => {
    const other = await createWorld(frodo, "Arda");
    const elsewhere = ((await call("GET", `/${other}`, frodo)).json() as { templates: Template[] }).templates[0];
    const res = await call("POST", `/${world}/templates`, frodo, { name: "Wizard", fields: [{ name: "Master", type: { template: elsewhere.id }, list: false }] });
    expect(res.statusCode).toBe(400);
  });

  it("shares names with elements, ignoring case", async () => {
    await createElement(frodo, world, "Gandalf");
    expect((await call("POST", `/${world}/templates`, frodo, { name: "GANDALF" })).statusCode).toBe(409);
    expect((await call("POST", `/${world}/templates`, frodo, { name: "character" })).statusCode).toBe(409);
    const wizard = await createTemplate({ name: "Wizard" });
    expect((await call("PUT", `/${world}/templates/${wizard.id}`, frodo, { name: "gandalf" })).statusCode).toBe(409);
    expect((await call("POST", `/${world}/elements`, frodo, { name: "wizard" })).statusCode).toBe(409);
  });

  it("hides other users' templates", async () => {
    const wizard = await createTemplate({ name: "Wizard" });
    expect((await call("POST", `/${world}/templates`, sam, { name: "Hobbit" })).statusCode).toBe(404);
    expect((await call("PUT", `/${world}/templates/${wizard.id}`, sam, { name: "Mine" })).statusCode).toBe(404);
    expect((await call("DELETE", `/${world}/templates/${wizard.id}`, sam)).statusCode).toBe(404);
  });
});

describe("elements", () => {
  let world: number;
  let wizard: number;
  let person: number;

  beforeEach(async () => {
    world = await createWorld(frodo, "Middle-earth");
    const make = async (body: object) =>
      ((await call("POST", `/${world}/templates`, frodo, body)).json() as { template: Template }).template.id;
    wizard = await make({ name: "Wizard", fields: [{ name: "Power", type: "text", list: false }, { name: "Tower", type: "text", list: false }], facts: ["Ages slowly"] });
    person = await make({ name: "Person" });
  });

  const elementsOf = async () => ((await call("GET", `/${world}`, frodo)).json() as { elements: Element[] }).elements;
  const elementNamed = async (name: string) => (await elementsOf()).find((e) => e.name === name) as Element;
  const save = (id: number, body: object) => call("PUT", `/${world}/elements/${id}`, frodo, body);

  it("adds, lists, renames and deletes elements", async () => {
    const res = await call("POST", `/${world}/elements`, frodo, { name: " The One Ring " });
    expect(res.json()).toEqual({ element: { id: 1, name: "The One Ring", templates: [], fields: [], facts: [] } });
    await createElement(frodo, world, "bree");
    await createElement(frodo, world, "Aragorn");
    expect((await elementsOf()).map((e) => e.name)).toEqual(["Aragorn", "bree", "The One Ring"]);

    expect((await save(3, { name: "Strider", fields: [], facts: [] })).json()).toMatchObject({ element: { id: 3, name: "Strider" } });
    expect((await call("DELETE", `/${world}/elements/1`, frodo)).statusCode).toBe(204);
    expect((await elementsOf()).map((e) => e.name)).toEqual(["bree", "Strider"]);
  });

  it("copies a template's fields and facts when created with it", async () => {
    const id = await createElement(frodo, world, "Gandalf", [wizard, person]);
    expect(await elementNamed("Gandalf")).toEqual({
      id,
      name: "Gandalf",
      templates: [person, wizard],
      fields: [
        { name: "Power", type: "text", list: false, from: wizard, values: [] },
        { name: "Tower", type: "text", list: false, from: wizard, values: [] },
      ],
      facts: [{ text: "Ages slowly", from: wizard }],
    });
  });

  it("keeps its copies when the template changes later", async () => {
    await createElement(frodo, world, "Gandalf", [wizard]);
    await call("PUT", `/${world}/templates/${wizard}`, frodo, { name: "Wizard", fields: [{ name: "Spell slots", type: "integer", list: false }], facts: [] });
    expect((await elementNamed("Gandalf")).fields.map((f) => f.name)).toEqual(["Power", "Tower"]);
    // Elements that start using it now get the new version.
    const saruman = await createElement(frodo, world, "Saruman");
    const res = await call("POST", `/${world}/elements/${saruman}/templates`, frodo, { template: wizard });
    expect(res.json()).toMatchObject({ element: { templates: [wizard], fields: [{ name: "Spell slots", from: wizard }], facts: [] } });
    expect((await call("POST", `/${world}/elements/${saruman}/templates`, frodo, { template: wizard })).statusCode).toBe(409);
  });

  it("saves fields of every type, and facts", async () => {
    const frodoBaggins = await createElement(frodo, world, "Frodo", [person]);
    const gandalf = await createElement(frodo, world, "Gandalf", [wizard]);
    const field = (name: string, type: unknown, values: unknown[], list = false) => ({ name, type, list, from: null, values });
    const res = await save(gandalf, {
      name: "Gandalf",
      fields: [
        { name: "Power", type: "text", list: false, from: wizard, values: [" immense "] },
        field("Biography", "longText", ["Came over the sea."]),
        field("Age", "integer", [2019]),
        field("Height", "number", [1.8]),
        field("Has staff", "boolean", [true]),
        field("Friends", { template: person }, [frodoBaggins], true),
        field("Nicknames", "text", ["Mithrandir", "", "Olórin"], true),
        field("Power", "text", ["his own"]),
      ],
      facts: [
        { text: "Fears the Balrog", from: null },
        { text: "Ages slowly", from: wizard },
      ],
    });
    expect(res.statusCode).toBe(200);
    expect((await elementNamed("Gandalf")).fields.map((f) => [f.name, f.values])).toEqual([
      ["Power", ["immense"]],
      ["Biography", ["Came over the sea."]],
      ["Age", [2019]],
      ["Height", [1.8]],
      ["Has staff", [true]],
      ["Friends", [frodoBaggins]],
      ["Nicknames", ["Mithrandir", "Olórin"]],
      ["Power", ["his own"]],
    ]);
  });

  it.each([
    ["two values in a single field", { name: "Notes", type: "text", list: false, from: null, values: ["a", "b"] }],
    ["a fraction in an integer field", { name: "Age", type: "integer", list: false, from: null, values: [1.5] }],
    ["text in a number field", { name: "Age", type: "number", list: false, from: null, values: ["old"] }],
    ["text in a yes/no field", { name: "Wise", type: "boolean", list: false, from: null, values: ["yes"] }],
    ["a field from a template it doesn't use", { name: "Power", type: "text", list: false, from: person, values: [] }],
  ])("rejects %s", async (_, field) => {
    const gandalf = await createElement(frodo, world, "Gandalf", [wizard]);
    expect((await save(gandalf, { name: "Gandalf", fields: [field], facts: [] })).statusCode).toBe(400);
  });

  it("rejects two own fields with one name", async () => {
    const gandalf = await createElement(frodo, world, "Gandalf");
    const power = { name: "Power", type: "text", list: false, from: null, values: [] };
    expect((await save(gandalf, { name: "Gandalf", fields: [power, { ...power, name: "POWER" }], facts: [] })).statusCode).toBe(400);
  });

  it("only points template-typed fields at elements that use the template", async () => {
    const bilbo = await createElement(frodo, world, "Bilbo");
    const frodoBaggins = await createElement(frodo, world, "Frodo", [person]);
    const uncle = (values: number[]) => ({ name: "Frodo", fields: [{ name: "Uncle", type: { template: person }, list: false, from: null, values }], facts: [] });
    expect((await save(frodoBaggins, uncle([bilbo]))).statusCode).toBe(400);
    expect((await save(frodoBaggins, uncle([frodoBaggins]))).statusCode).toBe(200);
  });

  it("keeps or drops a template's copies when it stops using it", async () => {
    const gandalf = await createElement(frodo, world, "Gandalf", [wizard]);
    await save(gandalf, {
      name: "Gandalf",
      fields: [
        { name: "Power", type: "text", list: false, from: wizard, values: ["immense"] },
        { name: "Tower", type: "text", list: false, from: wizard, values: [] },
        { name: "Power", type: "text", list: false, from: null, values: ["his own"] },
        { name: "Wizard-Power", type: "text", list: false, from: null, values: [] },
      ],
      facts: [{ text: "Ages slowly", from: wizard }],
    });

    const kept = await call("DELETE", `/${world}/elements/${gandalf}/templates/${wizard}?keep=true`, frodo);
    expect(kept.json()).toEqual({
      element: {
        id: gandalf,
        name: "Gandalf",
        templates: [],
        fields: [
          { name: "Wizard-Power-2", type: "text", list: false, from: null, values: ["immense"] },
          { name: "Tower", type: "text", list: false, from: null, values: [] },
          { name: "Power", type: "text", list: false, from: null, values: ["his own"] },
          { name: "Wizard-Power", type: "text", list: false, from: null, values: [] },
        ],
        facts: [{ text: "Ages slowly", from: null }],
      },
    });

    const saruman = await createElement(frodo, world, "Saruman", [wizard]);
    const dropped = await call("DELETE", `/${world}/elements/${saruman}/templates/${wizard}?keep=false`, frodo);
    expect(dropped.json()).toEqual({ element: { id: saruman, name: "Saruman", templates: [], fields: [], facts: [] } });
    expect((await call("DELETE", `/${world}/elements/${saruman}/templates/${wizard}?keep=false`, frodo)).statusCode).toBe(404);
  });

  it("clears references to an element that stops using the template", async () => {
    const bilbo = await createElement(frodo, world, "Bilbo", [person]);
    const frodoBaggins = await createElement(frodo, world, "Frodo", [person]);
    await save(frodoBaggins, { name: "Frodo", fields: [{ name: "Uncle", type: { template: person }, list: false, from: null, values: [bilbo] }], facts: [] });

    await call("DELETE", `/${world}/elements/${bilbo}/templates/${person}?keep=true`, frodo);
    expect((await elementNamed("Frodo")).fields[0].values).toEqual([]);
  });

  it("clears references to a deleted element", async () => {
    const bilbo = await createElement(frodo, world, "Bilbo", [person]);
    const sam2 = await createElement(frodo, world, "Sam", [person]);
    const frodoBaggins = await createElement(frodo, world, "Frodo", [person]);
    await save(frodoBaggins, { name: "Frodo", fields: [{ name: "Friends", type: { template: person }, list: true, from: null, values: [bilbo, sam2] }], facts: [] });

    await call("DELETE", `/${world}/elements/${bilbo}`, frodo);
    expect((await elementNamed("Frodo")).fields[0].values).toEqual([sam2]);
  });

  it("turns a deleted template's copies into the element's own, and its type into text", async () => {
    const bilbo = await createElement(frodo, world, "Bilbo", [person]);
    const frodoBaggins = await createElement(frodo, world, "Frodo", [person, wizard]);
    await save(frodoBaggins, {
      name: "Frodo",
      fields: [
        { name: "Power", type: "text", list: false, from: wizard, values: ["small"] },
        { name: "Power", type: "text", list: false, from: null, values: [] },
        { name: "Uncle", type: { template: person }, list: false, from: null, values: [bilbo] },
      ],
      facts: [{ text: "Ages slowly", from: wizard }],
    });
    await call("PUT", `/${world}/templates/${wizard}`, frodo, { name: "Wizard", fields: [{ name: "Familiar", type: { template: person }, list: false }] });

    expect((await call("DELETE", `/${world}/templates/${wizard}`, frodo)).statusCode).toBe(204);
    expect((await elementNamed("Frodo")).fields.map((f) => f.name)).toEqual(["Wizard-Power", "Power", "Uncle"]);
    expect((await elementNamed("Frodo")).facts).toEqual([{ text: "Ages slowly", from: null }]);

    expect((await call("DELETE", `/${world}/templates/${person}`, frodo)).statusCode).toBe(204);
    const after = await elementNamed("Frodo");
    expect(after.templates).toEqual([]);
    expect(after.fields[2]).toEqual({ name: "Uncle", type: "text", list: false, from: null, values: ["Bilbo"] });
  });

  it("refuses a second element with the same name in a world, ignoring case", async () => {
    await createElement(frodo, world, "Gandalf");
    expect((await call("POST", `/${world}/elements`, frodo, { name: "GANDALF" })).statusCode).toBe(409);
    const other = await createElement(frodo, world, "Mithrandir");
    expect((await save(other, { name: "gandalf", fields: [], facts: [] })).statusCode).toBe(409);
  });

  it("allows the same name in different worlds", async () => {
    const other = await createWorld(frodo, "Arda");
    await createElement(frodo, world, "Gandalf");
    await createElement(frodo, other, "Gandalf");
  });

  it.each([
    ["an empty name", { name: "" }],
    ["a long name", { name: "x".repeat(101) }],
    ["an unknown template", { name: "Gandalf", templates: [999] }],
  ])("rejects %s", async (_, body) => {
    expect((await call("POST", `/${world}/elements`, frodo, body)).statusCode).toBe(400);
  });

  it("only edits elements through their own world", async () => {
    const other = await createWorld(frodo, "Arda");
    const gandalf = await createElement(frodo, world, "Gandalf");
    expect((await call("PUT", `/${other}/elements/${gandalf}`, frodo, { name: "Olórin", fields: [], facts: [] })).statusCode).toBe(404);
    expect((await call("DELETE", `/${other}/elements/${gandalf}`, frodo)).statusCode).toBe(404);
    expect((await call("POST", `/${other}/elements/${gandalf}/templates`, frodo, { template: wizard })).statusCode).toBe(404);
  });

  it("hides other users' elements", async () => {
    const gandalf = await createElement(frodo, world, "Gandalf");
    expect((await call("PUT", `/${world}/elements/${gandalf}`, sam, { name: "Saruman", fields: [], facts: [] })).statusCode).toBe(404);
    expect((await call("DELETE", `/${world}/elements/${gandalf}`, sam)).statusCode).toBe(404);
    expect((await call("POST", `/${world}/elements/${gandalf}/templates`, sam, { template: wizard })).statusCode).toBe(404);
    expect((await elementsOf()).map((e) => e.name)).toEqual(["Gandalf"]);
  });

  it("deletes a world's templates and elements with it", async () => {
    await createElement(frodo, world, "Gandalf", [wizard]);
    await call("DELETE", `/${world}`, frodo);
    for (const table of ["templates", "elements", "element_fields", "element_facts", "template_fields"]) {
      expect(db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get()).toEqual({ n: 0 });
    }
  });
});

describe("export", () => {
  it("downloads everything in the world as JSON", async () => {
    const world = await createWorld(frodo, "Middle-earth: Third Age", "Where hobbits live.");
    const gandalf = await createElement(frodo, world, "Gandalf");

    const res = await call("GET", `/${world}/export`, frodo);
    expect(res.headers["content-disposition"]).toBe('attachment; filename="Middle-earth-Third-Age.json"');
    expect(res.headers["content-type"]).toBe("application/json; charset=utf-8");
    const body = res.json() as { formatVersion: number; world: object; templates: Template[]; elements: Element[] };
    expect(body).toMatchObject({
      formatVersion: 1,
      world: { id: world, name: "Middle-earth: Third Age", description: "Where hobbits live." },
      elements: [{ id: gandalf, name: "Gandalf", templates: [], fields: [], facts: [] }],
    });
    expect(body.templates).toHaveLength(6);
  });

  it("is only for the world's owner", async () => {
    const world = await createWorld(frodo, "Middle-earth");
    expect((await call("GET", `/${world}/export`, sam)).statusCode).toBe(404);
    expect((await call("GET", `/${world}/export`)).statusCode).toBe(401);
  });
});
