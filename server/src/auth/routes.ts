import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { dummyPasswordHash, hashPassword, verifyPassword } from "./password.js";
import { AuthStore, SESSION_TTL_MS, type User } from "./store.js";

export const SESSION_COOKIE = "session";

export type AuthOptions = {
  store: AuthStore;
  secureCookies: boolean;
};

const password = { type: "string", minLength: 8, maxLength: 256 } as const;

const credentials = {
  type: "object",
  required: ["email", "password"],
  additionalProperties: false,
  properties: {
    email: { type: "string", minLength: 3, maxLength: 254, pattern: "^\\s*[^\\s@]+@[^\\s@]+\\s*$" },
    password,
  },
} as const;

type Credentials = { email: string; password: string };

/** The signed-in user for this request, if any. */
export function sessionUser(store: AuthStore, req: FastifyRequest): User | undefined {
  const token = req.cookies[SESSION_COOKIE];
  return token ? store.userForSession(token) : undefined;
}

const normalizeEmail = (email: string) => email.trim().toLowerCase();

// Tight limits on the endpoints that check or set passwords.
const strictLimit = { config: { rateLimit: { max: 10, timeWindow: "1 minute" } } };

export async function authRoutes(app: FastifyInstance, opts: AuthOptions): Promise<void> {
  const { store, secureCookies } = opts;

  function startSession(reply: FastifyReply, user: User) {
    reply.setCookie(SESSION_COOKIE, store.createSession(user.id), {
      path: "/",
      httpOnly: true,
      sameSite: "lax",
      secure: secureCookies,
      maxAge: SESSION_TTL_MS / 1000,
    });
    return { user };
  }

  const sessionToken = (req: FastifyRequest) => req.cookies[SESSION_COOKIE];
  const currentUser = (req: FastifyRequest) => sessionUser(store, req);

  app.post<{ Body: Credentials }>("/signup", { schema: { body: credentials }, ...strictLimit }, async (req, reply) => {
    const user = store.createUser(normalizeEmail(req.body.email), await hashPassword(req.body.password));
    if (!user) return reply.code(409).send({ error: "An account with that email already exists." });
    return reply.code(201).send(startSession(reply, user));
  });

  app.post<{ Body: Credentials }>("/login", { schema: { body: credentials }, ...strictLimit }, async (req, reply) => {
    const row = store.findUserByEmail(normalizeEmail(req.body.email));
    const ok = await verifyPassword(req.body.password, row?.password_hash ?? (await dummyPasswordHash()));
    if (!row || !ok) return reply.code(401).send({ error: "Wrong email or password." });
    return startSession(reply, { id: row.id, email: row.email });
  });

  app.post("/logout", async (req, reply) => {
    const token = sessionToken(req);
    if (token) store.deleteSession(token);
    reply.clearCookie(SESSION_COOKIE, { path: "/" });
    return reply.code(204).send();
  });

  app.get("/me", async (req, reply) => {
    const user = currentUser(req);
    if (!user) return reply.code(401).send({ error: "Not signed in." });
    return { user };
  });

  app.post<{ Body: { currentPassword: string; newPassword: string } }>(
    "/change-password",
    {
      schema: {
        body: {
          type: "object",
          required: ["currentPassword", "newPassword"],
          additionalProperties: false,
          properties: { currentPassword: { type: "string", maxLength: 256 }, newPassword: password },
        },
      },
      ...strictLimit,
    },
    async (req, reply) => {
      const user = currentUser(req);
      if (!user) return reply.code(401).send({ error: "Not signed in." });
      const row = store.findUserByEmail(user.email);
      if (!row || !(await verifyPassword(req.body.currentPassword, row.password_hash))) {
        return reply.code(403).send({ error: "Your current password is wrong." });
      }
      store.setPassword(user.id, await hashPassword(req.body.newPassword));
      // A new password signs out every session, then this one starts afresh.
      store.deleteSessionsForUser(user.id);
      return startSession(reply, user);
    },
  );
}
