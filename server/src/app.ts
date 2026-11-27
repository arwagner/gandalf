import cookie from "@fastify/cookie";
import rateLimit from "@fastify/rate-limit";
import Fastify, { type FastifyInstance } from "fastify";
import { authRoutes } from "./auth/routes.js";
import { AuthStore } from "./auth/store.js";
import type { Db } from "./db.js";

export type AppOptions = {
  db: Db;
  secureCookies?: boolean;
  now?: () => number;
  logger?: boolean;
};

export async function buildApp(opts: AppOptions): Promise<FastifyInstance> {
  const app = Fastify({ logger: opts.logger ?? false });

  await app.register(cookie);
  // Opt-in per route (the auth routes set their own limits).
  await app.register(rateLimit, { global: false });

  app.get("/api/health", async () => ({ status: "ok" }));

  await app.register(authRoutes, {
    prefix: "/api/auth",
    store: new AuthStore(opts.db, opts.now ?? Date.now),
    secureCookies: opts.secureCookies ?? false,
  });

  return app;
}
