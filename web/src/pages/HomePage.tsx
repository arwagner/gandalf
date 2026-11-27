import { Link } from "react-router";
import type { User } from "../api";
import { api } from "../api";
import { useAuth } from "../auth";

export function HomePage({ user }: { user: User }) {
  const { setUser } = useAuth();

  return (
    <main className="home">
      <header>
        <span className="brand">Gandalf</span>
        <span className="account">
          {user.email}
          <Link to="/account/password">Change password</Link>
          <button type="button" className="link" onClick={() => api.logout().finally(() => setUser(null))}>
            Sign out
          </button>
        </span>
      </header>
      <h1>Welcome, adventurer</h1>
    </main>
  );
}
