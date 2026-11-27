import { expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { openDb } from "../src/db.js";

it("GET /api/health reports ok", async () => {
  const app = await buildApp({ db: openDb(":memory:") });
  const res = await app.inject({ method: "GET", url: "/api/health" });
  expect(res.statusCode).toBe(200);
  expect(res.json()).toEqual({ status: "ok" });
});
