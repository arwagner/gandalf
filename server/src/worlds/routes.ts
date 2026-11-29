import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { sessionUser } from "../auth/routes.js";
import type { AuthStore, User } from "../auth/store.js";
import {
  isInvalid,
  MAX_DESCRIPTION,
  MAX_FACTS,
  MAX_FIELDS,
  MAX_LONG_TEXT,
  MAX_NAME,
  MAX_TEXT,
  MAX_VALUES,
  PRIMITIVE_TYPES,
  type ElementFact,
  type ElementField,
  type FieldDefinition,
  type Invalid,
} from "./fields.js";
import type { WorldStore } from "./store.js";

export type WorldOptions = {
  auth: AuthStore;
  store: WorldStore;
};

/** Bump when the export's shape changes in a way an importer would need to know about. */
export const EXPORT_FORMAT_VERSION = 1;

// Raw lengths allow for whitespace that the store trims and checks again.
const name = { type: "string", maxLength: MAX_NAME * 2 } as const;
const description = { type: "string", maxLength: MAX_DESCRIPTION } as const;
const id = { type: "integer", minimum: 1 } as const;

const fieldType = {
  anyOf: [
    { type: "string", enum: PRIMITIVE_TYPES },
    { type: "object", required: ["template"], additionalProperties: false, properties: { template: id } },
  ],
} as const;
const definitionProperties = { name, type: fieldType, list: { type: "boolean" } } as const;
const fieldDefinition = { type: "object", required: ["name", "type", "list"], additionalProperties: false, properties: definitionProperties } as const;
const elementField = {
  type: "object",
  required: ["name", "type", "list", "from", "values"],
  additionalProperties: false,
  properties: {
    ...definitionProperties,
    from: { type: ["integer", "null"], minimum: 1 },
    // Several types at once, so Fastify's type coercion leaves numbers and booleans alone.
    values: { type: "array", maxItems: MAX_VALUES, items: { type: ["string", "number", "boolean"], maxLength: MAX_LONG_TEXT * 2 } },
  },
} as const;
const factText = { type: "string", maxLength: MAX_TEXT * 2 } as const;

const worldBody = { type: "object", required: ["name"], additionalProperties: false, properties: { name, description } } as const;
const templateBody = {
  type: "object",
  required: ["name"],
  additionalProperties: false,
  properties: {
    name,
    description,
    fields: { type: "array", maxItems: MAX_FIELDS, items: fieldDefinition },
    facts: { type: "array", maxItems: MAX_FACTS, items: factText },
  },
} as const;
const newElementBody = {
  type: "object",
  required: ["name"],
  additionalProperties: false,
  properties: { name, templates: { type: "array", maxItems: MAX_FIELDS, items: id } },
} as const;
const elementBody = {
  type: "object",
  required: ["name", "fields", "facts"],
  additionalProperties: false,
  properties: {
    name,
    fields: { type: "array", maxItems: MAX_FIELDS, items: elementField },
    facts: {
      type: "array",
      maxItems: MAX_FACTS,
      items: { type: "object", required: ["text", "from"], additionalProperties: false, properties: { text: factText, from: { type: ["integer", "null"], minimum: 1 } } },
    },
  },
} as const;
const useTemplateBody = { type: "object", required: ["template"], additionalProperties: false, properties: { template: id } } as const;
const stopUsingQuery = { type: "object", required: ["keep"], properties: { keep: { type: "boolean" } } } as const;

const worldParams = { type: "object", required: ["worldId"], properties: { worldId: id } } as const;
const templateParams = { type: "object", required: ["worldId", "templateId"], properties: { worldId: id, templateId: id } } as const;
const elementParams = { type: "object", required: ["worldId", "elementId"], properties: { worldId: id, elementId: id } } as const;
const elementTemplateParams = {
  type: "object",
  required: ["worldId", "elementId", "templateId"],
  properties: { worldId: id, elementId: id, templateId: id },
} as const;

type WorldBody = { name: string; description?: string };
type TemplateBody = { name: string; description?: string; fields?: FieldDefinition[]; facts?: string[] };
type NewElementBody = { name: string; templates?: number[] };
type ElementBody = { name: string; fields: ElementField[]; facts: ElementFact[] };
type WorldParams = { worldId: number };
type TemplateParams = WorldParams & { templateId: number };
type ElementParams = WorldParams & { elementId: number };
type ElementTemplateParams = ElementParams & { templateId: number };

const users = new WeakMap<FastifyRequest, User>();
const userOf = (req: FastifyRequest) => {
  const user = users.get(req);
  if (!user) throw new Error("route ran without the sign-in check");
  return user;
};

const NOT_FOUND = { world: "World not found.", template: "Template not found.", element: "Element not found." } as const;
const TAKEN = {
  world: "You already have a world with that name.",
  template: "This world already has a template or element with that name.",
  element: "This world already has a template or element with that name.",
} as const;

/** Sends what the store returned: the saved thing under `key`, or the error it stands for. */
function send<T>(reply: FastifyReply, key: keyof typeof NOT_FOUND, result: T | "taken" | Invalid | undefined, status = 200) {
  if (result === undefined) return reply.code(404).send({ error: NOT_FOUND[key] });
  if (result === "taken") return reply.code(409).send({ error: TAKEN[key] });
  if (isInvalid(result)) return reply.code(400).send({ error: result.invalid });
  return reply.code(status).send({ [key]: result });
}

/** A file name for the export, keeping only characters every filesystem and header is happy with. */
const exportFileName = (worldName: string) => `${worldName.replace(/[^\w-]+/g, "-").replace(/^-+|-+$/g, "") || "world"}.json`;

export async function worldRoutes(app: FastifyInstance, opts: WorldOptions): Promise<void> {
  const { auth, store } = opts;

  app.addHook("onRequest", async (req, reply) => {
    const user = sessionUser(auth, req);
    if (!user) return reply.code(401).send({ error: "Not signed in." });
    users.set(req, user);
  });

  app.get("/", async (req) => ({ worlds: store.listWorlds(userOf(req).id) }));

  app.post<{ Body: WorldBody }>("/", { schema: { body: worldBody } }, async (req, reply) =>
    send(reply, "world", store.createWorld(userOf(req).id, req.body.name, req.body.description ?? ""), 201),
  );

  app.get<{ Params: WorldParams }>("/:worldId", { schema: { params: worldParams } }, async (req, reply) => {
    const contents = store.readWorld(userOf(req).id, req.params.worldId);
    if (!contents) return reply.code(404).send({ error: NOT_FOUND.world });
    return contents;
  });

  app.get<{ Params: WorldParams }>("/:worldId/export", { schema: { params: worldParams } }, async (req, reply) => {
    const contents = store.readWorld(userOf(req).id, req.params.worldId);
    if (!contents) return reply.code(404).send({ error: NOT_FOUND.world });
    return reply
      .header("Content-Type", "application/json; charset=utf-8")
      .header("Content-Disposition", `attachment; filename="${exportFileName(contents.world.name)}"`)
      .send(JSON.stringify({ formatVersion: EXPORT_FORMAT_VERSION, ...contents }, null, 2));
  });

  app.put<{ Params: WorldParams; Body: WorldBody }>("/:worldId", { schema: { params: worldParams, body: worldBody } }, async (req, reply) =>
    send(reply, "world", store.updateWorld(userOf(req).id, req.params.worldId, req.body.name, req.body.description ?? "")),
  );

  app.delete<{ Params: WorldParams }>("/:worldId", { schema: { params: worldParams } }, async (req, reply) => {
    if (!store.deleteWorld(userOf(req).id, req.params.worldId)) return reply.code(404).send({ error: NOT_FOUND.world });
    return reply.code(204).send();
  });

  const templateInput = (body: TemplateBody) => ({ name: body.name, description: body.description ?? "", fields: body.fields ?? [], facts: body.facts ?? [] });

  app.post<{ Params: WorldParams; Body: TemplateBody }>(
    "/:worldId/templates",
    { schema: { params: worldParams, body: templateBody } },
    async (req, reply) => send(reply, "template", store.createTemplate(userOf(req).id, req.params.worldId, templateInput(req.body)), 201),
  );

  app.put<{ Params: TemplateParams; Body: TemplateBody }>(
    "/:worldId/templates/:templateId",
    { schema: { params: templateParams, body: templateBody } },
    async (req, reply) =>
      send(reply, "template", store.updateTemplate(userOf(req).id, req.params.worldId, req.params.templateId, templateInput(req.body))),
  );

  app.delete<{ Params: TemplateParams }>("/:worldId/templates/:templateId", { schema: { params: templateParams } }, async (req, reply) => {
    if (!store.deleteTemplate(userOf(req).id, req.params.worldId, req.params.templateId)) return reply.code(404).send({ error: NOT_FOUND.template });
    return reply.code(204).send();
  });

  app.post<{ Params: WorldParams; Body: NewElementBody }>(
    "/:worldId/elements",
    { schema: { params: worldParams, body: newElementBody } },
    async (req, reply) => send(reply, "element", store.createElement(userOf(req).id, req.params.worldId, req.body.name, req.body.templates ?? []), 201),
  );

  app.put<{ Params: ElementParams; Body: ElementBody }>(
    "/:worldId/elements/:elementId",
    { schema: { params: elementParams, body: elementBody } },
    async (req, reply) => send(reply, "element", store.updateElement(userOf(req).id, req.params.worldId, req.params.elementId, req.body)),
  );

  app.delete<{ Params: ElementParams }>("/:worldId/elements/:elementId", { schema: { params: elementParams } }, async (req, reply) => {
    if (!store.deleteElement(userOf(req).id, req.params.worldId, req.params.elementId)) return reply.code(404).send({ error: NOT_FOUND.element });
    return reply.code(204).send();
  });

  app.post<{ Params: ElementParams; Body: { template: number } }>(
    "/:worldId/elements/:elementId/templates",
    { schema: { params: elementParams, body: useTemplateBody } },
    async (req, reply) => {
      const result = store.useTemplate(userOf(req).id, req.params.worldId, req.params.elementId, req.body.template);
      if (result === "already") return reply.code(409).send({ error: "This element already uses that template." });
      if (result === undefined) return reply.code(404).send({ error: "Element or template not found." });
      return { element: result };
    },
  );

  app.delete<{ Params: ElementTemplateParams; Querystring: { keep: boolean } }>(
    "/:worldId/elements/:elementId/templates/:templateId",
    { schema: { params: elementTemplateParams, querystring: stopUsingQuery } },
    async (req, reply) => {
      const { worldId, elementId, templateId } = req.params;
      const result = store.stopUsingTemplate(userOf(req).id, worldId, elementId, templateId, req.query.keep);
      if (result === undefined) return reply.code(404).send({ error: "Element or template not found." });
      if (result === "unused") return reply.code(404).send({ error: "This element doesn't use that template." });
      return { element: result };
    },
  );
}
