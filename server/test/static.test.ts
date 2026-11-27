import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { openDb } from "../src/db.js";

describe("serving the web app", () => {
  let dir: string;

  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), "gandalf-static-"));
    writeFileSync(join(dir, "index.html"), "<!doctype html><title>Gandalf</title>");
    mkdirSync(join(dir, "assets"));
    writeFileSync(join(dir, "assets", "index-abc123.js"), "console.log(1)");
  });

  const app = () => buildApp({ db: openDb(":memory:"), staticDir: dir });

  it("serves index.html for the app's own routes", async () => {
    for (const url of ["/", "/login", "/account/password"]) {
      const res = await (await app()).inject({ method: "GET", url });
      expect(res.statusCode).toBe(200);
      expect(res.body).toContain("<title>Gandalf</title>");
      expect(res.headers["cache-control"]).toBe("no-cache");
    }
  });

  it("caches hashed assets for good", async () => {
    const res = await (await app()).inject({ method: "GET", url: "/assets/index-abc123.js" });
    expect(res.statusCode).toBe(200);
    expect(res.headers["cache-control"]).toContain("immutable");
  });

  it("answers unknown API paths with a JSON 404, not the app", async () => {
    const res = await (await app()).inject({ method: "GET", url: "/api/nope" });
    expect(res.statusCode).toBe(404);
    expect(res.json()).toEqual({ error: "Not found." });
  });

  it("still answers the API", async () => {
    expect((await (await app()).inject({ method: "GET", url: "/api/health" })).json()).toEqual({ status: "ok" });
  });
});

it("without a web app, every unknown path is a JSON 404", async () => {
  const res = await (await buildApp({ db: openDb(":memory:") })).inject({ method: "GET", url: "/login" });
  expect(res.statusCode).toBe(404);
});
