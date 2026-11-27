import type { Db } from "../db.js";
import { hashToken, newToken } from "./tokens.js";

export type User = { id: number; email: string };
type UserRow = User & { password_hash: string };

export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export class AuthStore {
  constructor(
    private readonly db: Db,
    private readonly now: () => number,
  ) {}

  /** Returns the new user, or undefined if the email is taken. */
  createUser(email: string, passwordHash: string): User | undefined {
    const row = this.db
      .prepare("INSERT INTO users (email, password_hash, created_at) VALUES (?, ?, ?) ON CONFLICT(email) DO NOTHING RETURNING id, email")
      .get(email, passwordHash, this.now()) as User | undefined;
    return row && { id: row.id, email: row.email };
  }

  findUserByEmail(email: string): UserRow | undefined {
    return this.db.prepare("SELECT id, email, password_hash FROM users WHERE email = ?").get(email) as UserRow | undefined;
  }

  setPassword(userId: number, passwordHash: string): void {
    this.db.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(passwordHash, userId);
  }

  createSession(userId: number): string {
    const token = newToken();
    this.db.prepare("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)").run(hashToken(token), userId, this.now() + SESSION_TTL_MS);
    return token;
  }

  userForSession(token: string): User | undefined {
    const row = this.db
      .prepare("SELECT u.id, u.email FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?")
      .get(hashToken(token), this.now()) as User | undefined;
    return row && { id: row.id, email: row.email };
  }

  deleteSession(token: string): void {
    this.db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(hashToken(token));
  }

  deleteSessionsForUser(userId: number): void {
    this.db.prepare("DELETE FROM sessions WHERE user_id = ?").run(userId);
  }
}
