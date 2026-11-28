import type { Db } from "../db.js";

export const KINDS = ["Character", "Location", "Item", "Faction", "Concept", "Event", "Other"] as const;
export type Kind = (typeof KINDS)[number];

export type World = { id: number; name: string; description: string };
export type Element = { id: number; name: string; kind: Kind };

/** Names clash when they match ignoring case, including non-ASCII letters (SQLite's NOCASE only folds ASCII). */
const nameKey = (name: string) => name.normalize("NFC").toLowerCase();

const isNameClash = (err: unknown) => err instanceof Error && /UNIQUE constraint failed: \w+\.\w+, \w+\.name_key/.test(err.message);

/** Runs `write`, returning "taken" instead of throwing when the name is already used. */
function unlessTaken<T>(write: () => T): T | "taken" {
  try {
    return write();
  } catch (err) {
    if (isNameClash(err)) return "taken";
    throw err;
  }
}

// Binds a world id, then a user id.
const OWNED_WORLD = "world_id = (SELECT id FROM worlds WHERE id = ? AND user_id = ?)";

/** Every method is scoped to one user: another user's worlds behave as if they don't exist. */
export class WorldStore {
  constructor(
    private readonly db: Db,
    private readonly now: () => number,
  ) {}

  listWorlds(userId: number): World[] {
    return this.db
      .prepare("SELECT id, name, description FROM worlds WHERE user_id = ? ORDER BY name_key, id")
      .all(userId) as World[];
  }

  getWorld(userId: number, worldId: number): World | undefined {
    return this.db.prepare("SELECT id, name, description FROM worlds WHERE id = ? AND user_id = ?").get(worldId, userId) as World | undefined;
  }

  createWorld(userId: number, name: string, description: string): World | "taken" {
    return unlessTaken(
      () =>
        this.db
          .prepare("INSERT INTO worlds (user_id, name, name_key, description, created_at) VALUES (?, ?, ?, ?, ?) RETURNING id, name, description")
          .get(userId, name, nameKey(name), description, this.now()) as World,
    );
  }

  /** Returns undefined if the user has no such world. */
  updateWorld(userId: number, worldId: number, name: string, description: string): World | "taken" | undefined {
    return unlessTaken(
      () =>
        this.db
          .prepare("UPDATE worlds SET name = ?, name_key = ?, description = ? WHERE id = ? AND user_id = ? RETURNING id, name, description")
          .get(name, nameKey(name), description, worldId, userId) as World | undefined,
    );
  }

  /** Deletes the world and its elements. Returns false if the user has no such world. */
  deleteWorld(userId: number, worldId: number): boolean {
    return this.db.prepare("DELETE FROM worlds WHERE id = ? AND user_id = ?").run(worldId, userId).changes > 0;
  }

  /** Returns undefined if the user has no such world. */
  listElements(userId: number, worldId: number): Element[] | undefined {
    if (!this.getWorld(userId, worldId)) return undefined;
    return this.db.prepare("SELECT id, name, kind FROM elements WHERE world_id = ? ORDER BY name_key, id").all(worldId) as Element[];
  }

  /** Returns undefined if the user has no such world. */
  createElement(userId: number, worldId: number, name: string, kind: Kind): Element | "taken" | undefined {
    if (!this.getWorld(userId, worldId)) return undefined;
    return unlessTaken(
      () =>
        this.db
          .prepare("INSERT INTO elements (world_id, name, name_key, kind, created_at) VALUES (?, ?, ?, ?, ?) RETURNING id, name, kind")
          .get(worldId, name, nameKey(name), kind, this.now()) as Element,
    );
  }

  /** Returns undefined if the user has no such world, or it has no such element. */
  updateElement(userId: number, worldId: number, elementId: number, name: string, kind: Kind): Element | "taken" | undefined {
    return unlessTaken(
      () =>
        this.db
          .prepare(`UPDATE elements SET name = ?, name_key = ?, kind = ? WHERE id = ? AND ${OWNED_WORLD} RETURNING id, name, kind`)
          .get(name, nameKey(name), kind, elementId, worldId, userId) as Element | undefined,
    );
  }

  /** Returns false if the user has no such world, or it has no such element. */
  deleteElement(userId: number, worldId: number, elementId: number): boolean {
    return this.db.prepare(`DELETE FROM elements WHERE id = ? AND ${OWNED_WORLD}`).run(elementId, worldId, userId).changes > 0;
  }
}
