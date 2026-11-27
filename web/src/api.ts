export type User = { id: number; email: string };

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
};
