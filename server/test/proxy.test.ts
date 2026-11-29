import { expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { openDb } from "../src/db.js";

// Each attempt hashes a password at full strength, which can take seconds on a CI runner.
const SLOW = 30_000;

const attempts = async (trustProxy: number) => {
  const app = await buildApp({ db: openDb(":memory:"), trustProxy });
  const codes: number[] = [];
  for (let i = 0; i < 11; i++) {
    const res = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      remoteAddress: "10.0.0.2", // the proxy
      headers: { "x-forwarded-for": `203.0.113.${i}` },
      payload: { email: "nobody@nowhere.example", password: "guessing hard" },
    });
    codes.push(res.statusCode);
  }
  return codes;
};

it("behind a trusted proxy, limits each client separately", { timeout: SLOW }, async () => {
  expect(await attempts(1)).not.toContain(429);
});

it("without trusting the proxy, every client shares the proxy's limit", { timeout: SLOW }, async () => {
  expect((await attempts(0)).at(-1)).toBe(429);
});
