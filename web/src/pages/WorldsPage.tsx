import { Link } from "react-router";
import { useWorlds } from "../data";
import { WhenLoaded } from "../Layout";

export function WorldsPage() {
  const worlds = useWorlds();

  return (
    <div className="stack">
      <div className="title-row">
        <h1>Your worlds</h1>
        <Link to="/worlds/new" className="button">
          New world
        </Link>
      </div>
      <WhenLoaded loaded={worlds}>
        {(worlds) =>
          worlds.length === 0 ? (
            <p className="muted">No worlds yet. Create one to start building your setting.</p>
          ) : (
            <ul className="list">
              {worlds.map((w) => (
                <li key={w.id}>
                  <Link to={`/worlds/${w.id}`}>{w.name}</Link>
                  {w.description && <p className="muted">{w.description}</p>}
                </li>
              ))}
            </ul>
          )
        }
      </WhenLoaded>
    </div>
  );
}
