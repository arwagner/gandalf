import cookie from "@fastify/cookie";
import rateLimit from "@fastify/rate-limit";
import fastifyStatic from "@fastify/static";
import Fastify, { type FastifyInstance } from "fastify";
import { authRoutes } from "./auth/routes.js";
import { AuthStore } from "./auth/store.js";
import type { Db } from "./db.js";
import { worldRoutes } from "./worlds/routes.js";
import { WorldStore } from "./worlds/store.js";

export type AppOptions = {
  db: Db;
  secureCookies?: boolean;
  /** How many proxies sit in front, so rate limits see the client's address. */
  trustProxy?: number;
  /** The built web app, served for every path outside /api. */
  staticDir?: string;
  now?: () => number;
  logger?: boolean;
};

// Trust exactly `hops` proxies: the client is the address the nearest of them saw.
const trustHops = (hops: number) => (_addr: string, i: number) => i < hops;

export async function buildApp(opts: AppOptions): Promise<FastifyInstance> {
  const app = Fastify({ logger: opts.logger ?? false, trustProxy: trustHops(opts.trustProxy ?? 0) });

  await app.register(cookie);
  // Opt-in per route (the auth routes set their own limits).
  await app.register(rateLimit, { global: false });

  app.get("/api/health", async () => ({ status: "ok" }));

  const now = opts.now ?? Date.now;
  const auth = new AuthStore(opts.db, now);
  await app.register(authRoutes, { prefix: "/api/auth", store: auth, secureCookies: opts.secureCookies ?? false });
  await app.register(worldRoutes, { prefix: "/api/worlds", auth, store: new WorldStore(opts.db, now) });

  if (opts.staticDir) {
    await app.register(fastifyStatic, {
      root: opts.staticDir,
      wildcard: false,
      // Vite puts a content hash in every file name under /assets.
      setHeaders: (res, path) =>
        res.header("Cache-Control", /[/\\]assets[/\\]/.test(path) ? "public, max-age=31536000, immutable" : "no-cache"),
    });
  }

  app.setNotFoundHandler((req, reply) => {
    // The web app routes everything else itself.
    if (opts.staticDir && req.method === "GET" && !req.url.startsWith("/api/")) {
      return reply.header("Cache-Control", "no-cache").sendFile("index.html");
    }
    return reply.code(404).send({ error: "Not found." });
  });

  return app;
}
