import { expect, it } from "vitest";
import { hashPassword, verifyPassword } from "../src/auth/password.js";

it("verifies the right password and rejects a wrong one", async () => {
  const hash = await hashPassword("correct horse");
  expect(hash).toMatch(/^scrypt\$/);
  expect(hash).not.toContain("correct horse");
  expect(await verifyPassword("correct horse", hash)).toBe(true);
  expect(await verifyPassword("wrong horse", hash)).toBe(false);
});

it("salts each hash", async () => {
  expect(await hashPassword("same password")).not.toBe(await hashPassword("same password"));
});

it("rejects a malformed stored hash", async () => {
  expect(await verifyPassword("anything", "not-a-hash")).toBe(false);
});
