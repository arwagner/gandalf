import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { buildApp } from "./app.js";
import { openDb } from "./db.js";

const port = Number(process.env.PORT ?? 3000);
const host = process.env.HOST ?? "127.0.0.1";
const dbPath = process.env.DATABASE_PATH ?? "data/gandalf.db";

mkdirSync(dirname(dbPath), { recursive: true });

const app = await buildApp({
  db: openDb(dbPath),
  secureCookies: process.env.NODE_ENV === "production",
  logger: true,
});

try {
  await app.listen({ port, host });
} catch (err) {
  app.log.error(err);
  process.exit(1);
}
