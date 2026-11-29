export type User = { id: number; email: string };

/** Field types other than a Template. A Field whose type is a Template holds Elements that use it. */
export const PRIMITIVE_TYPES = ["text", "longText", "integer", "number", "boolean"] as const;
export type PrimitiveType = (typeof PRIMITIVE_TYPES)[number];
export type FieldType = PrimitiveType | { template: number };
export type Value = string | number | boolean;

export type FieldDefinition = { name: string; type: FieldType; list: boolean };
/** `from` is the Template the Field was copied from, or null for the Element's own. */
export type ElementField = FieldDefinition & { from: number | null; values: Value[] };
export type ElementFact = { text: string; from: number | null };

export type World = { id: number; name: string; description: string };
export type Template = { id: number; name: string; description: string; fields: FieldDefinition[]; facts: string[] };
export type Element = { id: number; name: string; templates: number[]; fields: ElementField[]; facts: ElementFact[] };
export type WorldContents = { world: World; templates: Template[]; elements: Element[] };
export type TemplateInput = Omit<Template, "id">;
export type ElementInput = Pick<Element, "name" | "fields" | "facts">;

/** Must match the server's limits. */
export const MAX_NAME = 100;
export const MAX_DESCRIPTION = 2000;
export const MAX_TEXT = 2000;
export const MAX_LONG_TEXT = 20000;

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method,
    credentials: "same-origin",
    ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  });
  if (res.status === 204) return undefined as T;
  const data = (await res.json().catch(() => ({}))) as { error?: string; message?: string };
  if (!res.ok) {
    const message = res.status === 429 ? "Too many attempts. Wait a minute and try again." : (data.error ?? "Something went wrong. Try again.");
    throw new ApiError(res.status, message);
  }
  return data as T;
}

export const api = {
  me: () => request<{ user: User }>("GET", "/auth/me").then((r) => r.user),
  signup: (email: string, password: string) => request<{ user: User }>("POST", "/auth/signup", { email, password }).then((r) => r.user),
  login: (email: string, password: string) => request<{ user: User }>("POST", "/auth/login", { email, password }).then((r) => r.user),
  logout: () => request<void>("POST", "/auth/logout"),
  changePassword: (currentPassword: string, newPassword: string) =>
    request<{ user: User }>("POST", "/auth/change-password", { currentPassword, newPassword }).then((r) => r.user),

  listWorlds: () => request<{ worlds: World[] }>("GET", "/worlds").then((r) => r.worlds),
  getWorld: (worldId: number) => request<WorldContents>("GET", `/worlds/${worldId}`),
  /** Where the browser downloads the World as a JSON file. */
  exportUrl: (worldId: number) => `/api/worlds/${worldId}/export`,
  createWorld: (name: string, description: string) =>
    request<{ world: World }>("POST", "/worlds", { name, description }).then((r) => r.world),
  updateWorld: (worldId: number, name: string, description: string) =>
    request<{ world: World }>("PUT", `/worlds/${worldId}`, { name, description }).then((r) => r.world),
  deleteWorld: (worldId: number) => request<void>("DELETE", `/worlds/${worldId}`),

  createTemplate: (worldId: number, template: TemplateInput) =>
    request<{ template: Template }>("POST", `/worlds/${worldId}/templates`, template).then((r) => r.template),
  updateTemplate: (worldId: number, templateId: number, template: TemplateInput) =>
    request<{ template: Template }>("PUT", `/worlds/${worldId}/templates/${templateId}`, template).then((r) => r.template),
  deleteTemplate: (worldId: number, templateId: number) => request<void>("DELETE", `/worlds/${worldId}/templates/${templateId}`),

  createElement: (worldId: number, name: string, templates: number[]) =>
    request<{ element: Element }>("POST", `/worlds/${worldId}/elements`, { name, templates }).then((r) => r.element),
  updateElement: (worldId: number, elementId: number, element: ElementInput) =>
    request<{ element: Element }>("PUT", `/worlds/${worldId}/elements/${elementId}`, element).then((r) => r.element),
  deleteElement: (worldId: number, elementId: number) => request<void>("DELETE", `/worlds/${worldId}/elements/${elementId}`),
  useTemplate: (worldId: number, elementId: number, template: number) =>
    request<{ element: Element }>("POST", `/worlds/${worldId}/elements/${elementId}/templates`, { template }).then((r) => r.element),
  /** With `keep`, the Template's copied Fields and Facts become the Element's own; otherwise they're discarded. */
  stopUsingTemplate: (worldId: number, elementId: number, template: number, keep: boolean) =>
    request<{ element: Element }>("DELETE", `/worlds/${worldId}/elements/${elementId}/templates/${template}?keep=${keep}`).then((r) => r.element),
};
