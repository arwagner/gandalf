import type { ReactNode } from "react";
import { Link, Outlet } from "react-router";
import { api, type User, type World } from "./api";
import { useAuth } from "./auth";
import type { Loaded } from "./data";

/** The signed-in pages: a header with the account links above the page. */
export function Layout({ user }: { user: User }) {
  const { setUser } = useAuth();

  return (
    <div className="app">
      <header>
        <Link to="/" className="brand">
          Gandalf
        </Link>
        <span className="account">
          {user.email}
          <Link to="/account/password">Change password</Link>
          <button type="button" className="link" onClick={() => api.logout().finally(() => setUser(null))}>
            Sign out
          </button>
        </span>
      </header>
      <main>
        <Outlet />
      </main>
    </div>
  );
}

/** Renders `children` with the data once it has loaded, or a loading or error line. */
export function WhenLoaded<T>({ loaded, children }: { loaded: Loaded<T>; children: (data: T) => ReactNode }) {
  if (loaded.status === "loading") return <p className="loading">Loading…</p>;
  if (loaded.status === "error") {
    return (
      <div className="stack">
        <p className="error" role="alert">
          {loaded.message}
        </p>
        <Link to="/">Back to your worlds</Link>
      </div>
    );
  }
  return children(loaded.data);
}

/** Says that something inside a World is missing, with a way back to the World. */
export function NotFound({ what, world }: { what: string; world: World }) {
  return (
    <div className="stack">
      <p className="error" role="alert">
        {what} not found.
      </p>
      <Link to={`/worlds/${world.id}`}>Back to {world.name}</Link>
    </div>
  );
}
