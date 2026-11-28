export type User = { id: number; email: string };

export const KINDS = ["Character", "Location", "Item", "Faction", "Concept", "Event", "Other"] as const;
export type Kind = (typeof KINDS)[number];

export type World = { id: number; name: string; description: string };
export type Element = { id: number; name: string; kind: Kind };

/** Must match the server's limits. */
export const MAX_NAME = 100;
export const MAX_DESCRIPTION = 2000;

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
  getWorld: (worldId: number) => request<{ world: World; elements: Element[] }>("GET", `/worlds/${worldId}`),
  createWorld: (name: string, description: string) =>
    request<{ world: World }>("POST", "/worlds", { name, description }).then((r) => r.world),
  updateWorld: (worldId: number, name: string, description: string) =>
    request<{ world: World }>("PUT", `/worlds/${worldId}`, { name, description }).then((r) => r.world),
  deleteWorld: (worldId: number) => request<void>("DELETE", `/worlds/${worldId}`),

  createElement: (worldId: number, name: string, kind: Kind) =>
    request<{ element: Element }>("POST", `/worlds/${worldId}/elements`, { name, kind }).then((r) => r.element),
  updateElement: (worldId: number, elementId: number, name: string, kind: Kind) =>
    request<{ element: Element }>("PUT", `/worlds/${worldId}/elements/${elementId}`, { name, kind }).then((r) => r.element),
  deleteElement: (worldId: number, elementId: number) => request<void>("DELETE", `/worlds/${worldId}/elements/${elementId}`),
};
