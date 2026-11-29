import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, expect, it } from "vitest";
import { openDb } from "../src/db.js";

let dir: string | undefined;
afterEach(() => dir && rmSync(dir, { recursive: true, force: true }));

it("replaces the old elements table that had a fixed kind", () => {
  dir = mkdtempSync(join(tmpdir(), "gandalf-db-"));
  const path = join(dir, "old.db");
  const old = new DatabaseSync(path);
  old.exec("CREATE TABLE elements (id INTEGER PRIMARY KEY, world_id INTEGER, name TEXT, name_key TEXT, kind TEXT NOT NULL, created_at INTEGER)");
  old.close();

  const db = openDb(path);
  const columns = (db.prepare("PRAGMA table_info(elements)").all() as { name: string }[]).map((c) => c.name);
  expect(columns).not.toContain("kind");
  db.close();

  // Opening again leaves the new table alone.
  const again = openDb(path);
  again.exec("INSERT INTO users (email, password_hash, created_at) VALUES ('a', 'b', 0); INSERT INTO worlds (user_id, name, name_key, created_at) VALUES (1, 'W', 'w', 0)");
  again.exec("INSERT INTO elements (world_id, name, name_key, created_at) VALUES (1, 'E', 'e', 0)");
  again.close();
  const third = openDb(path);
  expect(third.prepare("SELECT COUNT(*) AS n FROM elements").get()).toEqual({ n: 1 });
  third.close();
});
