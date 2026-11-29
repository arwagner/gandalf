import { DatabaseSync } from "node:sqlite";

export type Db = DatabaseSync;

/** The message SQLite raises when a Template and an Element in one World would share a name. */
export const NAME_TAKEN = "NAME_TAKEN";

/** Triggers stopping a row in `table` taking a name already used in `other` in the same world. */
const sharedNames = (table: string, other: string) =>
  ["INSERT", "UPDATE OF name_key"]
    .map(
      (event, i) => `CREATE TRIGGER IF NOT EXISTS ${table}_name_free_${i} BEFORE ${event} ON ${table}
WHEN EXISTS (SELECT 1 FROM ${other} WHERE world_id = NEW.world_id AND name_key = NEW.name_key)
BEGIN SELECT RAISE(ABORT, '${NAME_TAKEN}'); END;`,
    )
    .join("\n");

const schema = `
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_user_id ON sessions(user_id);
CREATE TABLE IF NOT EXISTS worlds (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  name_key TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  UNIQUE (user_id, name_key)
);
CREATE TABLE IF NOT EXISTS templates (
  id INTEGER PRIMARY KEY,
  world_id INTEGER NOT NULL REFERENCES worlds(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  name_key TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  UNIQUE (world_id, name_key)
);
CREATE TABLE IF NOT EXISTS elements (
  id INTEGER PRIMARY KEY,
  world_id INTEGER NOT NULL REFERENCES worlds(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  name_key TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  UNIQUE (world_id, name_key)
);
${sharedNames("templates", "elements")}
${sharedNames("elements", "templates")}
CREATE TABLE IF NOT EXISTS template_fields (
  template_id INTEGER NOT NULL REFERENCES templates(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  name TEXT NOT NULL,
  type TEXT NOT NULL,
  type_template_id INTEGER REFERENCES templates(id),
  list INTEGER NOT NULL,
  PRIMARY KEY (template_id, position)
);
CREATE TABLE IF NOT EXISTS template_facts (
  template_id INTEGER NOT NULL REFERENCES templates(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  text TEXT NOT NULL,
  PRIMARY KEY (template_id, position)
);
CREATE TABLE IF NOT EXISTS element_templates (
  element_id INTEGER NOT NULL REFERENCES elements(id) ON DELETE CASCADE,
  template_id INTEGER NOT NULL REFERENCES templates(id) ON DELETE CASCADE,
  PRIMARY KEY (element_id, template_id)
);
CREATE INDEX IF NOT EXISTS element_templates_template_id ON element_templates(template_id);
CREATE TABLE IF NOT EXISTS element_fields (
  element_id INTEGER NOT NULL REFERENCES elements(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  from_template_id INTEGER REFERENCES templates(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  type TEXT NOT NULL,
  type_template_id INTEGER REFERENCES templates(id),
  list INTEGER NOT NULL,
  values_json TEXT NOT NULL,
  PRIMARY KEY (element_id, position)
);
CREATE TABLE IF NOT EXISTS element_facts (
  element_id INTEGER NOT NULL REFERENCES elements(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  from_template_id INTEGER REFERENCES templates(id) ON DELETE SET NULL,
  text TEXT NOT NULL,
  PRIMARY KEY (element_id, position)
);
`;

/** Opens the database at `path` (":memory:" for tests) and creates any missing tables. */
export function openDb(path: string): Db {
  const db = new DatabaseSync(path);
  db.exec("PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;");
  // Version 1 replaced elements' fixed Kind with Templates; the old elements table held no real data.
  if ((db.prepare("PRAGMA user_version").get() as { user_version: number }).user_version < 1) {
    db.exec("DROP TABLE IF EXISTS elements; PRAGMA user_version = 1;");
  }
  db.exec(schema);
  return db;
}
