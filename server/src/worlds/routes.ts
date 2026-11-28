import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { sessionUser } from "../auth/routes.js";
import type { AuthStore, User } from "../auth/store.js";
import { KINDS, type Kind, type WorldStore } from "./store.js";

export type WorldOptions = {
  auth: AuthStore;
  store: WorldStore;
};

export const MAX_NAME = 100;
export const MAX_DESCRIPTION = 2000;

// Raw lengths allow for whitespace that gets trimmed; the trimmed name is checked in the handler.
const name = { type: "string", maxLength: MAX_NAME * 2 } as const;

const worldBody = {
  type: "object",
  required: ["name"],
  additionalProperties: false,
  properties: { name, description: { type: "string", maxLength: MAX_DESCRIPTION } },
} as const;

const elementBody = {
  type: "object",
  required: ["name", "kind"],
  additionalProperties: false,
  properties: { name, kind: { type: "string", enum: KINDS } },
} as const;

const id = { type: "integer", minimum: 1 } as const;
const worldParams = { type: "object", required: ["worldId"], properties: { worldId: id } } as const;
const elementParams = { type: "object", required: ["worldId", "elementId"], properties: { worldId: id, elementId: id } } as const;

type WorldBody = { name: string; description?: string };
type ElementBody = { name: string; kind: Kind };
type WorldParams = { worldId: number };
type ElementParams = { worldId: number; elementId: number };

const users = new WeakMap<FastifyRequest, User>();
const userOf = (req: FastifyRequest) => {
  const user = users.get(req);
  if (!user) throw new Error("route ran without the sign-in check");
  return user;
};

/** The trimmed name, or sends a 400 and returns undefined. */
function validName(raw: string, reply: FastifyReply): string | undefined {
  const trimmed = raw.trim();
  if (trimmed && trimmed.length <= MAX_NAME) return trimmed;
  void reply.code(400).send({ error: trimmed ? `Names can be at most ${MAX_NAME} characters.` : "Give it a name." });
  return undefined;
}

const noWorld = (reply: FastifyReply) => reply.code(404).send({ error: "World not found." });
const noElement = (reply: FastifyReply) => reply.code(404).send({ error: "Element not found." });
const worldTaken = (reply: FastifyReply) => reply.code(409).send({ error: "You already have a world with that name." });
const elementTaken = (reply: FastifyReply) => reply.code(409).send({ error: "This world already has an element with that name." });

export async function worldRoutes(app: FastifyInstance, opts: WorldOptions): Promise<void> {
  const { auth, store } = opts;

  app.addHook("onRequest", async (req, reply) => {
    const user = sessionUser(auth, req);
    if (!user) return reply.code(401).send({ error: "Not signed in." });
    users.set(req, user);
  });

  app.get("/", async (req) => ({ worlds: store.listWorlds(userOf(req).id) }));

  app.post<{ Body: WorldBody }>("/", { schema: { body: worldBody } }, async (req, reply) => {
    const name = validName(req.body.name, reply);
    if (name === undefined) return reply;
    const world = store.createWorld(userOf(req).id, name, req.body.description?.trim() ?? "");
    if (world === "taken") return worldTaken(reply);
    return reply.code(201).send({ world });
  });

  app.get<{ Params: WorldParams }>("/:worldId", { schema: { params: worldParams } }, async (req, reply) => {
    const userId = userOf(req).id;
    const world = store.getWorld(userId, req.params.worldId);
    const elements = store.listElements(userId, req.params.worldId);
    if (!world || !elements) return noWorld(reply);
    return { world, elements };
  });

  app.put<{ Params: WorldParams; Body: WorldBody }>("/:worldId", { schema: { params: worldParams, body: worldBody } }, async (req, reply) => {
    const name = validName(req.body.name, reply);
    if (name === undefined) return reply;
    const world = store.updateWorld(userOf(req).id, req.params.worldId, name, req.body.description?.trim() ?? "");
    if (world === "taken") return worldTaken(reply);
    if (!world) return noWorld(reply);
    return { world };
  });

  app.delete<{ Params: WorldParams }>("/:worldId", { schema: { params: worldParams } }, async (req, reply) => {
    if (!store.deleteWorld(userOf(req).id, req.params.worldId)) return noWorld(reply);
    return reply.code(204).send();
  });

  app.post<{ Params: WorldParams; Body: ElementBody }>(
    "/:worldId/elements",
    { schema: { params: worldParams, body: elementBody } },
    async (req, reply) => {
      const name = validName(req.body.name, reply);
      if (name === undefined) return reply;
      const element = store.createElement(userOf(req).id, req.params.worldId, name, req.body.kind);
      if (element === "taken") return elementTaken(reply);
      if (!element) return noWorld(reply);
      return reply.code(201).send({ element });
    },
  );

  app.put<{ Params: ElementParams; Body: ElementBody }>(
    "/:worldId/elements/:elementId",
    { schema: { params: elementParams, body: elementBody } },
    async (req, reply) => {
      const name = validName(req.body.name, reply);
      if (name === undefined) return reply;
      const element = store.updateElement(userOf(req).id, req.params.worldId, req.params.elementId, name, req.body.kind);
      if (element === "taken") return elementTaken(reply);
      if (!element) return noElement(reply);
      return { element };
    },
  );

  app.delete<{ Params: ElementParams }>("/:worldId/elements/:elementId", { schema: { params: elementParams } }, async (req, reply) => {
    if (!store.deleteElement(userOf(req).id, req.params.worldId, req.params.elementId)) return noElement(reply);
    return reply.code(204).send();
  });
}
